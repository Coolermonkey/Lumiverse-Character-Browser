import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {createPageInfo} from '../src/page-info';
import {setup} from './frontend-fixture';
import {createDownloadSafety} from '../shared/download-safety';

const tick=()=>new Promise(resolve=>setTimeout(resolve,20));
const card={id:'maker/example-card',path:'maker/example-card',galleryId:73421,name:'Example card',creator:'maker',url:'https://chub.ai/characters/maker/example-card',publicDefinition:true,tags:[],tagsKnown:true};
const info={...card,stats:[{label:'Favorites',value:2}],descriptionHtml:'<p>Written description.</p>',greetings:[],definitionPublic:true};

test('Chub preview shows a confirmed heart and keeps the verified favorite count across detail refreshes',async()=>{
 const win=new Window(),oldDoc=globalThis.document;(globalThis as any).document=win.document;
 const root=document.createElement('div');document.body.append(root);let closed=()=>{},finish:(state:any)=>void=()=>{};const writes:boolean[]=[];
 const preview=createPageInfo({ui:{showModal:()=>({root,onDismiss:(fn:any)=>{closed=fn;},dismiss:()=>closed()})}} as any,card,'chub',{
  favorite:{read:async()=>({available:true,liked:false,count:7}),set:liked=>{writes.push(liked);return new Promise(resolve=>{finish=resolve;});}},extract:async()=>{},retry:async()=>{},closed:()=>{},
 });
 try{
  preview.show(info);await tick();
  const heart=root.querySelector<HTMLButtonElement>('.info-favorite')!,creator=root.querySelector('.info-credit')!;
  expect(heart.getAttribute('aria-label')).toBe('Like this card on Chub.ai');expect(heart.getAttribute('aria-pressed')).toBe('false');
  expect(heart.closest('.info-preview-bar')).not.toBeNull();expect(heart.closest('.info-scroll')).toBeNull();expect(heart.compareDocumentPosition(creator)&4).toBe(4);
  expect(root.querySelector('[data-favorite-count]')?.textContent).toBe('7');
  heart.click();heart.click();expect(writes).toEqual([true]);expect(heart.disabled).toBe(true);expect(heart.dataset.liked).toBe('false');
  finish({available:true,liked:true,count:8});await tick();
  expect(heart.getAttribute('aria-pressed')).toBe('true');expect(root.querySelector('.info-favorite-status')?.textContent).toContain('Liked on Chub.ai');expect(root.querySelector('[data-favorite-count]')?.textContent).toBe('8');
  preview.show(info);expect(root.querySelector('[data-favorite-count]')?.textContent).toBe('8');
  heart.click();expect(writes).toEqual([true,false]);finish({available:true,liked:false,count:7});await tick();expect(root.querySelector('[data-favorite-count]')?.textContent).toBe('7');
 }finally{preview.dismiss();globalThis.document=oldDoc;await win.happyDOM.close();}
});

test('Chub browsing wires favorite read and explicit toggles using creator/slug, never the gallery project id',async()=>{
 const win=new Window({url:'http://localhost:7860'}),oldDoc=globalThis.document,oldFetch=globalThis.fetch;(globalThis as any).document=win.document;
 const root=document.createElement('div');document.body.append(root);const calls:any[]=[],jobs=new Map<string,any>();let liked=false;
 const safety=createDownloadSafety(()=>null,()=>{});safety.configure(false);
 globalThis.fetch=(async(_url:any,init:any)=>{
  const {command,args}=JSON.parse(init.body);calls.push({command,args});let data:any={};
  if(command==='safety')data=safety.view();
  else if(command==='list')data={captures:[]};
  else if(command==='start'){
   const id='job-'+jobs.size,operation=args.operation;
   jobs.set(id,{operation,status:'done',...(operation.endsWith('browse')?{catalog:{...args,hasMore:false,cards:operation==='chub-browse'?[card]:[]}}:{info})});data={id};
  }else if(command==='job')data=jobs.get(args.id);
  else if(command==='card-favorite'){if(typeof args.liked==='boolean')liked=args.liked;data={available:true,liked,count:liked?8:7};}
  return Response.json({data});
 }) as any;
 const cleanup=setup({dom:{addStyle:()=>()=>{}},ui:{registerDrawerTab:()=>({root,onActivate:()=>()=>{},destroy:()=>root.remove()}),showModal:()=>{
  const node=document.createElement('div');document.body.append(node);let close=()=>{};return {root:node,onDismiss:(fn:any)=>{close=fn;},dismiss:()=>{node.remove();close();}};
 }}} as any);
 const wake=async()=>{document.dispatchEvent(new win.Event('visibilitychange') as any);await tick();await tick();};
 try{
  await tick();root.querySelector<HTMLButtonElement>('#pulls-tab-chub')!.click();document.querySelector<HTMLButtonElement>('.chub-warning-proceed')?.click();await wake();
  const open=root.querySelector<HTMLButtonElement>('#pulls-panel-chub .catalog-card [aria-label^="Info for "]');expect(open).toBeTruthy();open!.click();await wake();
  expect(calls.filter(call=>call.command==='card-favorite').map(call=>call.args)).toEqual([{source:'chub',id:card.id}]);
  const heart=document.querySelector<HTMLButtonElement>('.info-favorite')!;expect(heart.getAttribute('aria-pressed')).toBe('false');
  heart.click();await tick();expect(heart.getAttribute('aria-pressed')).toBe('true');heart.click();await tick();
  expect(calls.filter(call=>call.command==='card-favorite').map(call=>call.args)).toEqual([{source:'chub',id:card.id},{source:'chub',id:card.id,liked:true},{source:'chub',id:card.id,liked:false}]);
  expect(document.querySelector('[data-favorite-count]')?.textContent).toBe('7');expect(calls.some(call=>call.command==='import'||call.command==='enqueue-download')).toBe(false);
 }finally{cleanup();globalThis.fetch=oldFetch;(globalThis as any).document=oldDoc;await win.happyDOM.close();}
});
