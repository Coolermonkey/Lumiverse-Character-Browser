import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {setup} from './frontend-fixture';
import {fixtureModal} from './modal-fixture';

const wait=(ms=20)=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(check:()=>boolean,timeout=1500){
 const end=Date.now()+timeout;
 while(!check()&&Date.now()<end)await wait();
 expect(check()).toBe(true);
}
const id='11111111-1111-1111-1111-111111111111';
async function fixture(deferred=0){
 const window=new Window(),previousDocument=globalThis.document,previousFetch=globalThis.fetch;
 (globalThis as any).document=window.document;
 const root=document.createElement('div');document.body.append(root);
 const observers:any[]=[];
 (window as any).IntersectionObserver=class{
  nodes=new Set<any>();constructor(public callback:any){observers.push(this);}
  observe(node:any){this.nodes.add(node);}unobserve(node:any){this.nodes.delete(node);}disconnect(){this.nodes.clear();}
 };
 const calls:{command:string;args:any}[]=[],jobs=new Map<string,any>();
 let holdHeart=false,finishHeart=()=>{};
 let activate=()=>{},chubState='signed_out',badgeReads=0,holdChub=false,holdBadge=false,finishBadge=()=>{},previewBusy=0;
 globalThis.fetch=(async(_url:any,init:any)=>{
  const {command,args}=JSON.parse(init.body);calls.push({command,args});let data:any={};
  if(command==='state')data={downloads:{},queue:{revision:0,waiting:[]},filters:{includeNsfw:true}};
  if(command==='browser-welcome')data={dismissed:true};
  if(command==='accounts')data={accounts:[{source:'janitor',state:'signed_in'},{source:'chub',state:chubState}]};
  if(command==='list')data={captures:[]};
  if(command==='card-favorite'){
   if(holdHeart&&args.liked===undefined)await new Promise<void>(resolve=>{finishHeart=resolve;});
   data={available:true,liked:args.liked??true,count:2};
  }
  if(command==='janitor-media-badge'){badgeReads++;data=badgeReads<=deferred?{media:null,deferred:true}:{media:2};if(holdBadge)await new Promise<void>(resolve=>{finishBadge=resolve;});}
  if(command==='start'){
   if(args.operation==='browse'||args.operation==='chub-browse'){
    const jobId='browse-'+calls.length;
    const catalog={...args,cards:[{id,name:'Badge fixture',avatar:'https://example.test/portrait.png',tags:[],nsfw:false}],hasMore:false};
    data={id:jobId,status:args.operation==='chub-browse'&&holdChub?'running':'done',operation:args.operation,catalog};jobs.set(jobId,data);
   }else if(args.operation==='janitor-info'){
    if(previewBusy-->0)return Response.json({error:'Resource occupied',code:'RESOURCE_BUSY'});
    data={id:'preview',status:'done',info:{name:'Badge fixture',url:'https://janitorai.com/characters/'+id,descriptionHtml:'<p>Preview ready</p>'}};
   }else throw Error('Unexpected source operation: '+args.operation);
  }
  if(command==='job')data=jobs.get(args.id);
  return Response.json({data});
 }) as any;
 const cleanup=setup({dom:{addStyle:()=>()=>{}},ui:{showModal:fixtureModal,registerDrawerTab:()=>({root,onActivate:(fn:any)=>{activate=fn;return()=>{};},destroy:()=>root.remove()})}} as any);
 await until(()=>calls.some(call=>call.command==='accounts'));
 activate();await until(()=>!!root.querySelector('#pulls-panel-janitor .catalog-card'));
 return {root,calls,get badgeReads(){return badgeReads;},
  holdHeart(){holdHeart=true;},releaseHeart(){holdHeart=false;finishHeart();},
  holdMedia(){holdBadge=true;previewBusy=1;},releaseMedia(){holdBadge=false;finishBadge();},
  async finishPreview(){
   root.querySelector<HTMLButtonElement>('.open-card')!.click();
   await until(()=>document.querySelector('.info-popup')?.textContent?.includes('Preview ready')===true);
   [...document.querySelectorAll<HTMLButtonElement>('.info-popup button')].find(button=>button.textContent==='Close')!.click();
  },
  async queueChubRefresh(){chubState='signed_in';activate();await wait(50);},
  async leaveChubLoading(){holdChub=true;root.querySelector<HTMLButtonElement>('#pulls-tab-chub')!.click();await until(()=>calls.some(call=>call.command==='start'&&call.args.operation==='chub-browse'));root.querySelector<HTMLButtonElement>('#pulls-tab-janitor')!.click();},
  showTile(){const tile=root.querySelector('#pulls-panel-janitor .catalog-card')!;for(const observer of observers)if(observer.nodes.has(tile))observer.callback([{target:tile,isIntersecting:true}]);},
  badge(){return root.querySelector('#pulls-panel-janitor .media-badge[aria-label="Chat images"]');},
  async close(){cleanup();await wait();globalThis.fetch=previousFetch;(globalThis as any).document=previousDocument;await window.happyDOM.close();}
 };
}

