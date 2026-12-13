import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {setup} from './frontend-fixture';
import {createLoreRecoveryPanel} from '../src/lore-recovery-panel';
import {JANITOR_EXTRACTION_PROFILE} from '../shared/extraction-profile';

// The standalone archived panel test below remains active. Only host scenarios
// that require retired action buttons are skipped in a basic build.
const advancedTest=(name:string,run:()=>Promise<void>)=>test.skipIf(!JANITOR_EXTRACTION_PROFILE.advancedRecovery)(name+' [advanced UI retired in basic build]',run);

const tick=()=>new Promise(resolve=>setTimeout(resolve,20));
const card=():any=>({id:'recovery-card',source:'janitor-native',sourceUrl:'https://janitorai.com/characters/11111111-1111-1111-1111-111111111111',siteTitle:'Recovery fixture',fingerprint:'original-fingerprint',ready:true,notices:[],
 character:{name:'Fixture',description:'Card description',alternateGreetings:[]},
 books:[{id:'public:original',name:'Reference book',kind:'public',worldInfo:{entries:{0:{comment:'Reference entry',content:'Original content for comparison.',key:['Reference']}}}}],
 loreRetrieval:{version:1,books:[{id:'original',title:'Reference book',state:'complete'}]}});

async function reviewFixture(run:(f:any)=>Promise<void>,options:{startError?:string;jobError?:string;missing?:boolean}={}){
 const window=new Window({url:'http://localhost:7860'}),oldDocument=globalThis.document,oldFetch=globalThis.fetch;
 (globalThis as any).document=window.document;
 const root=document.createElement('div');document.body.append(root);
 const capture=card();if(options.missing)capture.loreRetrieval.books.push({id:'missing',title:'Missing',state:'missing'});
 const calls:any[]=[];let modalRoot:HTMLElement|undefined,canceled=false;
 globalThis.fetch=(async(_url:any,request:any)=>{
  const {command,args}=JSON.parse(request.body);calls.push({command,args});let data:any={};
  if(command==='state')data={};
  if(command==='list')data={captures:[{id:capture.id,name:capture.siteTitle}]};
  if(command==='preview')data=capture;
  if(command==='start-lore-recovery'){
   if(options.startError)return new Response(JSON.stringify({error:options.startError}));
   data={id:'test-job',status:'running',recoveryMode:args.recoveryMode||'standard'};
  }
  if(command==='job')data=options.jobError?{id:'test-job',status:'failed',error:options.jobError}:{id:'test-job',status:'running',recoveryMode:options.missing?'standard':'benchmark',message:'Capturing the first response',cancelRequested:canceled};
  if(command==='cancel-lore-recovery'){canceled=true;data={id:'test-job',status:'running',recoveryMode:options.missing?'standard':'benchmark',cancelRequested:true};}
  return new Response(JSON.stringify({data}));
 }) as any;
 const ctx:any={ui:{registerDrawerTab:()=>({root,onActivate:()=>()=>{},destroy:()=>root.remove()}),showModal:()=>{
  const node=document.createElement('div');modalRoot=node;document.body.append(node);let dismiss=()=>{};
  return {root:node,onDismiss:(fn:any)=>{dismiss=fn;},dismiss:()=>{node.remove();dismiss();}};
 }},dom:{addStyle:()=>()=>{}}};
 let cleanup=()=>{};
 try{
  cleanup=setup(ctx);await tick();
  root.querySelector<HTMLButtonElement>('#pulls-tab-recent')!.click();await tick();
  [...root.querySelectorAll<HTMLButtonElement>('.history-item button')].find(button=>button.textContent==='Review')!.click();await tick();
  expect(modalRoot?.querySelector('[data-action="test-recovery"]')).toBeTruthy();
  const button=(label:string)=>[...modalRoot!.querySelectorAll<HTMLButtonElement>('button')].find(b=>b.textContent===label)!;
  await run({calls,get modal(){return modalRoot!;},button,click:(label:string)=>button(label).click()});
 }finally{cleanup();globalThis.fetch=oldFetch;(globalThis as any).document=oldDocument;await window.happyDOM.close();}
}

