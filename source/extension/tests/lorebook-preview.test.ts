import {test,expect} from 'bun:test';
import * as extension from '../shared/lorebook-preview';
import * as helper from '../../helper/src/services/card-pulls/lorebook-preview';
import {janitorPageInfo} from '../shared/page-info';
import {janitorPageInfo as helperPageInfo} from '../../helper/src/services/card-pulls/page-info';
import {NativeExtractor} from '../shared/basic-engine';
import {NativeExtractor as HelperExtractor} from '../../helper/src/services/card-pulls/basic-engine';
import lorePolicy from '../shared/public-lore/policy.js';
import helperLorePolicy from '../../helper/src/services/card-pulls/public-lore/policy.js';
import {mkdtempSync,readFileSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const id='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222',cardId='33333333-3333-4333-8333-333333333333';
const cardUrl='https://janitorai.com/characters/'+cardId;
const store=(value:any)=>'window.mbxM.push(JSON.parse('+JSON.stringify(JSON.stringify(value))+'));';
const page=(content='<h2>Harbor city</h2><p>Authored detail.</p>')=>store({page:{script:{id,type:'lorebook'},scriptPublishedContent:{content}}});
const entry={name:'Harbor',keys:['Harbor'],content:'The harbor closes at dusk.',group:'places',probability:35};
const exported=(extra:any={})=>JSON.stringify({id,type:'lorebook',title:'Harbor book',is_public:true,is_code_public:true,script:JSON.stringify([entry]),...extra});
const attachment={id,title:'Attached book',url:'https://janitorai.com/scripts/'+id,visibility:'unknown' as const,kind:'lorebook' as const};
test('both preview adapters retain explicit private-card precedence without the obsolete public-only extractor notice',()=>{
 for(const info of [janitorPageInfo,helperPageInfo])for(const privateFlags of [{is_public:false},{is_private:true}]){
  const result=info({name:'Private fixture',showdefinition:true,personality:'Not for preview',scenario:'Private scene',...privateFlags},cardUrl,[]);
  expect(result.definitionPublic).toBe(false);expect(result.definitionHtml).toBe('');expect(result.scenarioHtml).toBe('');
  expect(result.notice??'').not.toContain('Extraction requires a public');
 }
});
for(const [label,api,info,Engine,policy]of [
  ['extension',extension,janitorPageInfo,NativeExtractor,lorePolicy],
  ['helper',helper,helperPageInfo,HelperExtractor,helperLorePolicy],
] as const){
  test(label+': card info exposes typed, bounded and deduplicated lorebook references only',()=>{
    const metadata={name:'Card',showdefinition:false,scripts:[
      {id:id.toUpperCase(),type:'lorebook',title:'Harbor',description:'<p>Sea &amp; sky</p>',is_public:true,is_code_public:false},
      {id,type:'lorebook',title:'Duplicate'},
      {id:other,type:'advanced',title:'Executable'},
      {id:'https://evil.invalid',type:'lorebook',title:'Bad ID'},
    ]};
    const result=info(metadata,cardUrl,[]);
    expect(result.lorebooks).toEqual([{id,title:'Harbor',description:'Sea & sky',canOpen:true,url:'https://janitorai.com/scripts/'+id,visibility:'public',codePublic:false,kind:'lorebook'}]);
    expect(result.lorebooks[0]).not.toHaveProperty('entryCount');expect(result.lorebooks[0]).not.toHaveProperty('owner');
    expect(api.janitorAttachedLorebooks({scripts:[{id,type:'lorebook'},{id,type:'script'}]})).toEqual([]);
    expect(api.janitorAttachedLorebooks({scripts:[{id,type:'lorebook'}]})[0].visibility).toBe('unknown');
    const many=Array.from({length:120},(_,i)=>({id:i.toString(16).padStart(8,'0')+'-1111-4111-8111-111111111111',type:'lorebook'}));
    expect(api.janitorAttachedLorebooks({scripts:many})).toHaveLength(100);
  });
  test(label+': lists scripts separately, deduplicates and drops ambiguous IDs',()=>{
    const lists=info({name:'Mixed',scripts:[{id,type:'advanced',title:'Weather clock',is_public:true},{id,type:'script',is_code_public:false},{id:other,type:'LOREBOOK'},{id:other,type:'advanced'},{id:cardId,type:'unsupported'}]},cardUrl,[]);
    expect(lists.lorebooks).toEqual([]);expect(lists.scripts).toEqual([{id,title:'Weather clock',kind:'script',canOpen:true,visibility:'public',codePublic:false,url:'https://janitorai.com/scripts/'+id}]);
  });
  test(label+': script reader shows About and literal public source, respecting changes in access',async()=>{
    const ref={...attachment,kind:'script' as const},source='const example = "<b>literal</b>";';
    const about=(flags:any)=>store({page:{script:{id,type:'advanced',...flags},scriptPublishedContent:{content:'<p>Weather clock.</p>'}}});
    const flags={is_public:true,is_code_public:true};
    async function read(pageBody:string,exportOverrides:any={},input=ref){
      const urls:string[]=[];
      const result=await api.readJanitorLorebookPreview(input,async url=>{urls.push(url);return {status:200,body:url.includes('/hampter/')?JSON.stringify({id,type:'advanced',script:source,...flags,...exportOverrides}):pageBody};});
      return {result,urls};
    }
    const ok=await read(about(flags));expect(ok.urls).toHaveLength(2);expect(ok.result).toMatchObject({kind:'script',rawSource:source,pageAvailable:true,visibility:'public',codePublic:true});expect(ok.result.descriptionHtml).toContain('Weather clock');expect(ok.result).not.toHaveProperty('rawJson');expect(ok.result).not.toHaveProperty('entryCount');
    for(const f of [{},{is_public:true},{is_public:false,is_code_public:true},{is_public:true,is_code_public:false}]){
      const item=await read(about(f));expect(item.urls).toHaveLength(1);expect(item.result.descriptionHtml).toContain('Weather clock');expect(item.result.rawSource).toBeUndefined();
    }
    for(const override of [{id:other},{type:'lorebook'},{is_public:false},{is_code_public:false}]){
      const item=await read(about(flags),override);expect(item.result.rawSource).toBeUndefined();if(override.is_public===false)expect(item.result.visibility).toBe('private');if(override.is_code_public===false)expect(item.result.codePublic).toBe(false);
    }
    const mismatch=await read(page(),{},{...ref,visibility:'public',codePublic:true} as any);expect(mismatch.urls).toHaveLength(1);expect(mismatch.result.rawSource).toBeUndefined();
    for(const status of [401,403,404,410]){
      let calls=0;const blocked=await api.readJanitorLorebookPreview({...ref,visibility:'public',codePublic:true},async()=>{calls++;return {status,body:''};});
      expect(calls).toBe(1);expect(blocked.rawSource).toBeUndefined();
    }
    const fallback=await read('',{},{...ref,description:'Clock <b>town</b>'} as any);expect(fallback.result.descriptionHtml).toBe('<p>Clock &lt;b&gt;town&lt;/b&gt;</p>');
  });
  test(label+': missing published prose is quiet for books and scripts, and a listing description remains readable',async()=>{
    for(const kind of ['script','lorebook'] as const){
      const html=store({script:{id,type:kind==='script'?'advanced':'lorebook'}});
      expect(api.parseLorebookAbout(html,id,kind).notice).toBeUndefined();
      for(const status of [404,410,503]){
        const result=await api.readJanitorLorebookPreview({...attachment,kind,description:'Listing'},async url=>url.includes('/hampter/')?{status:403,body:''}:{status,body:''});
        expect(result.descriptionHtml).toBe('<p>Listing</p>');expect((result.notice??'').includes('published description')).toBe(status===503);
      }
      for(const description of [undefined,'Listing <summary>']){
        const result=await api.readJanitorLorebookPreview({...attachment,kind,description},async url=>url.includes('/hampter/')?{status:403,body:''}:{status:200,body:html});
        expect(result.pageAvailable).toBe(!!description);expect(result.descriptionHtml).toBe(description?'<p>Listing &lt;summary&gt;</p>':'');
        expect(result.notice??'').not.toContain('No readable published description');
        if(kind==='lorebook')expect(result.notice).toContain('403');
      }
    }
  });
  test(label+': script reader cannot open a book or an unrelated script by ID',async()=>{
    for(const scripts of [[{id,type:'lorebook'}],[{id:other,type:'advanced'}]]){
      const f=engineFixture({id:cardId,name:'Card',scripts});
      try{await expect(f.engine.lorebookPage(cardUrl,id,()=>{},'script')).rejects.toThrow('not attached');expect(f.requests).toEqual([]);}
      finally{await f.engine.closeBrowse();}
    }
  });
  test(label+': rich About parsing preserves images, formatting, and descriptions longer than 200k',()=>{
    const prose='<h2>Harbor city</h2><img src="https://janitorsunite.b-cdn.net/map.png"><p>'+('lore '.repeat(50000))+'</p>';
    const result=api.parseLorebookAbout(page(prose),id);
    expect(result.pageAvailable).toBe(true);expect(result.descriptionHtml.length).toBeGreaterThan(200000);
    expect(result.descriptionHtml).toContain('<h2>Harbor city</h2>');expect(result.descriptionHtml).toContain('map.png');
    expect(result.notice).toBeUndefined();
    expect(api.parseLorebookAbout(page('<img src="https://janitorsunite.b-cdn.net/map.png">'),id).pageAvailable).toBe(true);
  });
  test(label+': About content requires matching identity and never crosses separate stores',()=>{
    for(const html of [
      store({script:{id:other},scriptPublishedContent:{content:'Wrong book'}}),
      store({scriptPublishedContent:{content:'Idless prose'}}),
      store({script:{id}})+store({scriptPublishedContent:{content:'Cross-store prose'}}),
      store({script:{id},scriptPublishedContent:{script_id:other,content:'Contradiction'}}),
      store({script:{id,type:'advanced'},scriptPublishedContent:{content:'Executable page'}}),
    ])expect(api.parseLorebookAbout(html,id).pageAvailable).toBe(false);
    expect(api.parseLorebookAbout(store({metadata:{script:{id}},page:{scriptPublishedContent:{content:'Same store'}}}),id).descriptionHtml).toContain('Same store');
  });
  test(label+': conflicting descriptions and malicious JavaScript stores are not evaluated',()=>{
    const result=api.parseLorebookAbout(page('First')+page('Second'),id);
    expect(result.pageAvailable).toBe(false);expect(result.notice).toContain('conflicting');
    (globalThis as any).__lorebookPreviewExecuted=false;
    expect(api.parseLorebookAbout('window.mbxM.push((globalThis.__lorebookPreviewExecuted=true,{}));',id).pageAvailable).toBe(false);
    expect((globalThis as any).__lorebookPreviewExecuted).toBe(false);
    delete (globalThis as any).__lorebookPreviewExecuted;
  });
  test(label+': description rendering is bounded and reports truncation',()=>{
    const result=api.parseLorebookAbout(page('A'.repeat(1000100)),id);
    expect(result.descriptionHtml.length).toBeLessThanOrEqual(1000000);
    expect(result.notice).toContain('preview size limit');
    expect(api.parseLorebookAbout('x'.repeat(api.LOREBOOK_PREVIEW_LIMITS.responseBytes+1),id).pageAvailable).toBe(false);
  });
  test(label+': raw export contains original entry data without the API envelope',()=>{
    const result=api.parseLorebookExport(exported({access_token:'PRIVATE_TOKEN',owner:{email:'PRIVATE_EMAIL'},api_key:'PRIVATE_KEY'}),attachment);
    expect(JSON.parse(result.rawJson!)).toEqual([entry]);expect(result.entryCount).toBe(1);
    for(const marker of ['PRIVATE_TOKEN','PRIVATE_EMAIL','PRIVATE_KEY'])expect(JSON.stringify(result)).not.toContain(marker);
    expect(result.visibility).toBe('public');expect(result.codePublic).toBe(true);
  });
  test(label+': raw parser rejects wrong identity, executable source, and unsupported entry data',()=>{
    for(const body of [
      exported({id:other}),exported({id:undefined}),exported({type:'advanced'}),
      exported({script:'globalThis.__lorebookPreviewExecuted=true'}),
      exported({script:JSON.stringify([{code:'Not a lore entry'}])}),
      exported({script:JSON.stringify(Array.from({length:10001},()=>entry))}),
    ])expect(api.parseLorebookExport(body,attachment).rawJson).toBeUndefined();
    expect(api.parseLorebookExport(exported({script:{entries:{a:entry}}}),attachment).entryCount).toBe(1);
  });
  test(label+': public-page badge and private-code policy are independent',()=>{
    const known=api.janitorAttachedLorebooks({scripts:[{id,type:'lorebook',is_public:true,is_code_public:false}]})[0];
    expect(known.visibility).toBe('public');expect(known.codePublic).toBe(false);
    const previous=policy.enforceLoreVisibility;policy.enforceLoreVisibility=true;
    try{
      const result=api.parseLorebookExport(exported({is_public:true,is_code_public:false}),known);
      expect(result.visibility).toBe('public');expect(result.codePublic).toBe(false);expect(result.rawJson).toBeUndefined();
    }finally{policy.enforceLoreVisibility=previous;}
    expect(api.parseLorebookExport(exported({is_code_public:false,script:'[]'}),attachment).entryCount).toBeUndefined();
    expect(api.parseLorebookExport(exported({script:'[]'}),attachment).entryCount).toBe(0);
  });
  test(label+': lorebook About permissions survive unavailable or incomplete export metadata',async()=>{
    for(const flag of [false,true])for(const exportResponse of [{status:403,body:''},{status:200,body:exported({is_code_public:undefined})}]){
      const html=store({page:{script:{id,type:'lorebook',is_public:true,is_code_public:flag},scriptPublishedContent:{content:'<p>Published description.</p>'}}});
      expect(api.parseLorebookAbout(html,id)).toMatchObject({visibility:'public',codePublic:flag,pageAvailable:true});
      const result=await api.readJanitorLorebookPreview({...attachment,visibility:'public'},async url=>url.includes('/hampter/')?exportResponse:{status:200,body:html});
      expect(result.codePublic).toBe(flag);expect(result.pageAvailable).toBe(true);
    }
    const privatePage=store({script:{id,type:'lorebook',is_public:true,is_code_public:false}});
    const result=await api.readJanitorLorebookPreview(attachment,async url=>url.includes('/hampter/')?{status:200,body:exported()}:{status:200,body:privatePage});
    expect(result.codePublic).toBe(false);
  });
  test(label+': unrelated page metadata and export failures cannot invent code permissions',async()=>{
    for(const record of [{id:other,type:'lorebook',is_code_public:true},{id,type:'advanced',is_code_public:true},{type:'lorebook',is_code_public:true}]){
      expect(api.parseLorebookAbout(store({script:record}),id).codePublic).toBeUndefined();
    }
    const result=await api.readJanitorLorebookPreview(attachment,async url=>url.includes('/hampter/')?{status:403,body:''}:{status:200,body:page('Code is private — authored prose, not a permission flag')});
    expect(result.codePublic).toBeUndefined();
  });
  test(label+': deeply nested authored extension fields cannot expand into an unbounded pretty print',()=>{
    const body='{"id":"'+id+'","type":"lorebook","script":[{"content":"A","nested":'+'['.repeat(20000)+'0'+']'.repeat(20000)+'}]}';
    const result=api.parseLorebookExport(body,attachment);
    expect(typeof result.rawJson).toBe('string');expect(result.rawJson!.length).toBeLessThan(body.length);expect(result.rawJson).not.toContain('\n');
  });
  test(label+': reader shows public About when raw code is denied, with only bounded GETs',async()=>{
    const calls:any[]=[],known=api.janitorAttachedLorebooks({scripts:[{id,type:'lorebook',title:'Harbor',is_public:true,is_code_public:false}]})[0];
    const result=await api.readJanitorLorebookPreview(known,async(url,init,limits)=>{
      calls.push({url,init,limits});return url.includes('/hampter/')?{status:403,body:'SECRET_ERROR'}:{status:200,body:page()};
    });
    expect(result.visibility).toBe('public');expect(result.codePublic).toBe(false);expect(result.pageAvailable).toBe(true);
    expect(result.rawJson).toBeUndefined();expect(result.entryCount).toBeUndefined();expect(result.notice).toBeUndefined();
    expect(JSON.stringify(result)).not.toContain('SECRET_ERROR');expect(calls).toHaveLength(2);
    for(const call of calls){expect(call.init.method).toBe('GET');expect(call.limits).toEqual({timeoutMs:6000,maxBytes:4*1024*1024,strictUtf8:true});}
  });
  test(label+': only confirmed private code suppresses export 403/404 notices',async()=>{
    for(const status of [403,404])for(const codePublic of [false,true,undefined])for(const origin of ['listing','page']){
      const flag=codePublic===undefined?{}:{is_code_public:codePublic};
      const ref={...attachment,visibility:'public' as const,...(origin==='listing'?{codePublic}:{})};
      const html=store({page:{script:{id,type:'lorebook',is_public:true,...(origin==='page'?flag:{})},scriptPublishedContent:{content:'<p>Published description.</p>'}}});
      const result=await api.readJanitorLorebookPreview(ref,async url=>url.includes('/hampter/')?{status,body:''}:{status:200,body:html});
      expect(result.codePublic).toBe(codePublic);expect(result.pageAvailable).toBe(true);
      expect(result.descriptionHtml).toContain('Published description.');expect(result.rawJson).toBeUndefined();
      if(codePublic===false)expect(result.notice).toBeUndefined();
      else expect(result.notice).toContain('HTTP '+status);
    }
  });
  test(label+': private code keeps unrelated export and About failures visible',async()=>{
    const ref={...attachment,visibility:'public' as const,codePublic:false};
    for(const status of [401,500]){
      const result=await api.readJanitorLorebookPreview(ref,async url=>url.includes('/hampter/')?{status,body:''}:{status:200,body:page()});
      expect(result.notice).toContain('HTTP '+status);
    }
    const timeout=await api.readJanitorLorebookPreview(ref,async url=>{if(url.includes('/hampter/'))throw Error('Timeout');return {status:200,body:page()};});
    expect(timeout.notice).toBe('The raw entry export could not be read.');
    const aboutFailure=await api.readJanitorLorebookPreview(ref,async url=>({status:url.includes('/hampter/')?404:403,body:''}));
    expect(aboutFailure.notice).toBe('The published description is unavailable (HTTP 403).');
    expect(aboutFailure.pageAvailable).toBe(false);
  });
  test(label+': raw-only results remain available when About is unavailable',async()=>{
    const result=await api.readJanitorLorebookPreview(attachment,async(url)=>url.includes('/hampter/')?{status:200,body:exported()}:{status:404,body:'missing'});
    expect(result.pageAvailable).toBe(false);expect(result.descriptionHtml).toBe('');expect(result.entryCount).toBe(1);expect(JSON.parse(result.rawJson!)).toEqual([entry]);
  });
  test(label+': API description can supply a rich fallback without exporting unrelated fields',async()=>{
    const result=await api.readJanitorLorebookPreview(attachment,async(url)=>url.includes('/hampter/')?{status:200,body:exported({description:'<p>Fallback</p><img src="https://janitorsunite.b-cdn.net/map.png">'})}:{status:404,body:'missing'});
    expect(result.pageAvailable).toBe(true);expect(result.descriptionHtml).toContain('map.png');
  });
  test(label+': rate limiting stops subsequent requests and propagates a fixed error',async()=>{
    for(const response of [()=>({status:429,body:'SECRET_BODY'}),()=>{throw Error('AUTHED_FETCH_FAILED|phase=body|reason=aborted|errorName=AbortError|httpStatus=429 SECRET');}]){
      let calls=0;await expect(api.readJanitorLorebookPreview(attachment,async()=>{calls++;return response();})).rejects.toMatchObject({status:429});
      expect(calls).toBe(1);
    }
  });
  test(label+': request failures do not leak response bodies or exception details',async()=>{
    const result=await api.readJanitorLorebookPreview(attachment,async()=>{throw Error('SECRET_TOKEN in source body');});
    expect(result.rawJson).toBeUndefined();expect(result.pageAvailable).toBe(false);expect(JSON.stringify(result)).not.toContain('SECRET_TOKEN');
  });
  function engineFixture(meta:any,profile:any={id:other},profileStatus=200){
    const calls:string[]=[],requests:any[]=[],directory=mkdtempSync(join(tmpdir(),'card-pulls-lorebook-preview-'));let currentUrl='';
    const pageObject={url:()=>currentUrl,isClosed:()=>false,goto:async(url:string)=>{calls.push('navigate');currentUrl=url;return {status:()=>200};},close:async()=>{calls.push('closePage');}};
    const ctx={pages:()=>[pageObject],newPage:async()=>pageObject};
    const modules={
      capture:{BrowserManager:class{
        constructor(options:any){calls.push('launch');expect(options.allowRequest('https://janitorai.com/hampter/script/'+id,'GET')).toBe(true);expect(options.allowRequest('https://janitorai.com/hampter/chats','POST')).toBe(false);}
        async withBrowser(fn:any){return fn(ctx);}async dispose(){calls.push('dispose');}
      },requireLogin:async()=>{calls.push('login');}},
      trigger:{fetchCharacter:async(_page:any,requested:string,limits:any)=>{calls.push('metadata');expect(requested).toBe(cardId);expect(limits.maxBytes).toBe(4*1024*1024);return meta;},
        authedFetch:async(_page:any,url:string,init:any,limits:any)=>{requests.push({url,init,limits});if(url.endsWith('/profiles/mine'))return {status:profileStatus,body:JSON.stringify(profile)};return {status:200,body:url.includes('/hampter/')?exported():page()};}},
      profiles:{enterExtractionMode:()=>{throw Error('Capture must not start');}},
    };
    return {engine:new Engine(directory,modules),calls,requests,directory};
  }
  test(label+': book and script navigation follows attachment visibility and viewer ownership',()=>{
    for(const type of ['lorebook','advanced']){
      const refs=(rows:any[],viewer?:string)=>{const lists=api.janitorAttachments({creator_id:cardId,scripts:rows},viewer);return [...lists.lorebooks,...lists.scripts][0];};
      const row={id,type,user_id:other,is_public:false,is_code_public:true};
      for(const viewer of [undefined,'',cardId]){
        const item=refs([row],viewer);expect(item.canOpen).toBe(false);expect(item.url).toBeUndefined();expect(item).not.toHaveProperty('user_id');
      }
      expect(refs([row],other)).toMatchObject({canOpen:true,visibility:'private',url:attachment.url});
      expect(refs([{...row,is_public:true,is_code_public:false}])).toMatchObject({canOpen:true,visibility:'public'});
      expect(refs([{id,type}]).canOpen).toBe(false);expect(refs([row,{...row,user_id:cardId}],other).canOpen).toBe(false);
    }
  });
  test(label+': a direct request rechecks private ownership against the current account before opening About',async()=>{
    for(const type of ['lorebook','advanced']){
      const kind=type==='advanced'?'script':'lorebook';
      const meta={id:cardId,name:'Example',creator_id:cardId,scripts:[{id,type,user_id:other,is_public:false}]};
      for(const [profile,status,allowed] of [[{id:cardId},200,false],[{id:other},403,false],[{},200,false],[{id:other},200,true]] as const){
        const f=engineFixture(meta,profile,status);
        try{
          const job=f.engine.lorebookPage(cardUrl,id,()=>{},kind);
          if(allowed)await job;else await expect(job).rejects.toThrow('no page available');
          expect(f.requests.map(r=>r.url)).toEqual(['https://janitorai.com/hampter/profiles/mine',...(allowed?[attachment.url]:[])]);
        }finally{await f.engine.closeBrowse();}
      }
    }
  });
  test(label+': preview reads only an attachment freshly confirmed on the requested card',async()=>{
    const f=engineFixture({id:cardId,name:'Card',scripts:[{id,type:'lorebook',title:'Harbor',is_public:true}]});
    try{
      const result=await f.engine.lorebookPage(cardUrl,id,()=>{});
      expect(result.id).toBe(id);expect(result.entryCount).toBe(1);expect(f.requests).toHaveLength(2);
      expect(f.calls.slice(0,4)).toEqual(['launch','navigate','login','metadata']);
      expect(readdirSync(f.directory)).toEqual([]);
    }finally{await f.engine.closeBrowse();}
    expect(f.calls).toContain('dispose');
  });
  test(label+': invalid IDs, wrong cards, and unattached or executable IDs cannot issue book requests',async()=>{
    for(const [meta,bookId]of [
      [{id:cardId,name:'Card',scripts:[{id,type:'lorebook'}]},'../other'],
      [{id:other,name:'Wrong card',scripts:[{id,type:'lorebook'}]},id],
      [{id:cardId,name:'Card',scripts:[]},id],
      [{id:cardId,name:'Card',scripts:[{id,type:'advanced'}]},id],
    ] as const){
      const f=engineFixture(meta);
      try{await expect(f.engine.lorebookPage(cardUrl,bookId,()=>{})).rejects.toThrow();expect(f.requests).toEqual([]);if(bookId==='../other')expect(f.calls).toEqual([]);}
      finally{await f.engine.closeBrowse();}
    }
  });
}
test('all lorebook-preview source mirrors remain exact',()=>{
  for(const name of ['lorebook-preview.ts','page-info.ts','basic-engine.ts'])
    expect(readFileSync(new URL('../shared/'+name,import.meta.url),'utf8')).toBe(readFileSync(new URL('../../helper/src/services/card-pulls/'+name,import.meta.url),'utf8'));
});
