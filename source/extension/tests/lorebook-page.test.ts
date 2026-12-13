import {test,expect} from 'bun:test';
import {parseLorebookPage,fetchLorebookPage} from '../shared/vendor/lorebook-page';
import trigger from '../shared/vendor/autotrigger';

const id='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
const store=(value:any)=>`<script>window.mbxM.push(JSON.parse(${JSON.stringify(JSON.stringify(value))}));</script>`;
const published=(content:string,script:any={id,type:'lorebook'})=>store({page:{script,scriptPublishedContent:{content}}});

test('known escaped page store reads only published description fields, not entry bodies or script source',()=>{
 const html=store({page:{script:{id,type:'lorebook',description:'Fallback',script:'CODE_ONLY',entries:[{content:'ENTRY_ONLY'}]},scriptPublishedContent:{content:'<h2>Public factions</h2><p>Arden &amp; Vale.</p>'}},related:{secret:'PRIVATE_ONLY'}});
 const result=parseLorebookPage(html,id);
 expect(result).toMatchObject({bookId:id,sourceUrl:`https://janitorai.com/scripts/${id}`,source:'lorebook-page',status:'available',text:'Public factions\n\nArden & Vale.',truncated:false});
 expect(JSON.stringify(result)).not.toContain('CODE_ONLY');expect(JSON.stringify(result)).not.toContain('ENTRY_ONLY');expect(JSON.stringify(result)).not.toContain('PRIVATE_ONLY');
});

test('direct store, description fallback and unambiguous missing IDs retain known page shapes',()=>{
 expect(parseLorebookPage(store({script:{id,description:'Fallback only'},scriptPublishedContent:{content:' <p> </p> '}}),id).text).toBe('Fallback only');
 expect(parseLorebookPage(store({page:{scriptPublishedContent:{content:'Idless published prose'}}}),id).text).toBe('Idless published prose');
 expect(parseLorebookPage(store({page:{script:{description:'Idless fallback'}}}),id).text).toBe('Idless fallback');
 // The published-content row can have its own identity separate from script_id.
 expect(parseLorebookPage(store({page:{script:{id},scriptPublishedContent:{id:other,script_id:id,content:'Correct book prose'}}}),id).status).toBe('available');
 expect(parseLorebookPage(published('Case insensitive UUID', {id:id.toUpperCase()}),id).status).toBe('available');
});

test('explicit wrong-book identities and advanced/script types cannot supply candidate text',()=>{
 for(const value of [
  {script:{id:other},scriptPublishedContent:{content:'WRONG'}},
  {script:{id},scriptPublishedContent:{script_id:other,content:'WRONG'}},
  {script_id:other,scriptPublishedContent:{content:'WRONG'}},
  {script:{id,type:'advanced'},scriptPublishedContent:{content:'WRONG'}},
  {script:{id,type:'SCRIPT',description:'WRONG'}},
  {type:'script',scriptPublishedContent:{content:'WRONG'}},
 ])expect(parseLorebookPage(store({page:value}),id)).toMatchObject({status:'invalid',text:''});
});

test('an explicitly matching script wins over unrelated stores; ambiguous idless content is rejected',()=>{
 expect(parseLorebookPage(store({related:{script:{id:other,description:'Other book'}},page:{script:{id,description:'Requested book'}}}),id).text).toBe('Requested book');
 expect(parseLorebookPage(store({first:{scriptPublishedContent:{content:'First'}},second:{scriptPublishedContent:{content:'Second'}}}),id).status).toBe('invalid');
 expect(parseLorebookPage(store({related:{script:{id:other,description:'Other book'}},unknown:{scriptPublishedContent:{content:'Do not guess'}}}),id).status).toBe('invalid');
});

