import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {setup} from './frontend-fixture';
import {createCardReview} from '../src/card-review';

const tick=()=>new Promise(resolve=>setTimeout(resolve,20));
const fixtureCard=():any=>({id:'basic-card',source:'janitor-native',fingerprint:'saved-fingerprint',ready:true,
 character:{name:'Saved character',description:'A preserved definition.',firstMessage:'An opening.',alternateGreetings:['Another opening.']},notices:[],
 books:[{id:'available',kind:'public',name:'Available lore',worldInfo:{entries:{0:{comment:'Named place',key:['North Quay'],content:'North Quay has a wooden toll bridge.'}}}}],
 scripts:[],loreRetrieval:{version:1,books:[{id:'available',title:'Available lore',state:'complete'},{id:'missing',title:'Other lore',state:'unavailable'}]}});
function deferred<T>(){let resolve!:(value:T)=>void;const promise=new Promise<T>(done=>resolve=done);return {promise,resolve};}

async function fixture(card:any,run:(f:any)=>Promise<void>,previewGate?:ReturnType<typeof deferred<any>>){
 const win=new Window({url:'http://localhost:7860'}),oldDoc=globalThis.document,oldFetch=globalThis.fetch;
 (globalThis as any).document=win.document;
 const root=document.createElement('div');document.body.append(root);
 const calls:any[]=[],modals:any[]=[];let dismissals=0;
 globalThis.fetch=(async(_url:any,init:any)=>{
  const {command,args}=JSON.parse(init.body);calls.push({command,args});
  if(command==='preview'&&previewGate)return Response.json({data:await previewGate.promise});
  const data=command==='list'?{captures:[{id:card.id,source:card.source,name:card.character.name,status:'ready'}]}:
   command==='preview'?card:command==='import'?{status:'done',name:card.character.name,bookIds:args.books}:{};
  return Response.json({data});
 }) as any;
 const cleanup=setup({ui:{registerDrawerTab:()=>({root,onActivate:()=>()=>{},destroy:()=>root.remove()}),showModal:()=>{
  const node=document.createElement('div');document.body.append(node);let closed=()=>{},dead=false;
  const modal={root:node,onDismiss:(fn:()=>void)=>{closed=fn;},dismiss(){if(dead)return;dead=true;dismissals++;node.remove();closed();}};modals.push(modal);return modal;
 }},dom:{addStyle:()=>()=>{}}} as any);
 const button=(parent:ParentNode,label:string)=>[...parent.querySelectorAll<HTMLButtonElement>('button')].find(button=>button.textContent===label);
 try{
  await tick();
  await run({root,calls,modals,button,get dismissals(){return dismissals;},get modal(){return modals.at(-1)?.root;},open:async()=>{
   root.querySelector<HTMLButtonElement>('#pulls-tab-recent')!.click();await tick();
   root.querySelector<HTMLButtonElement>('[data-action=review]')!.click();await tick();
  }});
 }finally{cleanup();globalThis.fetch=oldFetch;(globalThis as any).document=oldDoc;await win.happyDOM.close();}
}

test('basic settings expose capabilities without loading model connections or offering recovery actions',()=>fixture({...fixtureCard(),extractionDiagnostics:{outcome:'completed',profile:'basic'}},async f=>{
 f.root.querySelector('#pulls-tab-filters').click();
 f.button(f.root,'Extractor').click();await tick();
 expect(f.root.textContent).toContain('Beta V1 · Basic extractor');
 expect(f.root.textContent).toContain('hidden character definitions');
 expect(f.root.textContent).toContain('directly available lorebooks');
 expect(f.root.textContent).not.toContain('LLM-assisted lore planning');
 expect(f.root.textContent).not.toContain('Model connection');
 expect(f.button(f.root,'Save assistance settings')).toBeUndefined();
 await f.open();
 for(const label of ['Run recovery','Retry recovery','Test recovery','Cancel recovery','Cancel test'])expect(f.button(f.modal,label)).toBeUndefined();
 expect(f.modal.textContent).toContain('Some lorebooks could not be downloaded');
 expect(f.modal.querySelector('.review-selection').textContent).toBe('1 entry selected · 1 lorebook');
 expect(f.modal.textContent).not.toContain('You can run recovery');
 expect(f.modal.querySelector('[data-role=saved-recovery-results]')).toBeNull();
 expect(f.button(f.modal,'Save card').disabled).toBe(false);
 expect(f.calls.some((row:any)=>/^assist-|lore-recovery/.test(row.command))).toBe(false);
}));

