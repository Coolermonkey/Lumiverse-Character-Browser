import {test,expect} from 'bun:test';
import {NativeExtractor,allowCaptureRequest,janitorUrl,recoveryNames,mergeRecoveredLore,lorebookCheck,lorebookCheckNotices,triggerWords,contextBlock,contextLore} from '../shared/engine';
import {NativeExtractor as HelperExtractor} from '../../helper/src/services/card-pulls/engine';
import characterData from '../shared/vendor/character-data.js';
import waiterModule from '../shared/vendor/captureWaiter.js';
import separator from '../shared/vendor/separate.js';
import publicLore from '../shared/vendor/publiclore.js';
import {context as downloadContext} from '../shared/download-context';
import {mkdtempSync,readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const url='https://janitorai.com/characters/11111111-1111-1111-1111-111111111111';
function fixture(options:any={}){
  const calls:string[]=[],sent:string[]=[],sentPages:any[]=[],sentChatUrls:string[]=[];let capture:(r:any)=>void=()=>{};
  const pages:any[]=[],closedPages=new WeakSet<object>(),recovery=new WeakMap<object,string>();let contextClosed=false,chatCount=0;let chatNavigations=0,initialNavigations=0,personaDeletes=0,restores=0,created=0;
  const ownedChatId=(count:number)=>count===1?'owned-chat':count===2?'owned-chat-follow-up':`owned-chat-pass-${count}`;
  const makePage=(rendered=false)=>{
    let location='about:blank';
    const page={url:()=>location,goto:async(target:string)=>{
      if(options.closeLastClosesContext&&(contextClosed||closedPages.has(page)))throw Error('Target page, context or browser has been closed');calls.push('navigate:'+target);location=target;
      if(target.includes('/chats/')){chatNavigations++;if(options.chatNavigationError&&(options.repeatNavigationError||chatNavigations===1))throw Error(options.chatNavigationError);}
      else if(++initialNavigations===1&&options.initialNavigationError)throw Error(options.initialNavigationError);
    },reload:async()=>{throw Error('Redundant reload must not run');},close:async()=>{calls.push('closePage');closedPages.add(page);if(options.closeLastClosesContext&&pages.every(p=>closedPages.has(p)))contextClosed=true;options.onPageClose?.();},waitForTimeout:async()=>{},
      evaluate:async()=>rendered?{title:'Chat',body:'rendered',editors:1}:{title:'',body:'',editors:0}};
    pages.push(page);return page;
  };
  const page=makePage();
  const ctx={pages:()=>[page],newPage:async()=>{calls.push('newPage');if(contextClosed)throw Error('Target page, context or browser has been closed');if(options.newPageError)throw Error(options.newPageError);created+=1;return makePage(options.chatRetryRenders&&created>=1);},route:async()=>{calls.push('guard');}};
  const publicCard={name:'Source name',avatar:options.metadataAvatar,personality:'Exact description',scenario:'Scenario',showdefinition:true,first_messages:['First greeting','Second greeting','Third greeting'],custom_tags:['tag']};
  // Attached lorebook references as JanitorAI lists them, one per fixture book.
  const attached=(book:any)=>({type:book.attachmentType||'lorebook',id:book.id,title:book.title||'',is_public:book.downloadState!=='private',is_code_public:book.downloadState!=='private'});
  // JanitorAI folds the lorebook entries a turn activated into a <context>
  // block at the top of the latest user message.
  const folded=(payload:any,turn:number,text:string)=>{
    const inner=options.context?.[turn];
    return typeof inner==='string'&&Array.isArray(payload?.messages)?{...payload,messages:[...payload.messages,{role:'user',content:`<context>\n${inner}\n</context>\n\n{{{user}}}: ${turn?'.\n\n':''}${text}`}]}:payload;
  };
  const modules:any={
    ...(options.pageDescription?{lorebookPage:{fetchLorebookPage:async(_page:any,id:string)=>{calls.push('description:'+id);return {bookId:id,sourceUrl:`https://janitorai.com/scripts/${id}`,source:'lorebook-page',status:'available',text:options.pageDescription};}}}:{}),
    ...(options.ranker?{rankCardKeywords:async(text:string,max:number)=>{calls.push('rank');return options.ranker(text,max);}}:{}),
    capture:{BrowserManager:class {constructor(opts:any){capture=opts.onCapture;expect(opts.skipInitialNavigation).toBe(true);expect(opts.allowRequest('https://provider.invalid/v1/chat/completions','POST')).toBe(false);} async withBrowser(fn:any){try{return await fn(ctx);}finally{calls.push('closed');}}setPersonaOverride(persona:any,chat:any){calls.push('personaOverride');if(persona){expect(chat.id).toBe(ownedChatId(chatCount));expect(calls).toContain('verifyPersona');}}},requireLogin:async()=>{},getAvatarUrl:async()=>options.avatar||'',downloadAvatar:async()=>{calls.push('avatarDownload');return '';},openLogin:async()=>({loggedIn:true})},
    trigger:{fetchCharacter:async()=>{if(options.metadataError)throw Error('Metadata failed');return {...publicCard,scripts:(options.books||[]).map(attached),...(options.tags?{tags:options.tags}:{}),...(options.notes?{description:options.notes}:{}),showdefinition:!options.private};},createChat:async(_page:any,_id:string,personaId:string)=>{expect(personaId).toBe('owned-persona');calls.push('createChat');if(options.createChatErrorAt===chatCount++)throw Error('Chat creation failed');return ownedChatId(chatCount);},getCaptureChat:async(_page:any,id:string)=>{calls.push('verifyPersona');if(options.personaMismatch)throw Error('Temporary persona not selected');return {id,greeting:{id:'first',text:'Hello {{user}}'}};},deleteChat:async(p:any,id:string)=>{expect(['owned-chat','owned-chat-follow-up','owned-chat-pass-3']).toContain(id);expect(p.url()).toBe(url);calls.push('deleteChat');return options.cleanupFalse?false:true;},sendMessage:async(_page:any,text:string)=>{calls.push('send');sent.push(text);sentPages.push(_page);sentChatUrls.push(_page.url());if(options.beforeSend)await options.beforeSend(sent.length-1);if(options.sendError||options.sendErrorAt===sent.length-1)throw Error('Send failed');if(options.skipCaptureAt===sent.length-1)return;capture(options.captureError?{error:'Persona protection failed'}:{payload:folded(options.payloads?.[sent.length-1]??options.payload??{messages:[{role: 'system',content: '<Source Persona>Exact description</Source Persona><UserPersona>Temporary persona</UserPersona><Scenario>Scenario</Scenario>Recovered lore'}]},sent.length-1,text)});}},
    profiles:{setRecoveryPath:(p:any,path:string)=>recovery.set(p,path),enterExtractionMode:async()=>{calls.push('enter');return {dummyServerId:'dummy'};},getApiSettings:async()=>({settings:{selected_proxy_config_id:options.badConfig?'original':'dummy',source:'proxy',generation_settings:{context_length:0}}}),restoreProfile:async(p:any)=>{expect(recovery.get(p)).toEndWith('profile-recovery.json');calls.push('restore');restores++;if(options.restoreError&&(options.repeatCleanupError||restores===1))throw Error(options.restoreError);}},
    personas:{createPersona:async()=>{calls.push('createPersona');return {id:'owned-persona',name:options.wrongPersonaName?'Nick':'{{user}}'};},deletePersona:async(p:any,id:string)=>{expect(id).toBe('owned-persona');expect(p.url()).toBe(url);calls.push('deletePersona');personaDeletes++;if(options.personaError&&(options.repeatCleanupError||personaDeletes===1))throw Error(options.personaError);return true;}},
    publicLore:{fetchPublicLorebook:async(_page:any,id:string,ref:any)=>(options.books||[]).find((book:any)=>book.id===id)??{id,title:ref?.title||'',accessible:false,downloadState:'error',status:404,error:'Not found'},publicEntryContents:publicLore.publicEntryContents},
    // Most tests use a fixed system-message lore text; realLore reads it from the payload.
    data:{...characterData,assembleResult:(full:any,_card:any,_ctx:any,_meta:any,avatar:string,publicContents:string[]=[])=>({character:characterData.buildPublicCharacter({...publicCard,name:options.chatName||publicCard.name},avatar),lorebookText:options.realLore?separator.separate(full.payload,'',publicContents).lorebookText:'Recovered lore'})},
    separator:{extractCard:()=> 'Private definition',extractScenario:separator.extractScenario,extractExample:separator.extractExample,extractFirstMessage:separator.extractFirstMessage,separate:separator.separate,separateLore:separator.separateLore,getSystemContent:separator.getSystemContent},waiterModule:options.waiterModule||waiterModule,
  };
  if(options.scriptRequest)modules.trigger.authedFetch=async(_page:any,...args:any[])=>{calls.push('scriptRequest');return options.scriptRequest(...args);};
  const directory=mkdtempSync(join(tmpdir(),'lumiverse-card-pulls-test-'));
  if(options.loreCheck)writeFileSync(join(directory,'lorebook-check.on'),'');
  return {engine:new (options.Engine||NativeExtractor)(directory,modules,60000,undefined,options.readAvatar,false,options.engineVersion||'fixture-engine-v1',options.createAssist),directory,calls,sent,sentPages,sentChatUrls};
}
test('server-downloaded portrait survives public and hidden extraction without browser image fetch',async()=>{
  const image='data:image/webp;base64,UklGRg==';
  for(const privateCard of [false,true]){
    const urls:string[]=[];
    const f=fixture({private:privateCard,metadataAvatar:'correct.webp',avatar:'https://ella.janitorai.com/bot-avatars/wrong.webp',readAvatar:async(url:string)=>{urls.push(url);return image;}});
    const result=await f.engine.extract(url,()=>{},true);
    expect(urls).toEqual(['https://ella.janitorai.com/bot-avatars/correct.webp?width=1200']);
    expect(result.character.avatarBase64).toBe(image);
    expect(f.calls).not.toContain('avatarDownload');
    expect(result.notices.join(' ')).not.toContain('without an avatar');
  }
});
test('server image failure keeps text and exposes the download error',async()=>{
  const f=fixture({metadataAvatar:'correct.webp',readAvatar:async()=>{throw Error('Avatar download returned HTTP 503.');}});
  const result=await f.engine.extract(url,()=>{},true);
  expect(result.ready).toBe(true);expect(result.character.firstMessage).toBe('First greeting');
  expect(result.notices.join(' ')).toContain('HTTP 503');
});
test('native extractor accepts only real Janitor character URLs',()=>{expect(janitorUrl(url+'_name?tracking=yes').url).toBe(url);for(const value of ['http://127.0.0.1/a',url.replace('janitorai.com','janitorai.com.evil.test'),url.replace('https:','http:'),'https://user:pass@janitorai.com/characters/11111111-1111-1111-1111-111111111111'])expect(()=>janitorUrl(value)).toThrow();});
test('capture guard blocks provider, localhost and inference writes while allowing Janitor prompt assembly and chat lifecycle',()=>{
  for(const value of ['https://openrouter.ai/api/v1/chat/completions','http://127.0.0.1:1234/v1/chat/completions','https://api.anthropic.com/v1/messages','https://janitorai.com/hampter/generate','https://janitorai.com/hampter/chat/completions','https://evil.test/generateAlpha'])expect(allowCaptureRequest(value,'POST')).toBe(false);
  expect(allowCaptureRequest('https://janitorai.com/generateAlpha','POST')).toBe(true);expect(allowCaptureRequest('https://janitorai.com/hampter/chats','POST')).toBe(true);expect(allowCaptureRequest('https://janitorai.com/hampter/chats/owned-chat','DELETE')).toBe(true);
});
test('Janitor frontend CDN assets load read-only; other CDN hosts stay blocked',()=>{
  // JanitorAI's app bundle and media live on named BunnyCDN hosts — without
  // them the SPA cannot boot and the chat page stays an empty shell.
  expect(allowCaptureRequest('https://frontend-production-assets.b-cdn.net/index-CnR0XE2a.js','GET')).toBe(true);
  expect(allowCaptureRequest('https://janitorsunite.b-cdn.net/hotlink-ok/favicon-32x32.png','GET')).toBe(true);
  expect(allowCaptureRequest('https://fonts.googleapis.com/css2?family=Noto+Sans+SC','GET')).toBe(true);
  for(const value of ['https://frontend-production-assets.b-cdn.net/upload','https://evil.b-cdn.net/index.js','https://b-cdn.net/x','https://fonts.googleapis.com/submit'])expect(allowCaptureRequest(value,'POST')).toBe(false);
  expect(allowCaptureRequest('https://evil.b-cdn.net/index.js','GET')).toBe(false);
});
test('public extraction is one step and retains primary and every alternate without changing source settings',async()=>{const f=fixture();const result=await f.engine.extract(url,()=>{},true);expect(result.character.firstMessage).toBe('First greeting');expect(result.character.alternateGreetings).toEqual(['Second greeting','Third greeting']);expect(result.ready).toBe(true);expect(f.calls).not.toContain('enter');expect(f.calls).toContain('closed');expect(f.calls.filter(c=>c.startsWith('navigate:'))).toEqual(['navigate:'+url]);});
test('metadata failure never produces a partial card',async()=>{const f=fixture({metadataError:true});await expect(f.engine.extract(url,()=>{},true)).rejects.toThrow('Metadata failed');expect(f.calls).not.toContain('createChat');expect(f.calls).toContain('closed');});
test('untrusted avatar URLs cannot make extraction fetch another host or a local service',async()=>{
  for(const avatar of ['https://127.0.0.1/avatar','https://evil.invalid/ella.janitorai.com/bot-avatars/a','https://ella.janitorai.com:7860/a','https://user:pass@ella.janitorai.com/a']){
    const f=fixture({avatar}),result=await f.engine.extract(url,()=>{},true);
    expect(f.calls).not.toContain('avatarDownload');expect(result.notices.join(' ')).toContain('avatar could not be retrieved');
  }
  const f=fixture({avatar:'https://ella.janitorai.com/bot-avatars/a'});await f.engine.extract(url,()=>{},true);expect(f.calls).toContain('avatarDownload');
});
test('initial card navigation recovers once before any account mutations',async()=>{
 const f=fixture({initialNavigationError:'goto: NS_BINDING_ABORTED'});expect((await f.engine.extract(url,()=>{},true)).ready).toBe(true);
 expect(f.calls.filter(c=>c==='newPage')).toHaveLength(1);expect(f.calls).not.toContain('createPersona');
});

test('creator-hidden definitions are captured in a temporary chat and reconstructed',async()=>{
 const f=fixture({private:true});const result=await f.engine.extract(url,()=>{},true);
 expect(result.captured).toBe(true);expect(result.ready).toBe(true);
 expect(result.character.name).toBe('Source name');expect(result.character.firstMessage).toBe('First greeting');
 expect(result.books).toHaveLength(0); // No missing attached book to recover.
 expect(result.notices.join(' ')).not.toContain('Recovered lore');
 for(const action of ['enter','createPersona','createChat','verifyPersona','personaOverride','send','deleteChat','deletePersona','restore','closed'])expect(f.calls).toContain(action);
});

test('hidden-definition activation carries every keyword source on the card',async()=>{
 const f=fixture({private:true});await f.engine.extract(url,()=>{},true);
 expect(f.sent).toHaveLength(2);expect(f.sent[0]).toBe('.');
 expect(f.sent[1]).toBe('Source name\n\nPrivate definition\n\nScenario\n\nFirst greeting\n\nSecond greeting\n\nThird greeting');
});

test('hidden-definition activation includes the opening greeting recovered from the first capture',async()=>{
 const payload={messages:[{role:'system',content:'<Source Persona>Exact description</Source Persona><Scenario>Scenario</Scenario>'},{role:'assistant',content:'Captured greeting'}]};
 const f=fixture({private:true,payload});await f.engine.extract(url,()=>{},true);
 expect(f.sent[1]).toContain('\n\nCaptured greeting\n\n');
});

test('public lore recovery sends the card, scenario and every greeting in one message',async()=>{
 const f=fixture({books:[{id:'closed',title:'Closed',accessible:false,downloadState:'private'}]});await f.engine.extract(url,()=>{},true);
 expect(f.sent).toHaveLength(1);expect(f.sent[0]).toStartWith('Source name\n\nExact description\n\nScenario\n\nFirst greeting\n\nSecond greeting\n\nThird greeting');expect(f.sent[0]).toContain('Closed');
});

test('a saved card keeps the tag set Info shows',async()=>{
 for(const options of [{},{private:true},{books:[{id:'closed',accessible:false,downloadState:'private'}]}]){
  const f=fixture({...options,tags:[{name:'Female'}]});const result=await f.engine.extract(url,()=>{},true);
  expect(result.character.tags).toEqual(['Female','tag']);
 }
});
test('capture failures still remove the temporary chat, persona and settings',async()=>{
 const f=fixture({private:true,sendError:true});await expect(f.engine.extract(url,()=>{},true)).rejects.toThrow('Send failed');
 for(const action of ['deleteChat','deletePersona','restore'])expect(f.calls).toContain(action);
 expect(f.calls).not.toContain('avatarDownload');
});
test('a blank chat document is re-requested once in a fresh tab and the capture continues there',async()=>{
 const f=fixture({private:true,chatRetryRenders:true});const result=await f.engine.extract(url,()=>{},true);
 expect(result.captured).toBe(true);
 expect(f.calls.filter(c=>c==='newPage')).toHaveLength(1);
 expect(f.calls).toContain('deleteChat');expect(f.calls).toContain('deletePersona');expect(f.calls).toContain('restore');
});
test('a blank chat document that stays blank keeps the original page and still cleans up',async()=>{
 const f=fixture({private:true});const result=await f.engine.extract(url,()=>{},true);
 expect(result.captured).toBe(true);
 expect(f.calls.filter(c=>c==='newPage')).toHaveLength(1);
 for(const action of ['deleteChat','deletePersona','restore'])expect(f.calls).toContain(action);
});
test('a public card with a restricted book recovers partial lore and keeps its public fields',async()=>{
 const f=fixture({books:[{id:'closed',title:'Closed',accessible:false,downloadState:'private'}]});
 const result=await f.engine.extract(url,()=>{},true);expect(result.books).toHaveLength(1);
 expect(result.character).toMatchObject({description:'Exact description',scenario:'Scenario',definitionSource:'janitor',firstMessage:'First greeting',alternateGreetings:['Second greeting','Third greeting']});
 expect(result.books[0]).toMatchObject({kind:'raw',worldInfo:{entries:{0:{content:'Recovered lore',key:[],disable:true}}}});
 expect(result.books[0].name).toBe('Source name — Unsorted lore');expect(result.notices.join(' ')).toContain('completeness is unknown');
 expect(result.captured).toBe(true);expect(f.calls.filter(c=>c==='send')).toHaveLength(1);
 for(const action of ['enter','createPersona','createChat','deleteChat','deletePersona','restore','closed'])expect(f.calls).toContain(action);
});

test('attached 403 and 404 books use prompt recovery instead of being labeled removed',async()=>{
 for(const status of [403,404]){
  const f=fixture({books:[{id:'attached',title:'Attached',accessible:false,downloadState:'error',status,error:'Old missing-book message'}]});
  const result=await f.engine.extract(url,()=>{},true);
  expect(result.books[0].worldInfo.entries[0].content).toBe('Recovered lore');
  expect(result.notices.join(' ')).toContain('HTTP '+status);expect(result.notices.join(' ')).not.toContain('Old missing');
 }
});

test('mixed books preserve structured downloads and exclude their text from partial recovery',async()=>{
 const content='Verbatim downloaded public lore entry.';
 const worldInfo={entries:{0:{content,key:['gate'],insertion_order:24}}};
 const f=fixture({books:[{id:'public',title:'Public',accessible:true,downloadState:'public',worldInfo},{id:'closed',title:'Closed lore',accessible:false,downloadState:'private'},{id:'script',title:'Scripted',isJs:true,accessible:false,downloadState:'public',scriptSource:'throw new Error("must not execute")'}],payload:{messages:[{role:'system',content:`<Source Persona>Exact description</Source Persona>\n${content}\nActivated unavailable lore.`}]}});
 const result=await f.engine.extract(url,()=>{},true);
 expect(result.books).toHaveLength(2);expect(result.books[0].worldInfo).toEqual(worldInfo);
 expect(result.books[1].worldInfo.entries[0].content).toBe('Activated unavailable lore.');
 expect(result.character.definitionSource).toBe('janitor');
 expect(result.scripts).toEqual([{id:'script',title:'Scripted'}]);
 expect(result.loreRetrieval.books.map((book:any)=>book.id)).toEqual(['public','closed']);
});

test('script attachments alone do not request lore recovery or a temporary chat',async()=>{
 const f=fixture({books:[{id:'script',title:'Scene logic',attachmentType:'advanced'}]});
 const result=await f.engine.extract(url,()=>{},true);
 expect(result.books).toEqual([]);expect(result.loreRetrieval.books).toEqual([]);
 expect(result.scripts).toEqual([{id:'script',title:'Scene logic'}]);
 expect(f.calls).not.toContain('enter');expect(result.captured).toBe(false);
});

test('standard extraction stores attached source separately without executing it or changing lore counts',async()=>{
 const scriptId='22222222-2222-4222-8222-222222222222';
 const source='\uFEFF// preserve {user} and CRLF\r\nthrow new Error("never execute");\r\n';
 const f=fixture({books:[{id:scriptId,title:'Scene logic',attachmentType:'advanced'},checkBook],scriptRequest:async(requestUrl:string,_init:any,limits:any)=>{
  expect(requestUrl).toBe(`https://janitorai.com/hampter/script/${scriptId}`);expect(limits.strictUtf8).toBe(true);
  return {status:200,body:JSON.stringify({id:scriptId,type:'advanced',script:source})};
 }});
 const result=await f.engine.extract(url,()=>{});
 expect(result.scripts[0]).toMatchObject({id:scriptId,state:'retrieved',source:{text:source}});
 expect(result.books).toHaveLength(1);expect(result.loreRetrieval.books).toHaveLength(1);
 expect(JSON.stringify(result.books)).not.toContain('never execute');expect(JSON.stringify(result.extractionDiagnostics)).not.toContain('never execute');
 expect(f.calls.filter(call=>call==='scriptRequest')).toHaveLength(1);expect(f.calls).not.toContain('createChat');
 const persisted=JSON.parse(JSON.stringify(result));expect(persisted.scripts[0].source.text).toBe(source);
});

test('source is not requested again by standard lore recovery or an isolated benchmark',async()=>{
 const scriptId='22222222-2222-4222-8222-222222222222';
 for(const mode of ['standard','benchmark'] as const){
  const f=fixture({books:[{id:scriptId,title:'Scene logic',attachmentType:'advanced'},checkBook],scriptRequest:async()=>{throw Error('Unexpected script request');}});
  await f.engine.extract(url,()=>{},true,mode);
  expect(f.calls).not.toContain('scriptRequest');
 }
});

test('downloadable books alone need no temporary chat',async()=>{
 const f=fixture({books:[{id:'public',accessible:true,downloadState:'public',worldInfo:{entries:{}}}]});
 const result=await f.engine.extract(url,()=>{},true);expect(result.books).toHaveLength(1);
 expect(result.captured).toBe(false);expect(f.calls).not.toContain('enter');
});

// A downloaded lorebook with known keywords: the ground truth for the check.
const checkBook={id:'public',title:'Public',accessible:true,downloadState:'public',worldInfo:{entries:{
 0:{comment:'Always',content:'The realm has stood for a thousand years under the same stars.',constant:true,key:['stands']},
 1:{comment:'Gate',content:'The north gate opens only for those who carry the warden’s seal.',key:['gate']},
 2:{comment:'Harbour',content:'The harbour freezes over each winter and the ferries stop running.',key:['harbour']},
 3:{comment:'Pair',content:'Twin clocks in the square never show the same hour.',key:['clock'],keysecondary:['square']},
 4:{comment:'Retired',content:'A disabled entry that the check must not count at all.',disable:true,key:['disabled']},
}}};
const checkAlways='The realm has stood for a thousand years under the same stars.';
const checkGate='The north gate opens only for those who carry the warden’s seal.';
const checkPrompt=(lore:string,chat:string[]=[])=>({messages:[{role:'system',content:`<Source Persona>Exact description</Source Persona><UserPersona>Temporary persona</UserPersona><Scenario>Scenario</Scenario>\n${lore}`},...chat.map(content=>({role:'user',content}))]});
const checkStates=(book:any)=>Object.fromEntries(book.rows.map((row:any)=>[row.comment,row.state]));

test('contextBlock reads only the <context> block at the top of the latest user turn',()=>{
 const payload={messages:[{role:'user',content:'<context>\nAn older turn.\n</context>\n\n{{{user}}}: .'},{role:'assistant',content:'Hello.'},
  {role:'user',content:'<context>\nPublic entry text.\n\nPrivate entry text.\n</context>\n\n{{{user}}}: .\n\ncard'}]};
 expect(contextBlock(payload)).toBe('Public entry text.\n\nPrivate entry text.');
 // A card that merely mentions the tag is not a lore block.
 expect(contextBlock({messages:[{role:'user',content:'The card mentions <context> in passing.'}]})).toBe('');
 expect(contextLore(payload,separator,['Public entry text.'])).toBe('Private entry text.');
});
test('lore that JanitorAI folds into the user turn is recovered, with public entries subtracted',async()=>{
 const publicEntry='The public entry describes the west gate at dawn.',privateEntry='The hidden order of the lantern meets below the keep.';
 const open={id:'open',title:'Open',accessible:true,downloadState:'public',worldInfo:{entries:{0:{key:['gate'],content:publicEntry,comment:'Gate'}}}};
 const folded=[publicEntry+'\n\n'+privateEntry,publicEntry+'\n\n'+privateEntry];
 const payload={messages:[{role:'system',content:'<Source Persona>Exact definition</Source Persona><Scenario>Scenario</Scenario>'}]};
 const hidden=fixture({private:true,books:[closedBook,open],context:folded,payload,realLore:true});
 const result=await hidden.engine.extract(url,()=>{},true);
 expect(result.books.map((b:any)=>[b.id,b.kind])).toEqual([['public:open','public'],['raw','raw']]);
 expect(result.books[1].worldInfo.entries[0].content).toBe(privateEntry);
 // The check now sees the public entry, in the block rather than the system message.
 expect(result.notices.join(' ')).toContain('Lorebook check — "Open": 1 entry. 1 was in the prompt');
 expect(result.notices.join(' ')).toContain(`1 public entry in the prompt matched its public copy; ${privateEntry.length} characters in the prompt match no public entry.`);
 const shown=fixture({books:[closedBook,open],context:folded,payload});
 const single=await shown.engine.extract(url,()=>{},true);
 expect(shown.sent).toHaveLength(1);expect(single.books.map((b:any)=>b.kind)).toEqual(['public','raw']);
 expect(single.books[1].worldInfo.entries[0].content).toBe(privateEntry);expect(single.character.definitionSource).toBe('janitor');
 // Without the block nothing is invented.
 const plain=fixture({private:true,books:[open],payload,realLore:true});const none=await plain.engine.extract(url,()=>{},true);
 expect(none.books.map((b:any)=>b.kind)).toEqual(['public']);expect(none.notices.join(' ')).not.toContain('Recovered lore is partial');
});
test('lorebook check sorts public entries by what the prompt and the chat text show',()=>{
 const book=lorebookCheck(['<Source Persona>Exact description</Source Persona>','The north gate  opens only for those who carry the warden\'s   seal.'].join('\n'),[checkBook],'The gate stands open and the harbour clock is slow.')[0];
 // Quotes and whitespace differ from the download, and "gate" only counts as a whole word.
 expect(checkStates(book)).toEqual({Always:'off',Gate:'active',Harbour:'missed',Pair:'second'});
 // An always-on entry is reported as switched off, never as keyword-matched.
 expect(book.rows.find((row:any)=>row.comment==='Always').found).toEqual([]);
 expect(book.rows.find((row:any)=>row.comment==='Harbour').found).toEqual(['harbour']);
 expect(lorebookCheck('<Source Persona>Exact description</Source Persona>',[checkBook],'A delegate arrives at the gates.')[0].rows.find((row:any)=>row.comment==='Gate').found).toEqual([]);
 expect(lorebookCheck([checkAlways,checkGate].join('\n'),[checkBook],'')[0]).toMatchObject({entries:4,active:2,alwaysOn:1,found:0,missed:0,off:0,second:0,untested:2});
});
test('lorebook check notices state the counts and anything the prompt held beyond public entries',()=>{
 const [book]=lorebookCheck(['<Source Persona>Exact description</Source Persona>',checkGate].join('\n'),[checkBook],'The gate stands open and the harbour clock is slow.');
 expect(lorebookCheckNotices([book],0)).toEqual([
  'Lorebook check — "Public": 4 entries. 1 was in the prompt (0 always on). 3 had a keyword in the chat text; 1 of those was not in the prompt ("harbour"). 1 always-on entry was not in the prompt. 0 had no keyword in the chat text and were not tested. 1 needs a second keyword.',
  '1 public entry in the prompt matched its public copy; nothing else was found in the prompt.']);
 expect(lorebookCheckNotices([book],204)[1]).toBe('1 public entry in the prompt matched its public copy; 204 characters in the prompt match no public entry.');
 expect(lorebookCheckNotices([{...book,active:0}],0)[1]).toBe('No public entry was in the prompt; nothing else was found in the prompt.');
 expect(lorebookCheckNotices([{...book,entries:0,rows:[]}],0)).toEqual(['Lorebook check — "Public" has no enabled entries.']);
});
test('a public card with a downloadable lorebook skips the recovery chat',async()=>{
 const f=fixture({books:[checkBook]});const result=await f.engine.extract(url,()=>{},true);
 expect(result.captured).toBe(false);expect(f.calls).not.toContain('enter');
 expect(result.notices.join(' ')).not.toContain('Lorebook check');
});
test('legacy check marker cannot start recovery when all lorebooks downloaded',async()=>{
 const f=fixture({books:[checkBook],loreCheck:true});
 const result=await f.engine.extract(url,()=>{});
 expect(result.captured).toBe(false);expect(f.calls).not.toContain('enter');
 expect(result.books[0].worldInfo).toEqual(checkBook.worldInfo);
});

test('a hidden-definition card reports the lorebook check for its public book without the marker',async()=>{
 const f=fixture({private:true,books:[checkBook],payload:checkPrompt(checkGate)});const result=await f.engine.extract(url,()=>{},true);
 expect(result.captured).toBe(true);
 expect(result.notices.join(' ')).toContain('Lorebook check — "Public": 4 entries. 1 was in the prompt (0 always on). 0 had a keyword in the chat text; 0 of those were not in the prompt. 1 always-on entry was not in the prompt. 2 had no keyword in the chat text and were not tested.');
});

test('inactive lore produces an explicit empty result without inventing an entry',async()=>{
 const f=fixture({books:[{id:'closed',accessible:false}],payload:{messages:[{role:'system',content:'<Source Persona>Exact description</Source Persona><Scenario>Scenario</Scenario>'}]}});
 const result=await f.engine.extract(url,()=>{},true);expect(result.books).toHaveLength(0);
 expect(result.notices.join(' ')).toContain('No additional lore text');expect(result.notices.join(' ')).toContain('does not mean');
});

test('a failed prompt recovery keeps a public card clean, and still cleans up',async()=>{
 for(const options of [{sendError:true},{payload:{messages:[]}},{payload:{messages:[{role:'system',content:'Unknown system instructions'}]}}]){
  const f=fixture({...options,books:[{id:'closed',accessible:false}]});
  const result=await f.engine.extract(url,()=>{},true);
  // The card and its definition are complete without the lorebook, so the
  // failure is reported rather than raised, and nothing is invented.
  expect(result.ready).toBe(true);expect(result.captured).toBe(false);expect(result.books).toEqual([]);
  expect(result.character.definitionSource).toBe('janitor');
  expect(result.notices.join(' ')).toContain('Prompt recovery could not run.');expect(result.notices.join(' ')).toContain('was omitted');
  for(const action of ['deleteChat','deletePersona','restore','closed'])expect(f.calls).toContain(action);
 }
 // Nothing can be saved for a hidden definition, so a failed capture is raised.
 const hidden=fixture({private:true,sendError:true,books:[{id:'closed',accessible:false}]});
 await expect(hidden.engine.extract(url,()=>{},true)).rejects.toThrow('Send failed');
 for(const action of ['deleteChat','deletePersona','restore'])expect(hidden.calls).toContain(action);
});

test('login, rate limits and transport errors require retry rather than lore recovery',async()=>{
 for(const status of [0,401,429,500,503]){
  const f=fixture({books:[{id:'retry',accessible:false,downloadState:'error',status}]});
  await expect(f.engine.extract(url,()=>{},true)).rejects.toThrow('retry');expect(f.calls).not.toContain('enter');
 }
});
test('a temporary public download failure can be retried without producing a partial capture',async()=>{
 const f=fixture({books:[{id:'retry',accessible:false,downloadState:'error',status:503}]});
 await expect(f.engine.extract(url,()=>{},true)).rejects.toThrow('retry');expect(f.calls).not.toContain('enter');
});
test('ordinary first-page navigation errors stop without retrying',async()=>{
 const f=fixture({initialNavigationError:'unavailable'});await expect(f.engine.extract(url,()=>{},true)).rejects.toThrow('unavailable');expect(f.calls).not.toContain('newPage');
});

test('recovery names come from the creator notes and skip what the card already says',()=>{
 const notes='Read me first. Nothing else matters. <h3>Cast</h3><ul><li>Seraphina\'s tavern</li><li>Prince Dorian of the Fallen Kingdom</li><li>O\'Brien</li><li>Kingdom of Asula</li></ul>Please read the Disclaimer. Visit https://example.test/Kael. {{char}} meets "Lyra" and Seraphina again.<br>WARNING: NSFW content.';
 expect(recoveryNames({name:'Narrator',description:notes},'the narrator greets seraphina')).toEqual(['Prince Dorian','Fallen Kingdom',"O'Brien",'Kingdom of Asula','Lyra']);
 // A lone capitalised word counts only where it does not open a sentence.
 expect(recoveryNames({name:'Bot',description:'Draven waits by the door. He says nothing.'},'')).toEqual([]);
 expect(recoveryNames({name:'Bot',description:'Cast:\n- Draven\n- MIRA (lookout)\nthe one they call Vex'},'')).toEqual(['Draven','MIRA','Vex']);
 expect(recoveryNames({name:'Bot'},'')).toEqual([]);
});
test('the keyword list stays bounded',()=>{
 const many=Array.from({length:450},(_,i)=>['A','B','C','D','E','F','G','H'][i%8]+['a','b','c','d','e','f','g','h'][Math.floor(i/8)%8]+['i','j','k','l','m','n','o','p'][Math.floor(i/64)%8]).join(', ');
 const names=recoveryNames({name:'Bot',description:many},'');
 expect(names.length).toBe(400);expect(names.join(', ').length).toBeLessThan(12040);
});
test('lore from the keyword turn adds only blocks the first turn lacked',()=>{
 const merged=mergeRecoveredLore('Shared entry line one.\nShared entry line two.','Shared entry line one.\n  Shared entry line two.\n\nNew entry line.\n—\n\n\n');
 expect(merged.added).toBe(1);expect(merged.text).toBe('Shared entry line one.\nShared entry line two.\n\nNew entry line.\n—');
 expect(mergeRecoveredLore('','Later.').text).toBe('Later.');expect(mergeRecoveredLore('Earlier.','').text).toBe('Earlier.');
 // Short blocks are compared whole rather than through their lines.
 expect(mergeRecoveredLore('Brienne.\nTarth.','Brienne.\nTarth.\n\nStay in\ncharacter.').text).toBe('Brienne.\nTarth.\n\nStay in\ncharacter.');
 expect(mergeRecoveredLore('Brienne.\nTarth.','Brienne.\n  Tarth.').added).toBe(0);
});
const closedBook={id:'closed',title:'Minor NPCs',accessible:false,downloadState:'error',status:404};
const lorePrompt=(extra='')=>({messages:[{role:'system',content:'<Source Persona>Exact description</Source Persona><Scenario>Scenario</Scenario>Recovered lore'+(extra?'\n\n'+extra:'')}]});
const cast='Cast:\n- Seraphina\n- The Harbor of Vael',added='Seraphina keeps the keys to the north gate.';
const mainMessage='Source name\n\nPrivate definition\n\nScenario\n\nFirst greeting\n\nSecond greeting\n\nThird greeting';
test('a hidden-definition card compiles keywords after the initial definition capture and still needs only two turns',async()=>{
 const f=fixture({private:true,books:[closedBook],notes:cast,payloads:[lorePrompt(added),lorePrompt()]});
 const result=await f.engine.extract(url,()=>{},true);
 // The bootstrap collects details; the second turn carries the compiled terms.
 expect(f.sent).toHaveLength(2);expect(f.sent[0]).toBe('.');
 expect(f.sent[1]).toContain('Seraphina');expect(f.sent[1]).toContain('Harbor of Vael');
 expect(result.ready).toBe(true);expect(result.books).toHaveLength(1);
 expect(result.books[0].worldInfo.entries[0].content).toBe('Recovered lore\n\n'+added);
 expect(result.notices.join(' ')).toContain('keywords from the combined card details were offered to the lorebooks.');
 expect(result.notices.join(' ')).toContain('1 lore block was recovered only from the initial capture.');
 for(const action of ['deleteChat','deletePersona','restore'])expect(f.calls).toContain(action);
});
test('a public card with a closed book offers the same keywords in its single turn',async()=>{
 const f=fixture({books:[closedBook],notes:cast,payloads:[lorePrompt(added)]});
 const result=await f.engine.extract(url,()=>{},true);
 const base='Source name\n\nExact description\n\nScenario\n\nFirst greeting\n\nSecond greeting\n\nThird greeting';
 expect(f.sent).toHaveLength(1);expect(f.sent[0].startsWith(base+'\n\n')).toBe(true);
 expect(f.sent[0].slice(base.length+2)).toContain('Harbor of Vael');expect(f.sent[0].slice(base.length+2)).toContain('Seraphina');
 expect(result.books[0].worldInfo.entries[0].content).toBe('Recovered lore\n\n'+added);
 expect(result.character.definitionSource).toBe('janitor');
 expect(result.notices.join(' ')).toContain("keywords from the combined card details were offered to the lorebooks.");
});
test('keywords are not offered without a closed book, without any to offer, or when the card already says them',async()=>{
 const plain=fixture({private:true,notes:cast});await plain.engine.extract(url,()=>{},true);
 expect(plain.sent).toEqual(['.',mainMessage]);
 const nameless=fixture({private:true,books:[closedBook],notes:'Nothing special here.'});const kept=await nameless.engine.extract(url,()=>{},true);
 expect(nameless.sent[0]).toBe('.');expect(kept.books[0].worldInfo.entries[0].content).toBe('Recovered lore');
 // A title from an attached book can now supply a term even without creator notes.
 expect(nameless.sent[1]).toContain('Private definition');
 const said=fixture({private:true,books:[closedBook],notes:'Cast:\n- Second greeting\n- Seraphina'});await said.engine.extract(url,()=>{},true);
 expect(said.sent[0]).toBe('.');expect(said.sent[1]).toContain('Seraphina');
});
test('trigger words keep ranked terms and creator-notes names that the message does not already carry',()=>{
 const suggestions=[{key:'Harbor of Vael',aliases:['Vael'],section:'suggested',riskyKeys:[]},{key:'Seraphina',aliases:['Sera','Second greeting'],section:'concept',riskyKeys:['Sera']},
  {key:'Maybe Name',aliases:[],section:'maybe'},{key:'North Gate',aliases:[],section:'suggested'}];
 expect(triggerWords(suggestions,['Seraphina','Third greeting'],'Source name\n\nSecond greeting\n\nThe north gate stands.')).toEqual(['Harbor of Vael','Seraphina','Third greeting']);
 // Bounded: a long card cannot crowd the chat input.
 expect(triggerWords(Array.from({length:200},(_,i)=>({key:'Place '+i,aliases:[],section:'suggested'})),[],'Nothing here.')).toHaveLength(120);
});
test('lore active in both turns is kept once',async()=>{
 const f=fixture({private:true,books:[closedBook],notes:cast,payloads:[lorePrompt(),lorePrompt()]});const result=await f.engine.extract(url,()=>{},true);
 expect(f.sent).toHaveLength(2);expect(result.books[0].worldInfo.entries[0].content).toBe('Recovered lore');
 expect(result.notices.join(' ')).toContain("keywords from the combined card details were offered to the lorebooks.");
 expect(result.notices.join(' ')).not.toContain('active only in that turn');
});


test('a hidden card retains probe-only lore even without extra keyword suggestions',async()=>{
 const f=fixture({private:true,books:[closedBook],payloads:[lorePrompt('A unique entry active in the initial turn.'),lorePrompt()]});
 const result=await f.engine.extract(url,()=>{},true);
 expect(f.sent[0]).toBe('.');
 expect(result.books[0].worldInfo.entries[0].content).toContain('A unique entry active in the initial turn.');
});


test('public-card recovery retains later-system lore and returns content-free evidence',async()=>{
 const base='Source name\n\nExact description\n\nScenario\n\nFirst greeting\n\nSecond greeting\n\nThird greeting';
 const payload={messages:[{role:'system',content:'<Source Persona>Exact description</Source Persona>'},
 {role:'system',content:'A recovered fact held in a later system message.'},{role:'user',content:base}]};
 const f=fixture({books:[closedBook],payloads:[payload]});
 const result=await f.engine.extract(url,()=>{},true);
 expect(result.books[0].worldInfo.entries[0].content).toBe('A recovered fact held in a later system message.');
 expect(result.recoveryDiagnostics).toHaveLength(1);
 expect(result.recoveryDiagnostics[0].systemMessages).toBe(2);
 expect(result.recoveryDiagnostics[0].activationTextPresent).toBe(true);
 expect(result.notices.join(' ')).not.toContain('activation could not be verified');
 expect(JSON.stringify(result.recoveryDiagnostics)).not.toContain('recovered fact');
 for(const step of ['deleteChat','deletePersona','restore'])expect(f.calls).toContain(step);
});


test('ranking waits for the definition and sees public books, descriptions and captured details together',async()=>{
 const ranked:string[]=[];
 const book={id:'public',title:'Mapbook',description:'A description of Starhaven.',accessible:true,downloadState:'public',worldInfo:{entries:{0:{key:['Moonbridge'],keysecondary:['at dusk'],comment:'River crossing',content:'Starhaven stands beyond Moonbridge.'}}}};
 const probe={messages:[{role:'system',content:'<Source Persona>Private definition</Source Persona><Scenario>Captured scenario</Scenario><Example dialogs>Captured examples</Example dialogs>First-pass lore about Vexara.'},{role:'assistant',content:'Captured greeting'}]};
 const f=fixture({private:true,books:[book,closedBook],notes:'Creator notes mention Nyrath.',payloads:[probe,lorePrompt()],ranker:async(text:string)=>{ranked.push(text);return [{key:'Newalias',aliases:[],section:'suggested'}];}});
 await f.engine.extract(url,()=>{},true);
 expect(f.calls.filter(c=>c==='send'||c==='rank')).toEqual(['send','rank','send','rank']);
 for(const text of ['Private definition','Captured scenario','Captured examples','Captured greeting','First greeting','Second greeting','Third greeting','Nyrath','Mapbook','Starhaven','Moonbridge','at dusk','River crossing','Vexara'])expect(ranked[0]).toContain(text);
 expect(f.sent[0]).toBe('.');expect(f.sent[1]).toContain('Newalias');
});


test('ranking failure falls back to names in the compiled details without adding capture turns',async()=>{
 const f=fixture({books:[closedBook],notes:'Cast:\n- Seraphina',ranker:async()=>{throw Error('Ranking unavailable');}});
 const result=await f.engine.extract(url,()=>{},true);
 expect(f.calls.filter(c=>c==='rank'||c==='send')).toEqual(['rank','send','rank']);
 expect(f.sent[0]).toContain('Seraphina');expect(result.ready).toBe(true);
 expect(result.notices.join(' ')).toContain('combined card details could not be ranked');
});

test('late names on long cards reach recovery without adding chat turns',async()=>{
 const ranked:string[]=[];
 const f=fixture({books:[closedBook],notes:'ordinary prose. '.repeat(6000)+'\nLocation: Velrath Quay\n',ranker:async(text:string)=>{
   ranked.push(text);return text.includes('Velrath Quay')?[{key:'Velrath Quay',aliases:[],section:'suggested'}]:[];
 }});
 const result=await f.engine.extract(url,()=>{},true);
 expect(ranked.length).toBeGreaterThan(1);expect(ranked.every(text=>text.length<=24000)).toBe(true);
 expect(f.sent).toHaveLength(1);expect(f.sent[0]).toContain('Velrath Quay');
 expect(result.keywordScan.sampled).toBe(false);expect(result.keywordScan.failedSections).toBe(0);
 expect(result.notices.join(' ')).not.toContain('bounded excerpt');
});

// Synthetic records only: no saved creator text is included in this fixture.
test('context recovery groups explicit identities against missing attached books on both definition paths',async()=>{
 const first='[Name(Arden)\nAge(34)\nOccupation(Cartographer)\n]\n\n<behavior>Checks the map.</behavior>';
 const second='Name(Beacon)\nSpecies(Clockwork bird)\nAppearance(Brass wings)';
 const content=first+'\n\n'+second;
 const books=[{...closedBook,id:'arden',title:'ARDEN : '},{...closedBook,id:'beacon',title:'Beacon'}];
 const payload={messages:[{role:'system',content:'<Source Persona>Exact definition</Source Persona><Scenario>Scenario</Scenario>'}]};
 for(const privateDefinition of [false,true]){
  const f=fixture({private:privateDefinition,books,context:[content,content],payload,realLore:true});
  const result=await f.engine.extract(url,()=>{},true);
  expect(f.sent).toHaveLength(2);
  expect(result.books).toHaveLength(2);
  expect(result.books.map((b:any)=>b.worldInfo.entries[0].extensions.recovered_lore.matchedBookId)).toEqual(['arden','beacon']);
  expect(result.books.map((b:any)=>b.worldInfo.entries[0].content).join('')).toBe(content);
  expect(result.books.every((b:any)=>b.kind==='raw'&&b.worldInfo.entries[0].disable&&b.worldInfo.entries[0].key.length===1&&b.worldInfo.entries[0].key[0]===b.name)).toBe(true);
  expect(result.notices.join(' ')).toContain('2 recovered section(s) were grouped');
  expect(f.calls).toContain('deleteChat');
 }
});

for(const hidden of [false,true])test('normal extraction skips lore recovery even with missing books, hidden='+hidden,async()=>{
 const f=fixture({private:hidden,books:[{id:'missing',title:'Missing',accessible:false,downloadState:'private'}],ranker:()=>{throw Error('Must not rank');},loreCheck:true});
 const result=await f.engine.extract(url,()=>{});
 expect(result.ready).toBe(true);expect(result.books).toHaveLength(0);expect(f.calls).not.toContain('rank');
 expect(f.sent.length).toBe(hidden?1:0);expect(result.loreRetrieval.books).toEqual([{id:'missing',title:'Missing',state:'missing'}]);expect(result.loreRetrieval.attempted).toBe(false);
});
test('normal public download failure returns available data and a missing-book report',async()=>{
 const f=fixture({books:[{id:'broken',title:'Broken',accessible:false,downloadState:'error',status:503,error:'Unavailable'}]});
 const result=await f.engine.extract(url,()=>{});expect(result.ready).toBe(true);expect(result.loreRetrieval.books[0].state).toBe('missing');expect(f.calls).not.toContain('enter');
});


test('Janitor retains the site title independently of the captured chat name',async()=>{
 const f=fixture({private:true,chatName:'ARRYN'}),card=await f.engine.extract(url,()=>{},true);
 expect(card.siteTitle).toBe('Source name');expect(card.character.name).toBe('ARRYN');
});

const diagnosticArchive=(directory:string,id:string)=>JSON.parse(readFileSync(join(directory,'extraction-diagnostics',id+'.json'),'utf8'));
test('direct downloads get independent archived diagnostics without being credited as returned lore',async()=>{
 const f=fixture({books:[checkBook],engineVersion:'0.11.test'});
 const first=await f.engine.extract(url,()=>{},true),second=await f.engine.extract(url,()=>{},true);
 expect(first.id).not.toBe(second.id);
 for(const result of [first,second]){
  const d=result.extractionDiagnostics;
  expect(d.runId).toBe(result.id);expect(d.engineVersion).toBe('0.11.test');expect(d.outcome).toBe('completed');
  expect(d.promptCaptureAttempted).toBe(false);expect(d.turns).toEqual([]);expect(d.aggregate.union.full).toBe(0);
  expect(d.downloads[0]).toMatchObject({bookId:'public:public',origin:'current',complete:true});
  expect(result.diagnosticRunIds).toEqual([result.id]);expect(diagnosticArchive(f.directory,result.id)).toEqual(d);
 }
 expect(readdirSync(join(f.directory,'extraction-diagnostics'))).toHaveLength(2);
});

test('bootstrap and recovery reports retain separate observations and union full bodies once',async()=>{
 const f=fixture({private:true,books:[checkBook,closedBook],realLore:true,
  payloads:[checkPrompt(''),checkPrompt('')],context:[checkGate,checkGate+'\n\n'+checkAlways]});
 const result=await f.engine.extract(url,()=>{},true),d=result.extractionDiagnostics;
 expect(d.turns.map((turn:any)=>turn.phase)).toEqual(['bootstrap','recovery']);
 expect(d.aggregate.bootstrap.full).toBe(1);expect(d.aggregate.final.full).toBe(2);expect(d.aggregate.union.full).toBe(2);
 expect(d.references.books.find((book:any)=>book.bookId===closedBook.id).denominatorKnown).toBe(false);
 expect(d.turns[1].candidateSourceHash).toBe(d.keywordScan.sourceSha256);
 expect(d.submissionAttempts.map((attempt:any)=>attempt.responseCaptured)).toEqual([true,true]);
 expect(JSON.stringify(d)).not.toContain(checkGate);expect(JSON.stringify(d)).not.toContain('Exact description');
 expect(diagnosticArchive(f.directory,result.id)).toEqual(d);
});

test('input, greeting and persona echoes never count as observed lore bodies',async()=>{
 const f=fixture({books:[checkBook,closedBook],payload:{messages:[
  {role:'system',content:`<Source Persona>Exact description\n${checkGate}</Source Persona>`},
  {role:'assistant',content:checkGate},{role:'user',content:checkGate},
 ]}});
 const result=await f.engine.extract(url,()=>{},true);
 expect(result.extractionDiagnostics.aggregate.union.full).toBe(0);
 expect(result.notices.join(' ')).not.toContain('1 public entry in the prompt matched');
});

test('diagnostics do not stitch entry bodies across system messages',async()=>{
 const at=checkGate.indexOf('for those');
 const f=fixture({books:[checkBook,closedBook],payload:{messages:[
  {role:'system',content:'<Source Persona>Exact description</Source Persona>'},
  {role:'system',content:checkGate.slice(0,at)},
  {role:'system',content:checkGate.slice(at)},
 ]}});
 const result=await f.engine.extract(url,()=>{},true);
 expect(result.extractionDiagnostics.aggregate.union.full).toBe(0);
 expect(result.notices.join(' ')).not.toContain('1 public entry in the prompt matched');
});

test('failed recovery archives its observed probe and unsuccessful submission without replacing the error',async()=>{
 const f=fixture({private:true,books:[checkBook,closedBook],context:[checkGate],payload:checkPrompt(''),sendErrorAt:1});
 await expect(f.engine.extract(url,()=>{},true)).rejects.toThrow('Send failed');
 const files=readdirSync(join(f.directory,'extraction-diagnostics'));expect(files).toHaveLength(1);
 const d=JSON.parse(readFileSync(join(f.directory,'extraction-diagnostics',files[0]),'utf8'));
 expect(d.outcome).toBe('failed');expect(d.aggregate.bootstrap.full).toBe(1);
 expect(d.submissionAttempts.map((attempt:any)=>attempt.responseCaptured)).toEqual([true,false]);
 expect(JSON.stringify(d)).not.toContain('Send failed');expect(JSON.stringify(d)).not.toContain(checkGate);
 for(const action of ['deleteChat','deletePersona','restore'])expect(f.calls).toContain(action);
});

test('metadata failures still leave an attempt-specific failed diagnostic report',async()=>{
 const f=fixture({metadataError:true});await expect(f.engine.extract(url,()=>{})).rejects.toThrow('Metadata failed');
 const files=readdirSync(join(f.directory,'extraction-diagnostics'));expect(files).toHaveLength(1);
 const d=JSON.parse(readFileSync(join(f.directory,'extraction-diagnostics',files[0]),'utf8'));
 expect(d.outcome).toBe('failed');expect(d.turns).toEqual([]);expect(d.submissionAttempts).toEqual([]);
});

test('diagnostic archive failures preserve the completed extraction and its attached report',async()=>{
 const f=fixture();writeFileSync(join(f.directory,'extraction-diagnostics'),'blocked path');
 const result=await f.engine.extract(url,()=>{});
 expect(result.ready).toBe(true);expect(result.extractionDiagnostics.outcome).toBe('completed');
 expect(result.notices.join(' ')).toContain('diagnostic archive could not be saved');
});

test('benchmark forces all-public recovery and keeps original clues out of both submitted turns and rankings',async()=>{
 const hidden='WITHHELD_TITLE_927',secretKey='WITHHELD_KEY_927',secretBody='The withheld original contains information never observed in a captured response.';
 const original={id:'reference',title:hidden,description:'WITHHELD_DESCRIPTION_927',accessible:true,downloadState:'public',worldInfo:{entries:{0:{comment:'WITHHELD_ENTRY_927',key:[secretKey],content:secretBody}}}};
 const ranked:string[]=[];
 const f=fixture({books:[original],context:['Observed Lore: Moonspire is a city mentioned in this initial response.','Final lore is present but does not match the withheld original.'],payload:checkPrompt(''),realLore:true,ranker:(text:string)=>{ranked.push(text);return [];}});
 const result=await f.engine.extract(url,()=>{},true,'benchmark'),d=result.extractionDiagnostics;
 expect(f.sent).toHaveLength(2);expect(f.sent[0]).toBe('.');expect(f.sent[1]).toContain('Exact description');
 expect(ranked.join(' ')).toContain('Moonspire');
 for(const marker of [hidden,secretKey,secretBody,'WITHHELD_DESCRIPTION_927','WITHHELD_ENTRY_927']){
  expect(ranked.join(' ')).not.toContain(marker);expect(f.sent.join(' ')).not.toContain(marker);
 }
 expect(result.books).toEqual([]);expect(d.recoveryMode).toBe('benchmark');
 expect(d.keywordScan).toMatchObject({downloadedLoreUsed:false,inputPolicy:'card-and-observed-bootstrap'});
 expect(d.keywordScan.bootstrapLoreCharacters).toBeGreaterThan(0);
 expect(d.turns.map((t:any)=>t.phase)).toEqual(['bootstrap','recovery']);
 expect(d.aggregate.union).toMatchObject({full:0,absent:1});
 expect(d.benchmarkSummary.union).toMatchObject({full:0,total:1,percentage:0});
 expect(diagnosticArchive(f.directory,result.id)).toEqual(d);
 // The mode is per-run: ordinary extraction on the same instance still uses
 // its direct download and does not perform two extra prompt submissions.
 const normal=await f.engine.extract(url,()=>{},true);
 expect(f.sent).toHaveLength(2);expect(normal.books).toHaveLength(1);
 expect(normal.extractionDiagnostics.recoveryMode).toBe('standard');
 expect(normal.extractionDiagnostics.benchmarkSummary).toBeUndefined();
});

test('benchmark counts observed original bodies before subtraction for public and hidden definitions',async()=>{
 for(const privateCard of [false,true]){
  const ranked:string[]=[];
  const f=fixture({private:privateCard,books:[checkBook],context:[checkGate,checkGate+'\n\n'+checkAlways],payload:checkPrompt(''),realLore:true,ranker:(text:string)=>{ranked.push(text);return [];}});
  const result=await f.engine.extract(url,()=>{},true,'benchmark'),d=result.extractionDiagnostics;
  expect(d.aggregate.bootstrap.full).toBe(1);expect(d.aggregate.final.full).toBe(2);expect(d.aggregate.union.full).toBe(2);
  expect(d.benchmarkSummary.union).toMatchObject({full:2,total:4,percentage:50});
  expect(ranked.join(' ')).toContain(checkGate);
  expect(ranked.join(' ')).not.toContain('The harbour freezes');expect(ranked.join(' ')).not.toContain('Twin clocks');
  expect(result.books).toEqual([]);expect(d.returnedLore.characters).toBeGreaterThan(checkGate.length);
 }
});

test('changing withheld originals cannot change submitted benchmark text',async()=>{
 const makeBook=(suffix:string)=>({id:'reference',title:'Withheldtitle'+suffix,description:'Withhelddescription'+suffix,accessible:true,downloadState:'public',worldInfo:{entries:{0:{comment:'Withheldentry'+suffix,key:['Withheldkey'+suffix],content:'Wholly hidden original text '+suffix+'.'}}}});
 const fixtures=[fixture({books:[makeBook('Alpha')],context:['Observed lore stays identical.','Final observed lore stays identical.'],payload:checkPrompt(''),ranker:()=>[]}),fixture({books:[makeBook('Omega')],context:['Observed lore stays identical.','Final observed lore stays identical.'],payload:checkPrompt(''),ranker:()=>[]})];
 const results=[];
 for(const f of fixtures)results.push(await f.engine.extract(url,()=>{},true,'benchmark'));
 expect(fixtures[0].sent).toEqual(fixtures[1].sent);
 expect(results[0].extractionDiagnostics.keywordScan.sourceSha256).toBe(results[1].extractionDiagnostics.keywordScan.sourceSha256);
 expect(results[0].extractionDiagnostics.references.books[0].sha256).not.toBe(results[1].extractionDiagnostics.references.books[0].sha256);
});

test('benchmark fails before prompt work if no current complete original is available',async()=>{
 const f=fixture({books:[closedBook],ranker:()=>{throw Error('No ranking should occur');}});
 await expect(f.engine.extract(url,()=>{},true,'benchmark')).rejects.toThrow('at least one complete public lorebook');
 expect(f.calls).not.toContain('enter');expect(f.sent).toEqual([]);
 const paths=readdirSync(join(f.directory,'extraction-diagnostics'));expect(paths).toHaveLength(1);
 const d=JSON.parse(readFileSync(join(f.directory,'extraction-diagnostics',paths[0]),'utf8'));
 expect(d).toMatchObject({outcome:'failed',recoveryMode:'benchmark',promptCaptureAttempted:false});
 expect(d.benchmarkSummary.union.percentage).toBeNull();
});

test('benchmark failure retains the observed initial turn without scoring it as final recovery',async()=>{
 const f=fixture({books:[checkBook],payload:checkPrompt(''),context:[checkGate],sendErrorAt:1});
 const result=await f.engine.extract(url,()=>{},true,'benchmark'),d=result.extractionDiagnostics;
 expect(d.outcome).toBe('recovery-failed');expect(d.aggregate.bootstrap.full).toBe(1);
 expect(d.submissionAttempts).toHaveLength(2);expect(d.submissionAttempts[1].responseCaptured).toBe(false);
 expect(d.benchmarkSummary.final.percentage).toBeNull();expect(d.benchmarkSummary.union.percentage).toBeNull();
 for(const action of ['deleteChat','deletePersona','restore','closed'])expect(f.calls).toContain(action);
});

test('benchmark must be explicitly requested and invalid modes do not fall back to standard extraction',async()=>{
 const f=fixture({books:[checkBook]});
 await expect(f.engine.extract(url,()=>{},false,'benchmark')).rejects.toThrow('started explicitly');
 await expect(f.engine.extract(url,()=>{},true,'unexpected' as any)).rejects.toThrow();
 expect(f.calls).toEqual([]);
});

const followInitial='Aster keeps a weather journal beside the eastern gate every morning.';
const followFirst='The atlas names Morrow Quay as the northern port, beyond the old marsh road.';
const followExtra='Morrow Quay trades along the coast, using a distant lighthouse watched by silver owls.';
const followReference={id:'reference',title:'WITHHELD_REFERENCE_LABEL',accessible:true,downloadState:'public',worldInfo:{entries:{
  0:{key:['Aster'],content:followInitial},1:{key:['Atlas'],content:followFirst},2:{key:['Morrow Quay'],content:followExtra},
  3:{key:['WITHHELD_SECRET'],content:'A secret reference entry that was never returned by any captured prompt.'}
}}};
const followRank=(text:string)=>['Aster','Morrow Quay','Lumen Spire'].filter(key=>text.includes(key)).map(key=>({key,aliases:[],section:'suggested'}));

for(const privateCard of [false,true])test('bounded follow-up uses new observed names and retains every prior body, hidden='+privateCard,async()=>{
 const ranked:string[]=[];
 const f=fixture({private:privateCard,books:[followReference],payload:checkPrompt(''),context:[followInitial,followInitial+'\n\n'+followFirst,followExtra],realLore:true,
   ranker:(text:string)=>{ranked.push(text);return followRank(text);}});
 const result=await f.engine.extract(url,()=>{},true,'benchmark'),d=result.extractionDiagnostics;
 expect(f.sent).toHaveLength(3);expect(f.sent[0]).toBe('.');
 expect(f.sentChatUrls[0]).toBe(f.sentChatUrls[1]);expect(f.sentChatUrls[2]).not.toBe(f.sentChatUrls[1]);
 expect(f.calls.filter(call=>call==='createChat')).toHaveLength(2);expect(f.calls.filter(call=>call==='deleteChat')).toHaveLength(2);
 expect(f.calls.filter(call=>call==='createPersona')).toHaveLength(1);
 expect(f.sent[1]).toContain('Aster');expect(f.sent[1]).not.toContain('Morrow Quay');
 expect(f.sent[2]).toContain('Morrow Quay');expect(f.sent[2]).not.toContain('Aster');expect(f.sent[2]).not.toContain('Lumen Spire');
 expect(f.sent[2]).toContain('Scenario');expect(f.sent[2]).toContain('Third greeting');
 expect(ranked.at(-1)).toBe(followFirst);
 expect(ranked.join(' ')).not.toContain('WITHHELD_SECRET');expect(f.sent.join(' ')).not.toContain('WITHHELD_REFERENCE_LABEL');
 expect(d.followUp).toMatchObject({version:1,maxAdditionalTurns:1,status:'captured',attempted:true,submissionIndex:2,inputPolicy:'cumulative-card-page-and-observed-lore',downloadedLoreUsed:false});
 expect(d.followUp.keywordScan.keywords).toBe(1);
 expect(d.turns).toHaveLength(3);expect(d.turns[2].candidateSourceHash).toBe(d.followUp.keywordScan.sourceSha256);
 expect(d.turns[1].candidateSourceHash).toBe(d.keywordScan.sourceSha256);
 expect(d.benchmarkSummary.final.full).toBe(1);expect(d.benchmarkSummary.union.full).toBe(3);
 expect(d.returnedLore.characters).toBeGreaterThan(followInitial.length+followFirst.length);
 expect(diagnosticArchive(f.directory,result.id)).toEqual(d);
 for(const action of ['deleteChat','deletePersona','restore','closed'])expect(f.calls).toContain(action);
});

test('standard recovery follow-up appends new lore to the first response without replacing it',async()=>{
 const f=fixture({books:[closedBook],payload:checkPrompt(''),context:[followFirst,followExtra],realLore:true,ranker:followRank});
 const result=await f.engine.extract(url,()=>{},true),d=result.extractionDiagnostics;
 expect(f.sent).toHaveLength(2);expect(f.sent[1]).toContain('Morrow Quay');
 const all=result.books.flatMap((b:any)=>Object.values<any>(b.worldInfo.entries).map(e=>e.content)).join('\n');
 expect(all).toContain(followFirst);expect(all).toContain(followExtra);
 expect(d.followUp.status).toBe('captured');expect(d.turns).toHaveLength(2);
});

test('follow-up skips unchanged lore or changed prose with no untried activation terms',async()=>{
 for(const final of [followInitial,'Aster keeps the same journal, now beside a different window.']){
  const f=fixture({books:[followReference],payload:checkPrompt(''),context:[followInitial,final],realLore:true,ranker:followRank});
  const result=await f.engine.extract(url,()=>{},true,'benchmark');
  expect(f.sent).toHaveLength(2);expect(result.extractionDiagnostics.followUp).toMatchObject({status:'skipped',attempted:false});
  expect(result.extractionDiagnostics.followUp.reason).toBe(final===followInitial?'no-new-lore':'no-new-terms');
 }
});

test('failed follow-up retains earlier results and does not claim a completed benchmark',async()=>{
 for(const privateCard of [false,true]){
  const f=fixture({private:privateCard,books:[followReference],payload:checkPrompt(''),context:[followInitial,followFirst],realLore:true,ranker:followRank,sendErrorAt:2});
  const result=await f.engine.extract(url,()=>{},true,'benchmark'),d=result.extractionDiagnostics;
  expect(result.ready).toBe(true);expect(f.sent).toHaveLength(3);
  expect(d.outcome).toBe('recovery-failed');expect(d.followUp).toMatchObject({status:'failed',attempted:true});
  expect(d.thirdPass?.attempted).not.toBe(true);
  expect(d.submissionAttempts[2].responseCaptured).toBe(false);
  expect(d.benchmarkSummary.union.full).toBe(2);expect(d.benchmarkSummary.union.percentage).toBeNull();
  expect(d.returnedLore.characters).toBeGreaterThan(followInitial.length+followFirst.length);
  expect(result.notices.join(' ')).toContain('Earlier recovered lore was retained');
  for(const action of ['deleteChat','deletePersona','restore','closed'])expect(f.calls).toContain(action);
 }
});

const thirdSecond='Elowen: Best friend, leads the northern watch and keeps its silver banner safe.';
const thirdFinal='FourthName: Cousin, lives beyond the watchtower and only appears after the final request.';
const thirdReference={id:'third-reference',title:'WITHHELD_THIRD_REFERENCE',accessible:true,downloadState:'public',worldInfo:{entries:{
  0:{key:['Aster'],content:followInitial},1:{key:['Atlas'],content:followFirst},2:{key:['Morrow Quay'],content:thirdSecond},
}}};
const thirdOptions={books:[thirdReference],notes:'Captain Alder leads the fleet.',payload:checkPrompt(''),context:[followInitial,followFirst,thirdSecond,thirdFinal],realLore:true,ranker:followRank};

for(const Engine of [NativeExtractor,HelperExtractor])test(`${Engine===NativeExtractor?'shared':'native'} conditional third pass preserves union, caps requests and never makes a third model call`,async()=>{
 const phases:string[]=[],f=fixture({...thirdOptions,Engine,createAssist:()=>({mode:'both',generate:async(request:any)=>{phases.push(request.phase);return{text:'{"nodes":[]}'};}})});
 const result=await f.engine.extract(url,()=>{},true,'benchmark'),d=result.extractionDiagnostics;
 expect(phases).toEqual(['initial','follow-up']);expect(f.sent).toHaveLength(4);expect(d.turns).toHaveLength(4);
 expect(f.sent[3]).toContain('Elowen');expect(f.sent[3]).not.toContain('Morrow Quay');expect(f.sent.join(' ')).not.toContain('FourthName');
 expect(f.sent.join(' ')).not.toContain('WITHHELD_THIRD_REFERENCE');expect(new Set(f.sentChatUrls).size).toBe(3);
 expect(d.followUp).toMatchObject({maxAdditionalTurns:1,status:'captured'});
 expect(d.thirdPass).toMatchObject({version:1,pass:3,maxAdditionalTurns:2,status:'captured',attempted:true,submissionIndex:3});
 expect(d.submissionAttempts).toHaveLength(4);expect(d.submissionAttempts[3]).toMatchObject({sendCompleted:true,responseCaptured:true});
 // All reference entries already appeared by pass two. References must not
 // become a hidden completeness oracle that disables the normal third pass.
 expect(d.benchmarkSummary.union.full).toBe(3);expect(d.benchmarkSummary.final.full).toBe(0);
 expect(d.returnedLore.characters).toBeGreaterThan(followInitial.length+followFirst.length+thirdSecond.length);
 expect(d.cleanup).toEqual({status:'restored',failures:[]});expect(f.calls.filter(call=>call==='deleteChat')).toHaveLength(3);
});

for(const second of [followFirst,'Available classes: Warrior, Mage, Cleric. A library stores books.','Aster: Best friend, now keeps the same journal at home.'])test(`third pass skips unchanged, generic or previously observed clues: ${second.slice(0,24)}`,async()=>{
 const f=fixture({...thirdOptions,context:[followInitial,followFirst,second]});
 const result=await f.engine.extract(url,()=>{},true,'benchmark'),d=result.extractionDiagnostics;
 expect(f.sent).toHaveLength(3);expect(d.followUp.status).toBe('captured');expect(d.thirdPass).toMatchObject({status:'skipped',attempted:false});
 expect(d.cleanup.status).toBe('restored');
});

for(const mode of ['send','timeout','layout','old-prompt'] as const)test(`failed third pass ${mode} retains all earlier lore and restores settings`,async()=>{
 const budgets:number[]=[],options:any={...thirdOptions,context:[followInitial,followFirst,thirdSecond],closeLastClosesContext:true};
 if(mode==='send')options.sendErrorAt=3;
 if(mode==='timeout'){options.skipCaptureAt=3;options.waiterModule={createCaptureWaiter:(waiters:any,timeout:number)=>{budgets.push(timeout);return waiterModule.createCaptureWaiter(waiters,timeout===30000?10:timeout);}};}
 if(mode==='layout'){options.context=[followInitial,followFirst,thirdSecond,thirdFinal];options.payloads=[checkPrompt(''),checkPrompt(''),checkPrompt(''),{messages:[{role:'system',content:'An unrelated application header.'}]}];}
 if(mode==='old-prompt')options.payloads=[checkPrompt(''),checkPrompt(''),checkPrompt(''),checkPrompt(thirdFinal,['An earlier submitted prompt'])];
 const f=fixture(options),result=await f.engine.extract(url,()=>{},true,'benchmark'),d=result.extractionDiagnostics;
 expect(f.sent).toHaveLength(4);expect(d.outcome).toBe('recovery-failed');expect(d.thirdPass).toMatchObject({status:'failed',attempted:true});
 expect(d.followUp.status).toBe('captured');expect(d.benchmarkSummary.union.full).toBe(3);expect(d.benchmarkSummary.union.percentage).toBeNull();
 expect(d.returnedLore.characters).toBe(followInitial.length+followFirst.length+thirdSecond.length+4);
 expect(d.cleanup).toEqual({status:'restored',failures:[]});expect(diagnosticArchive(f.directory,result.id)).toEqual(d);
 for(const action of ['deleteChat','deletePersona','restore','closed'])expect(f.calls).toContain(action);
 if(mode==='timeout'){expect(budgets).toEqual([60000,120000,30000,30000]);expect(d.submissionAttempts[3]).toMatchObject({failure:'timeout',sendCompleted:true,responseCaptured:false});}
 if(mode==='layout'||mode==='old-prompt')expect(d.thirdPass.returnedLore).toBeUndefined();
});

test('canceling a stalled third pass closes its page before cleanup and archives the interrupted stage',async()=>{
 let canceled=false,release:undefined|(()=>void);
 const f=fixture({...thirdOptions,closeLastClosesContext:true,beforeSend:(index:number)=>{if(index===3){canceled=true;return new Promise<void>(resolve=>{release=resolve;});}},onPageClose:()=>release?.()});
 await downloadContext.run({source:'janitor',active:true,canceled:()=>canceled,pending:[]},async()=>{
  await expect(f.engine.extract(url,()=>{},true,'benchmark')).rejects.toThrow('Download canceled');
 });
 expect(f.sent).toHaveLength(4);expect(f.calls.lastIndexOf('closePage')).toBeLessThan(f.calls.lastIndexOf('deleteChat'));
 const filename=readdirSync(join(f.directory,'extraction-diagnostics'))[0],d=diagnosticArchive(f.directory,filename.replace(/\.json$/,''));
 expect(d.thirdPass).toMatchObject({status:'interrupted',reason:'canceled',attempted:true});
 expect(d.submissionAttempts[3]).toMatchObject({responseCaptured:false,sendCompleted:false,failure:'canceled'});
 expect(d.cleanup).toEqual({status:'restored',failures:[]});expect(d.aggregate.union.full).toBe(3);
});

test('failed optional scan retains earlier lore and produces no extra submission',async()=>{
 const f=fixture({books:[followReference],payload:checkPrompt(''),context:[followInitial,followFirst],realLore:true,ranker:(text:string)=>{
   if(text===followFirst)throw Error('Ranker unavailable for follow-up');return followRank(text);
 }});
 const result=await f.engine.extract(url,()=>{},true,'benchmark'),d=result.extractionDiagnostics;
 expect(f.sent).toHaveLength(2);expect(result.ready).toBe(true);
 expect(d.followUp).toMatchObject({status:'failed',attempted:false,reason:'scan-failed'});
 expect(d.outcome).toBe('recovery-failed');expect(d.benchmarkSummary.union.full).toBe(2);expect(d.benchmarkSummary.union.percentage).toBeNull();
});

test('unrecognized follow-up layout is rejected while prior lore survives',async()=>{
 const f=fixture({books:[followReference],payloads:[checkPrompt(''),checkPrompt(''),{messages:[{role:'system',content:'An unrelated application header.'}]}],
   context:[followInitial,followFirst,followExtra],realLore:true,ranker:followRank});
 const result=await f.engine.extract(url,()=>{},true,'benchmark'),d=result.extractionDiagnostics;
 expect(d.followUp.status).toBe('failed');expect(d.followUp.returnedLore).toBeUndefined();
 expect(d.outcome).toBe('recovery-failed');expect(d.benchmarkSummary.union.percentage).toBeNull();
 expect(d.returnedLore.characters).toBe(followInitial.length+followFirst.length+2);
 expect(result.notices.join(' ')).toContain('unrecognized prompt layout');
 for(const action of ['deleteChat','deletePersona','restore','closed'])expect(f.calls).toContain(action);
});

test('cancellation while planning the follow-up escapes after normal cleanup',async()=>{
 let canceled=false;
 const f=fixture({books:[followReference],payload:checkPrompt(''),context:[followInitial,followFirst],realLore:true,ranker:(text:string)=>{
   if(text===followFirst)canceled=true;return followRank(text);
 }});
 await downloadContext.run({source:'janitor',active:true,canceled:()=>canceled,pending:[]},async()=>{
   await expect(f.engine.extract(url,()=>{},true,'benchmark')).rejects.toThrow('Download canceled');
 });
 expect(f.sent).toHaveLength(2);
 for(const action of ['deleteChat','deletePersona','restore','closed'])expect(f.calls).toContain(action);
});

test('legacy public-book audit retains first-turn matches when follow-up returns different lore',async()=>{
 const original={id:'open',title:'Public book',accessible:true,downloadState:'public',worldInfo:{entries:{0:{key:['harbor'],content:'A distinct public harbor entry with enough text to compare reliably.'}}}};
 const f=fixture({books:[original,closedBook],payload:checkPrompt(''),context:[original.worldInfo.entries[0].content+'\n\n'+followFirst,followExtra],realLore:true,ranker:followRank});
 await f.engine.extract(url,()=>{},true);
 const audit=JSON.parse(readFileSync(join(f.directory,'lorebook-check.json'),'utf8'));
 expect(f.sent).toHaveLength(2);expect(audit.observedTurns).toBe(2);expect(audit.scope).toBe('observed-turn-union');
 expect(audit.books[0].active).toBe(1);
});

for(const followUp of ['unneeded','skipped','captured','failed'] as const)test(`hidden-card public-book audit includes bootstrap once when follow-up is ${followUp}`,async()=>{
 const body='The north gate opens only for those who carry the warden seal.';
 const original={id:'open',title:'Public book',accessible:true,downloadState:'public',worldInfo:{entries:{0:{key:['gate'],content:body}}}};
 const first='Moonspire Port is a hidden coastal city with a distinct observatory.';
 const attemptsExtra=followUp==='captured'||followUp==='failed';
 const f=fixture({private:true,books:followUp==='unneeded'?[original]:[original,closedBook],payload:checkPrompt(''),
  context:[body,attemptsExtra?first:'',body],realLore:true,
  ranker:(text:string)=>text.includes('Moonspire Port')?[{key:'Moonspire Port',aliases:[],section:'entity'}]:[],
  ...(followUp==='failed'?{skipCaptureAt:2,waiterModule:{createCaptureWaiter:(waiters:any,timeout:number)=>waiterModule.createCaptureWaiter(waiters,timeout===30000?5:timeout)}}:{})});
 const result=await f.engine.extract(url,()=>{},true),d=result.extractionDiagnostics;
 const audit=JSON.parse(readFileSync(join(f.directory,'lorebook-check.json'),'utf8'));
 expect(f.sent).toHaveLength(attemptsExtra?3:2);
 expect(d.turns).toHaveLength(followUp==='captured'?3:2);
 expect(audit.observedTurns).toBe(d.turns.length);
 expect(audit.scope).toBe('observed-turn-union');
 expect(audit.books[0].active).toBe(1);
 expect(d.aggregate.union.full).toBe(1);
 expect(result.notices.join(' ')).toContain('Lorebook check — "Public book": 1 entry. 1 was in the prompt');
 if(followUp==='unneeded')expect(d.followUp).toBeUndefined();else expect(d.followUp.status).toBe(followUp);
 if(followUp==='failed')expect(d.submissionAttempts[2]).toMatchObject({failure:'timeout',responseCaptured:false});
 expect(d.cleanup).toEqual({status:'restored',failures:[]});
});

test('canceling a stalled follow-up stops its page before account cleanup and records the interrupted stage',async()=>{
 let canceled=false,release:undefined|(()=>void);
 const progress:string[]=[];
 const f=fixture({books:[followReference],payload:checkPrompt(''),context:[followInitial,followFirst],realLore:true,ranker:followRank,
   beforeSend:(index:number)=>{if(index===2){canceled=true;return new Promise<void>(resolve=>{release=resolve;});}},onPageClose:()=>release?.()});
 await downloadContext.run({source:'janitor',active:true,canceled:()=>canceled,pending:[]},async()=>{
   await expect(f.engine.extract(url,message=>progress.push(message),true,'benchmark')).rejects.toThrow('Download canceled');
 });
 expect(f.sent).toHaveLength(3);
 expect(f.calls.lastIndexOf('closePage')).toBeLessThan(f.calls.lastIndexOf('deleteChat'));
 for(const action of ['deleteChat','deletePersona','restore','closed'])expect(f.calls).toContain(action);
 expect(progress.at(-1)).toContain('Restoring JanitorAI settings');
 const reports=readdirSync(join(f.directory,'extraction-diagnostics'));
 const d=diagnosticArchive(f.directory,reports[0].replace(/\.json$/,''));
 expect(d.followUp).toMatchObject({status:'interrupted',reason:'canceled',attempted:true});
 expect(d.submissionAttempts[2]).toMatchObject({responseCaptured:false,sendCompleted:false,failure:'canceled'});
 expect(d.submissionAttempts[2].finishedAt).toBeGreaterThanOrEqual(d.submissionAttempts[2].startedAt);
});

test('successful follow-up reports response processing then cleanup and archive progress',async()=>{
 const progress:string[]=[];
 const f=fixture({books:[followReference],payload:checkPrompt(''),context:[followInitial,followFirst,followExtra],realLore:true,ranker:followRank});
 const result=await f.engine.extract(url,message=>progress.push(message),true,'benchmark');
 const sent=progress.findIndex(message=>message.startsWith('Sending follow-up'));
 const received=progress.findIndex(message=>message.startsWith('Follow-up response received'));
 const cleanup=progress.findIndex(message=>message.startsWith('Restoring JanitorAI settings'));
 expect(sent).toBeGreaterThan(-1);expect(received).toBeGreaterThan(sent);expect(cleanup).toBeGreaterThan(received);
 expect(progress.at(-1)).toBe('Saving extraction results and diagnostics…');
 expect(result.extractionDiagnostics.submissionAttempts[2]).toMatchObject({sendCompleted:true,responseCaptured:true});
 expect(result.extractionDiagnostics.benchmarkSummary.union.full).toBe(3);
});

test('a follow-up response timeout keeps a cleanup tab alive and preserves prior evidence within a 30-second budget',async()=>{
 const budgets:number[]=[],progress:string[]=[];
 const f=fixture({books:[followReference],payload:checkPrompt(''),context:[followInitial,followFirst],realLore:true,ranker:followRank,
  skipCaptureAt:2,closeLastClosesContext:true,waiterModule:{createCaptureWaiter:(waiters:any,timeout:number)=>{
   budgets.push(timeout);return waiterModule.createCaptureWaiter(waiters,timeout===30000?15:timeout);
  }}});
 const result=await f.engine.extract(url,message=>progress.push(message),true,'benchmark'),d=result.extractionDiagnostics;
 expect(budgets).toEqual([60000,120000,30000]);
 expect(d.outcome).toBe('recovery-failed');expect(d.followUp.status).toBe('failed');
 expect(d.cleanup).toEqual({status:'restored',failures:[]});
 expect(d.submissionAttempts[2]).toMatchObject({failure:'timeout',sendCompleted:true,responseCaptured:false,request:{requestSeen:false}});
 expect(d.benchmarkSummary.union.full).toBe(2);expect(d.returnedLore.characters).toBeGreaterThan(followInitial.length);
 expect(progress.some(message=>message.includes('30-second limit'))).toBe(true);
 for(const action of ['deleteChat','deletePersona','restore','closed'])expect(f.calls).toContain(action);
});

test('cleanup failure is surfaced even when an optional follow-up already handled its send failure',async()=>{
 const f=fixture({books:[followReference],payload:checkPrompt(''),context:[followInitial,followFirst],realLore:true,ranker:followRank,
  sendErrorAt:2,restoreError:'Settings restore request failed',repeatCleanupError:true});
 await expect(f.engine.extract(url,()=>{},true,'benchmark')).rejects.toThrow('Janitor settings could not be restored');
 const reports=readdirSync(join(f.directory,'extraction-diagnostics'));
 const d=diagnosticArchive(f.directory,reports[0].replace(/\.json$/,''));
 expect(d.outcome).toBe('failed');expect(d.cleanup).toEqual({status:'failed',failures:['settings']});
 expect(d.diagnosticWarnings).toContain('account-cleanup-failed');expect(d.turns).toHaveLength(2);
});

test('a repeated old prompt cannot count as verified follow-up activation',async()=>{
 const f=fixture({books:[followReference],payloads:[checkPrompt(''),checkPrompt(''),checkPrompt(followFirst,['An earlier user message'])],
  context:[followInitial,followFirst],realLore:true,ranker:followRank});
 const result=await f.engine.extract(url,()=>{},true,'benchmark'),d=result.extractionDiagnostics;
 expect(d.submissionAttempts[2]).toMatchObject({responseCaptured:true,sendCompleted:true});
 expect(d.followUp.status).toBe('failed');expect(d.outcome).toBe('recovery-failed');
 expect(result.notices.join(' ')).toContain('without the new follow-up message');
 expect(d.benchmarkSummary.union.percentage).toBeNull();expect(d.cleanup.status).toBe('restored');
});

test('failure to create the follow-up chat retains earlier lore and still restores the shared persona and settings',async()=>{
 const f=fixture({books:[followReference],payload:checkPrompt(''),context:[followInitial,followFirst],realLore:true,ranker:followRank,createChatErrorAt:1});
 const result=await f.engine.extract(url,()=>{},true,'benchmark'),d=result.extractionDiagnostics;
 expect(f.sent).toHaveLength(2);expect(d.followUp).toMatchObject({attempted:false,status:'failed'});
 expect(d.benchmarkSummary.union.full).toBe(2);expect(d.cleanup).toEqual({status:'restored',failures:[]});
 expect(f.calls.filter(call=>call==='deleteChat')).toHaveLength(1);
 for(const action of ['deletePersona','restore'])expect(f.calls).toContain(action);
});


test('lorebook page clues supplement a failed entry download without being imported as entries',async()=>{
 const f=fixture({books:[{id:'missing',title:'Attached',accessible:false,downloadState:'error',status:404,error:'Not found'},{id:'script',attachmentType:'advanced',title:'Code'}],pageDescription:'House Glasswyn guards the eastern road.',ranker:async(text:string)=>text.includes('Glasswyn')?[{key:'House Glasswyn',section:'main',aliases:[]}]:[]});
 const result=await f.engine.extract(url,()=>{},true);
 expect(f.calls.filter(c=>c.startsWith('description:'))).toEqual(['description:missing']);
 expect(f.sent[0]).toContain('House Glasswyn');expect(result.lorebookPageDescriptions[0].text).toContain('Glasswyn');
 expect(JSON.stringify(result.books)).not.toContain('Glasswyn');
 expect(result.extractionDiagnostics.lorebookPages.available).toBe(1);
 expect(JSON.stringify(result.extractionDiagnostics)).not.toContain('Glasswyn');
 expect(result.keywordScan.pageDescriptions.addedTerms).toBeGreaterThan(0);
});

test('benchmark description input is separate from held-out original keys and content',async()=>{
 const f=fixture({books:[{id:'public',title:'Book',accessible:true,downloadState:'public',worldInfo:{entries:{0:{key:['ReferenceOnlyKey'],content:'ReferenceOnlyBody.'}}}}],pageDescription:'House Glasswyn guards the eastern road.',ranker:async(text:string)=>{expect(text).not.toContain('ReferenceOnly');return text.includes('Glasswyn')?[{key:'House Glasswyn',section:'main',aliases:[]}]:[];}});
 const result=await f.engine.extract(url,()=>{},true,'benchmark');
 expect(f.sent.join(' ')).toContain('House Glasswyn');expect(f.sent.join(' ')).not.toContain('ReferenceOnly');
 expect(result.books).toEqual([]);expect(result.extractionDiagnostics.benchmark.candidateInputs).toBe('card-observed-bootstrap-and-page-descriptions');
 expect(result.extractionDiagnostics.keywordScan.downloadedLoreUsed).toBe(false);
 expect(result.lorebookPageDescriptions).toHaveLength(1);
});

function connectionNode(request:any,term:string,anchor='Alder'){
 const passage=request.passages.find((p:any)=>p.text.includes(term));expect(passage).toBeDefined();
 const related=passage.text.includes(anchor)?passage:request.passages.find((p:any)=>p.text.includes(anchor));expect(related).toBeDefined();
 return {term,kind:'role',anchor,citations:[{passageId:passage.id,quote:passage.text},...(related.id===passage.id?[]:[{passageId:related.id,quote:related.text}])],relationship:`${anchor} works with the source-written ${term}.`};
}

for(const Engine of [NativeExtractor,HelperExtractor])for(const mode of ['initial','both'] as const)test(`${Engine===NativeExtractor?'shared':'native'} engine assists ${mode} with no held-out reference leakage`,async()=>{
 const requests:any[]=[];
 const notes='Captain Alder leads the fleet and answers to the harborwarden.';
 const observed='Captain Alder leads the fleet alongside the marshwarden.';
 const final='FINAL_ONLY_EVIDENCE_927 must never enter another recovery request.';
 const f=fixture({Engine,notes,realLore:true,ranker:()=>[{key:'Exact description',section:'concept',aliases:[]}],payload:checkPrompt(''),context:['',observed,final],
  books:[{id:'public',title:'Book',accessible:true,downloadState:'public',worldInfo:{entries:{0:{key:['ReferenceOnlyKey'],content:'ReferenceOnlyBody.'}}}}],
  createAssist:()=>({mode,generate:async(request:any)=>{
   requests.push(request);expect(JSON.stringify(request)).not.toContain('ReferenceOnly');expect(JSON.stringify(request)).not.toContain('FINAL_ONLY_EVIDENCE_927');
   expect(request.task).toBe('connect-observed-passages-v1');
   const term=request.phase==='initial'?'harborwarden':'marshwarden';
   if(request.phase==='follow-up'){
    expect(request.passages.map((p:any)=>p.text).join('')).toContain(observed);
    expect(request.attemptedTerms).toContain('harborwarden');expect(request.attemptedTerms).not.toContain('marshwarden');
   }
   const row=connectionNode(request,term);
   return {text:JSON.stringify({nodes:[{...row,term:'Invented Model Key'},row]}),model:'fixture-model',provider:'fixture'};
  }})});
 const result=await f.engine.extract(url,()=>{},true,'benchmark'),d=result.extractionDiagnostics;
 expect(requests.map(r=>r.phase)).toEqual(mode==='both'?['initial','follow-up']:['initial']);
 expect(f.sent[1]).toContain('harborwarden');expect(d.keywordScan.llmAssist).toMatchObject({status:'assisted',accepted:1,rejected:1,omittedBaseline:0});
 if(mode==='both'){expect(f.sent[2]).toContain('marshwarden');expect(d.followUp.keywordScan.llmAssist.status).toBe('assisted');}
 expect(f.sent.length).toBeLessThanOrEqual(3);expect(f.sent.join(' ')).not.toMatch(/ReferenceOnly|FINAL_ONLY_EVIDENCE_927|Invented Model Key/);
 expect(JSON.stringify(d)).not.toContain('marshwarden');expect(d.cleanup.status).toBe('restored');
});

for(const Engine of [NativeExtractor,HelperExtractor])test(`${Engine===NativeExtractor?'shared':'native'} cross-passage assistance joins observed sources and still stops at three passes`,async()=>{
 const notes='Dara arranges refugee transport through the river office.';
 const pageDescription='The river office is run by the ferryman.';
 const requests:any[]=[];
 const f=fixture({Engine,notes,pageDescription,realLore:true,payload:checkPrompt(''),
  context:['','Vespar: Cousin, oversees the northern road.','Alden: Best friend, guards the eastern gate.','FourthName: Cousin, first discovered after the third pass.'],
  books:[{id:'public',title:'Book',accessible:true,downloadState:'public',worldInfo:{entries:{0:{key:['ReferenceOnlyKey'],content:'ReferenceOnlyBody, never observed.'}}}}],
  ranker:()=>[{key:'Dara',aliases:[],section:'main'}],
  createAssist:()=>({mode:'both',generate:async(request:any)=>{
   requests.push(request);expect(request.task).toBe('connect-observed-passages-v1');
   expect(JSON.stringify(request)).not.toMatch(/ReferenceOnly|FourthName|Alden/);
   if(request.phase==='follow-up')return {text:'{"nodes":[]}'};
   const actor=request.passages.find((p:any)=>p.text.includes(notes)),role=request.passages.find((p:any)=>p.text.includes(pageDescription));
   expect(actor).toBeDefined();expect(role).toBeDefined();expect(actor.id).not.toBe(role.id);
   return {text:JSON.stringify({nodes:[{term:'ferryman',kind:'character',anchor:'Dara',citations:[{passageId:actor.id,quote:notes},{passageId:role.id,quote:pageDescription}],relationship:'The ferryman runs the river office Dara uses for refugee transport.'}]})};
  }})});
 const result=await f.engine.extract(url,()=>{},true,'benchmark'),d=result.extractionDiagnostics;
 expect(requests.map(r=>r.phase)).toEqual(['initial','follow-up']);
 expect(d.keywordScan.llmAssist).toMatchObject({policy:'connect-observed-passages-v1',status:'assisted',accepted:1,added:1,crossPassageAccepted:1,omittedBaseline:0});
 expect(f.sent).toHaveLength(4);expect(f.sent[1]).toContain('ferryman');expect(f.sent[2]).toContain('Vespar');expect(f.sent[3]).toContain('Alden');
 expect(f.sent.join('\n')).not.toMatch(/ReferenceOnly|FourthName/);
 expect(d.thirdPass).toMatchObject({pass:3,status:'captured'});expect(d.thirdPass.keywordScan.planner.modelUsed).toBe(false);
 expect(d.cleanup.status).toBe('restored');
});

test('LLM failure in the real engine preserves algorithm submissions and benchmark scores',async()=>{
 const options={books:[followReference],notes:'Aster guards the gate.',payload:checkPrompt(''),context:[followInitial,followFirst+'\nAster guards the harbor.',followExtra],realLore:true,ranker:followRank};
 const original=fixture(options),fallback=fixture({...options,createAssist:()=>({mode:'both',generate:async()=>{throw Object.assign(Error('provider error'),{code:'timeout'});}})});
 const a=await original.engine.extract(url,()=>{},true,'benchmark'),b=await fallback.engine.extract(url,()=>{},true,'benchmark');
 expect(fallback.sent).toEqual(original.sent);expect(b.extractionDiagnostics.benchmarkSummary.union).toEqual(a.extractionDiagnostics.benchmarkSummary.union);
 expect(b.extractionDiagnostics.keywordScan.llmAssist.reason).toBe('timeout');expect(b.extractionDiagnostics.followUp.keywordScan.llmAssist.reason).toBe('timeout');
});

for(const Engine of [NativeExtractor,HelperExtractor])test(`${Engine===NativeExtractor?'shared':'native'} engine carries initial overflow even when the first request returns no new lore`,async()=>{
 const names=Array.from({length:150},(_,i)=>'Qelvar'+i),notes=names.map(name=>`${name} guards a distinct gateway.`).join('\n');
 const f=fixture({Engine,notes,realLore:true,payload:checkPrompt(''),context:['','',''],
  books:[{id:'public',title:'Book',accessible:true,downloadState:'public',worldInfo:{entries:{0:{key:['ReferenceOnly'],content:'Held aside, never candidate text.'}}}}],
  ranker:(text:string)=>text.includes('Qelvar')?names.map(key=>({key,aliases:[],category:'character',evidence:['named']})):[]});
 const result=await f.engine.extract(url,()=>{},true,'benchmark'),d=result.extractionDiagnostics;
 expect(f.sent).toHaveLength(3);expect(f.sent[1]).not.toContain('Qelvar149');expect(f.sent[2]).toContain('Qelvar149');
 expect(f.sent[2]).not.toMatch(/\bQelvar0\b/);expect(d.keywordScan.deferredClues.count).toBeGreaterThan(0);
 expect(d.followUp.inputPolicy).toBe('cumulative-card-page-and-observed-lore');expect(d.followUp.keywordScan.deferredClues.selected).toBeGreaterThan(0);
 expect(d.followUp.keywordScan.sourceCharacters).toBe(0);expect(d.cleanup.status).toBe('restored');
 expect(JSON.stringify(d)).not.toContain('Qelvar149');
 const trace=JSON.parse(readFileSync(join(f.directory,'extraction-clue-traces',d.runId+'.json'),'utf8'));
 expect(d.clueTrace.status).toBe('saved');expect(JSON.stringify(trace)).not.toContain('ReferenceOnly');
 const initial=trace.records.find((r:any)=>r.term==='Qelvar149'&&r.phase==='initial'),follow=trace.records.find((r:any)=>r.term==='Qelvar149'&&r.phase==='follow-up');
 expect(initial.decision).toBe('deferred');expect(initial.submissions).toEqual([]);expect(follow.decision).toBe('selected');
 expect(follow.submissions).toContainEqual({index:2,status:'response-confirmed'});
});

for(const Engine of [NativeExtractor,HelperExtractor])test(`${Engine===NativeExtractor?'shared':'native'} engine carries validated model overflow without replacing first-pass names`,async()=>{
 const names=Array.from({length:120},(_,i)=>'Qelvar'+i),quote='Captain Alder leads the fleet and answers to the harborwarden.',notes=names.map(n=>`${n} guards a distinct gateway.`).join('\n');
 const f=fixture({Engine,notes,pageDescription:quote,realLore:true,payload:checkPrompt(''),context:['','',''],
  books:[{id:'public',title:'Book',accessible:true,downloadState:'public',worldInfo:{entries:{0:{key:['ReferenceOnly'],content:'Held aside reference.'}}}}],
  ranker:(text:string)=>text.includes('Qelvar')?names.map(key=>({key,aliases:[],category:'character',evidence:['named']})):[],
  createAssist:()=>({mode:'both',generate:async(request:any)=>{
   return {text:JSON.stringify({nodes:[connectionNode(request,'harborwarden')]})};
  }})});
 const result=await f.engine.extract(url,()=>{},true,'benchmark'),d=result.extractionDiagnostics;
 expect(f.sent[1]).toContain('Qelvar117');expect(f.sent[1]).not.toContain('harborwarden');expect(f.sent[2]).toContain('harborwarden');
 expect(f.sent[2]).toContain('Qelvar119');
 expect(d.keywordScan.llmAssist.omittedBaseline).toBe(0);expect(d.keywordScan.llmAssist.deferred).toBe(1);expect(d.followUp.keywordScan.deferredClues.selected).toBeGreaterThan(0);
 expect(d.cleanup.status).toBe('restored');
});

for(const Engine of [NativeExtractor,HelperExtractor])test(`${Engine===NativeExtractor?'shared':'native'} local trace failure leaves recovery submissions and scores unchanged`,async()=>{
 const options={Engine,books:[followReference],payload:checkPrompt(''),context:[followInitial,followFirst,followExtra],realLore:true,ranker:followRank};
 const normal=fixture(options),blocked=fixture(options);writeFileSync(join(blocked.directory,'extraction-clue-traces'),'blocked path');
 const a=await normal.engine.extract(url,()=>{},true,'benchmark'),b=await blocked.engine.extract(url,()=>{},true,'benchmark');
 expect(blocked.sent).toEqual(normal.sent);expect(b.extractionDiagnostics.benchmarkSummary.union).toEqual(a.extractionDiagnostics.benchmarkSummary.union);
 expect(b.extractionDiagnostics.clueTrace.status).toBe('unavailable');expect(b.extractionDiagnostics.cleanup.status).toBe('restored');
});

for(const Engine of [NativeExtractor,HelperExtractor])test(`${Engine===NativeExtractor?'shared':'native'} failed submission records selected clues without claiming delivery`,async()=>{
 const f=fixture({Engine,private:true,notes:'Varneth watches the gate.',ranker:()=>[{key:'Varneth'}],books:[checkBook,closedBook],context:[checkGate],payload:checkPrompt(''),sendErrorAt:1});
 await expect(f.engine.extract(url,()=>{},true)).rejects.toThrow('Send failed');
 const file=readdirSync(join(f.directory,'extraction-clue-traces'))[0],t=JSON.parse(readFileSync(join(f.directory,'extraction-clue-traces',file),'utf8'));
 const row=t.records.find((r:any)=>r.term==='Varneth');expect(row.decision).toBe('selected');expect(row.submissions).toEqual([{index:1,status:'failed'}]);
});

for(const Engine of [NativeExtractor,HelperExtractor])for(const privateCard of [false,true])test(`${Engine===NativeExtractor?'shared':'native'} a name first returned in pass two gets one final request, hidden=${privateCard}`,async()=>{
 const first='She knows influential athletes like Vance and Thane.\n\nJames: Best friend, 21.\n\nMaddox, River, Malik, Caesar, and Soren are the names everyone knows.\n\nTheir gang has a partnership with the 212 Kings.';
 const last='Alden: Best friend, only discovered after the second pass.';
 const final='FourthName: Cousin, first mentioned after the third pass and beyond the request limit.';
 const f=fixture({Engine,private:privateCard,notes:'Qelvar keeps watch.\nAsh: Childhood friend.',realLore:true,payload:checkPrompt(''),context:['',first,last,final],
  books:[{id:'reference',title:'Withheld title',accessible:true,downloadState:'public',worldInfo:{entries:{0:{key:['HiddenName'],content:'HiddenName: Best friend, never observed.'}}}}],
  ranker:(text:string)=>text.includes('Qelvar')?[{key:'Qelvar'}]:[{key:'Thane',riskyKeys:['Thane'],section:'suggested'}]});
 const result=await f.engine.extract(url,()=>{},true,'benchmark'),d=result.extractionDiagnostics;
 expect(f.sent).toHaveLength(4); // bootstrap plus at most three recovery requests
 expect(f.sent[1]).toContain('Qelvar');expect(f.sent[1]).toContain('Ash');
 for(const term of ['James','Thane','Maddox','212 Kings'])expect(f.sent[2]).toContain(term);
 expect(f.sent.join('\n')).not.toContain('HiddenName');expect(f.sent[3]).toContain('Alden');expect(f.sent.join('\n')).not.toContain('FourthName');
 expect(d.followUp.maxAdditionalTurns).toBe(1);expect(d.cleanup.status).toBe('restored');
 expect(d.thirdPass).toMatchObject({version:1,pass:3,maxAdditionalTurns:2,status:'captured',attempted:true,submissionIndex:3});
 expect(new Set(f.sentChatUrls)).toHaveProperty('size',3);expect(d.turns).toHaveLength(4);
 const trace=JSON.parse(readFileSync(join(f.directory,'extraction-clue-traces',d.runId+'.json'),'utf8'));
 for(const term of ['James','Thane','Maddox','212 Kings']){
  const row=trace.records.find((r:any)=>r.phase==='follow-up'&&r.term===term);
  expect(row.decision).toBe('selected');expect(row.submissions).toContainEqual({index:2,status:'response-confirmed'});
 }
});
