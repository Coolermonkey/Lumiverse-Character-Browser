import {test,expect} from 'bun:test';
import {createExtension} from '../src/helper-backend';
test('benchmark commands use the authenticated user and accept no caller supplied profile, URL or mode',async()=>{
 let receive:any;const calls:any[]=[],sent:any[]=[];
 const api:any={storage:{getJson:async(_p:string,o:any)=>o.fallback},userStorage:{getJson:async(_p:string,o:any)=>o.fallback,setJson:async()=>{},list:async()=>[]},onFrontendMessage:(fn:any)=>{receive=fn;return()=>{};},sendToFrontend:(...args:any[])=>sent.push(args)};
 const native={users:()=>[],status:async()=>({}),dispose:async()=>{},source:async(...args:any[])=>{calls.push(args);return {status:'idle',phase:'Ready',progress:0};}};
 const app=createExtension(api,native);
 try{
  for(const command of ['browser-benchmark-status','browser-benchmark-start','browser-benchmark-cancel']){
   await app.dispatch('owner',command,{user:'someone-else',directory:'C:/secret',url:'https://example.com',mode:'performance'},'session');
  }
  expect(calls).toEqual(['status','start','cancel'].map(action=>['owner','/browser-benchmark-'+action]));
  await expect(app.dispatch('','browser-benchmark-start')).rejects.toThrow('Sign in');
  receive({channel:'card-pulls-v1',requestId:'bench',command:'browser-benchmark-start',args:{}},'owner','session');await new Promise(r=>setTimeout(r,5));
  expect(sent.length).toBe(1);expect(sent[0][2]).toEqual({frontendSessionId:'session'});
 }finally{await app.dispose();}
 const legacy=createExtension(api);try{await expect(legacy.dispatch('owner','browser-benchmark-start')).rejects.toThrow('require native');}finally{await legacy.dispose();}
});
