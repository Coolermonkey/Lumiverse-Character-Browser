import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {downloadedCardKey,downloadedCardKeys} from '../shared/downloaded-cards';
import {captureSummary,createCaptureListing,extractionTimeline} from '../shared/capture-list';
import {captureSummary as helperSummary} from '../../helper/src/services/card-pulls/capture-list';
import {createController} from '../shared/controller';
import {createBrowserPanel} from '../src/browse-panel';
const id='11111111-1111-1111-1111-111111111111';
test('downloaded identities follow source IDs across page positions, renamed titles and Janitor URL slugs',()=>{
 const cases=[['janitor','https://janitorai.com/characters/'+id+'_character-original',id],['chub','https://chub.ai/characters/Maker/Card','maker/card'],['saucepan','https://saucepan.ai/companion/'+id,id],['datacat','https://datacat.run/characters/recent/'+id,id]];
 for(const [source,url,target]of cases){
  expect(downloadedCardKey(source,{sourceUrl:url})).toBe(source+':'+target);
  expect(downloadedCardKey(source,{id:target,name:'Changed title',page:9})).toBe(source+':'+target);
 }
 expect(downloadedCardKey('janitor',{url:'https://evil.test/characters/'+id,name:'Same title'})).toBeNull();
 expect(downloadedCardKey('chub',{path:'maker/..'})).toBeNull();
 expect(downloadedCardKey('unknown',{id})).toBeNull();
 expect(downloadedCardKey('janitor',{name:'Same title'})).toBeNull();
});
for(const [label,summary]of [['extension',captureSummary],['helper',helperSummary]] as const){
 test(label+': only completed retrievals receive stable keys; capture IDs never stand in for source IDs',()=>{
  const capture={source:'janitor-native',sourceUrl:'https://janitorai.com/characters/'+id,ready:true,character:{name:'Saved'},createdAt:5};
  expect(summary('archive-id',capture).downloadKey).toBe('janitor:'+id);
  expect(summary(id,{...capture,sourceUrl:undefined}).downloadKey).toBeUndefined();
  expect(summary('archive-id',{...capture,ready:false}).downloadKey).toBeUndefined();
  expect(summary('archive-id',{...capture,source:'chub',sourceUrl:undefined,chubPath:'maker/card'}).downloadKey).toBe('chub:maker/card');
 });
}
test('download markers deduplicate completed captures, exclude canceled/failed downloads, and retain completed downloads whose import needs attention',()=>{
 const rows=[{id:'a',downloadKey:'janitor:'+id,status:'ready'},{id:'b',downloadKey:'janitor:'+id,status:'done'},{id:'c',downloadKey:'chub:maker/card',status:'failed'},{id:'d',downloadKey:'chub:maker/cancel',status:'ready'}];
 const timeline=extractionTimeline(rows as any,[{id:'canceled',captureId:'d',status:'canceled',source:'chub',name:'canceled',ts:1}],new Set());
 expect(downloadedCardKeys([...timeline,{downloadKey:'chub:maker/bad',status:'download-failed'},{downloadKey:'chub:maker/corrupt',corrupt:true}])).toEqual(['janitor:'+id,'chub:maker/card']);
});
test('legacy history index is rebuilt once to backfill keys without retaining full card data',async()=>{
 const capture={source:'janitor-native',sourceUrl:'https://janitorai.com/characters/'+id,ready:true,character:{name:'Saved',description:'do not put in index'},createdAt:5};
 let reads=0,index:any={a:{version:2,stamp:'1:2:3',summary:{id:'a',name:'Saved'}}};
 const io:any={readdir:async()=>['a.json'],stat:async()=>({mtimeNs:1n,ctimeNs:2n,size:3n}),readFile:async(path:string)=>{
  if(path.includes('history-index'))return JSON.stringify(index);
  if(path.includes('captures')){reads++;return JSON.stringify(capture);}
  throw Object.assign(Error('missing'),{code:'ENOENT'});
 },writeFile:async(_path:string,value:string)=>{index=JSON.parse(value);},rename:async()=>{},unlink:async()=>{}};
 const list=createCaptureListing(io);expect((await list('fixture'))[0].downloadKey).toBe('janitor:'+id);
 await list('fixture');expect(reads).toBe(1);expect(index.a.version).toBe(3);expect(JSON.stringify(index)).not.toContain('do not put in index');
});
test('hiding history entries does not remove download keys, and history remains scoped to its user',async()=>{
 const row={id:'a',name:'Saved',ts:5,status:'done',downloadKey:'janitor:'+id};const storage=new Map<string,any>();
 const controller=createController({userStorage:{getJson:async(path:string,o:any)=>storage.get(o.userId+path)??o.fallback,setJson:async(path:string,value:any,o:any)=>{storage.set(o.userId+path,value);}}} as any,async(user,path)=>{
  if(path!=='/captures')throw Error('Unexpected request');
  return {captures:user==='one'?[row]:[],downloadedKeys:user==='one'?[row.downloadKey]:[]};
 });
 await controller('one','delete-history',{id:'a',ts:5,status:'done'});
 expect(await controller('one','list',{})).toMatchObject({captures:[],downloadedKeys:['janitor:'+id]});
 expect(await controller('two','list',{})).toMatchObject({captures:[],downloadedKeys:[]});
});
test('browse checkmarks update existing tiles, survive refreshed pages and do not prevent opening cards',async()=>{
 const w=new Window(),oldDocument=globalThis.document;(globalThis as any).document=w.document;
 const parent=document.createElement('div');document.body.append(parent);const requests:any[]=[];let opened=0;
 const panel=createBrowserPanel(parent,'janitor',{queue:o=>requests.push(o),busy:()=>false,fail:()=>{},info:async()=>{opened++;},inspect:async()=>{}});
 try{
  panel.load();const card={id,name:'Original name',url:'https://janitorai.com/characters/'+id,tags:[]};
  panel.show({...requests.at(-1),cards:[card],hasMore:false});const tile=parent.querySelector('.catalog-card')!;
  expect(tile.querySelector('.downloaded-badge')).toBeNull();panel.setDownloaded(['janitor:'+id]);
  expect(parent.querySelector('.catalog-card')).toBe(tile);expect(tile.querySelector('.catalog-art .downloaded-badge')?.getAttribute('aria-label')).toBe('Downloaded');
  (tile.querySelector('.downloaded-badge') as HTMLElement).click();expect(opened).toBe(1);
  panel.setDownloaded(['janitor:'+id]);expect(tile.querySelectorAll('.downloaded-badge')).toHaveLength(1);
  panel.refresh();panel.show({...requests.at(-1),cards:[{...card,name:'Renamed'}],hasMore:false});
  expect(parent.querySelector('.downloaded-badge')).toBeTruthy();panel.setDownloaded(['datacat:'+id]);expect(parent.querySelector('.downloaded-badge')).toBeNull();
 }finally{panel.dispose();(globalThis as any).document=oldDocument;await w.happyDOM.close();}
});
