import {test,expect} from 'bun:test';
import {createSaucepanSource,saucepanRequest,saucepanText} from '../shared/saucepan';
import {createDatacatSource,datacatRequest} from '../shared/datacat';
import {characterInput} from '../shared/model';
import {SourceAccess,allowedSourcePath,allowVerificationRequest} from '../shared/source-access';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const id='11111111-1111-1111-1111-111111111111';
function fragments(value:string){const mask=7,rotate=(n:number,b:number)=>(n<<b|n>>>(32-b))>>>0;return {mask,fragments:[...value].map((text,index)=>{let proof=(2166136261^rotate(mask,7)^rotate(index,13))>>>0;for(const byte of new TextEncoder().encode(text))proof=Math.imul(proof^byte,16777619)>>>0;return {key:index^mask,proof,text};}).reverse().concat([{key:999,proof:0,text:'decoy'}])};}
test('Saucepan uses its own search/detail/definition calls and preserves every greeting and prompt field',async()=>{
  const calls:any[]=[];let locked=false,missingGreeting=false;
  const reader=createSaucepanSource({avatar:async url=>{expect(url).toBe('https://saucepan.ai/cdn/'+id+'/highres');return 'data:image/png;base64,Zml4dHVyZQ==';},json:async(path,method,body)=>{
    calls.push({path,method,body});
    if(path==='/api/v1/search')return {total_count:50,companions:[{id,name:'Fixture',author_handle:'Creator',short_description:'Short',image:null}]};
    if(path.startsWith('/api/v2/companions/'))return {companion:{id,name:'Fixture',display_name:'The site title',image:{id},open_definition:!locked,tags:['Test'],author_handle:'Creator',scenario_count:2,starting_scenarios_fragments:missingGreeting?[]:[{title:'First',message:fragments('Primary 🐱')},{title:'Second',message:fragments('Alternate')}],full_description_fragments:fragments('Creator notes'),lorebook_count:0}};
    if(path.startsWith('/api/v1/companion/definition?'))return {sections:[['Companion Core','Exact definition'],['Example Dialogue','Example'],['Advanced Prompt','System'],['Response Formatting Instructions','After']].map(([title,content])=>({title,content:fragments(content)}))};
    throw Error('Unexpected request '+path);
  }});
  expect((await reader.browse({feed:'popular',search:'test'})).cards).toHaveLength(1);expect(calls[0]).toMatchObject({method:'POST',body:{order_by:'popularity',open_definition_only:true,text_search:'test'}});
  const info=await reader.info(id);expect(info.descriptionHtml).toContain('Creator notes');expect(calls.some(c=>c.path.includes('/definition?'))).toBe(false);
  const card=await reader.extract(id),input=characterInput(card,[]);expect(card.source).toBe('saucepan');expect(card.siteTitle).toBe('The site title');expect(input.name).toBe('Fixture');expect(input).toMatchObject({description:'Exact definition',first_mes:'Primary 🐱',alternate_greetings:['Alternate'],creator:'Creator',system_prompt:'System',post_history_instructions:'After',mes_example:'Example'});
  expect(card.character.avatarBase64).toBe('data:image/png;base64,Zml4dHVyZQ==');expect(calls.some(c=>/chat|generate|janitor|retrieval/.test(c.path))).toBe(false);
  locked=true;const before=calls.length;await expect(reader.extract(id)).rejects.toThrow('locked');expect(calls.slice(before).some(c=>c.path.includes('/definition?'))).toBe(false);
  locked=false;missingGreeting=true;await expect(reader.extract(id)).rejects.toThrow('every greeting');
});
test('Saucepan validates fragment payloads and source feeds map to their real ordering',()=>{
  expect(saucepanText(fragments('one\ntwo 🐱'))).toBe('one\ntwo 🐱');expect(()=>saucepanText({mask:1,fragments:null})).toThrow('unreadable');
  expect(saucepanRequest({feed:'newest'}).body.order_by).toBe('created');expect(()=>saucepanRequest({page:0})).toThrow();expect(()=>datacatRequest({search:'x'.repeat(151)})).toThrow();
  expect(new URL(datacatRequest({feed:'popular'}).url).searchParams.get('sort')).toBe('chat_count');expect(new URL(datacatRequest({feed:'trending'}).url).searchParams.get('sort')).toBe('score');
});