test('split sibling stores prefer the requested published page over its metadata fallback without borrowing unrelated text',()=>{
 const metadata={script:{id,type:'lorebook',description:'Fallback metadata'}};
 expect(parseLorebookPage(store({metadata,page:{scriptPublishedContent:{content:'Published page prose'}}}),id).text).toBe('Published page prose');
 expect(parseLorebookPage(store({metadata,page:{scriptPublishedContent:{script_id:id,content:'Identified published prose'}}}),id).text).toBe('Identified published prose');
 expect(parseLorebookPage(store({metadata,other:{script:{id:other}},page:{scriptPublishedContent:{content:'Unbound prose'}}}),id).text).toBe('Fallback metadata');
 expect(parseLorebookPage(store({metadata,first:{scriptPublishedContent:{content:'First'}},second:{scriptPublishedContent:{content:'Second'}}}),id).status).toBe('invalid');
 // A separate decoded store is not evidence that its idless content belongs to metadata in another one.
 expect(parseLorebookPage(store({metadata})+store({page:{scriptPublishedContent:{content:'Unbound second store'}}}),id).text).toBe('Fallback metadata');
});

test('explicit script metadata vetoes descriptions for the same target across split records only',()=>{
 for(const type of ['advanced','script','SCRIPT']){
  const metadata={script:{id:id.toUpperCase(),type}};
  const page={scriptPublishedContent:{script_id:id,content:'Excluded script description'}};
  for(const html of [store({metadata,page}),store({metadata})+store({page})]){
   expect(parseLorebookPage(html,id)).toMatchObject({status:'invalid',text:'',reason:'page-store-rejected'});
  }
  expect(parseLorebookPage(store({unrelated:{script:{id:other,type}},page:{script:{id,type:'lorebook'},scriptPublishedContent:{content:'Requested lorebook description'}}}),id)).toMatchObject({status:'available',text:'Requested lorebook description'});
 }
});

test('malformed stores and ordinary HTML have explicit empty/unavailable/invalid results without executing code',()=>{
 (globalThis as any).__lorebookPageExecuted=false;
 const attack='<script>globalThis.__lorebookPageExecuted=true; JSON.parse("{}")</script>';
 expect(parseLorebookPage(attack,id).status).toBe('unavailable');expect((globalThis as any).__lorebookPageExecuted).toBe(false);
 expect(parseLorebookPage('<h1>Sign in</h1>',id).status).toBe('unavailable');
 expect(parseLorebookPage('window.mbxM.push(JSON.parse("not JSON"))',id).status).toBe('invalid');
 expect(parseLorebookPage(store({page:{script:{id,description:''}}}),id).status).toBe('empty');
 expect(parseLorebookPage(store({page:{script:{id,entries:[{content:'Must not read'}]}}}),id)).toMatchObject({status:'empty',text:''});
 expect(parseLorebookPage(published('Safe'),'../other')).toMatchObject({status:'invalid',sourceUrl:'',text:''});
 delete (globalThis as any).__lorebookPageExecuted;
});

test('markup normalization excludes executable/style content and keeps visible entities and paragraph breaks',()=>{
 const result=parseLorebookPage(published('<style>CSS_SECRET</style><script>EXEC_SECRET()</script><!--COMMENT_SECRET--><p>Queen&nbsp;Arden &#x2014; &#65; &quot;Vale&quot;</p><br><div>Next <b>paragraph</b>.</div>'),id);
 expect(result.text).toBe('Queen Arden — A "Vale"\n\nNext paragraph.');
 expect(result.sourceCharacters).toBe(result.text.length);
 expect(parseLorebookPage(published('<script>unclosed secret'),id).status).toBe('empty');
});

test('inline markup preserves complete names and punctuation without inventing spaces',()=>{
 expect(parseLorebookPage(published('<p>Grey<strong>haven</strong> is <b>Arden</b>\'s home.</p>'),id).text).toBe("Greyhaven is Arden's home.");
 expect(parseLorebookPage(published('Grey<!-- hidden -->haven and <span title="1 > 0">Sun<i>fall</i></span>.'),id).text).toBe('Greyhaven and Sunfall.');
 expect(parseLorebookPage(published('Grey<style title=">">hidden</style>haven <script title=">">hidden</script>exists.'),id).text).toBe('Greyhaven exists.');
});

