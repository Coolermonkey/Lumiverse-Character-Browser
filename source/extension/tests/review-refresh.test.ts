import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {setup} from './frontend-fixture';
import {JANITOR_EXTRACTION_PROFILE} from '../shared/extraction-profile';

// Retained reference coverage for the archived advanced UI. Basic builds have
// no recovery completion event; basic-extractor-ui.test.ts covers current review.
const advancedTest=(name:string,run:()=>Promise<void>)=>test.skipIf(!JANITOR_EXTRACTION_PROFILE.advancedRecovery)(name+' [advanced UI retired in basic build]',run);

const tick=()=>new Promise(resolve=>setTimeout(resolve,15));
function deferred<T>(){let resolve!:(value:T)=>void;const promise=new Promise<T>(done=>resolve=done);return {promise,resolve};}
const book=(id:string)=>({id,name:id,kind:'public',worldInfo:{entries:{0:{key:[id],content:'Written lore for '+id}}}});
const card={id:'refresh-card',source:'janitor-native',fingerprint:'before',ready:true,character:{name:'Before recovery',description:'Original card',firstMessage:'A greeting',alternateGreetings:[]},notices:[],books:[book('original')],loreRetrieval:{version:1,books:[{id:'original',title:'Original',state:'complete'},{id:'missing',title:'Missing',state:'missing'}]}};
const updated={...card,fingerprint:'after',character:{...card.character,name:'After recovery'},books:[...card.books,book('new')],loreRetrieval:{...card.loreRetrieval,attempted:true}};

async function fixture(run:(f:any)=>Promise<void>){
 const win=new Window({url:'http://localhost:7860'}),oldDoc=globalThis.document,oldFetch=globalThis.fetch;
 (globalThis as any).document=win.document;
 const root=document.createElement('div');document.body.append(root);
 const calls:any[]=[],modals:any[]=[],previews:ReturnType<typeof deferred<any>>[]=[];let previewCount=0,dismissals=0;
 globalThis.fetch=(async(_url:any,init:any)=>{
  const {command,args}=JSON.parse(init.body);calls.push({command,args});
  if(command==='preview')return Response.json(++previewCount===1?{data:card}:await previews[previewCount-2].promise);
  const data=command==='list'?{captures:[{id:card.id,source:card.source,name:card.character.name,status:'ready'}]}:
   command==='start-lore-recovery'?{id:'recovery-job',status:'running',recoveryMode:args.recoveryMode||'standard'}:
   command==='job'?{id:'recovery-job',status:'done'}:{};
  return Response.json({data});
 }) as any;
 const cleanup=setup({ui:{registerDrawerTab:()=>({root,onActivate:()=>()=>{},destroy:()=>root.remove()}),showModal:()=>{
  const node=document.createElement('div');document.body.append(node);let closed=()=>{},dead=false;
  const modal={root:node,onDismiss:(fn:()=>void)=>{closed=fn;},dismiss(){if(dead)return;dead=true;dismissals++;node.remove();closed();}};modals.push(modal);return modal;
 }},dom:{addStyle:()=>()=>{}}} as any);
 const click=(parent:ParentNode,label:string)=>{const button=[...parent.querySelectorAll<HTMLButtonElement>('button')].find(button=>button.textContent===label);expect(button).toBeTruthy();button!.click();};
 try{
  await tick();root.querySelector<HTMLButtonElement>('#pulls-tab-recent')!.click();await tick();
  root.querySelector<HTMLButtonElement>('[data-action=review]')!.click();await tick();
  await run({root,calls,modals,click,get dismissals(){return dismissals;},get modal(){return modals.at(-1).root;},nextPreview(){const gate=deferred<any>();previews.push(gate);return gate;}});
 }finally{cleanup();globalThis.fetch=oldFetch;(globalThis as any).document=oldDoc;await win.happyDOM.close();}
}

for(const action of ['Test recovery','Run recovery'])advancedTest(action+' refreshes the existing modal without dropping the visible view or draft',()=>fixture(async f=>{
 const modal=f.modal,oldView=modal.querySelector('.review-popup'),gate=f.nextPreview();
 const choice=oldView.querySelector('.review-book-choice input') as HTMLInputElement;choice.checked=false;choice.dispatchEvent(new choice.ownerDocument.defaultView!.Event('change'));
 f.click(modal,action);await tick();
 expect(f.calls.filter((call:any)=>call.command==='preview')).toHaveLength(2);
 expect(f.modals).toHaveLength(1);expect(f.dismissals).toBe(0);expect(oldView.isConnected).toBe(true);
 const tabs=[...oldView.querySelectorAll('.review-tabs [role=tab]')] as HTMLButtonElement[];tabs[1].click();oldView.querySelector('.review-scroll').scrollTop=145;
 expect([...modal.querySelectorAll('button')].find((button:any)=>button.textContent==='Save card').disabled).toBe(true);
 gate.resolve({data:updated});await tick();
 expect(f.modals).toHaveLength(1);expect(f.dismissals).toBe(0);expect(f.modal).toBe(modal);expect(oldView.isConnected).toBe(false);
 const next=modal.querySelector('.review-popup');expect(next.querySelector('h2').textContent).toBe('After recovery');
 expect(next.querySelector('.review-tabs [aria-selected=true]').textContent).toContain('Greetings');expect(next.querySelector('.review-scroll').scrollTop).toBe(145);
 expect([...next.querySelectorAll('.review-book-choice input')].map((input:any)=>input.checked)).toEqual([false,true]);
 expect(f.calls.find((call:any)=>call.command==='start-lore-recovery').args.recoveryMode).toBe(action==='Test recovery'?'benchmark':undefined);
}));

advancedTest('a failed completion refresh keeps the current review and retries in the same modal',()=>fixture(async f=>{
 const modal=f.modal,view=modal.querySelector('.review-popup'),failed=f.nextPreview();f.click(modal,'Test recovery');await tick();
 failed.resolve({error:'Temporary preview failure'});await tick();
 expect(view.isConnected).toBe(true);expect(f.dismissals).toBe(0);expect(modal.textContent).toContain('Your current view is kept');
 expect([...modal.querySelectorAll('button')].find((button:any)=>button.textContent==='Save card').disabled).toBe(true);
 expect([...modal.querySelectorAll('button')].find((button:any)=>button.textContent==='Run recovery').disabled).toBe(true);
 expect(view.querySelector('.review-book-choice input').disabled).toBe(true);
 view.querySelectorAll('.review-tabs [role=tab]')[0].click();expect(view.querySelector('.review-tabs [aria-selected=true]').textContent).toContain('Details');
 const retry=f.nextPreview();f.click(modal,'Retry refresh');await tick();expect(view.isConnected).toBe(true);
 retry.resolve({data:updated});await tick();expect(f.modals).toHaveLength(1);expect(f.modal).toBe(modal);expect(modal.querySelector('h2').textContent).toBe('After recovery');
 expect([...modal.querySelectorAll('button')].find((button:any)=>button.textContent==='Save card').disabled).toBe(false);
}));

advancedTest('closing while the completion refresh is pending never reopens the review',()=>fixture(async f=>{
 const modal=f.modal,gate=f.nextPreview();f.click(modal,'Run recovery');await tick();f.click(modal,'Close');
 expect(f.dismissals).toBe(1);expect(modal.isConnected).toBe(false);
 gate.resolve({data:updated});await tick();expect(f.modals).toHaveLength(1);expect(document.querySelector('.review-popup')).toBeNull();
}));
