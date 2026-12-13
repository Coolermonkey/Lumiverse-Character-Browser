import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {setup} from './frontend-fixture';
import {fixtureModal} from './modal-fixture';
const tick=()=>new Promise(r=>setTimeout(r,10));
async function until(check:()=>boolean){const until=Date.now()+3000;while(!check()&&Date.now()<until)await tick();expect(check()).toBe(true);}
const id='11111111-1111-1111-1111-111111111111',bookId='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const card={id,name:'Harbor captain',url:'https://janitorai.com/characters/'+id,publicDefinition:true,tags:[]};
async function fixture(run:(root:HTMLElement,calls:any[],control:any)=>Promise<void>){
  const w=new Window(),oldDoc=globalThis.document,oldFetch=globalThis.fetch;(globalThis as any).document=w.document;
  const root=document.createElement('div');document.body.append(root);let activate=()=>{},pageAttempts=0;
  const calls:any[]=[],jobs=new Map<string,any>(),control={previewBusy:0,bookBusy:0,secondPageDeferred:false,holdSecondPage:false,releaseSecondPage:()=>{}};
  globalThis.fetch=(async(_url:any,options:any)=>{
    const {command,args}=JSON.parse(options.body);calls.push({command,args});let data:any={};
    if(command==='start'){
      if(args.operation==='janitor-info'&&control.previewBusy-->0||args.operation==='janitor-lorebook-info'&&control.bookBusy-->0)return Response.json({error:'Source is occupied',code:'RESOURCE_BUSY'});
      const jobId='job-'+jobs.size;
      if(args.operation==='browse'){
        if(args.page===2&&control.secondPageDeferred&&++pageAttempts===1){data={id:jobId,status:'running'};jobs.set(jobId,{status:'deferred'});}
        else data={id:jobId,status:'done',catalog:{...args,hasMore:args.page===1,cursor:'next',cards:[args.page===1?card:{...card,id:'22222222-2222-2222-2222-222222222222',name:'Second card'}]}};
        if(args.page===2&&control.holdSecondPage){const completed=data;control.releaseSecondPage=()=>jobs.set(jobId,completed);data={id:jobId,status:'running'};}
      }else if(args.operation==='janitor-info')data={id:jobId,status:'done',info:{...card,descriptionHtml:'<p>Loaded preview</p>',lorebooks:[{id:bookId,title:'Harbor lore',url:'https://janitorai.com/scripts/'+bookId,visibility:'public',kind:'lorebook'}]}};
      else if(args.operation==='janitor-lorebook-info')data={id:jobId,status:'done',info:{source:'janitor',id:bookId,title:'Harbor lore',descriptionHtml:'<p>Loaded book</p>',visibility:'public',pageAvailable:true}};
      if(!jobs.has(jobId))jobs.set(jobId,data);
    }
    if(command==='job')data=jobs.get(args.id);
    return Response.json({data});
  }) as any;
  const cleanup=setup({ui:{showModal:fixtureModal,registerDrawerTab:()=>({root,onActivate:(fn:any)=>{activate=fn;return()=>{};},destroy(){}})},dom:{addStyle:()=>()=>{}}} as any);
  try{await tick();activate();await until(()=>!!root.querySelector('.open-card'));await run(root,calls,control);}
  finally{cleanup();globalThis.fetch=oldFetch;(globalThis as any).document=oldDoc;await w.happyDOM.close();}
}
const open=(root:HTMLElement)=>root.querySelector<HTMLButtonElement>('.open-card')!.click();

test('deferred next-page scan resumes behind an open preview and retains existing tiles',()=>fixture(async(root,calls,control)=>{
  control.secondPageDeferred=true;
  const first=root.querySelector('.catalog-card');
  root.querySelector<HTMLButtonElement>('.load-more')!.click();open(root);
  await until(()=>root.textContent!.includes('Second card'));
  expect(document.querySelector('.info-popup')).not.toBeNull();
  expect(root.querySelector('.catalog-card')).toBe(first);
  expect(calls.filter(c=>c.command==='start'&&c.args.operation==='browse').map(c=>c.args.page)).toEqual([1,2,2]);
  expect(root.textContent).not.toContain('Scan paused');
}));

test('busy previews and lorebooks start automatically without a Retry click',()=>fixture(async(root,calls,control)=>{
  control.previewBusy=1;open(root);
  await until(()=>!!document.querySelector('.info-lorebook-card'));
  expect(calls.filter(c=>c.command==='start'&&c.args.operation==='janitor-info')).toHaveLength(2);
  control.bookBusy=1;document.querySelector<HTMLButtonElement>('.info-lorebook-card')!.click();
  await until(()=>document.querySelector('.lorebook-reader')?.textContent?.includes('Loaded book')===true);
  expect(calls.filter(c=>c.command==='start'&&c.args.operation==='janitor-lorebook-info')).toHaveLength(2);
  expect(document.querySelector('.lorebook-reader .status.error')).toBeNull();
}));

test('closing a busy preview removes its queued start',()=>fixture(async(root,calls,control)=>{
  control.previewBusy=100;open(root);
  await until(()=>calls.some(c=>c.command==='start'&&c.args.operation==='janitor-info'));
  [...document.querySelectorAll<HTMLButtonElement>('.info-popup button')].find(b=>b.textContent==='Close')!.click();
  await new Promise(r=>setTimeout(r,850));
  expect(calls.filter(c=>c.command==='start'&&c.args.operation==='janitor-info')).toHaveLength(1);
  expect(document.querySelector('.info-popup')).toBeNull();
}));

test('a completed scan wakes its waiting preview before the fallback timer and never starts it twice',()=>fixture(async(root,calls,control)=>{
  control.holdSecondPage=true;control.previewBusy=1;
  root.querySelector<HTMLButtonElement>('.load-more')!.click();
  await until(()=>calls.some(c=>c.command==='start'&&c.args.page===2));open(root);
  await until(()=>calls.some(c=>c.command==='start'&&c.args.operation==='janitor-info'));
  await new Promise(r=>setTimeout(r,100));
  expect(calls.filter(c=>c.command==='start'&&c.args.operation==='janitor-info')).toHaveLength(1);
  const released=Date.now();control.releaseSecondPage();
  await until(()=>!!document.querySelector('.info-lorebook-card'));
  expect(Date.now()-released).toBeLessThan(1000);
  await new Promise(r=>setTimeout(r,1600));
  expect(calls.filter(c=>c.command==='start'&&c.args.operation==='janitor-info')).toHaveLength(2);
}));
