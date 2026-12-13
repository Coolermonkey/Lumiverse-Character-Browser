import { Reassembler } from './transport';
export function createHelperTransport(ctx:any){
  const pending=new Map<string,{read:boolean;resolve:(data:any)=>void;reject:(error:Error)=>void;timer:ReturnType<typeof setTimeout>;off:()=>void}>(),chunks=new Reassembler();let disposed=false;
  const interrupted=()=>Object.assign(Error('Connection interrupted.'),{retryable:true,code:'CONNECTION_INTERRUPTED'});
  const off=ctx.onBackendMessage((frame:any)=>{
    if(!pending.has(frame?.requestId))return;
    let value:any;try{value=chunks.accept(frame);}catch{
      const entry=pending.get(frame?.requestId);
      if(entry){pending.delete(frame.requestId);clearTimeout(entry.timer);entry.off();entry.reject(interrupted());}
      return;
    }
    if(!value||value.channel!=='card-pulls-v1')return;const entry=pending.get(value.requestId);if(!entry)return;
    pending.delete(value.requestId);clearTimeout(entry.timer);entry.off();
    if(value.error)entry.reject(Object.assign(Error(value.error),{retryable:value.retryable===true,code:value.code}));else entry.resolve(value.data);
  });
  return {
    request(command:string,args:any={},timeout=['datacat-client','janitor-chat-greetings'].includes(command)?95000:60000,signal?:AbortSignal){return new Promise<any>((resolve,reject)=>{
      if(disposed){reject(Error('Character Browser is closed.'));return;}
      if(signal?.aborted){reject(signal.reason);return;}
      const id=ctx.uuid.v4();
      const detach=()=>{signal?.removeEventListener('abort',abort);chunks.forget(id);};
      const abort=()=>{pending.delete(id);clearTimeout(timer);detach();reject(signal?.reason);};
      const timer=setTimeout(()=>{pending.delete(id);detach();reject(interrupted());},timeout);
      const read=['state','job','safety','list','accounts','receipt','gallery','tag-options'].includes(command)||command==='start'&&args.transient===true;
      pending.set(id,{read,resolve,reject,timer,off:detach});signal?.addEventListener('abort',abort,{once:true});
      try{ctx.sendToBackend({channel:'card-pulls-v1',requestId:id,command,args});}catch{pending.delete(id);clearTimeout(timer);detach();reject(interrupted());}
    });},
    interruptReads(){for(const [id,entry] of pending)if(entry.read){pending.delete(id);clearTimeout(entry.timer);entry.off();entry.reject(interrupted());}},
    dispose(){disposed=true;off();chunks.clear();for(const entry of pending.values()){clearTimeout(entry.timer);entry.off();entry.reject(Error('Character Browser is closed.'));}pending.clear();},
  };
}
