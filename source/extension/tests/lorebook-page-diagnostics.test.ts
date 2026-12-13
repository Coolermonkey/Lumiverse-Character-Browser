import {test,expect} from 'bun:test';
import {runInNewContext} from 'node:vm';
import {fetchLorebookPage,parseLorebookPage} from '../shared/vendor/lorebook-page';
import trigger from '../shared/vendor/autotrigger';

const id='11111111-1111-4111-8111-111111111111';
const published=(content:string)=>`<script>window.mbxM.push(JSON.parse(${JSON.stringify(JSON.stringify({page:{script:{id,type:'lorebook'},scriptPublishedContent:{content}}}))}));</script>`;
const response=(chunk:any,status=200)=>({status,headers:{get:()=>null},body:{getReader(){let sent=false;return {read:async()=>sent?{done:true}:(sent=true,{done:false,value:chunk}),releaseLock(){}};}}});

async function withFetch(mock:any,run:(page:any)=>Promise<void>){
 const saved={fetch:globalThis.fetch,document:(globalThis as any).document,localStorage:(globalThis as any).localStorage,TextDecoder:globalThis.TextDecoder};
 globalThis.fetch=mock;(globalThis as any).document={cookie:''};(globalThis as any).localStorage={length:0};
 // Approximate Playwright's error serialization so fixed marker metadata must
 // survive as text, without relying on arbitrary custom Error properties.
 const page={evaluate:async(fn:any,args:any)=>{try{return await fn(args);}catch(error){throw Error('page.evaluate: '+String(error));}}};
 try{await run(page);}finally{globalThis.fetch=saved.fetch;(globalThis as any).document=saved.document;(globalThis as any).localStorage=saved.localStorage;globalThis.TextDecoder=saved.TextDecoder;}
}

test('bounded fetch accepts genuine foreign-realm Uint8Array chunks',async()=>{
 const bytes=new TextEncoder().encode(published('Cross realm page prose'));
 const foreign=runInNewContext(`new Uint8Array(${JSON.stringify([...bytes])})`);
 expect(foreign instanceof Uint8Array).toBe(false);expect(ArrayBuffer.isView(foreign)).toBe(true);
 await withFetch(async()=>response(foreign),async page=>{
  expect(await fetchLorebookPage(page,id)).toMatchObject({status:'available',httpStatus:200,text:'Cross realm page prose'});
 });
});

test('foreign byte chunks retain the size cap while nonbyte views and spoofed objects are rejected',async()=>{
 for(const value of [runInNewContext('new Uint16Array([1,2])'),runInNewContext('new Int8Array([1,2])'),new DataView(new ArrayBuffer(2)),
  {[Symbol.toStringTag]:'Uint8Array',BYTES_PER_ELEMENT:1,byteLength:2,length:2,0:1,1:2}]){
  let aborted=false;
  await withFetch(async(_url:any,options:any)=>{options.signal.addEventListener('abort',()=>{aborted=true;});return response(value);},async page=>{
   const result=await fetchLorebookPage(page,id);
   expect(result).toMatchObject({status:'unavailable',httpStatus:200,phase:'body',reason:'body-unreadable',errorName:'Error',text:''});expect(aborted).toBe(true);
  });
 }
 await withFetch(async()=>response(runInNewContext('new Uint8Array(21)'),429),async page=>{
  expect(await fetchLorebookPage(page,id,{maxBytes:20})).toMatchObject({status:'too-large',httpStatus:429,phase:'body',reason:'response-too-large',text:''});
 });
});

test('request failures report only safe phase and error class without inventing a redirect cause',async()=>{
 await withFetch(async()=>{throw TypeError('PRIVATE_URL_AND_TOKEN redirect blocked');},async page=>{
  const result=await fetchLorebookPage(page,id);
  expect(result).toMatchObject({status:'unavailable',phase:'request',reason:'request-failed',errorName:'TypeError',text:''});
  expect(result.httpStatus).toBeUndefined();expect(JSON.stringify(result)).not.toContain('PRIVATE');expect(JSON.stringify(result)).not.toContain('redirect');
 });
});

test('body-read failures preserve known HTTP status but never the response or raw error',async()=>{
 await withFetch(async()=>({status:206,headers:{get:()=>null},body:{getReader:()=>({read:async()=>{throw TypeError('PRIVATE_BODY');},releaseLock(){}})}}),async page=>{
  const result=await fetchLorebookPage(page,id);
  expect(result).toMatchObject({status:'unavailable',httpStatus:206,phase:'body',reason:'body-read-failed',errorName:'TypeError',text:''});
  expect(JSON.stringify(result)).not.toContain('PRIVATE_BODY');
 });
});