test('Saucepan decoy-only fields are empty text, while malformed and unsupported envelopes are rejected',()=>{
  // Saucepan pads even empty fields with fragments that fail the proof check.
  const empty={version:1,...fragments('')};
  expect(empty.fragments.length).toBeGreaterThan(0);expect(saucepanText(empty)).toBe('');
  expect(saucepanText({version:1,mask:7,fragments:[]})).toBe('');
  expect(saucepanText({version:1,...fragments('A real greeting 🐱')})).toBe('A real greeting 🐱');
  expect(()=>saucepanText({...empty,mask:'7'})).toThrow('unreadable');
  expect(()=>saucepanText({...empty,fragments:[{key:7,proof:null,text:'malformed'}]})).toThrow('unreadable');
  expect(()=>saucepanText({...empty,version:2})).toThrow('unsupported text format');
});

test('Saucepan Info opens with empty fields and extraction retains every greeting position',async()=>{
  const empty={version:1,...fragments('')},calls:string[]=[];let core:any=fragments('Required definition');
  const source=createSaucepanSource({avatar:async()=>null,json:async path=>{
    calls.push(path);
    if(path.startsWith('/api/v2/companions/'))return {companion:{id,name:'Empty-field fixture',open_definition:true,scenario_count:3,full_description_fragments:empty,starting_scenarios_fragments:[{message:fragments('First')},{message:empty},{message:fragments('Third')}]}};
    if(path.startsWith('/api/v1/companion/definition?'))return {sections:[{title:'Companion Core',content:core},{title:'Advanced Prompt',content:empty}]};
    throw Error('Unexpected request');
  }});
  const info=await source.info(id);expect(info.name).toBe('Empty-field fixture');expect(info.descriptionHtml).toBe('');expect(info.greetingItems.filter(g=>g.html).map(g=>g.html)).toHaveLength(2);expect(info.greetingItems.filter(g=>g.html).map(g=>g.html)[0]).toContain('First');expect(info.greetingItems.filter(g=>g.html).map(g=>g.html)[1]).toContain('Third');expect(calls).toHaveLength(1);
  const card=await source.extract(id);expect(card.character.firstMessage).toBe('First');expect(card.character.alternateGreetings).toEqual(['','Third']);expect(card.character.systemPrompt).toBe('');
  core=empty;await expect(source.extract(id)).rejects.toThrow('complete character definition');
});

test('Saucepan Info does not decode locked greetings and extraction still refuses incomplete access',async()=>{
  const source=createSaucepanSource({avatar:async()=>null,json:async path=>path.startsWith('/api/v2/companions/')?{companion:{id,name:'Locked greeting fixture',open_definition:true,scenario_count:2,full_description_fragments:fragments('Description'),starting_scenarios_fragments:[{message:fragments('Public greeting')},{is_locked:true,message:{private:true}}]}}:{sections:[{title:'Companion Core',content:fragments('Core')}]}});
  const info=await source.info(id);expect(info.greetingItems.filter(g=>g.html).map(g=>g.html)).toHaveLength(1);expect(info.greetingItems.filter(g=>g.html).map(g=>g.html)[0]).toContain('Public greeting');
  await expect(source.extract(id)).rejects.toThrow('every greeting');
});

test('Saucepan Info preserves named scenarios, empty slots, fandom tags and locked placeholders',async()=>{
 const calls:string[]=[];
 const source=createSaucepanSource({avatar:async()=>null,json:async path=>{calls.push(path);return {companion:{name:'Fixture',display_name:'Page title',short_description:'Teaser',open_definition:true,tags:['fantasy'],fandom_tags:[{name:'Source setting'}],scenario_count:4,favorite_count:17,starting_scenarios_fragments:[{title:'Locked start',is_locked:true,message:{mustNotDecode:true}},{title:'Empty start',message:fragments('')},{title:'The library',message:fragments('Public scenario')}],full_description_fragments:fragments('Full overview')}};}});
 const info=await source.info(id);expect(info.tagline).toBe('Teaser');expect(info.tags).toEqual(['fantasy','Source setting']);expect(info.greetingItems.map(g=>g.title)).toEqual(['Locked start','Empty start','The library']);expect(info.greetingItems[0].locked).toBe(true);expect(info.greetingCount).toBe(4);expect(info.greetingItems.filter(g=>g.html).map(g=>g.html)).toHaveLength(1);expect(calls).toHaveLength(1);
});

