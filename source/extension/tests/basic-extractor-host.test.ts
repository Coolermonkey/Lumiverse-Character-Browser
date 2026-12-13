import {test,expect} from 'bun:test';
import {createExtension} from '../src/helper-backend';

test('basic host rejects stale recovery and assistance without accessing model APIs or starting a model poller',async()=>{
 const timers:number[]=[],calls:string[]=[],writes:any[]=[];
 const originalInterval=globalThis.setInterval,originalClear=globalThis.clearInterval;
 let modelAccess=0,disposed=false,unsubscribed=false;
 globalThis.setInterval=((_callback:any,delay:number)=>{timers.push(delay);return timers.length;}) as any;globalThis.clearInterval=(()=>{}) as any;
 const forbidden=()=>{modelAccess++;throw Error('Basic host must not access model APIs');};
 const api:any={get generate(){return forbidden();},get connections(){return forbidden();},storage:{getJson:async(_p:string,o:any)=>o.fallback},userStorage:{getJson:async(_p:string,o:any)=>o.fallback,setJson:async(...a:any[])=>writes.push(a),list:async()=>[]},onFrontendMessage:()=>()=>{unsubscribed=true;}};
 const native={users:()=>['owner'],status:async()=>({native:true,connected:true}),dispose:async()=>{disposed=true;},source:async(_user:string,path:string)=>{calls.push(path);if(path==='/heartbeat')return {protocol:1,instanceId:'fixture',ready:[]};if(path==='/pending-captures')return [];return {};}};
 const app=createExtension(api,native);
 try{
  for(const [command,args]of [
   ['assist-settings',{}],['assist-save',{mode:'both',connectionId:'old'}],['start-lore-recovery',{id:'history',recoveryMode:'benchmark'}],['cancel-lore-recovery',{id:'history'}],
   ['start',{operation:'janitor-recover'}],['start',{operation:'inspect',recoveryMode:'benchmark'}],['start',{operation:'inspect',recoverLore:true}],
  ] as const){const error=await app.dispatch('owner',command,args).catch(e=>e);expect(error.code).toBe('ADVANCED_EXTRACTION_UNAVAILABLE');}
  expect(calls).toEqual([]);expect(writes).toEqual([]);expect(modelAccess).toBe(0);expect(timers).toEqual([5000]);
  await app.heartbeat('owner');expect(calls).toEqual(['/heartbeat','/filters','/pending-captures']);expect(modelAccess).toBe(0);
  expect(await app.dispatch('owner','helper-status')).toEqual({native:true,connected:true});
 }finally{await app.dispose();globalThis.setInterval=originalInterval;globalThis.clearInterval=originalClear;}
 expect(disposed).toBe(true);expect(unsubscribed).toBe(true);
});
