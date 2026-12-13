import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {setup} from './frontend-fixture';
import {fixtureModal} from './modal-fixture';
import {createDownloadSafety} from '../shared/download-safety';

const tick=(ms=10)=>new Promise(r=>setTimeout(r,ms));
async function until(check:()=>boolean,ms=3500){const end=Date.now()+ms;while(!check()&&Date.now()<end)await tick();expect(check()).toBe(true);}
const id='11111111-1111-1111-1111-111111111111';
const card={id,name:'Harbor captain',url:'https://janitorai.com/characters/'+id,publicDefinition:true,tags:[]};
async function fixture(run:(app:any)=>Promise<void>){
  const window=new Window(),oldDoc=globalThis.document,oldFetch=globalThis.fetch;
  (globalThis as any).document=window.document;
  const root=document.createElement('div');document.body.append(root);
  const safety=createDownloadSafety(()=>null,()=>{});safety.configure(false);
  let activate=()=>{},firstDone=false,previewDone=false,previewFails=false,revision=1;
  const downloads:any={janitor:{id:'first',source:'janitor',name:'First card',ticket:'first-ticket'}};
  let waiting:any[]=[{source:'janitor',target:card.url,key:'janitor/'+card.url,name:'Next card',ticket:'next-ticket'}];
  const queue=()=>({revision,waiting:structuredClone(waiting)});
  const calls:any[]=[];
  globalThis.fetch=(async(_url:any,init:any)=>{
    const {command,args}=JSON.parse(init.body);calls.push({command,args});let data:any={};
    if(command==='safety')data=safety.view();
    if(command==='state')data={downloads:structuredClone(downloads),queue:queue()};
    if(command==='list')data={captures:[],active:Object.values(downloads)};
    if(command==='start'){
      if(args.operation==='browse')data={id:'browse',status:'done',catalog:{...args,hasMore:false,cards:[card]}};
      if(args.operation==='janitor-info'){
        if(downloads.janitor?.id==='first')return Response.json({error:'Source occupied',code:'RESOURCE_BUSY'});
        if(previewFails)return Response.json({error:'Provider unavailable'});
        data={id:'preview',status:'running'};
      }
      if(args.operation==='inspect'){
        expect(args.queueTicket).toBe('next-ticket');
        waiting=[];revision++;downloads.janitor={id:'next',source:'janitor',name:'Next card',ticket:'next-ticket'};
        data={id:'next',queue:queue()};
      }
    }
    if(command==='job')data=args.id==='first'?{status:firstDone?'done':'running'}:args.id==='preview'?{status:previewDone?'done':'running',info:previewDone?{...card,descriptionHtml:'<p>Preview ready</p>'}:undefined}:{status:'running'};
    if(command==='ack-job'){if(downloads.janitor?.id===args.id)delete downloads.janitor;revision++;data={queue:queue()};}
    return Response.json({data});
  }) as any;
  const cleanup=setup({dom:{addStyle:()=>()=>{}},ui:{showModal:fixtureModal,registerDrawerTab:()=>({root,onActivate:(fn:any)=>{activate=fn;return()=>{};},destroy(){}})}} as any);
  const starts=()=>calls.filter(c=>c.command==='start'&&c.args.operation==='inspect');
  try{
    await tick();activate();
    await until(()=>!!root.querySelector('.open-card'));
    root.querySelector<HTMLButtonElement>('.open-card')!.click();
    await until(()=>calls.some(c=>c.command==='start'&&c.args.operation==='janitor-info'));
    expect(starts()).toHaveLength(0);
    expect(calls.some(c=>c.command==='cancel-extraction')).toBe(false);
    await run({root,calls,starts,finishFirst(){firstDone=true;},finishPreview(){previewDone=true;},failPreview(){previewFails=true;}});
  }finally{cleanup();await tick();globalThis.fetch=oldFetch;(globalThis as any).document=oldDoc;await window.happyDOM.close();}
}

test('the batch continues while a preview loads and both complete independently',()=>fixture(async(app:any)=>{
  app.finishFirst();await until(()=>app.starts().length===1);
  await until(()=>app.calls.some((c:any)=>c.command==='job'&&c.args.id==='preview'));
  expect(document.querySelector('.info-popup')?.textContent).not.toContain('Preview ready');
  app.finishPreview();await until(()=>document.querySelector('.info-popup')?.textContent?.includes('Preview ready')===true);
  expect(app.starts()).toHaveLength(1);
  expect(app.calls.some((c:any)=>c.command==='cancel-extraction')).toBe(false);
}));

test('closing a waiting preview lets the batch continue without a Retry click',()=>fixture(async(app:any)=>{
  app.finishFirst();await until(()=>app.calls.some((c:any)=>c.command==='job'&&c.args.id==='preview'));
  [...document.querySelectorAll<HTMLButtonElement>('.info-popup button')].find(b=>b.textContent==='Close')!.click();
  await until(()=>app.starts().length===1);
}));

test('a failed preview does not strand the remaining download batch',()=>fixture(async(app:any)=>{
  app.failPreview();app.finishFirst();await until(()=>app.starts().length===1);
  await until(()=>document.querySelector('.info-popup')?.textContent?.includes('Provider unavailable')===true);
}));