test('Datacat public Info combines named built-in and custom tags without exposing captured payloads',async()=>{
 const calls:string[]=[];
 const source=createDatacatSource({avatar:async()=>null,json:async path=>{calls.push(path);return {success:true,character:{name:'Fixture',description:'Public introduction',tags:[{name:'Female',slug:'female'}],custom_tags:['Fantasy'],creator_name:'Creator',first_message:'',alternate_greetings:['Second'],personality:'Unrelated hidden definition',llm_request_payload:{private:'Not for Info'},stats:{chat:12,message:34,favoritesCount:{favoritesCount:5}}}};}});
 const info=await source.info(id);expect(info.tags).toEqual(['Female','Fantasy']);expect(info.stats.map(s=>s.value)).toEqual([12,34,5]);expect(info.greetingItems[0].html).toBe('');expect(info.greetingItems[1].title).toBe('Alternate greeting 1');expect(JSON.stringify(info)).not.toContain('Unrelated hidden definition');expect(JSON.stringify(info)).not.toContain('Not for Info');expect(calls).toHaveLength(1);
});
test('Datacat must use a successful download; verification and creator restrictions cannot fall back to snapshots',async()=>{
  const calls:string[]=[];let blocked=false,verify=false;
  const reader=createDatacatSource({avatar:async url=>{expect(url).toBe('https://media.datacat.run/avatar/hero.webp');return 'data:image/webp;base64,Zml4dHVyZQ==';},json:async(path)=>{
    calls.push(path);
    if(path.endsWith('/download')){if(verify)throw Error('Human verification required');return {data:{name:'Export',description:'Downloaded definition',first_mes:'Primary',alternate_greetings:['Alternate one','Alternate two'],system_prompt:'System',post_history_instructions:'After',creator:'Creator',tags:[],character_book:{name:'Lore',entries:[{keys:['key'],content:'Lore body',enabled:false}]}}};}
    if(path.includes('recent-public'))return {success:true,totalCount:1,characters:[{characterId:id,name:'Listing',creatorName:'Creator'}]};
    return {success:true,character:{character_id:id,name:'Listing',avatarVariantUrls:{card:'https://media.datacat.run/avatar/card.webp',hero:'https://media.datacat.run/avatar/hero.webp'},creator_name:'Creator',downloads_disabled:blocked,description:'Public description',personality:'Snapshot should never substitute for download',first_message:'Visible greeting'}};
  }});
  const info=await reader.info(id);expect(info.descriptionHtml).toContain('Public description');expect(calls.some(p=>p.endsWith('/download'))).toBe(false);
  const card=await reader.extract(id);expect(card.siteTitle).toBe('Listing');expect(characterInput(card,[]).name).toBe('Export');expect(card.character.description).toBe('Downloaded definition');expect(card.character.alternateGreetings).toEqual(['Alternate one','Alternate two']);expect(card.books[0].worldInfo.entries[0].content).toBe('Lore body');expect(characterInput(card,[]).system_prompt).toBe('System');
  expect(card.character.avatarBase64).toBe('data:image/webp;base64,Zml4dHVyZQ==');verify=true;await expect(reader.extract(id)).rejects.toThrow('verification');
  blocked=true;const before=calls.length;await expect(reader.extract(id)).rejects.toThrow('disabled');expect(calls.slice(before).some(p=>p.endsWith('/download'))).toBe(false);
  await expect(reader.extract('https://janitorai.com/characters/'+id)).rejects.toThrow('identifier');
});
test('direct-source sessions are separate and only normal guest identification/search/download endpoints are used',async()=>{
  const secrets=new Map<string,string>(),calls:any[]=[];
  const access=new SourceAccess('unused-fixture',{get:async k=>secrets.get(k)||null,put:async(k,v)=>{secrets.set(k,v);},fetch:async(url,opts)=>{calls.push({url,opts});if(url.endsWith('/identify'))return Response.json({success:true,sessionToken:'guest-fixture'});if(url.endsWith('/download'))return Response.json({error:'CHARACTER_DOWNLOAD_TURNSTILE_REQUIRED'},{status:403});return Response.json({ok:true});}});
  await access.json('datacat','/api/characters/recent-public');await access.json('datacat','/api/characters/'+id);expect(calls.filter(c=>c.url.endsWith('/identify'))).toHaveLength(1);expect(calls[1].opts.headers['X-Session-Token']).toBe('guest-fixture');
  await access.json('saucepan','/api/v1/search','POST',{});expect(calls.at(-1).opts.headers['X-Session-Token']).toBeUndefined();expect(calls.at(-1).opts.headers.Authorization).toBeUndefined();
  await expect(access.json('datacat','/api/characters/'+id+'/download')).rejects.toThrow('human verification');await expect(access.json('saucepan','/api/v1/chat/generate','POST',{})).rejects.toThrow('Unsupported');
  expect(allowedSourcePath('datacat','/api/character/retrieval-v2','POST')).toBe(false);expect(allowedSourcePath('saucepan','https://janitorai.com/hampter/characters/'+id)).toBe(false);
  expect(allowVerificationRequest('saucepan','https://saucepan.ai/api/v1/auth/sign_in_password','POST')).toBe(true);expect(allowVerificationRequest('datacat','https://datacat.run/api/character-downloads/turnstile/verify','POST')).toBe(true);
  for(const url of ['https://saucepan.ai/api/v1/chat/text-stream','https://datacat.run/api/character/retrieval-v2','https://openrouter.ai/api/v1/chat/completions','http://127.0.0.1:1234/v1/chat/completions'])for(const source of ['saucepan','datacat'] as const)expect(allowVerificationRequest(source,url,'POST')).toBe(false);
  await access.close();await expect(access.json('saucepan','/api/v1/search','POST',{})).rejects.toThrow('shutting down');
});

