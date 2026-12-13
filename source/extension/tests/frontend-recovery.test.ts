import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {setup} from './frontend-fixture';
const wait=()=>new Promise(r=>setTimeout(r,15));

async function fixture(run:(f:any)=>Promise<void>,state:any={},initialReceipt:any=null){
  const window=new Window({url:'http://localhost:7860'}),oldDoc=globalThis.document,oldFetch=globalThis.fetch;
  (globalThis as any).document=window.document;
  const root=window.document.createElement('div');window.document.body.append(root);
  let activate=()=>{},modalRoot:any,receipt:any=initialReceipt;
  const calls:any[]=[];
  const card={id:'capture-a',fingerprint:'f',ready:true,character:{name:'Fixture',alternateGreetings:[]},notices:[],books:[]};
  globalThis.fetch=(async(_path:any,options:any)=>{
    const {command,args}=JSON.parse(options.body);calls.push({command,args});let data:any={};
    if(command==='state')data=state;
    if(command==='list')data={captures:[{id:card.id,name:card.character.name}]};
    if(command==='preview')data={...card,receipt};
    if(command==='import')receipt=data={status:'running',name:'Fixture',bookIds:[],progress:0};
    if(command==='receipt')data=receipt;
    if(command==='recover')receipt=data={status:'failed',name:'Fixture',bookIds:[],error:'No items remain.'};
    return new Response(JSON.stringify({data}));
  }) as any;
  const ctx:any={ui:{registerDrawerTab:()=>({root,onActivate:(fn:any)=>{activate=fn;return()=>{};},destroy:()=>root.remove()}),showModal:()=>{
    const node=window.document.createElement('div');modalRoot=node;window.document.body.append(node);let dismiss=()=>{};
    return {root:node,onDismiss:(fn:any)=>{dismiss=fn;},dismiss:()=>{node.remove();dismiss();}};
  }},dom:{addStyle:()=>()=>{}}};
  let cleanup=()=>{};
  try{
    cleanup=setup(ctx);await wait();
    await run({root,calls,get modal(){return modalRoot;},activate:()=>activate(),setReceipt:(r:any)=>{receipt=r;},
      review:async()=>{root.querySelector<HTMLButtonElement>('#pulls-tab-recent')!.click();await wait();[...root.querySelectorAll('.history-item button')].find(b=>b.textContent==='Review')!.click();await wait();},
      click:(text:string)=>[...modalRoot.querySelectorAll('button')].find((b:any)=>b.textContent===text)?.click()});
  }finally{cleanup();globalThis.fetch=oldFetch;(globalThis as any).document=oldDoc;await window.happyDOM.close();}
}
test('save failure restores retry in the open review, and partial cleanup offers recheck',async()=>{
  await fixture(async f=>{
    await f.review();f.click('Save card');await wait();
    const save=()=>[...f.modal.querySelectorAll('button')].find((b:any)=>b.textContent==='Save card') as any;
    expect(save().hidden).toBe(true);
    f.setReceipt({status:'failed',name:'Fixture',bookIds:[],error:'Temporary failure'});f.activate();await wait();
    expect(save().hidden).toBe(false);expect(save().disabled).toBe(false);
    f.click('Save card');await wait();f.setReceipt({status:'partial',name:'Fixture',bookIds:['unfinished'],error:'Cleanup failed'});f.activate();await wait();
    const recheck=[...f.modal.querySelectorAll('button')].find((b:any)=>b.textContent==='Recheck interrupted save') as any;
    expect(recheck?.hidden).toBe(false);expect(save().hidden).toBe(true);
    recheck.click();await wait();expect(save().hidden).toBe(false);
  });
});
test('reopening checks the tracked import instead of a different last-previewed card',async()=>{
  await fixture(async f=>{
    expect(f.calls.filter((c:any)=>c.command==='receipt').map((c:any)=>c.args.id)).toContain('capture-a');
    expect(f.calls.some((c:any)=>c.command==='receipt'&&c.args.id==='other-preview')).toBe(false);
  },{captureId:'other-preview',importId:'capture-a'});
});

for(const status of ['running','partial','interrupted'])test('restored '+status+' save stays in Recent Extractions until Review is clicked',async()=>{
  await fixture(async f=>{
    expect(f.modal).toBeUndefined();expect(f.calls.some((c:any)=>c.command==='preview')).toBe(false);
    await f.review();expect(f.modal.querySelector('.review-popup')).toBeTruthy();
  },{importId:'capture-a'},{status,name:'Fixture',progress:0,bookIds:[]});
});

test('review discards only after confirmation and completed saves hide that action',async()=>{
  await fixture(async f=>{
    await f.review();
    const more=f.modal.querySelector('.review-more');
    more.open=true;f.click('Discard download…');f.click('Keep download');expect(more.open).toBe(false);
    expect(f.calls.some((call:any)=>call.command==='cancel-extraction')).toBe(false);
    more.open=true;f.click('Discard download…');f.click('Discard download');await wait();
    expect(f.calls.filter((call:any)=>call.command==='cancel-extraction').map((call:any)=>call.args)).toEqual([{kind:'capture',id:'capture-a'}]);
  });
  await fixture(async f=>{await f.review();expect(f.modal.querySelector('.review-more').hidden).toBe(true);},{},{status:'done',name:'Fixture',bookIds:[]});
});

