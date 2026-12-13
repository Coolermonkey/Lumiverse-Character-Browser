import {test,expect} from 'bun:test';
import {allowCaptureRequest} from '../shared/basic-engine';
import {allowCatalogRequest} from '../shared/catalog';
import trigger from '../shared/vendor/autotrigger.js';
import {runInNewContext} from 'node:vm';
test('retrieval blocks local addresses, credential URLs and unrelated hosts even for GET requests',()=>{
 for(const url of ['http://127.0.0.1:7860/','https://127.1/','https://[::1]/','https://192.168.1.1/','https://nicks-pc/','https://router.local/','https://janitorai.com.evil.test/','https://user:pass@janitorai.com/','https://janitorai.com:7860/','file:///private','https://unrelated.example/','malformed']){
  expect(allowCaptureRequest(url,'GET')).toBe(false);expect(allowCatalogRequest(url,'GET')).toBe(false);
 }
 for(const url of ['https://janitorai.com/hampter/characters/fixture','https://ella.janitorai.com/avatar.png','https://example.supabase.co/auth/v1/user','https://challenges.cloudflare.com/turnstile/v0/api.js'])expect(allowCaptureRequest(url,'GET')).toBe(true);
});
test('authenticated source helpers never send tokens to an arbitrary host or redirect',async()=>{
 let calls=0,request:any;
 const page={evaluate:async(fn:any,args:any)=>runInNewContext('('+fn.toString()+')(args)',{
  args,document:{cookie:'sb-fixture-auth-token='+encodeURIComponent(JSON.stringify({access_token:'eyJ.test.signature'}))},localStorage:{length:0},
  atob:(value:string)=>Buffer.from(value,'base64').toString(),AbortSignal,
  fetch:async(url:string,options:any)=>{calls++;request={url,options};if(url.endsWith('/redirect')){if(options.redirect==='error')throw Error('Redirect blocked');throw Error('Token escaped');}return {status:200,text:async()=>'{"ok":true}'};}
 })};
 for(const target of ['https://evil.invalid','https://janitorai.com.evil.test','https://user:pass@janitorai.com/','http://janitorai.com/','https://janitorai.com:444/'])await expect(trigger.authedFetch(page,target)).rejects.toThrow('must stay on JanitorAI');
 expect(calls).toBe(0);
 expect((await trigger.authedFetch(page,'https://janitorai.com/hampter/profiles/mine')).status).toBe(200);expect(request.options.headers.authorization).toBe('Bearer eyJ.test.signature');
 await expect(trigger.authedFetch(page,'https://janitorai.com/redirect')).rejects.toThrow('Redirect blocked');expect(calls).toBe(2);
});
