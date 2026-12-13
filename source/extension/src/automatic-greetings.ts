type Request=(command:string,args:any,timeout?:number,signal?:AbortSignal)=>Promise<any>;

/** Chat creation is a write. Only retry explicit contention before it starts;
 * never replay a timeout, interrupted connection, or unknown site response. */
export async function loadJanitorGreetings(request:Request,uuid:()=>string,url:string,requestId:string,signal:AbortSignal){
  signal.throwIfAborted();
  const readKey=uuid(),deadline=Date.now()+60000;
  let canceled=false;
  const cancel=()=>{if(canceled)return;canceled=true;void request('cancel-read',{readKey}).catch(()=>{});};
  signal.addEventListener('abort',cancel,{once:true});
  try{
    for(;;){
      signal.throwIfAborted();
      try{return await request('janitor-chat-greetings',{url,requestId,readKey},undefined,signal);}
      catch(error:any){
        if(error?.code!=='GREETINGS_BUSY'||Date.now()>=deadline)throw error;
        await new Promise<void>((resolve,reject)=>{
          const abort=()=>{clearTimeout(timer);signal.removeEventListener('abort',abort);reject(signal.reason);};
          const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve();},300);
          signal.addEventListener('abort',abort,{once:true});
          if(signal.aborted)abort();
        });
      }
    }
  }catch(error){cancel();throw error;}
  finally{signal.removeEventListener('abort',cancel);}
}
