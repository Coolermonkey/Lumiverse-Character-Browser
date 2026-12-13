import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {setup} from './frontend-fixture';
import {fixtureModal} from './modal-fixture';
const pause=()=>new Promise(r=>setTimeout(r,10));
async function until(check:()=>boolean){const deadline=Date.now()+2000;while(!check()&&Date.now()<deadline)await pause();expect(check()).toBe(true);}

test('preview Retry bypasses details cache; ordinary opens can reuse details',async()=>{
 const w=new Window({url:'http://localhost:7860'}),oldDocument=globalThis.document,oldFetch=globalThis.fetch;
 (globalThis as any).document=w.document;
 const root=document.createElement('div');document.body.append(root);
 const card={id:'11111111-1111-1111-1111-111111111111',name:'Preview test',url:'https://janitorai.com/characters/11111111-1111-1111-1111-111111111111',tags:[],publicDefinition:true};
 const starts:any[]=[],jobs=new Map<string,any>();let activate=()=>{};
 globalThis.fetch=(async(_url:any,options:any)=>{
  const {command,args}=JSON.parse(options.body);let data:any={};
  if(command==='start'){
   const job=args.operation==='browse'?{status:'done',catalog:{...args,hasMore:false,cards:[card]}}:{status:'failed',error:'Temporary fixture failure'};
   if(args.operation==='janitor-info')starts.push(args);
   const id='job-'+jobs.size;jobs.set(id,job);data={id};
  }else if(command==='job')data=jobs.get(args.id);
  return Response.json({data});
 }) as any;
 const cleanup=setup({ui:{showModal:()=>fixtureModal(),registerDrawerTab:()=>({root,onActivate:(fn:any)=>{activate=fn;return()=>{};},destroy(){}})},dom:{addStyle:()=>()=>{}}} as any);
 try{
  await pause();activate();await until(()=>!!root.querySelector('.open-card'));
  root.querySelector<HTMLButtonElement>('.open-card')!.click();
  await until(()=>[...document.querySelectorAll('.info-popup button')].some(b=>b.textContent==='Retry'&&!b.hidden));
  expect(starts[0].refresh).toBe(false);
  [...document.querySelectorAll<HTMLButtonElement>('.info-popup button')].find(b=>b.textContent==='Retry'&&!b.hidden)!.click();
  await until(()=>starts.length===2);expect(starts[1].refresh).toBe(true);
 }finally{cleanup();globalThis.fetch=oldFetch;(globalThis as any).document=oldDocument;await w.happyDOM.close();}
});
