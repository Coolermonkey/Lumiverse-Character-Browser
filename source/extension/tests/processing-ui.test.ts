import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {setup} from './frontend-fixture';
import {fixtureModal} from './modal-fixture';
const tick=()=>new Promise(r=>setTimeout(r,10));
async function until(check:()=>boolean){for(let i=0;i<100&&!check();i++)await tick();expect(check()).toBe(true);}

test('preview opening delegates scan capacity to the scheduler and cancels an obsolete selection',async()=>{
 const w=new Window(),oldDoc=globalThis.document,oldFetch=globalThis.fetch;(globalThis as any).document=w.document;
 const root=document.createElement('div');document.body.append(root);let activate=()=>{},holdBrowse=false;
 const calls:any[]=[],jobs=new Map<string,any>();
 const cards=[1,2].map(n=>({id:String(n).repeat(8)+'-'+String(n).repeat(4)+'-'+String(n).repeat(4)+'-'+String(n).repeat(4)+'-'+String(n).repeat(12),name:'Card '+n,tags:[],publicDefinition:true})).map(c=>({...c,url:'https://janitorai.com/characters/'+c.id}));
 globalThis.fetch=(async(_url:any,init:any)=>{
  const call=JSON.parse(init.body),{command,args}=call;calls.push(call);let data:any={};
  if(command==='list')data={captures:cards.map(c=>({id:'saved-'+c.id,source:'janitor',sourceUrl:c.url,name:c.name,status:'done'}))};
  if(command==='start'){
   const id='job-'+jobs.size;const job=args.operation==='browse'?{id,status:holdBrowse?'running':'done',catalog:{...args,hasMore:false,cards}}:{id,status:'running'};
   jobs.set(id,job);data=job;
  }
  if(command==='job')data=jobs.get(args.id);
  return Response.json({data});
 }) as any;
 const cleanup=setup({ui:{showModal:fixtureModal,registerDrawerTab:()=>({root,onActivate:(fn:any)=>{activate=fn;return()=>{};},destroy(){}})},dom:{addStyle:()=>()=>{}}} as any);
 try{
  await tick();activate();await until(()=>root.querySelectorAll('.open-card').length===2);
  expect(root.querySelector('.processing-option, .processing-settings')).toBeNull();
  expect(calls.some(c=>['processing-settings','save-processing'].includes(c.command))).toBe(false);
  holdBrowse=true;
  const form=root.querySelector<HTMLFormElement>('#pulls-panel-janitor form')!;form.querySelector<HTMLInputElement>('input')!.value='new query';form.dispatchEvent(new w.Event('submit',{cancelable:true}) as any);
  await until(()=>calls.filter(c=>c.command==='start'&&c.args.operation==='browse').length===2);
  root.querySelector<HTMLButtonElement>('#pulls-tab-recent')!.click();
  await until(()=>root.querySelectorAll('button[data-action=details]').length===2);
  const opens=[...root.querySelectorAll<HTMLButtonElement>('button[data-action=details]')];opens[0].click();
  await until(()=>calls.some(c=>c.command==='start'&&c.args.operation==='janitor-info'));
  expect(calls.some(c=>c.command==='processing-activity'&&c.args.active)).toBe(true);
  const pendingBrowse=calls.filter(c=>c.command==='start'&&c.args.operation==='browse').at(-1).args.readKey;
  expect(calls.some(c=>c.command==='cancel-read'&&c.args.readKey===pendingBrowse)).toBe(false);
  const first=calls.find(c=>c.command==='start'&&c.args.operation==='janitor-info').args.readKey;
  // Programmatic handoff exercises the same callback without dismissing the card list.
  opens[1].click();await until(()=>calls.filter(c=>c.command==='start'&&c.args.operation==='janitor-info').length===2);
  expect(calls.some(c=>c.command==='cancel-read'&&c.args.readKey===first)).toBe(true);
  const activity=calls.filter(c=>c.command==='processing-activity');expect(activity.every(c=>c.args.active)).toBe(true);
  const close=[...document.querySelectorAll<HTMLButtonElement>('.info-popup button')].find(b=>b.textContent==='Close')!;close.click();
  await until(()=>calls.some(c=>c.command==='processing-activity'&&c.args.active===false));
  expect(calls.filter(c=>c.command==='cancel-read').length).toBeGreaterThanOrEqual(1);
 }finally{cleanup();globalThis.fetch=oldFetch;(globalThis as any).document=oldDoc;await w.happyDOM.close();}
});
