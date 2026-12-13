// The Janitor provider is a stub, the helper locks, scan loop, and heart UI are real.
import {test,expect,mock,afterAll} from 'bun:test';
import {Window} from 'happy-dom';
import {mkdtempSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createCardFavorite} from '../src/card-favorite';
import {createBrowserPanel} from '../src/browse-panel';
import {createVisibleGalleryBadges} from '../src/visible-gallery-badges';
import {NativeExtractor as OfflineEngine} from '../shared/basic-engine';
import {spawnSync} from 'node:child_process';
if(process.env.PULLS_CONTENTION_TEST!=='child'){
  test('isolated Janitor and direct-source contention scenarios',()=>{
    const result=spawnSync(process.execPath,['test',import.meta.path],{encoding:'utf8',env:{...process.env,PULLS_CONTENTION_TEST:'child'},timeout:12000});
    expect(result.status,result.stderr).toBe(0);
    expect(result.stderr+result.stdout).toContain('5 pass');
  },15000);
}else{
globalThis.fetch=async()=>{throw Error('Network disabled for provider tests');};
process.env.CARD_PULLS_DATA_DIR=mkdtempSync(join(tmpdir(),'pulls-offline-probe-'));
const id='11111111-1111-1111-1111-111111111111',other='22222222-2222-2222-2222-222222222222',url='https://janitorai.com/characters/'+id;
const badge=Promise.withResolvers<void>(),greetings=Promise.withResolvers<void>(),lookup=Promise.withResolvers<void>();
let checkingBadge=false,gettingMessages=false,providerChecks=0;
let cold=false;
const likes:(boolean|undefined)[]=[];
const chubGate=Promise.withResolvers<void>();
let chubBusy=false,saucepanCalls=0;
mock.module('../../helper/src/services/card-pulls/source-access',()=>({
  SourceAccess:class {
    constructor(_dir:string,private deps:any){}
    chubJson(){return this.deps.network(async()=>{chubBusy=true;await chubGate.promise;return {node:{name:'Example',related_lorebooks:[1]}};});}
    json(){return this.deps.network(async()=>{saucepanCalls++;return {companion:{name:'Sample',lorebook_count:1}};});}
    async closeChubGallery(){}
    async close(){}
    async dispose(){}
  },
}));
mock.module('../../helper/src/services/card-pulls/basic-engine',()=>({
  janitorUrl:(url:string)=>({url,id}),
  NativeExtractor:class {
    async mediaBadge(id:string){
      if(cold)return new OfflineEngine(process.env.CARD_PULLS_DATA_DIR!).mediaBadge(id);
      checkingBadge=true;await badge.promise;return 2;
    }
    async chatGreetings(){gettingMessages=true;await greetings.promise;return {greetingItems:[{text:'Hello'}],greetingCount:1};}
    async favorite(_id:string,liked:boolean|undefined){likes.push(liked);return {available:true,liked:liked??false,count:2};}
    async lorebooks(ids:string[]){providerChecks++;if(ids.includes(id))await lookup.promise;return ids.map(id=>({id,hasLorebook:true}));}
    async closeBrowse(){}
  },
}));
const {nativeSource,interruptCardPulls}=await import('../../helper/src/services/card-pulls/service');
const call=(path:string,body:any)=>nativeSource('one',path,{_client:'desktop',...body});
const tick=(ms=5)=>new Promise(r=>setTimeout(r,ms));
async function until(ready:()=>boolean){const end=Date.now()+1300;while(!ready()&&Date.now()<end)await tick();expect(ready()).toBe(true);}
async function dom(fn:(root:HTMLElement)=>Promise<void>){
  const w=new Window(),oldDoc=globalThis.document;(globalThis as any).document=w.document;
  const root=document.createElement('div');document.body.append(root);
  try{await fn(root);}finally{(globalThis as any).document=oldDoc;await w.happyDOM.close();}
}
afterAll(()=>{interruptCardPulls();});
test('a queued heart click waits for a badge and submits once, a dismissed click never submits',()=>dom(async root=>{
  const notice=document.createElement('p');let seq=0;
  const heart=createCardFavorite(root,notice,'JanitorAI',{
    read:()=>call('/card-favorite',{source:'janitor',id,readKey:'heart-'+(++seq)}),
    set:liked=>call('/card-favorite',{source:'janitor',id,liked,waitKey:'visible'}),
  });
  const ready=()=>!heart.button.disabled;
  await until(ready);expect(heart.button.dataset.liked).toBe('false');
  const pending=call('/janitor-media-badge',{id:other});
  try{
    await until(()=>checkingBadge);
    const closed=call('/card-favorite',{source:'janitor',id,liked:true,waitKey:'closed'}).catch(e=>e.code);
    await call('/cancel-read',{readKey:'closed'});
    expect(await closed).toBe('READ_CANCELED');
    heart.button.click();await tick();expect(ready()).toBe(false);
    expect(notice.textContent).toBe('');expect(likes).toEqual([undefined]);
  }finally{badge.resolve();await pending;}
  await until(ready);expect(likes).toEqual([undefined,true]);
  expect(heart.button.dataset.liked).toBe('true');
  heart.dispose();
}));
test('greetings defer the scan without failures and release the waiting heart',()=>dom(async root=>{
  const pending=call('/janitor-chat-greetings',{url,requestId:other,readKey:'greetings'});
  const jobs:any[]=[],errors:string[]=[];let deferred=0;
  const panel=createBrowserPanel(root,'janitor',{queue:o=>jobs.push(o),info:async()=>{},inspect:async()=>{},busy:()=>false,fail:()=>{},fetchLorebooks:async ids=>{
    try{const r=await call('/catalog-lorebooks',{source:'janitor',ids});if(r.deferred)deferred++;return r;}catch(e:any){errors.push(e.message);throw e;}
  }});
  try{
    await until(()=>gettingMessages);panel.load();
    const heart=call('/card-favorite',{source:'janitor',id,liked:false,waitKey:'while-greeting'});
    const cards=Array.from({length:10},(_,i)=>({name:'Card '+i,id:'33333333-3333-3333-3333-'+String(i).padStart(12,'0'),nsfw:false,tags:[],tagsKnown:true,hasLorebook:null}));
    panel.show({...jobs.at(-1),cards,hasMore:false});
    root.querySelector<HTMLInputElement>('.lorebook-filter input')!.click();
    await until(()=>deferred===1);expect(errors).toHaveLength(0);expect(providerChecks).toBe(0);
    expect(root.textContent).not.toContain('consecutive lorebook checks unavailable');
    greetings.resolve();await pending;expect((await heart).liked).toBe(false);
    panel.wakeBackground();await until(()=>providerChecks===10);
    expect(root.querySelectorAll('.catalog-card')).toHaveLength(10);
  }finally{greetings.resolve();await pending;panel.dispose();}
}));
test('a simultaneous unrelated lorebook batch is deferred',async()=>{
  const start=providerChecks;
  const first=call('/catalog-lorebooks',{source:'janitor',ids:[id],readKey:'main-list'});
  try{
    await until(()=>providerChecks===start+1);
    const shared=call('/catalog-lorebooks',{source:'janitor',ids:[id],readKey:'shared',_client:'phone'});
    await call('/cancel-read',{readKey:'main-list'});
    expect((await first).deferred).toBe(true);
    const result=await call('/catalog-lorebooks',{source:'janitor',ids:[other],_client:'phone'});
    expect(result).toEqual({deferred:true,cards:[]});expect(providerChecks).toBe(start+1);
    lookup.resolve();expect(await shared).toEqual({cards:[{id,hasLorebook:true}]});
  }finally{lookup.resolve();await first;}
  expect(await call('/catalog-lorebooks',{source:'janitor',ids:[other],_client:'phone'})).toEqual({cards:[{id:other,hasLorebook:true}]});
});
test('a Chub check defers a Saucepan lookup without reporting it as unknown',async()=>{
  const first=call('/catalog-lorebooks',{source:'chub',ids:['sample/fixture']});
  const second=()=>call('/catalog-lorebooks',{source:'saucepan',ids:[id],_client:'phone'});
  try{
    await until(()=>chubBusy);
    expect(await second()).toEqual({deferred:true,cards:[]});
    expect(saucepanCalls).toBe(0);
  }finally{chubGate.resolve();await first;}
  expect(await second()).toEqual({cards:[{id,hasLorebook:true}]});expect(saucepanCalls).toBe(1);
});
test('a cold Janitor badge sleeps until the browser is active, then succeeds',()=>dom(async root=>{
  const target='44444444-4444-4444-4444-444444444444';
  await call('/card-favorite',{source:'janitor',id,readKey:'prime-badge'});
  const tile=document.createElement('article');root.append(tile);let visible:Function=()=>{};
  (document.defaultView as any).IntersectionObserver=class{constructor(fn:Function){visible=fn;}observe(){}unobserve(){}disconnect(){}};
  const badges=createVisibleGalleryBadges(root,1),original=Date.now;
  let offset=0,found=0;const responses:any[]=[];
  Date.now=()=>original()+offset;
  try{
    cold=true;
    badges.watch(tile,async()=>{
      const result=await call('/janitor-media-badge',{id:target});responses.push(result);
      return result.waitingForBrowser?'idle':result.deferred===true?undefined:result.media??null;
    },n=>{found=n;});
    visible([{target:tile,isIntersecting:true}]);
    await until(()=>responses.length===1);await tick();
    for(let i=0;i<3;i++){offset+=45000;badges.wake();await tick(80);}
    expect(responses).toHaveLength(1);expect(responses[0].waitingForBrowser).toBe(true);
    cold=false;badges.browserReady();await until(()=>found===2);expect(responses).toHaveLength(2);
  }finally{cold=false;Date.now=original;badges.dispose();}
}));
}
