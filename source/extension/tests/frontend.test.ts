import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {setup} from './frontend-fixture';
test('History review of a pending Janitor download preserves greetings and saves only after confirmation',async()=>{
  const window=new Window({url:'http://localhost:7860'}),oldDoc=globalThis.document,oldFetch=globalThis.fetch;
  (globalThis as any).document=window.document;
  const root=window.document.createElement('div');window.document.body.append(root);
  const calls:any[]=[];let activate=()=>{};let modalRoot:any=null;
  const card={id:'capture-1',fingerprint:'original',ready:true,character:{name:'Example',firstMessage:'PRIMARY <img src=x>',alternateGreetings:['SECOND','THIRD']},notices:[],books:[{id:'public:a',kind:'public',name:'Lore',worldInfo:{entries:{0:{key:['test'],content:'Lore'}}}},{id:'raw',kind:'raw',name:'Recovered',worldInfo:{entries:{0:{key:[],content:'Raw',disable:true}}}}]};
  globalThis.fetch=(async(path:any,options:any)=>{
    expect(path).toBe('/api/v1/card-pulls/command');expect(options.credentials).toBe('same-origin');
    const message=JSON.parse(options.body);calls.push(message);let data:any={};
    if(message.command==='state')data={native:true};if(message.command==='list')data={captures:[{id:card.id,name:card.character.name,status:'ready'}]};
    if(message.command==='start')data={id:'job',status:'running'};
    if(message.command==='job')data={id:'job',status:'done',captureId:'capture-1'};
    if(message.command==='preview')data=card;
    if(message.command==='import')data={status:'done',name:'Example',bookIds:['saved-book']};
    return new Response(JSON.stringify({data}),{headers:{'Content-Type':'application/json'}});
  }) as any;
  const ctx:any={ui:{registerDrawerTab:()=>({root,destroy:()=>root.remove(),onActivate:(fn:any)=>{activate=fn;return()=>{};}}),showModal:()=>{modalRoot=window.document.createElement('div');window.document.body.append(modalRoot);let dismiss=()=>{};return {root:modalRoot,onDismiss:(fn:any)=>{dismiss=fn;return()=>{};},dismiss:()=>{modalRoot.remove();dismiss();}};}},dom:{addStyle:()=>()=>{}}};
  let cleanup=()=>{};
  try{
    cleanup=setup(ctx);await new Promise(r=>setTimeout(r,15));
    expect(modalRoot).toBeNull();root.querySelector<HTMLButtonElement>('#pulls-tab-recent')!.click();await new Promise(r=>setTimeout(r,10));
    root.querySelector<HTMLButtonElement>('.history-list [data-action=review]')!.click();await new Promise(r=>setTimeout(r,10));
    expect(modalRoot.textContent).toContain('PRIMARY <img');expect(modalRoot.querySelector('img')).toBeNull();
    const next=modalRoot.querySelector('[aria-label="Next greeting"]');next.click();expect(modalRoot.textContent).toContain('SECOND');next.click();expect(modalRoot.textContent).toContain('THIRD');
    expect(calls.some(c=>c.command==='import')).toBe(false);
    const checks=modalRoot.querySelectorAll('input[type=checkbox]');checks[1].checked=false;checks[1].dispatchEvent(new window.Event('change'));
    [...modalRoot.querySelectorAll('button')].find((b:any)=>b.textContent==='Save card').click();await new Promise(r=>setTimeout(r,10));
    expect(calls.find(c=>c.command==='import').args.books).toEqual(['public:a']);expect(modalRoot.textContent).toContain('Saved Example to Characters');
  }finally{cleanup();globalThis.fetch=oldFetch;(globalThis as any).document=oldDoc;await window.happyDOM.close();}
});

