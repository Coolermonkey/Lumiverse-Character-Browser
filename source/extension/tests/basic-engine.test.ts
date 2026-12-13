import {test,expect} from 'bun:test';
import {NativeExtractor,allowCaptureRequest,allowLoginRequest,janitorUrl} from '../shared/basic-engine';
import {NativeExtractor as HelperExtractor} from '../../helper/src/services/card-pulls/basic-engine';
import {JANITOR_EXTRACTION_PROFILE} from '../shared/extraction-profile';
import {JANITOR_EXTRACTION_PROFILE as HELPER_PROFILE} from '../../helper/src/services/card-pulls/extraction-profile';
import lorePolicy from '../shared/public-lore/policy.js';
import helperLorePolicy from '../../helper/src/services/card-pulls/public-lore/policy.js';
import characterData from '../shared/vendor/character-data.js';
import waiterModule from '../shared/vendor/captureWaiter.js';
import separator from '../shared/vendor/separate.js';
import publicLore from '../shared/vendor/publiclore.js';
import {context as downloadContext} from '../shared/download-context';
import {context as helperDownloadContext} from '../../helper/src/services/card-pulls/download-context';
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync,readdirSync} from 'node:fs';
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
    },reload:async()=>{throw Error('Redundant reload must not run');},close:async()=>{calls.push('closePage');closedPages.add(page);if(options.closeLastClosesContext&&pages.every(p=>closedPages.has(p)))contextClosed=true;await options.onPageClose?.();},waitForTimeout:async()=>{},
      evaluate:async()=>rendered?{title:'Chat',body:'rendered',editors:1}:{title:'',body:'',editors:0}};
    pages.push(page);return page;
  };
  const page=makePage(options.renderedInitially);
  const ctx={pages:()=>[page],newPage:async()=>{calls.push('newPage');if(contextClosed)throw Error('Target page, context or browser has been closed');if(options.newPageError)throw Error(options.newPageError);created+=1;await options.beforeNewPage?.(created);return makePage(options.chatRetryRenders&&created>=1);},route:async()=>{calls.push('guard');}};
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
    capture:{BrowserManager:class {constructor(opts:any){calls.push('launch');capture=opts.onCapture;expect(opts.skipInitialNavigation).toBe(true);expect(opts.allowRequest('https://provider.invalid/v1/chat/completions','POST')).toBe(false);} async withBrowser(fn:any){try{return await fn(ctx);}finally{calls.push('closed');}}setPersonaOverride(persona:any,chat:any){calls.push('personaOverride');if(persona){expect(chat.id).toBe(ownedChatId(chatCount));expect(calls).toContain('verifyPersona');}}},requireLogin:async()=>{},getAvatarUrl:async()=>options.avatar||'',downloadAvatar:async()=>{calls.push('avatarDownload');return '';},openLogin:async()=>({loggedIn:true})},
    trigger:{fetchCharacter:async()=>{if(options.metadataError)throw Error('Metadata failed');return {...publicCard,scripts:(options.books||[]).map(attached),...(options.tags?{tags:options.tags}:{}),...(options.notes?{description:options.notes}:{}),showdefinition:!options.private,...(options.metadata||{})};},createChat:async(_page:any,_id:string,personaId:string)=>{expect(personaId).toBe('owned-persona');calls.push('createChat');if(options.createChatErrorAt===chatCount++)throw Error('Chat creation failed');return ownedChatId(chatCount);},getCaptureChat:async(_page:any,id:string)=>{calls.push('verifyPersona');if(options.personaMismatch)throw Error('Temporary persona not selected');return {id,greeting:{id:'first',text:'Hello {{user}}'}};},deleteChat:async(p:any,id:string)=>{expect(['owned-chat','owned-chat-follow-up','owned-chat-pass-3']).toContain(id);expect(p.url()).toBe(url);calls.push('deleteChat');return options.cleanupFalse?false:true;},sendMessage:async(_page:any,text:string)=>{calls.push('send');sent.push(text);sentPages.push(_page);sentChatUrls.push(_page.url());if(options.beforeSend)await options.beforeSend(sent.length-1);if(options.sendError||options.sendErrorAt===sent.length-1)throw Error('Send failed');if(options.skipCaptureAt===sent.length-1)return;capture(options.captureError?{error:'Persona protection failed'}:{payload:folded(options.payloads?.[sent.length-1]??options.payload??{messages:[{role: 'system',content: '<Source Persona>Exact description</Source Persona><UserPersona>Temporary persona</UserPersona><Scenario>Scenario</Scenario>Recovered lore'}]},sent.length-1,text)});}},
    profiles:{setRecoveryPath:(p:any,path:string)=>recovery.set(p,path),enterExtractionMode:async()=>{calls.push('enter');return {dummyServerId:'dummy'};},getApiSettings:async()=>({settings:{selected_proxy_config_id:options.badConfig?'original':'dummy',source:'proxy',generation_settings:{context_length:0}}}),restoreProfile:async(p:any)=>{expect(recovery.get(p)).toEndWith('profile-recovery.json');calls.push('restore');restores++;if(options.restoreError&&(options.repeatCleanupError||restores===1))throw Error(options.restoreError);}},
    personas:{createPersona:async()=>{calls.push('createPersona');return {id:'owned-persona',name:options.wrongPersonaName?'Nick':'{{user}}'};},deletePersona:async(p:any,id:string)=>{expect(id).toBe('owned-persona');expect(p.url()).toBe(url);calls.push('deletePersona');personaDeletes++;if(options.personaError&&(options.repeatCleanupError||personaDeletes===1))throw Error(options.personaError);return true;}},
    publicLore:{fetchPublicLorebook:async(_page:any,id:string,ref:any)=>options.fetchBook?options.fetchBook(id,ref):options.bookResponse??(options.books||[]).find((book:any)=>book.id===id)??{id,title:ref?.title||'',accessible:false,downloadState:'error',status:404,error:'Not found'},publicEntryContents:publicLore.publicEntryContents},
    // Most tests use a fixed system-message lore text; realLore reads it from the payload.
    data:characterData,
    separator:{extractCard:(payload:any)=>options.noDefinition?'':separator.extractCard(payload),extractScenario:separator.extractScenario,extractExample:separator.extractExample,extractFirstMessage:separator.extractFirstMessage,separate:separator.separate,separateLore:separator.separateLore,getSystemContent:separator.getSystemContent},waiterModule:options.waiterModule||waiterModule,
  };
  if(options.scriptRequest)modules.trigger.authedFetch=async(_page:any,...args:any[])=>{calls.push('scriptRequest');return options.scriptRequest(...args);};
  const directory=mkdtempSync(join(tmpdir(),'lumiverse-card-pulls-test-'));
  if(options.loreCheck)writeFileSync(join(directory,'lorebook-check.on'),'');
  return {engine:new (options.Engine||NativeExtractor)(directory,modules,60000,undefined,options.readAvatar,false,options.engineVersion||'fixture-engine-v1'),directory,calls,sent,sentPages,sentChatUrls};
}