test('legacy recovery results remain readable and save uses the unchanged fingerprint without polling the old job',async()=>{
 const card=fixtureCard();card.loreRecoveryJob={id:'old-recovery-job',status:'running'};
 card.extractionDiagnostics={recoveryMode:'benchmark',outcome:'completed',benchmarkSummary:{union:{full:3,total:5,percentage:60}},
  keywordScan:{llmAssist:{policy:'connect-observed-passages-v1',status:'assisted',returnedCandidates:3,accepted:2,added:1}},thirdPass:{status:'captured'},clueTrace:{status:'saved',records:12,confirmed:7}};
 const before=JSON.stringify(card);
 await fixture(card,async f=>{
  await f.open();const modal=f.modal,view=modal.querySelector('.review-popup');
  expect(modal.querySelector('[data-role=saved-recovery-results]')).toBeTruthy();
  expect(modal.querySelector('[data-role=recovery-test-result]').textContent).toContain('3 of 5 comparable entries returned (60.0%)');
  expect(modal.querySelector('[data-role=recovery-assist-result]').textContent).toContain('1 selected for submission');
  expect(modal.querySelector('[data-role=recovery-third-pass]').textContent).toContain('captured');
  expect(modal.querySelector('[data-role=recovery-clue-trace]').textContent).toContain('7 verified');
  expect(modal.textContent).toContain('An older recovery was recorded as running');
  const tabs=[...view.querySelectorAll('.review-tabs [role=tab]')] as HTMLButtonElement[];
  tabs[1].click();view.querySelector('.review-scroll').scrollTop=91;
  const choice=view.querySelector('.review-book-choice input') as HTMLInputElement;choice.checked=false;choice.dispatchEvent(new choice.ownerDocument.defaultView!.Event('change'));
  await new Promise(resolve=>setTimeout(resolve,1050));
  expect(f.calls.some((row:any)=>row.command==='job'||/^assist-|lore-recovery/.test(row.command))).toBe(false);
  f.button(modal,'Save card').click();await tick();
  expect(f.calls.filter((row:any)=>row.command==='import').map((row:any)=>row.args)).toEqual([{id:card.id,fingerprint:'saved-fingerprint',books:[]}]);
  expect(f.modals).toHaveLength(1);expect(f.dismissals).toBe(0);expect(f.modal).toBe(modal);expect(view.isConnected).toBe(true);
  expect(view.querySelector('.review-tabs [aria-selected=true]').textContent).toContain('Greetings');
  expect(view.querySelector('.review-scroll').scrollTop).toBe(91);
  expect(modal.textContent).toContain('Saved Saved character to Characters');
 });
 expect(JSON.stringify(card)).toBe(before);
});

test('closing a basic review before preview arrives cannot reopen or replace the modal',async()=>{
 const gate=deferred<any>();
 await fixture(fixtureCard(),async f=>{
  await f.open();const modal=f.modal;
  f.button(modal,'Close').click();expect(f.dismissals).toBe(1);
  gate.resolve(fixtureCard());await tick();
  expect(f.modals).toHaveLength(1);expect(modal.isConnected).toBe(false);expect(document.querySelector('.review-popup')).toBeNull();
 },gate);
});

test('legacy raw lore remains editable and non-Janitor reviews do not gain basic recovery messaging',async()=>{
 const win=new Window(),oldDoc=globalThis.document;(globalThis as any).document=win.document;
 try{
  const old=fixtureCard();old.books=[{id:'legacy-raw',kind:'raw',name:'Earlier recovered lore',worldInfo:{entries:{0:{content:'Aster commands the North Quay watch.',key:[]}}}}];
  const before=JSON.stringify(old),root=document.createElement('div');document.body.append(root);const review=createCardReview(root,old);
  expect(root.querySelector('.review-cleanup')).toBeTruthy();expect(review.cleanupPlan()?.groups).toHaveLength(1);expect(review.selected.size).toBeGreaterThan(0);expect(JSON.stringify(old)).toBe(before);review.dispose();
  const other=document.createElement('div'),chub=createCardReview(other,{...fixtureCard(),source:'chub'});
  expect(other.querySelector('.review-lore-summary')).toBeNull();expect(other.textContent).not.toContain('This basic build');chub.dispose();
 }finally{(globalThis as any).document=oldDoc;await win.happyDOM.close();}
});