test('HTML separators keep topics apart while ordinary comparison text remains intact',()=>{
 const prose='The crossing opens when 1 < 2. Visit Greyhaven while 3 > 2.';
 expect(parseLorebookPage(published(prose),id).text).toBe(prose);
 expect(parseLorebookPage(published('Queen Arden<hr>General Vale<HR class="separator"/>Greyhaven'),id).text).toBe('Queen Arden\n\nGeneral Vale\n\nGreyhaven');
 expect(parseLorebookPage(published('<p>Queen Arden</p><p>General Vale</p>'),id).text).toBe('Queen Arden\n\nGeneral Vale');
 expect(parseLorebookPage(published('<pre>Queen Arden</pre><p>General Vale</p>'),id).text).toBe('Queen Arden\n\nGeneral Vale');
 expect(parseLorebookPage(published('Arden<custom-widget>Greyhaven</custom-widget>Vale'),id).text).toBe('Arden Greyhaven Vale');
});

test('page bytes and returned description characters have independent disclosed caps',()=>{
 expect(parseLorebookPage('é'.repeat(2*1024*1024+1),id)).toMatchObject({status:'too-large',text:''});
 const result=parseLorebookPage(published('Long descriptions contain names. '.repeat(2000)),id);
 expect(result.status).toBe('available');expect(result.truncated).toBe(true);expect(result.text.length).toBeLessThanOrEqual(48000);expect(result.sourceCharacters).toBeGreaterThan(48000);
});

test('long descriptions retain beginning, middle and ending clues with explicit gaps and intact source words',()=>{
 const padding='Travelers examine maps of the nearby districts. '.repeat(1100).trimEnd();
 const content=`Early Harbor\n\n${padding}\n\nMiddle Spire\n\n${padding}\n\nFinal Haven`;
 const result=parseLorebookPage(published(content),id);
 expect(result).toMatchObject({status:'available',truncated:true,sourceCharacters:content.length});
 expect(result.text.length).toBeLessThanOrEqual(48000);
 for(const name of ['Early Harbor','Middle Spire','Final Haven'])expect(result.text).toContain(name);
 for(const paragraph of result.text.split(/\n\s*\n/))expect(content).toContain(paragraph);
 expect(result.text).not.toMatch(/\uD800|\uDFFF/);
 const singleWord=parseLorebookPage(published('x'.repeat(60000)),id);
 expect(singleWord).toMatchObject({status:'empty',text:'',sourceCharacters:60000,truncated:true});
});

test('adapter requests the exact book URL with bounded options and never exposes errors or HTTP bodies',async()=>{
 const page={evaluate:async(_fn:any,args:any)=>{expect(args.u).toBe(`https://janitorai.com/scripts/${id}`);expect(args.bounds).toEqual({timeoutMs:4000,maxBytes:4*1024*1024});expect(args.i.headers.accept).toBe('text/html');return {status:200,body:published('Public prose')};}};
 expect(await fetchLorebookPage(page,id)).toMatchObject({status:'available',httpStatus:200,text:'Public prose'});
 for(const status of [301,401,403,404,429,500]){
  const result=await fetchLorebookPage({evaluate:async()=>({status,body:'PRIVATE_ERROR_BODY'})},id);
  expect(result).toMatchObject({status:'unavailable',httpStatus:status,text:''});expect(JSON.stringify(result)).not.toContain('PRIVATE_ERROR_BODY');
 }
 expect(await fetchLorebookPage({evaluate:async()=>{throw Error('PRIVATE_TOKEN_ERROR');}},id)).toMatchObject({status:'unavailable',text:''});
 expect(JSON.stringify(await fetchLorebookPage({evaluate:async()=>{throw Error('PRIVATE_TOKEN_ERROR');}},id))).not.toContain('PRIVATE_TOKEN_ERROR');
 expect(await fetchLorebookPage({evaluate:async()=>({status:200,body:'x'.repeat(21)})},id,{maxBytes:20})).toMatchObject({status:'too-large',text:''});
 let calls=0;
 expect(await fetchLorebookPage({evaluate:async()=>{calls++;}},'../bad')).toMatchObject({status:'invalid'});
 expect(await fetchLorebookPage({evaluate:async()=>{calls++;}},id,{timeoutMs:0})).toMatchObject({status:'invalid'});expect(calls).toBe(0);
});