const originalBook={id:'original',title:'Original lore',downloadState:'public',accessible:true,isPublic:true,isCodePublic:true,worldInfo:{entries:{0:{key:['Dunmere'],content:'Dunmere is a tide-locked harbor.',constant:false,probability:35,group:'location'}}}};
function diagnostic(f:any){const files=readdirSync(join(f.directory,'extraction-diagnostics'));expect(files).toHaveLength(1);return JSON.parse(readFileSync(join(f.directory,'extraction-diagnostics',files[0]),'utf8'));}
for(const [label,Engine,ctx,profile,policy] of [
  ['extension',NativeExtractor,downloadContext,JANITOR_EXTRACTION_PROFILE,lorePolicy],
  ['helper',HelperExtractor,helperDownloadContext,HELPER_PROFILE,helperLorePolicy],
] as const){
  test(label+': public extraction retains original data with no capture, ranking, or model call',async()=>{
    const f=fixture({Engine,metadata:{creator_name:' @HarborAuthor '},books:[originalBook],tags:[{name:'Female'}],ranker:()=>{throw Error('No ranking allowed');}});
    const result=await f.engine.extract(url,()=>{});
    expect(result.character.description).toBe('Exact description');
    expect(result.character.creator).toBe('@HarborAuthor');
    expect(result.character.firstMessage).toBe('First greeting');
    expect(result.character.alternateGreetings).toEqual(['Second greeting','Third greeting']);
    expect(result.character.tags).toEqual(['Female','tag']);
    expect(result.books).toHaveLength(1);expect(result.books[0].worldInfo).toEqual(originalBook.worldInfo);
    expect(result.loreRetrieval).toEqual({version:1,books:[{id:'original',title:'Original lore',state:'complete'}],attempted:false});
    expect(f.sent).toEqual([]);expect(f.calls).not.toContain('enter');expect(f.calls).not.toContain('createChat');expect(f.calls).not.toContain('rank');
    expect(result.captured).toBe(false);expect(result.ready).toBe(true);
    expect(result.extractionDiagnostics.analysisVersion).toBe('basic-extraction-v1');
    expect(result.extractionDiagnostics.submissionAttempts).toEqual([]);
    expect(result.extractionDiagnostics.benchmark).toBeUndefined();expect(result.keywordScan).toBeUndefined();
    expect(result.extractionDiagnostics.extractionProfile).toEqual(profile);
  });
  test(label+': hidden definition uses one protected probe and discards incidental prompt lore',async()=>{
    const f=fixture({Engine,private:true,books:[originalBook,{id:'closed',title:'Unavailable book',accessible:false,downloadState:'private'}]});
    const result=await f.engine.extract(url,()=>{});
    expect(f.sent).toEqual(['.']);expect(result.character.description).toBe('Exact description');
    expect(result.character.definitionSource).toBe('reconstructed');expect(result.books.map((book:any)=>book.kind)).toEqual(['public']);
    expect(JSON.stringify(result.books)).not.toContain('Recovered lore');
    expect(result.loreRetrieval.books.find((book:any)=>book.id==='closed').state).toBe('missing');
    for(const action of ['enter','createPersona','createChat','verifyPersona','personaOverride','deleteChat','deletePersona','restore','closed'])expect(f.calls).toContain(action);
    expect(f.calls.filter(action=>action==='createChat')).toHaveLength(1);
    expect(result.extractionDiagnostics.cleanup).toEqual({status:'restored',failures:[]});
    expect(result.extractionDiagnostics.submissionAttempts).toHaveLength(1);
    expect(result.extractionDiagnostics.submissionAttempts[0]).toMatchObject({phase:'definition',characters:1,sendCompleted:true,responseCaptured:true});
  });
  test(label+': retired recovery and benchmark requests reject before any browser/account work',async()=>{
    for(const [recover,mode]of [[true,'standard'],[true,'benchmark'],[false,'benchmark'],[false,'unknown'],[null,'standard']] as any[]){
      const f=fixture({Engine,private:true});
      await expect(f.engine.extract(url,()=>{},recover,mode)).rejects.toThrow('basic Janitor extractor');
      expect(f.calls).toEqual([]);expect(f.sent).toEqual([]);
    }
  });
  test(label+': hidden capture setting mismatch cleans up without persona or chat creation',async()=>{
    const f=fixture({Engine,private:true,badConfig:true});
    await expect(f.engine.extract(url,()=>{})).rejects.toThrow('no-provider capture settings');
    expect(f.calls).not.toContain('createPersona');expect(f.calls).not.toContain('createChat');expect(f.calls).toContain('restore');
    expect(diagnostic(f).cleanup.status).toBe('restored');
  });
  test(label+': failed send retires sender before cleanup and never retries submission',async()=>{
    const f=fixture({Engine,private:true,sendError:true,closeLastClosesContext:true});
    await expect(f.engine.extract(url,()=>{})).rejects.toThrow('Send failed');
    expect(f.sent).toEqual(['.']);for(const action of ['newPage','closePage','deleteChat','deletePersona','restore','closed'])expect(f.calls).toContain(action);
    const result=diagnostic(f);expect(result.outcome).toBe('failed');expect(result.cleanup.status).toBe('restored');
    expect(result.submissionAttempts[0].failure).toBe('send-or-capture-failed');
  });
  test(label+': stalled sender close still reaches restoration on the replacement page',async()=>{
    let release!:()=>void;const stalled=new Promise<void>(resolve=>{release=resolve;});
    const f=fixture({Engine,private:true,renderedInitially:true,sendError:true,onPageClose:()=>stalled});
    try{
      await expect(f.engine.extract(url,()=>{})).rejects.toThrow('Timed out retiring');
      for(const action of ['deleteChat','deletePersona','restore','closed'])expect(f.calls).toContain(action);
      expect(diagnostic(f).cleanup.status).toBe('restored');expect(f.sent).toEqual(['.']);
    }finally{release();}
  },12000);
  test(label+': late replacement cannot disrupt fallback account cleanup',async()=>{
    let release!:()=>void;const stalled=new Promise<void>(resolve=>{release=resolve;});
    const f=fixture({Engine,private:true,renderedInitially:true,sendError:true,beforeNewPage:(n:number)=>n===1?stalled:undefined});
    try{
      await expect(f.engine.extract(url,()=>{})).rejects.toThrow('Timed out retiring');
      expect(f.calls.filter(call=>call==='newPage')).toHaveLength(2);expect(diagnostic(f).cleanup.status).toBe('restored');
      const restored=f.calls.filter(call=>call==='restore').length;
      release();await new Promise(resolve=>setTimeout(resolve,5));
      expect(f.calls.filter(call=>call==='restore')).toHaveLength(restored);expect(f.calls.filter(call=>call==='closePage')).toHaveLength(2);
    }finally{release();}
  },12000);
  test(label+': unavailable cleanup pages report owned resources and settings as unrestored',async()=>{
    const f=fixture({Engine,private:true,renderedInitially:true,sendError:true,newPageError:'Browser is unavailable'});
    await expect(f.engine.extract(url,()=>{})).rejects.toThrow('settings recovery will be retried');
    expect(diagnostic(f).cleanup).toEqual({status:'failed',failures:['chat','persona','settings']});
    expect(f.calls).not.toContain('restore');expect(f.calls).not.toContain('deleteChat');expect(f.sent).toEqual(['.']);
  });
  test(label+': cancellation after send still cleans owned resources and fails the extraction',async()=>{
    let canceled=false;const f=fixture({Engine,private:true,beforeSend:()=>{canceled=true;}});
    await expect(ctx.run({source:'janitor',canceled:()=>canceled,active:true,pending:[]},()=>f.engine.extract(url,()=>{}))).rejects.toThrow('Download canceled');
    expect(f.sent).toEqual(['.']);for(const action of ['deleteChat','deletePersona','restore'])expect(f.calls).toContain(action);
    expect(diagnostic(f).cleanup.status).toBe('restored');
  });
  test(label+': malformed definition cannot produce a ready card and cleanup still runs',async()=>{
    const f=fixture({Engine,private:true,noDefinition:true});
    await expect(f.engine.extract(url,()=>{})).rejects.toThrow('complete character definition');
    expect(f.sent).toEqual(['.']);for(const action of ['deleteChat','deletePersona','restore'])expect(f.calls).toContain(action);
    expect(diagnostic(f).definitionCapture.captured).toBe(false);
  });
  test(label+': cleanup failure is surfaced and cannot return a successful card',async()=>{
    const f=fixture({Engine,private:true,cleanupFalse:true});
    await expect(f.engine.extract(url,()=>{})).rejects.toThrow('could not be removed');
    expect(f.calls).toContain('deletePersona');expect(f.calls).toContain('restore');
    expect(diagnostic(f).cleanup).toEqual({status:'failed',failures:['chat']});
  });
  test(label+': interrupted settings cleanup gets a fresh page retry',async()=>{
    const f=fixture({Engine,private:true,restoreError:'Execution context was destroyed'});
    const result=await f.engine.extract(url,()=>{});
    expect(f.calls.filter(action=>action==='restore')).toHaveLength(2);
    expect(result.extractionDiagnostics.cleanup.status).toBe('restored');expect(f.sent).toEqual(['.']);
  });
  test(label+': metadata failure or identity mismatch stops before capture',async()=>{
    for(const options of [{metadataError:true},{metadata:{id:'22222222-2222-2222-2222-222222222222'}}]){
      const f=fixture({Engine,private:true,...options});await expect(f.engine.extract(url,()=>{})).rejects.toThrow();
      expect(f.calls).not.toContain('enter');expect(f.sent).toEqual([]);
    }
  });
  test(label+': denied books stay missing; prior capture text is not consulted',async()=>{
    const f=fixture({Engine,books:[{id:'closed',title:'Closed',accessible:false,downloadState:'error',status:403,error:'HTTP 403'}]});
    // A prior complete copy must not become an implicit recovery input.
    mkdirSync(join(f.directory,'captures'));
    writeFileSync(join(f.directory,'captures','old.json'),JSON.stringify({source:'janitor-native',books:[{id:'public:closed',name:'Closed',kind:'public',visibility:'public',worldInfo:originalBook.worldInfo}]}));
    const result=await f.engine.extract(url,()=>{});
    expect(result.books).toEqual([]);expect(result.loreRetrieval.books[0].state).toBe('missing');expect(f.sent).toEqual([]);
  });
  test(label+': intact rows are retained only from the current response and labeled partial',async()=>{
    const f=fixture({Engine,books:[{id:'partial',title:'Partial',accessible:false,downloadState:'error',
      publicRecord:{id:'partial',is_public:true,is_code_public:true,script:[{key:['Dunmere'],content:'Dunmere is a tide-locked harbor.'},{key:['broken'],content:4}]}}]});
    const result=await f.engine.extract(url,()=>{});
    expect(result.books).toHaveLength(1);expect(result.books[0].kind).toBe('public-partial');
    expect(Object.values(result.books[0].worldInfo.entries)).toHaveLength(1);
    expect(result.loreRetrieval.books[0].state).toBe('partial');expect(f.sent).toEqual([]);
  });


  test(label+': a complete current metadata export survives a malformed separate download',async()=>{
    const id='embedded',rows=[{key:['Alder'],content:'Alder watches the harbor.'},{key:['Briar'],content:'Briar owns the ferry.'}];
    const f=fixture({Engine,metadata:{scripts:[{id,type:'lorebook',title:'Embedded',is_public:true,is_code_public:true,script:JSON.stringify(rows)}]},
      books:[{id,title:'Embedded',downloadState:'error',accessible:false,publicRecord:{id,script:[rows[0],{content:4}]}}]});
    const result=await f.engine.extract(url,()=>{});
    expect(result.books).toHaveLength(1);expect(result.books[0].kind).toBe('public');
    expect(Object.values<any>(result.books[0].worldInfo.entries).map(row=>row.content)).toEqual(rows.map(row=>row.content));
    expect(result.loreRetrieval.books[0].state).toBe('complete');expect(f.sent).toEqual([]);
  });
  test(label+': when all current exports are partial, only the most intact export is retained',async()=>{
    const id='partial-current';
    const f=fixture({Engine,metadata:{scripts:[{id,type:'lorebook',script:[{content:'Metadata A'},{content:'Metadata B'},{content:7}]}]},
      books:[{id,downloadState:'error',accessible:false,publicRecord:{id,script:[{content:'Response C'},{content:4}]}}]});
    const result=await f.engine.extract(url,()=>{});
    expect(result.books[0].kind).toBe('public-partial');
    expect(Object.values<any>(result.books[0].worldInfo.entries).map(row=>row.content)).toEqual(['Metadata A','Metadata B']);
    expect(JSON.stringify(result.books)).not.toContain('Response C');
  });
  test(label+': a confirmed public empty current export is complete, while unknown empty remains missing',async()=>{
    for(const confirmed of [true,false]){
      const id='empty-current',visibility=confirmed?{is_public:true,is_code_public:true}:{};
      const f=fixture({Engine,metadata:{scripts:[{id,type:'lorebook',script:[],...visibility}]},
        books:[{id,downloadState:'error',accessible:false}]});
      const result=await f.engine.extract(url,()=>{});
      expect(result.books.length).toBe(confirmed?1:0);
      expect(result.loreRetrieval.books[0].state).toBe(confirmed?'complete':'missing');
      if(confirmed)expect(result.books[0].worldInfo.entries).toEqual({});
    }
  });
  test(label+': an empty ordinary response with unknown visibility remains missing before metadata fallback',async()=>{
    const id='empty-response';
    const f=fixture({Engine,metadata:{scripts:[{id,type:'lorebook',script:[{content:'Metadata must not override an unconfirmed empty response.'}]}]},
      books:[{id,downloadState:'public',accessible:true,worldInfo:{entries:{}}}]});
    const result=await f.engine.extract(url,()=>{});
    expect(result.books).toEqual([]);expect(result.loreRetrieval.books[0].state).toBe('missing');
  });
  test(label+': denied or mismatched downloads cannot unlock a current metadata export',async()=>{
    for(const bookResponse of [
      {id:'embedded-denied',status:401},{id:'embedded-denied',status:403},{id:'different'},
    ]){
      const f=fixture({Engine,metadata:{scripts:[{id:'embedded-denied',type:'lorebook',script:[{content:'Must not import'}]}]},bookResponse});
      const result=await f.engine.extract(url,()=>{});
      expect(result.books).toEqual([]);expect(result.loreRetrieval.books[0].state).toBe('missing');
    }
  });
  test(label+': strict visibility never salvages an unknown current metadata export',async()=>{
    const previous=policy.enforceLoreVisibility;policy.enforceLoreVisibility=true;
    try{
      for(const kind of ['metadata','response']){
        const id='unknown-current',rows=[{content:'Unknown visibility'}];
        const f=fixture({Engine,metadata:{scripts:[{id,type:'lorebook',...(kind==='metadata'?{script:rows}:{})}]},
          books:[{id,downloadState:'error',accessible:false,...(kind==='response'?{publicRecord:{id,script:rows}}:{})}]});
        const result=await f.engine.extract(url,()=>{});
        expect(result.books).toEqual([]);expect(result.loreRetrieval.books[0].state).toBe('missing');
      }
      const f=fixture({Engine,metadata:{scripts:[{id:'confirmed-current',type:'lorebook',is_public:true,is_code_public:true,script:[{content:'Confirmed visibility'}]}]},
        books:[{id:'confirmed-current',downloadState:'error',accessible:false}]});
      expect((await f.engine.extract(url,()=>{})).books).toHaveLength(1);
    }finally{policy.enforceLoreVisibility=previous;}
  });
  test(label+': executable metadata sharing an ID is not treated as an embedded lore export',async()=>{
    const id='mixed-current',f=fixture({Engine,metadata:{scripts:[{id,type:'lorebook'},{id,type:'advanced',script:[{content:'Not lore'}]}]},
      books:[{id,downloadState:'error',accessible:false}]});
    const result=await f.engine.extract(url,()=>{});
    expect(result.books).toEqual([]);expect(result.loreRetrieval.books[0].state).toBe('missing');
  });

  test(label+': a denied response cannot salvage even plausible structured rows',async()=>{
    for(const status of [401,403]){
      const f=fixture({Engine,books:[{id:'denied',title:'Denied',downloadState:'error',status,accessible:false,publicRecord:{id:'denied',script:[{content:'Must not import this response body.'}]}}]});
      const result=await f.engine.extract(url,()=>{});
      expect(result.books).toEqual([]);expect(result.loreRetrieval.books[0].state).toBe('missing');
      expect(f.sent).toEqual([]);
    }
  });
  test(label+': a mismatched download identity cannot supply a book or salvage rows',async()=>{
    for(const bookResponse of [
      {...originalBook,id:'another'},
      {...originalBook,publicRecord:{id:'another',script:[{content:'Wrong record'}]}},
    ]){
      const f=fixture({Engine,books:[originalBook],bookResponse});
      const result=await f.engine.extract(url,()=>{});
      expect(result.books).toEqual([]);expect(result.loreRetrieval.books[0].state).toBe('missing');
      expect(result.notices.join(' ')).toContain('different or invalid book');
    }
  });
  test(label+': an explicit script response cannot masquerade as structured lore',async()=>{
    const f=fixture({Engine,books:[originalBook],bookResponse:{...originalBook,publicRecord:{id:originalBook.id,type:'advanced',script:[{content:'Not an ordinary book'}]}}});
    const result=await f.engine.extract(url,()=>{});
    expect(result.books).toEqual([]);expect(result.loreRetrieval.books).toEqual([]);
    expect(result.scripts).toHaveLength(1);expect(f.sent).toEqual([]);
  });
  test(label+': source limiting stops extraction before capture and does not salvage body text',async()=>{
    const f=fixture({Engine,private:true,books:[{id:'limited',status:429,downloadState:'error',accessible:false,publicRecord:{id:'limited',script:[{content:'Do not import'}]}}]});
    await expect(ctx.run({source:'janitor',canceled:()=>false,active:true,pending:[]},()=>f.engine.extract(url,()=>{}))).rejects.toThrow('limiting requests');
    expect(f.calls).not.toContain('enter');expect(f.sent).toEqual([]);
  });
  test(label+': ambiguous prompt markers remain visible as notices without imported raw lore',async()=>{
    const f=fixture({Engine,private:true,payload:{messages:[{role:'system',content:'<Source Persona>Exact description</Source Persona><UnclosedPersona>Ambiguous text'}]}});
    const result=await f.engine.extract(url,()=>{});
    expect(result.notices.join(' ')).toContain('persona markers could not be matched');
    expect(result.books).toEqual([]);expect(f.sent).toEqual(['.']);
  });

  test(label+': executable attachments are preserved as inert source, never lore entries',async()=>{
    const id='33333333-3333-3333-3333-333333333333',source='export default () => "inert";';
    const f=fixture({Engine,books:[{id,title:'Script',attachmentType:'advanced'}],scriptRequest:()=>({status:200,body:JSON.stringify({id,type:'advanced',title:'Script',script:source,is_public:true,is_code_public:true})})});
    const result=await f.engine.extract(url,()=>{});
    expect(result.books).toEqual([]);expect(result.loreRetrieval.books).toEqual([]);
    expect(result.scripts[0].source.text).toBe(source);expect(result.scripts[0].state).toBe('retrieved');expect(f.sent).toEqual([]);
  });
  test(label+': loaded portrait and authored alternate greetings survive hidden capture',async()=>{
    const image='data:image/webp;base64,UklGRg==',requests:string[]=[];
    const f=fixture({Engine,private:true,metadataAvatar:'correct.webp',readAvatar:async(value:string)=>{requests.push(value);return image;}});
    const result=await f.engine.extract(url,()=>{});
    expect(requests).toEqual(['https://ella.janitorai.com/bot-avatars/correct.webp?width=1200']);
    expect(result.character.avatarBase64).toBe(image);expect(result.character.alternateGreetings).toEqual(['Second greeting','Third greeting']);
  });
  test(label+': basic reliability canonicalizes duplicate script references before storing source',async()=>{
    const id='aabbccdd-aabb-4abc-8def-aabbccddeeff',source='x'.repeat(1024*1024);let requests=0;
    const f=fixture({Engine,metadata:{scripts:Array.from({length:20},(_,n)=>({id:n%2?id:id.toUpperCase(),type:'advanced'}))},scriptRequest:()=>{requests++;return {status:200,body:JSON.stringify({id,type:'advanced',script:source})};}});
    const result=await f.engine.extract(url,()=>{});
    expect(requests).toBe(1);expect(result.scripts).toHaveLength(1);expect(result.scripts[0].source.text).toBe(source);
    expect(Buffer.byteLength(JSON.stringify(result.scripts))).toBeLessThan(8*1024*1024);
  });
  test(label+': basic reliability retains a reclassified script response without a second fetch',async()=>{
    const id='aabbccdd-aabb-4abc-8def-aabbccddeeff',source='\uFEFF// untouched é 🌙\r\nglobalThis.DO_NOT_EXECUTE = true;\r\n';let reads=0;
    const f=fixture({Engine,metadata:{scripts:[{id:id.toUpperCase(),type:'lorebook'},{id,type:'advanced'}]},
      fetchBook:(requested:string,ref:any)=>publicLore.fetchPublicLorebook({evaluate:async()=>{reads++;return {status:200,body:JSON.stringify({id,type:'advanced',script:source})};}},requested,ref),
      scriptRequest:()=>{reads++;throw Error('Second download failed');}});
    const result=await f.engine.extract(url,()=>{});
    expect(result.scripts[0]?.source?.text).toBe(source);expect(result.scripts).toHaveLength(1);expect(reads).toBe(1);
    expect((globalThis as any).DO_NOT_EXECUTE).toBeUndefined();expect(result.books).toEqual([]);
  });
  test(label+': basic reliability bounds ordinary attachment requests and retains completed books',async()=>{
    let calls=0;
    const f=fixture({Engine,metadata:{scripts:Array.from({length:66},(_,n)=>({id:'book-'+n,type:'lorebook'}))},fetchBook:(id:string,ref:any)=>{
      calls++;expect(ref.limits).toMatchObject({maxBytes:16*1024*1024,strictUtf8:true});expect(ref.limits.timeoutMs).toBeLessThanOrEqual(30000);
      return {...originalBook,id};
    }});
    const result=await f.engine.extract(url,()=>{});
    expect(calls).toBe(64);expect(result.books).toHaveLength(64);expect(result.loreRetrieval.books.slice(64).map((row:any)=>row.state)).toEqual(['missing','missing']);
    expect(result.notices.join(' ')).toContain('limit');expect(f.sent).toEqual([]);
  });
}
test('basic URL and request guards preserve source binding and block provider generation',()=>{
  expect(janitorUrl(url+'_title?tracking=yes').url).toBe(url);
  for(const target of ['http://127.0.0.1/a',url.replace('janitorai.com','janitorai.com.evil.test')])expect(()=>janitorUrl(target)).toThrow();
  for(const target of ['https://openrouter.ai/api/v1/chat/completions','http://127.0.0.1:1234/v1/chat/completions','https://janitorai.com/hampter/generate'])expect(allowCaptureRequest(target,'POST')).toBe(false);
  expect(allowCaptureRequest('https://janitorai.com/generateAlpha','POST')).toBe(true);
  expect(allowCaptureRequest('https://janitorai.com/hampter/chats','POST')).toBe(true);
  expect(allowLoginRequest('https://janitorai.com/hampter/chats','POST')).toBe(false);
  expect(allowLoginRequest('https://example.supabase.co/auth/v1/token','POST')).toBe(true);
});
test('basic engine source has no advanced runtime imports and both mirrors match',()=>{
  const root=new URL('../shared/basic-engine.ts',import.meta.url),helper=new URL('../../helper/src/services/card-pulls/basic-engine.ts',import.meta.url);
  const text=readFileSync(root,'utf8');expect(text).toBe(readFileSync(helper,'utf8'));
  expect(text).not.toMatch(/from ['"].*recovery-(?:planner|assist|evidence|diagnostic|benchmark|follow-up|third-pass|context|keyword)/);
  expect(text).not.toContain('rankCardKeywords');expect(text).not.toContain('createAssist');
});
