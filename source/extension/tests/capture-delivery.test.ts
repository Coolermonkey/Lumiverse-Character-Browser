import {expect,test} from 'bun:test';
import capture from '../shared/vendor/capture.js';

const url='https://janitorai.com/generateAlpha';
const payload=()=>({messages:[{role:'system',content:'A source prompt shared by two requests.'},{role:'user',content:'Earlier activation text.'}]});

test('distinct requests with identical prompt bodies both reach capture validation',()=>{
 const observed:any[]=[];
 const deliver=capture.createCaptureDelivery((record:any)=>observed.push(record));
 const first=payload(),second=payload();
 expect(deliver({},url,first,'generateAlpha')).toBe(true);
 expect(deliver({},url,second,'generateAlpha')).toBe(true);
 expect(observed).toHaveLength(2);
 expect(observed[0].payload).toBe(first);expect(observed[1].payload).toBe(second);
 // The body is retained verbatim: the engine can identify stale activation
 // text instead of the capture transport silently waiting for another result.
 expect(observed[1]).toEqual({url,payload:second,source:'generateAlpha'});
});

test('repeated handling of one browser request produces only one observation',()=>{
 const observed:any[]=[];
 const deliver=capture.createCaptureDelivery((record:any)=>observed.push(record));
 const request={};
 expect(deliver(request,url,payload(),'generateAlpha')).toBe(true);
 expect(deliver(request,url,payload(),'generateAlpha')).toBe(false);
 expect(deliver(request,url,{messages:[]},'generateAlpha')).toBe(false);
 expect(observed).toHaveLength(1);
});

test('delivery identity is isolated between browser capture sessions',()=>{
 const request={},observed:any[]=[];
 const first=capture.createCaptureDelivery((record:any)=>observed.push(record));
 const second=capture.createCaptureDelivery((record:any)=>observed.push(record));
 expect(first(request,url,payload(),'generateAlpha')).toBe(true);
 expect(second(request,url,payload(),'generateAlpha')).toBe(true);
 expect(observed).toHaveLength(2);
});

test('capture consumer errors do not retry or escape a response event',()=>{
 const request={};let calls=0;
 const deliver=capture.createCaptureDelivery(()=>{calls++;throw Error('Consumer failed');});
 expect(deliver(request,url,payload(),'generateAlpha')).toBe(false);
 expect(deliver(request,url,payload(),'generateAlpha')).toBe(false);
 expect(calls).toBe(1);
});
