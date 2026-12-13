import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {setup} from './frontend-fixture';
import {fixtureModal} from './modal-fixture';
import {createBrowserPanel} from '../src/browse-panel';
const id='11111111-1111-1111-1111-111111111111';
const card={id,name:'Harbor',url:'https://janitorai.com/characters/'+id,nsfw:false,tags:[],publicDefinition:true};
const tick=(ms=10)=>new Promise(r=>setTimeout(r,ms));
async function until(ready:()=>boolean){const end=Date.now()+3000;while(!ready()&&Date.now()<end)await tick();expect(ready()).toBe(true);}
async function dom(fn:(root:HTMLElement)=>Promise<void>){
  const w=new Window(),oldDoc=globalThis.document,oldFetch=globalThis.fetch;(globalThis as any).document=w.document;
  const root=document.createElement('div');document.body.append(root);
  try{await fn(root);}finally{globalThis.fetch=oldFetch;(globalThis as any).document=oldDoc;await w.happyDOM.close();}
}
async function frontend(fn:(root:HTMLElement,probe:any)=>Promise<void>){
  await dom(async root=>{
    const ack=Promise.withResolvers<void>();
    const probe={release:()=>ack.resolve(),announced:0,preview:0,page2:0};
    let activate=()=>{},job=0;
    globalThis.fetch=(async(_url:any,options:any)=>{
      const {command,args}=JSON.parse(options.body);let data:any={};
      if(command==='processing-activity'&&args.active){probe.announced++;await ack.promise;}
      if(command==='start'){
        if(args.operation==='browse'){
          if(args.page===2 && ++probe.page2===1)return Response.json({error:'Source is occupied',code:'RESOURCE_BUSY'});
          data={id:'job-'+(++job),status:'done',catalog:{...args,hasMore:args.page===1,cursor:'next',cards:[args.page===1?card:{...card,id:'22222222-2222-2222-2222-222222222222',name:'Second card'}]}};
        }
        if(args.operation==='janitor-info'){probe.preview++;data={id:'job-'+(++job),status:'done',info:{...card,descriptionHtml:'<p>Loaded preview</p>'}};}
      }
      return Response.json({data});
    }) as any;
    const cleanup=setup({ui:{showModal:fixtureModal,registerDrawerTab:()=>({root,onActivate:(cb:any)=>{activate=cb;return()=>{};},destroy(){}})},dom:{addStyle:()=>()=>{}}} as any);
    try{await tick();activate();await until(()=>!!root.querySelector('.open-card'));await fn(root,probe);}
    finally{probe.release();cleanup();}
  });
}
test('a held activity acknowledgement never blocks a ready preview',()=>frontend(async(root,p)=>{
  root.querySelector<HTMLButtonElement>('.open-card')!.click();
  await until(()=>p.announced>0&&p.preview===1);
  await until(()=>document.body.textContent!.includes('Loaded preview'));
  p.release();await tick();expect(p.preview).toBe(1);
}));
test('busy load-more request waits for Browse to return',()=>frontend(async(root,p)=>{
  root.querySelector<HTMLButtonElement>('#pulls-panel-janitor .load-more')!.click();
  await until(()=>p.page2===1);
  const history=root.querySelector<HTMLButtonElement>('#pulls-tab-recent')!;history.click();
  await tick(1700);expect(history.getAttribute('aria-selected')).toBe('true');expect(p.page2).toBe(1);
  root.querySelector<HTMLButtonElement>('#pulls-tab-browse')!.click();
  await until(()=>!!root.querySelector('#pulls-panel-janitor')!.textContent?.includes('Second card'));
  expect(p.page2).toBe(2);
}));
test('replacing the list aborts obsolete lorebook work without waiting for a late response',()=>dom(async root=>{
  let first:AbortSignal|undefined;
  const jobs:any[]=[],batches:string[][]=[],gate=Promise.withResolvers<void>();
  const panel=createBrowserPanel(root,'janitor',{queue:o=>jobs.push(o),info:async()=>{},inspect:async()=>{},busy:()=>false,fail:()=>{},fetchLorebooks:async (ids,signal)=>{
    batches.push(ids);if(batches.length===1){first=signal;await gate.promise;}
    return {cards:ids.map(id=>({id,hasLorebook:true}))};
  }});
  const show=(id:string)=>panel.show({...jobs.at(-1),cards:[{...card,id,name:id,hasLorebook:null}],hasMore:false});
  try{
    panel.load();show('old');root.querySelector<HTMLInputElement>('.lorebook-filter input')!.click();
    await until(()=>batches.length===1);
    panel.searchLink('new keyword');expect(jobs.length).toBe(2);show('new');
    expect(first?.aborted).toBe(true);await until(()=>batches.length===2);
    gate.resolve();await tick();
    expect(batches).toEqual([['old'],['new']]);expect(root.querySelector('.catalog-card h3')?.textContent).toBe('new');
  }finally{gate.resolve();panel.dispose();}
}));