test('source access uses separate human sign-in windows and stores verified sessions without exporting credentials',async()=>{
  const secrets=new Map<string,string>(),launches:string[]=[],navigations:string[]=[],messages:string[]=[];let current='',responseHandler:any=null,closed=0;
  const access=new SourceAccess(mkdtempSync(join(tmpdir(),'source-login-')),{get:async k=>secrets.get(k)||null,put:async(k,v)=>{secrets.set(k,v);},fetch:async url=>url.endsWith('/identify')?Response.json({success:true,sessionToken:'guest'}):Response.json({id:'logged-in'}),launch:async(directory,options)=>{
    expect(options.headless).toBe(false);expect(options.serviceWorkers).toBe('block');launches.push(directory);current=directory.endsWith('saucepan-camoufox')?'saucepan':'datacat';
    const page={goto:async(url:string)=>{navigations.push(url);if(current==='datacat')await responseHandler({url:()=> 'https://datacat.run/api/character-downloads/turnstile/verify',ok:()=>true,json:async()=>({success:true,verified:true})});},evaluate:async()=>current==='saucepan'?'sauce-token':{token:'verified-guest',device:'device'}};
    return {route:async()=>{},routeWebSocket:async()=>{},addInitScript:async(_fn:any,auth:any)=>{expect(auth.token).toBe('guest');},pages:()=>[page],on:(_event:string,fn:any)=>{responseHandler=fn;},cookies:async()=>[{name:'verified',value:'cookie'}],close:async()=>{closed++;}};
  }});
  expect(await access.connect('saucepan',null,m=>messages.push(m))).toEqual({signedIn:true});
  expect(await access.connect('datacat',id,m=>messages.push(m))).toEqual({signedIn:true});
  expect(launches[0]).not.toBe(launches[1]);expect(navigations).toEqual(['https://saucepan.ai/sign-in','https://datacat.run/characters/recent/'+id]);expect(closed).toBe(2);
  expect(JSON.parse(secrets.get('card_pulls_saucepan_session')!).token).toBe('sauce-token');expect(JSON.parse(secrets.get('card_pulls_datacat_session')!).token).toBe('verified-guest');expect(messages.join(' ')).not.toContain('sauce-token');
});

test('Saucepan reports an omitted first greeting when an alternate is present',async()=>{
 const source=createSaucepanSource({avatar:async()=>null,json:async path=>path.includes('/definition')?{sections:[{title:'Companion Core',content:'Core'}]}:{companion:{name:'Two greetings',open_definition:true,scenario_count:2,starting_scenarios_fragments:[{title:'Missing'},{message:'Hello'}]}}});
 await expect(source.extract(id)).rejects.toThrow('omitted the text');
});
