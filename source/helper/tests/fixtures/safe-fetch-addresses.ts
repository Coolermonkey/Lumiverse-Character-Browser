// Runs in a separate Bun process so DNS mocks cannot affect unrelated tests.
import {spyOn} from 'bun:test';
import * as dns from 'node:dns/promises';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:https';
let records:Record<string,string[]>={};
const resolved:string[]=[];
spyOn(dns,'resolve4').mockImplementation(async(host:string)=>{resolved.push(host);return (records[host]||[]).filter(ip=>!ip.includes(':'));});
spyOn(dns,'resolve6').mockImplementation(async(host:string)=>(records[host]||[]).filter(ip=>ip.includes(':')));
spyOn(dns,'lookup').mockImplementation(async(host:string)=>(records[host]||[]).map(address=>({address,family:address.includes(':')?6:4})) as any);
const {safeFetch,validateHost,isPrivateIp}=await import('../../src/utils/safe-fetch');
const originalFetch=globalThis.fetch;
try{
 for(const ip of ['100.64.0.0','100.120.8.81','100.127.255.255','[::ffff:100.120.8.81]']){
  assert.equal(isPrivateIp(ip),true);await assert.rejects(validateHost(ip),/private IP/);
 }
 assert.equal(isPrivateIp('100.63.255.255'),false);assert.equal(isPrivateIp('100.128.0.0'),false);
 await validateHost('100.120.8.81',{allowPrivate:true});
 await assert.rejects(validateHost('100.120.8.81',{allowLoopback:true}),/private IP/);
 await validateHost('127.0.0.1',{allowLoopback:true});await validateHost('[::1]',{allowLoopback:true});

 records={'origin.test':['203.0.113.10'],'other.test':['2001:db8::20']};
 const calls:any[]=[];
 globalThis.fetch=(async(url:any,options:any)=>{
  calls.push({url:String(url),host:options.headers.get('host'),auth:options.headers.get('authorization'),tls:options.tls,proxy:options.proxy});
  if(calls.length===1)return new Response(null,{status:302,headers:{location:'/next'}});
  if(calls.length===2)return new Response(null,{status:302,headers:{location:'https://other.test/final'}});
  return new Response('ok');
 }) as typeof fetch;
 assert.equal(await (await safeFetch('https://origin.test:8443/start',{headers:{authorization:'fixture-token'}})).text(),'ok');
 assert.deepEqual(calls,[
  {url:'https://203.0.113.10:8443/start',host:'origin.test:8443',auth:'fixture-token',tls:{serverName:'origin.test'},proxy:false},
  {url:'https://203.0.113.10:8443/next',host:'origin.test:8443',auth:'fixture-token',tls:{serverName:'origin.test'},proxy:false},
  {url:'https://[2001:db8::20]/final',host:'other.test',auth:null,tls:{serverName:'other.test'},proxy:false},
 ]);
 assert.deepEqual(resolved,['origin.test','origin.test','other.test']);

 records={'rebind.test':['203.0.113.10']};let fetches=0;
 globalThis.fetch=(async(url:any)=>{
  fetches++;assert.equal(String(url),'http://203.0.113.10/start');
  records['rebind.test']=['127.0.0.1'];
  return new Response(null,{status:302,headers:{location:'/internal'}});
 }) as typeof fetch;
 await assert.rejects(safeFetch('http://rebind.test/start'),/private IP/);assert.equal(fetches,1);

 records={'fallback.test':['203.0.113.1','203.0.113.2']};const attempts:string[]=[];
 globalThis.fetch=(async(url:any)=>{
  attempts.push(String(url));
  if(attempts.length===1)throw Object.assign(Error('Cannot connect'),{code:'EHOSTUNREACH'});
  return new Response('fallback');
 }) as typeof fetch;
 assert.equal(await (await safeFetch('http://fallback.test/path')).text(),'fallback');
 assert.deepEqual(attempts,['http://203.0.113.1/path','http://203.0.113.2/path']);

 let resets=0;globalThis.fetch=(async()=>{resets++;throw Object.assign(Error('Connection lost after write'),{code:'ECONNRESET'});}) as typeof fetch;
 await assert.rejects(safeFetch('http://fallback.test/path',{method:'POST',body:'fixture'}),/Connection lost/);assert.equal(resets,1);
}finally{globalThis.fetch=originalFetch;}

// A disposable local TLS fixture proves Bun 1.4.5 sends the original SNI/Host
// and checks the certificate name even though the TCP destination is numeric.
records={'safe-fetch.test':['127.0.0.1'],'wrong-name.test':['127.0.0.1']};
const seen:{host:string|undefined;sni:string|false}[]=[];
const server=createServer({key:readFileSync(new URL('./safe-fetch-test-key.pem',import.meta.url)),cert:readFileSync(new URL('./safe-fetch-test-cert.pem',import.meta.url))},(request,response)=>{
 seen.push({host:request.headers.host,sni:(request.socket as any).servername});response.end('fixture-ok');
});
await new Promise<void>((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
try{
 const port=(server.address() as any).port;
 const response=await safeFetch(`https://safe-fetch.test:${port}/test`,{allowLoopback:true,timeoutMs:5000});
 assert.equal(await response.text(),'fixture-ok');
 assert.deepEqual(seen,[{host:`safe-fetch.test:${port}`,sni:'safe-fetch.test'}]);
 await assert.rejects(safeFetch(`https://wrong-name.test:${port}/test`,{allowLoopback:true,timeoutMs:5000}));
 assert.equal(seen.length,1,'wrong certificate hostname must fail before HTTP handling');
 console.log('Validated numeric destination, redirect checks, address fallback, TLS SNI and certificate rejection passed.');
}finally{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}