test('Janitor preview stays readable during a pending heart check and cancels only reads on close',async()=>{
 const app=await fixture();
 const hearts=()=>app.calls.filter(c=>c.command==='card-favorite');
 const heart=()=>document.querySelector<HTMLButtonElement>('.info-favorite')!;
 const notice=()=>document.querySelector<HTMLElement>('.info-favorite-status')!;
 try{
  app.holdHeart();
  await app.finishPreview();
  expect(app.calls.findIndex(c=>c.command==='card-favorite')).toBeGreaterThan(app.calls.findIndex(c=>c.command==='start'&&c.args.operation==='janitor-info'));
  const first=hearts()[0].args.readKey;
  expect(first).toBeTruthy();
  await until(()=>app.calls.some(c=>c.command==='cancel-read'&&c.args.readKey===first));
  app.releaseHeart();
  app.holdHeart();
  app.root.querySelector<HTMLButtonElement>('.open-card')!.click();
  await until(()=>document.querySelector('.info-popup')?.textContent?.includes('Preview ready')===true);
  expect(hearts()).toHaveLength(2);expect(hearts()[1].args.readKey).not.toBe(first);
  expect(heart().disabled).toBe(true);expect(notice().hidden).toBe(true);
  app.releaseHeart();await until(()=>heart().dataset.liked==='true');
  expect(notice().hidden).toBe(true);
  heart().click();await until(()=>heart().dataset.liked==='false');
  expect(hearts()).toHaveLength(3);
  expect(hearts()[2].args).toEqual({source:'janitor',id,liked:false,waitKey:expect.any(String)});
 }finally{app.releaseHeart();await app.close();}
});

test('queued refreshes for inactive sites do not starve Janitor chat-image badges',async()=>{
 const app=await fixture();
 try{
  await app.queueChubRefresh();app.showTile();await until(()=>!!app.badge());
  expect(app.badgeReads).toBe(1);
  expect(app.calls.filter(call=>call.command==='start').map(call=>call.args.operation)).toEqual(['browse']);
 }finally{await app.close();}
});

test('a loading Chub page does not prevent Janitor badges before preview',async()=>{
 const app=await fixture();
 try{
  await app.leaveChubLoading();app.showTile();await until(()=>!!app.badge());
  expect(app.badgeReads).toBe(1);
  expect(app.calls.some(call=>call.command==='start'&&call.args.operation.endsWith('-info'))).toBe(false);
 }finally{await app.close();}
});

test('completed previews promptly wake deferred Janitor badges without spending the failure budget',async()=>{
 const app=await fixture(3);
 try{
  app.showTile();await until(()=>app.badgeReads===1);
  for(let count=2;count<=4;count++){await app.finishPreview();await until(()=>app.badgeReads>=count,700);}
  expect(app.badge()).not.toBeNull();expect(app.badgeReads).toBe(4);
 }
 finally{await app.close();}
});

test('Janitor badge deferrals retain a fallback retry when no local completion is observed',async()=>{
 const app=await fixture(1);
 try{app.showTile();await until(()=>!!app.badge(),2500);expect(app.badgeReads).toBe(2);}
 finally{await app.close();}
});

test('a completed background check wakes a queued preview before its fallback retry',async()=>{
 const app=await fixture();
 try{
  app.holdMedia();app.showTile();await until(()=>app.badgeReads===1);
  app.root.querySelector<HTMLButtonElement>('.open-card')!.click();
  const starts=()=>app.calls.filter(c=>c.command==='start'&&c.args.operation==='janitor-info').length;
  await until(()=>starts()===1);await wait(100);expect(starts()).toBe(1);
  app.releaseMedia();await until(()=>document.querySelector('.info-popup')?.textContent?.includes('Preview ready')===true,700);
  expect(starts()).toBe(2);
 }finally{app.releaseMedia();await app.close();}
});
