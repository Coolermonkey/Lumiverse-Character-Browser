import {test,expect} from 'bun:test';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {characterSearch,catalogCacheKey} from '../shared/character-link';
import {characterSearch as nativeSearch} from '../../helper/src/services/card-pulls/character-link';
import {catalogRequest} from '../shared/catalog';
import {NativeExtractor} from '../shared/basic-engine';
import {NativeExtractor as HelperExtractor} from '../../helper/src/services/card-pulls/basic-engine';
import {createChubSource,chubRequest} from '../shared/chub';
import {createSaucepanSource,saucepanRequest} from '../shared/saucepan';
import {datacatRequest} from '../shared/datacat';
const id='11111111-2222-3333-4444-555555555555';
const janitor='https://janitorai.com/characters/'+id;
const chub='https://chub.ai/characters/creator/card';
const saucepan='https://saucepan.ai/companion/'+id;

for(const [label,parse] of [['shared',characterSearch],['native',nativeSearch]] as const){
  test(label+' character links are canonicalized and keywords remain keywords',()=>{
    for(const term of ['', 'castle guard', 'Dr. X', 'a & b? <tag>'])expect(parse(term)).toEqual({search:term});
    expect(parse(' '+janitor+'_character-example?ref=sharing#top ')).toEqual({search:janitor,link:{source:'janitor',id,url:janitor}});
    expect(parse(janitor.replace('janitorai.com','www.janitorai.com'))?.link?.url).toBe(janitor);
    expect(parse(chub+'/')?.link).toEqual({source:'chub',id:'creator/card',url:chub});
    expect(parse(saucepan)?.link?.id).toBe(id);
    expect(()=>parse(chub,'janitor')).toThrow('different site');
    expect(()=>parse('https://datacat.run/characters/recent/'+id)).toThrow('currently unavailable');
    expect(()=>parse('x'.repeat(151))).toThrow('150');
  });
  test(label+' rejects unrelated and malformed links without resolving them',()=>{
    for(const url of ['google.com','https://google.com','http://chub.ai/characters/a/b','https://chub.ai.evil.test/characters/a/b',
      'https://user:password@chub.ai/characters/a/b','https://chub.ai:443/characters/a/b','https://chub.ai./characters/a/b',
      '//chub.ai/characters/a/b','https://chub.ai/lorebooks/a/b','https://chub.ai/characters/a/b/more','https://chub.ai/characters/a/../b',
      'https://chub.ai/characters/a/%2e%2e','https://chub.ai/characters/a%2fb/c','https://chub.ai/characters/a\\b',
      'https://127.0.0.1/characters/a/b','javascript:alert(1)','file:///x','https://janitorai.com/scripts/'+id,
      janitor+'/other',janitor+' garbage',saucepan.replace('/companion/','/profile/'),chub+'?'+ 'x'.repeat(2048)]){
      expect(()=>parse(url)).toThrow();
    }
  });
}

test('every provider validates link searches before an adapter or browser can start',()=>{
  for(const request of [catalogRequest,chubRequest,saucepanRequest,datacatRequest]){
    expect(()=>request({search:'https://google.com'})).toThrow();
    expect(()=>request({search:'google.com'})).toThrow();
  }
  for(const [request,search] of [[catalogRequest,janitor],[chubRequest,chub],[saucepanRequest,saucepan]] as const){
    const first=request({search}),different=request({search,nsfw:true});
    expect(first.search).toBe(search);expect(first).toHaveProperty('link');
    expect(catalogCacheKey(first)).not.toBe(catalogCacheKey(different));
    expect(catalogCacheKey(first)).not.toBe(catalogCacheKey(request({search,feed:'popular'})));
    expect(()=>request({search,page:2})).toThrow();
  }
});