async function withFetch(mock:any,run:(page:any)=>Promise<void>){
 const previous={fetch:globalThis.fetch,document:(globalThis as any).document,localStorage:(globalThis as any).localStorage};
 globalThis.fetch=mock;(globalThis as any).document={cookie:''};(globalThis as any).localStorage={length:0};
 try{await run({evaluate:(fn:any,args:any)=>fn(args)});}finally{globalThis.fetch=previous.fetch;(globalThis as any).document=previous.document;(globalThis as any).localStorage=previous.localStorage;}
}

test('bounded authenticated fetch streams bytes and preserves default credentials and redirect protection',async()=>{
 const bytes=new TextEncoder().encode(published('Unicode café'));
 await withFetch(async(_url:any,options:any)=>{
  expect(options.credentials).toBe('include');expect(options.redirect).toBe('error');expect(options.signal).toBeInstanceOf(AbortSignal);
  return new Response(new ReadableStream({start(c){c.enqueue(bytes.slice(0,bytes.length-2));c.enqueue(bytes.slice(bytes.length-2));c.close();}}),{status:200});
 },async page=>{expect((await fetchLorebookPage(page,id)).text).toBe('Unicode café');});
});

test('timeout aborts the actual request before headers and while reading the response body',async()=>{
 for(const stage of ['headers','body']){
  let aborted=false;
  await withFetch(async(_url:any,options:any)=>{
   if(stage==='headers')return new Promise((_resolve,reject)=>options.signal.addEventListener('abort',()=>{aborted=true;reject(Error('aborted'));},{once:true}));
   return new Response(new ReadableStream({start(c){options.signal.addEventListener('abort',()=>{aborted=true;c.error(Error('body aborted'));},{once:true});}}));
  },async page=>{expect(await fetchLorebookPage(page,id,{timeoutMs:5})).toMatchObject({status:'timeout',text:''});expect(aborted).toBe(true);});
 }
});

test('declared and streamed oversize bodies are aborted without reading an unbounded text body',async()=>{
 for(const declared of [true,false]){
  let aborted=false;
  await withFetch(async(_url:any,options:any)=>{
   options.signal.addEventListener('abort',()=>{aborted=true;},{once:true});
   return new Response(new ReadableStream({start(c){c.enqueue(new Uint8Array(21));c.close();}}),{headers:declared?{'content-length':'21'}:{}});
  },async page=>{expect(await fetchLorebookPage(page,id,{maxBytes:20})).toMatchObject({status:'too-large',text:''});expect(aborted).toBe(true);});
 }
});

test('oversized HTTP error bodies still report the HTTP status without exposing their text',async()=>{
 await withFetch(async()=>new Response('PRIVATE_RATE_LIMIT_BODY',{status:429,headers:{'content-length':'23'}}),async page=>{
  const result=await fetchLorebookPage(page,id,{maxBytes:10});
  expect(result).toMatchObject({status:'too-large',httpStatus:429,text:''});expect(JSON.stringify(result)).not.toContain('PRIVATE_RATE_LIMIT_BODY');
 });
});

test('bounded request options do not weaken origin checks or enable redirect overrides',async()=>{
 let evaluated=false;
 for(const url of ['https://evil.invalid','http://janitorai.com','https://janitorai.com:444','https://a:b@janitorai.com']){
  await expect(trigger.authedFetch({evaluate:async()=>{evaluated=true;}},url,{}, {maxBytes:20,timeoutMs:5})).rejects.toThrow('must stay on JanitorAI');
 }
 expect(evaluated).toBe(false);
});
