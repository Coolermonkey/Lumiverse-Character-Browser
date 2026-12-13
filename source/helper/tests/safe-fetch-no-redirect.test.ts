import {expect, test} from 'bun:test';
import {safeFetch, SSRFError} from '../src/utils/safe-fetch';

const origin='http://127.0.0.1:43127';
const url=origin+'/favorite';
const options={allowLoopback:true,allowedOrigins:[origin]};

test('opt-in redirect refusal never replays POST or DELETE, including same-origin 307 and 308',async()=>{
  const original=globalThis.fetch;
  try{
    for(const method of ['POST','DELETE'])for(const status of [301,302,303,307,308]){
      const calls:{url:string;method?:string;body?:BodyInit|null;redirect?:RequestRedirect}[]=[];
      let canceled=0;
      globalThis.fetch=(async(input:any,init:any)=>{
        calls.push({url:String(input),method:init.method,body:init.body,redirect:init.redirect});
        return new Response(new ReadableStream({cancel(){canceled++;}}),{status,headers:{Location:'/favorite-again'}});
      }) as typeof fetch;
      await expect(safeFetch(url,{...options,method,body:'{"project_id":12}',redirect:'error'})).rejects.toThrow('Redirects are not allowed');
      expect(calls).toEqual([{url,method,body:'{"project_id":12}',redirect:'manual'}]);
      expect(canceled).toBe(1);
    }
  }finally{globalThis.fetch=original;}
});

test('redirect refusal also rejects unusual 3xx responses without reading their destination and clears the timer',async()=>{
  const original=globalThis.fetch;
  let calls=0,canceled=0,signal:AbortSignal|undefined;
  try{
    globalThis.fetch=(async(_input:any,init:any)=>{
      calls++;signal=init.signal;
      return new Response(new ReadableStream({cancel(){canceled++;}}),{status:300});
    }) as typeof fetch;
    await expect(safeFetch(url,{...options,method:'POST',redirect:'error',timeoutMs:10})).rejects.toBeInstanceOf(SSRFError);
    await new Promise(resolve=>setTimeout(resolve,25));
    expect(calls).toBe(1);expect(canceled).toBe(1);expect(signal?.aborted).toBe(false);
  }finally{globalThis.fetch=original;}
});

test('default GET still follows a validated relative redirect and returns the response body',async()=>{
  const original=globalThis.fetch;
  const calls:{url:string;method:string}[]=[];let canceled=0;
  try{
    globalThis.fetch=(async(input:any,init:any)=>{
      calls.push({url:String(input),method:init.method});
      return calls.length===1
        ?new Response(new ReadableStream({cancel(){canceled++;}}),{status:302,headers:{Location:'/final'}})
        :new Response('confirmed',{headers:{'Content-Type':'text/plain'}});
    }) as typeof fetch;
    const response=await safeFetch(url,options);
    expect(await response.text()).toBe('confirmed');
    expect(calls).toEqual([{url,method:'GET'},{url:origin+'/final',method:'GET'}]);
    expect(canceled).toBe(1);
  }finally{globalThis.fetch=original;}
});