test('Chub link lookup yields one ordinary tile, preserves unknown ratings and does not browse the feed',async()=>{
  const calls:string[]=[];let node:any={name:'Linked card',fullPath:'creator/card',description:'<b>Summary</b>',topics:['fantasy'],avatar_url:'https://avatars.chub.ai/card.webp'};
  const source=createChubSource({json:async url=>{calls.push(url);return {node,cursor:'ignored'};},avatar:async()=>{throw Error('Not an extraction');}});
  const result=await source.browse({search:chub});
  expect(calls).toEqual(['https://api.chub.ai/api/characters/creator/card?full=true']);
  expect(result.cards).toHaveLength(1);expect(result.cards[0]).toMatchObject({id:'creator/card',path:'creator/card',url:chub,name:'Linked card',nsfw:null,sfwListing:false,tags:['fantasy']});
  expect(result.hasMore).toBe(false);expect(result.cursor).toBe('');
  node={...node,fullPath:'someone/else'};await expect(source.browse({search:chub})).rejects.toThrow('different character');
  node={};await expect(source.browse({search:chub})).rejects.toThrow('character page');
  const before=calls.length;await expect(source.browse({search:janitor})).rejects.toThrow();expect(calls).toHaveLength(before);
});

test('Saucepan link lookup yields the normal tile without search, lorebook or extraction requests',async()=>{
  const calls:string[]=[];let meta:any={id,name:'Linked companion',display_name:'Display name',short_description:'Summary',author_handle:'Creator',sus:false,very_sus:false,tags:['fantasy']};
  const source=createSaucepanSource({json:async path=>{calls.push(path);return {companion:meta};},avatar:async()=>null});
  const result=await source.browse({search:saucepan});
  expect(calls).toEqual(['/api/v2/companions/'+id]);expect(result.cards).toHaveLength(1);expect(result.hasMore).toBe(false);
  expect(result.cards[0]).toMatchObject({id,path:id,name:'Display name',url:saucepan,nsfw:false,tags:['fantasy']});
  meta={...meta,id:'22222222-2222-3333-4444-555555555555'};await expect(source.browse({search:saucepan})).rejects.toThrow('different companion');
  meta=null;await expect(source.browse({search:saucepan})).rejects.toThrow('did not return');
  const before=calls.length;await expect(source.browse({search:'https://google.com'})).rejects.toThrow();expect(calls).toHaveLength(before);
});

for(const Engine of [NativeExtractor,HelperExtractor])test(Engine===NativeExtractor?'Janitor link lookup returns a normal tile':'native Janitor link lookup returns a normal tile',async()=>{
  const calls:string[]=[];let meta:any={id,name:'Linked Janitor',creator_name:'Creator',description:'<b>Summary</b>',is_nsfw:false,is_image_nsfw:false,tags:['fantasy']};
  const page={goto:async(url:string)=>{calls.push(url);return {status:()=>200};},content:async()=>{throw Error('Must not parse a feed');}};
  const engine=new Engine(mkdtempSync(join(tmpdir(),'link-lookup-')),{capture:{BrowserManager:class{async withBrowser(fn:any){return fn({pages:()=>[page]});}async dispose(){}},requireLogin:async()=>{}},trigger:{fetchCharacter:async(_:any,requested:string)=>{expect(requested).toBe(id);return meta;}}} as any);
  try{
    const result=await engine.browse({search:janitor},()=>{});
    expect(result.cards).toHaveLength(1);expect(result.hasMore).toBe(false);expect(result.cards[0]).toMatchObject({id,url:janitor,name:'Linked Janitor',nsfw:false});
    expect(calls).toEqual([janitor]);
    meta={...meta,is_deleted:true};await expect(engine.browse({search:janitor},()=>{})).rejects.toThrow('private or no longer');
    meta={id:'different',name:'Wrong'};await expect(engine.browse({search:janitor},()=>{})).rejects.toThrow('did not return');
    const before=calls.length;await expect(engine.browse({search:'google.com'},()=>{})).rejects.toThrow();expect(calls).toHaveLength(before);
  }finally{await engine.closeBrowse();}
});