advancedTest('real review host starts benchmark once, locks saving, reports progress and permits cancellation',()=>reviewFixture(async f=>{
 const panel=f.modal.querySelector('.review-lore-recovery'),section=panel.closest('[role="tabpanel"]');
 expect(section.hidden).toBe(false);expect(section.querySelector('h3').textContent).toBe('Lorebooks');
 expect(panel.parentElement.previousElementSibling.classList.contains('review-section-title')).toBe(true);
 const details=panel.querySelector('.review-recovery-details'),toggle=panel.querySelector('.review-recovery-toggle');
 expect(details.hidden).toBe(true);expect(toggle.getAttribute('aria-expanded')).toBe('false');
 toggle.click();expect(details.hidden).toBe(false);expect(toggle.getAttribute('aria-controls')).toBe(details.id);
 toggle.click();expect(details.hidden).toBe(true);
 const tabs=[...f.modal.querySelectorAll('[role="tab"]')];tabs[0].click();expect(section.hidden).toBe(true);tabs[2].click();expect(section.hidden).toBe(false);
 f.click('Test recovery');await tick();
 expect(f.calls.filter((row:any)=>row.command==='start-lore-recovery')).toEqual([{command:'start-lore-recovery',args:{id:'recovery-card',fingerprint:'original-fingerprint',recoveryMode:'benchmark'}}]);
 expect(f.button('Save card').disabled).toBe(true);
 expect(f.modal.querySelector('.review-lore-recovery strong').textContent).toBe('Recovery test running');
 expect(f.modal.querySelector('.review-lore-recovery [role="status"]').textContent).toBe('Capturing the first response');
 expect(f.modal.querySelector('.review-lore-recovery [role="status"]').hidden).toBe(false);expect(details.hidden).toBe(true);
 expect(f.button('Cancel test').hidden).toBe(false);expect(f.button('Cancel test').disabled).toBe(false);
 f.click('Cancel test');await tick();
 expect(f.calls.filter((row:any)=>row.command==='cancel-lore-recovery')).toEqual([{command:'cancel-lore-recovery',args:{id:'test-job'}}]);
 expect(f.button('Canceling test…').disabled).toBe(true);
}));

advancedTest('real review host keeps helper start errors visible and restores test/save controls',()=>reviewFixture(async f=>{
 f.click('Test recovery');await tick();
 expect(f.calls.filter((row:any)=>row.command==='start-lore-recovery')).toHaveLength(1);
 expect(f.modal.querySelector('.review-lore-recovery [role="status"]').textContent).toBe('Fixture: current references are unavailable.');
 expect(f.button('Save card').disabled).toBe(false);expect(f.button('Test recovery').hidden).toBe(false);expect(f.button('Test recovery').disabled).toBe(false);
},{startError:'Fixture: current references are unavailable.'}));

advancedTest('real review host shows failed-job errors after polling and releases saving',()=>reviewFixture(async f=>{
 f.click('Test recovery');await tick();
 expect(f.modal.querySelector('.review-lore-recovery [role="status"]').textContent).toBe('Fixture: prompt capture failed.');
 expect(f.button('Save card').disabled).toBe(false);expect(f.button('Test recovery').disabled).toBe(false);
},{jobError:'Fixture: prompt capture failed.'}));

advancedTest('ordinary recovery also starts through the real review host without recursive lock notifications',()=>reviewFixture(async f=>{
 f.click('Run recovery');await tick();
 expect(f.calls.filter((row:any)=>row.command==='start-lore-recovery')).toEqual([{command:'start-lore-recovery',args:{id:'recovery-card',fingerprint:'original-fingerprint'}}]);
 expect(f.button('Save card').disabled).toBe(true);expect(f.button('Cancel recovery').disabled).toBe(false);
},{missing:true}));

test('host lock callback does not notify busy recursively or erase an action error',async()=>{
 const window=new Window(),oldDocument=globalThis.document;(globalThis as any).document=window.document;
 const root=document.createElement('div');let panel:ReturnType<typeof createLoreRecoveryPanel>|undefined,notifications=0,requests=0;
 try{
  panel=createLoreRecoveryPanel(root,card(),async()=>{requests++;throw Error('Fixture action error');},{before(){},busy(){notifications++;if(notifications>10)throw Error('Recursive busy notification');panel?.lock(false);},complete(){}});
  expect(notifications).toBe(1);panel.lock(true);panel.lock(false);expect(notifications).toBe(1);
  root.querySelector<HTMLButtonElement>('[data-action="test-recovery"]')!.click();await tick();
  expect(requests).toBe(1);expect(notifications).toBe(3);
  const status=root.querySelector<HTMLElement>('[role="status"]')!;expect(status.textContent).toBe('Fixture action error');
  panel.lock(true);panel.lock(false);expect(status.textContent).toBe('Fixture action error');expect(notifications).toBe(3);
 }finally{panel?.dispose();(globalThis as any).document=oldDocument;await window.happyDOM.close();}
});
