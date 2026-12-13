import {test,expect} from 'bun:test';
import {createExtension} from '../src/helper-backend';

test('stale frontend recovery starts are refused without reaching the paired helper',async()=>{
  let listener:any,resolveReply:(value:any)=>void=()=>{};
  const calls:any[]=[];
  const capture={id:'fixture',source:'janitor-native',ready:true,fingerprint:'original',books:[],loreRetrieval:{version:1,books:[{id:'book',title:'Missing book',state:'missing'}]}};
  const app=createExtension({
    userStorage:{getJson:async(path:string,options:any)=>path.endsWith('/helper.json')?{endpoint:'http://localhost:43127'}:options.fallback},
    enclave:{get:async()=>'fixture'},
    onFrontendMessage:(fn:any)=>{listener=fn;return()=>{};},
    sendToFrontend:(reply:any)=>resolveReply(reply),
    cors:async(_url:string,opts:any)=>{
      const call=JSON.parse(opts.body);calls.push(call);
      const data=call.path==='/captures/fixture'?capture:{id:'recovery-job',status:'running'};
      return {status:200,body:JSON.stringify({data})};
    },
  } as any);
  const send=(command:string,args:any)=>new Promise<any>(resolve=>{
    resolveReply=resolve;listener({channel:'card-pulls-v1',requestId:'rpc-test',command,args},'user','session');
  });
  try{
    expect(await send('start-lore-recovery',{id:'fixture',fingerprint:'original'})).toMatchObject({code:'ADVANCED_EXTRACTION_UNAVAILABLE'});
    expect(calls).toEqual([]);
    expect(await send('cancel-lore-recovery',{id:'recovery-job'})).toMatchObject({code:'ADVANCED_EXTRACTION_UNAVAILABLE'});
    expect(calls).toEqual([]);
    const count=calls.length;
    for(const [command,args]of [['unknown-command',{}],['start-lore-recovery',null],['cancel-lore-recovery',[]]] as const){
      expect(await send(command,args)).toMatchObject({error:'Unsupported Character Browser request.'});
    }
    expect(calls).toHaveLength(count);
    expect(await send('start-lore-recovery',{id:'fixture',fingerprint:'stale'})).toHaveProperty('error');
    expect(calls).toHaveLength(count);
  }finally{app.dispose();}
});
