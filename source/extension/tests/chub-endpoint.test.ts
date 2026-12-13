import {test,expect} from 'bun:test';
import {SourceAccess} from '../shared/source-access';
test('Chub character details use the gateway while search stays on the catalog host',async()=>{
 const calls:any[]=[];
 const access=new SourceAccess('',{get:async()=>JSON.stringify({token:'fixture'}),put:async()=>{throw Error('Unexpected write');},fetch:async(url,options)=>{calls.push({url,options});return Response.json({node:{name:'fixture'}});}});
 try{
  await access.chubJson('https://api.chub.ai/search?namespace=characters&search=fixture');
  await access.chubJson('https://api.chub.ai/api/characters/creator/fixture?full=true');
  expect(calls.map(c=>c.url)).toEqual(['https://api.chub.ai/search?namespace=characters&search=fixture','https://gateway.chub.ai/api/characters/creator/fixture?full=true']);
  for(const c of calls){expect(c.options.allowedOrigins).toEqual([new URL(c.url).origin]);expect(c.options.headers.samwise).toBe('fixture');expect(c.options.headers['CH-API-KEY']).toBe('fixture');}
 }finally{await access.close();}
});
test('a gateway denial is preserved without retrying anonymously or changing hosts',async()=>{
 let calls=0;const states:any[]=[];
 const access=new SourceAccess('',{get:async()=>JSON.stringify({token:'fixture'}),put:async()=>{},accountChanged:s=>states.push(s),fetch:async(url,o)=>{calls++;expect(new URL(url).origin).toBe('https://gateway.chub.ai');expect(o.headers.samwise).toBe('fixture');return new Response('Forbidden',{status:403});}});
 try{await expect(access.chubJson('https://api.chub.ai/api/characters/creator/private?full=true')).rejects.toThrow('full details (403)');expect(calls).toBe(1);expect(states).toEqual([]);}finally{await access.close();}
});
test('endpoint selection cannot send Chub credentials to another origin',async()=>{
 let calls=0;const access=new SourceAccess('',{get:async()=>JSON.stringify({token:'fixture'}),put:async()=>{},fetch:async()=>{calls++;return Response.json({});}});
 try{for(const url of ['https://api.chub.ai.evil.example/api/characters/a/b','https://api.chub.ai:444/api/characters/a/b','https://user:pass@api.chub.ai/api/characters/a/b','http://api.chub.ai/api/characters/a/b','https://gateway.chub.ai.evil.example/api/characters/a/b'])await expect(access.chubJson(url)).rejects.toThrow('Unsupported');expect(calls).toBe(0);}finally{await access.close();}
});