test('decoder runtime failures are distinct from request failures and keep the known HTTP status',async()=>{
 const bytes=new TextEncoder().encode(published('Never returned'));
 await withFetch(async()=>response(bytes,201),async page=>{
  (globalThis as any).TextDecoder=class{constructor(){throw ReferenceError('PRIVATE_DECODER_DETAIL');}};
  const result=await fetchLorebookPage(page,id);
  expect(result).toMatchObject({status:'unavailable',httpStatus:201,phase:'decode',reason:'decode-failed',errorName:'ReferenceError',text:''});
  expect(JSON.stringify(result)).not.toContain('PRIVATE_DECODER_DETAIL');
 });
});

test('timeouts identify whether headers or a response body were pending',async()=>{
 for(const body of [false,true])await withFetch(async(_url:any,options:any)=>{
  if(!body)return new Promise((_resolve,reject)=>options.signal.addEventListener('abort',()=>reject(new DOMException('PRIVATE_ABORT','AbortError'))));
  return {status:200,headers:{get:()=>null},body:{getReader:()=>({read:()=>new Promise((_resolve,reject)=>options.signal.addEventListener('abort',()=>reject(new DOMException('PRIVATE_ABORT','AbortError')))),releaseLock(){}})}};
 },async page=>{
  const result=await fetchLorebookPage(page,id,{timeoutMs:5});
  expect(result).toMatchObject({status:'timeout',phase:body?'body':'request',reason:'timeout',errorName:'AbortError',text:''});
  expect(result.httpStatus).toBe(body?200:undefined);expect(JSON.stringify(result)).not.toContain('PRIVATE_ABORT');
 });
});

test('unmarked evaluate exceptions remain runtime or unknown failures with allowlisted classes only',async()=>{
 for(const [error,reason,errorName] of [
  [ReferenceError('PRIVATE_RUNTIME'),'runtime-failed','ReferenceError'],
  [Error('page.evaluate: ReferenceError: PRIVATE_RUNTIME'),'runtime-failed','ReferenceError'],
  [Error('PRIVATE_TRANSPORT_FAILURE'),'unknown-failure','Error'],
  [Object.assign(Error('PRIVATE_ERROR'),{name:'PRIVATE_NAME'}),'unknown-failure','UnknownError'],
 ] as const){
  const result=await fetchLorebookPage({evaluate:async()=>{throw error;}},id);
  expect(result).toMatchObject({status:'unavailable',phase:'evaluate',reason,errorName,text:''});
  expect(result.httpStatus).toBeUndefined();expect(JSON.stringify(result)).not.toContain('PRIVATE');
 }
});

test('invalid marker fields cannot become arbitrary diagnostic values',async()=>{
 const result=await fetchLorebookPage({evaluate:async()=>{throw Error('AUTHED_FETCH_FAILED|phase=PRIVATE|reason=PRIVATE|errorName=PRIVATE|httpStatus=200');}},id);
 expect(result).toMatchObject({phase:'evaluate',reason:'unknown-failure',errorName:'Error'});
 expect(result.httpStatus).toBeUndefined();expect(JSON.stringify(result)).not.toContain('PRIVATE');
});

test('HTTP, missing page store, empty descriptions and malformed stores have distinct fixed reasons',async()=>{
 const cases=[
  [200,'<h1>PRIVATE_UNRECOGNIZED_PAGE</h1>','unavailable','parse','page-store-missing'],
  [200,published(''),'empty','parse','description-empty'],
  [200,'window.mbxM.push(JSON.parse("PRIVATE_BAD_JSON"))','invalid','parse','page-store-invalid'],
  [403,'PRIVATE_DENIED_BODY','unavailable','request','http-error'],
 ] as const;
 for(const [status,body,resultStatus,phase,reason] of cases){
  const result=await fetchLorebookPage({evaluate:async()=>({status,body})},id);
  expect(result).toMatchObject({status:resultStatus,httpStatus:status,phase,reason,text:''});expect(JSON.stringify(result)).not.toContain('PRIVATE');
 }
 expect(parseLorebookPage('<p>unknown</p>',id).reason).toBe('page-store-missing');
});

test('default unbounded fetch keeps its original response and error behavior',async()=>{
 const sentinel=TypeError('Original sentinel failure');
 await withFetch(async()=>{throw sentinel;},async()=>{
  await expect(trigger.authedFetch({evaluate:(fn:any,args:any)=>fn(args)},`https://janitorai.com/scripts/${id}`)).rejects.toBe(sentinel);
 });
 await withFetch(async()=>new Response('Original body',{status:202}),async page=>{
  expect(await trigger.authedFetch(page,`https://janitorai.com/scripts/${id}`)).toEqual({status:202,body:'Original body'});
 });
});
