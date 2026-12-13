import {test,expect} from 'bun:test';
import personas from '../shared/vendor/personas.js';
import trigger from '../shared/vendor/autotrigger.js';

test('owned Janitor resources already deleted are successful cleanup, including after a lost response',async()=>{
 for(const status of [200,204,404,410])for(const [remove,kind] of [[personas.deletePersona,'personas'],[trigger.deleteChat,'chats']] as const){
  const requests:any[]=[];
  const page={evaluate:async(_fn:any,args:any)=>{requests.push(args);return {status,body:''};}};
  expect(await remove(page,'owned-id')).toBe(true);
  expect(requests).toHaveLength(1);expect(requests[0]).toEqual({u:`https://janitorai.com/hampter/${kind}/owned-id`,i:{method:'DELETE'}});
 }
});

test('cleanup retains HTTP status but never includes source response bodies',async()=>{
 for(const status of [401,403,429,500])for(const remove of [personas.deletePersona,trigger.deleteChat]){
  const page={evaluate:async()=>({status,body:'private response fixture'})};
  let message='';try{await remove(page,'owned-id');}catch(error:any){message=error.message;}
  expect(message).toContain(`HTTP ${status}`);expect(message).not.toContain('private response fixture');
 }
});

test('cleanup without an owned resource ID sends no request',async()=>{
 const page={evaluate:async()=>{throw Error('Unexpected request');}};
 expect(await personas.deletePersona(page,null)).toBe(false);expect(await trigger.deleteChat(page,null)).toBe(false);
});
