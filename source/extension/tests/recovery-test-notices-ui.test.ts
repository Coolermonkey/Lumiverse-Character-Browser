import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {createCardReview} from '../src/card-review';

// These are the exact persisted strings written by earlier releases.
const completed='Recovery test completed. Original lorebooks were reserved for comparison; results are in the extraction diagnostics.';
const incomplete='Recovery test was incomplete. Its available evidence is in the extraction diagnostics.';
const stored=(notices:string[],diagnostics:any)=>({id:'old-download',fingerprint:'stored-fingerprint',source:'janitor-native',ready:true,
 character:{name:'Saved download'},books:[],notices,diagnosticRunIds:['old-failed-run','latest-run'],extractionDiagnostics:diagnostics});

async function render(card:any,check:(root:HTMLElement)=>void){
 const w=new Window(),previous=globalThis.document,before=JSON.stringify(card);
 (globalThis as any).document=w.document;
 try{
  const root=document.createElement('div');document.body.append(root);createCardReview(root,card);
  check(root);
  expect(JSON.stringify(card)).toBe(before);
  expect(card.fingerprint).toBe('stored-fingerprint');
  expect(card.diagnosticRunIds).toEqual(['old-failed-run','latest-run']);
 }finally{(globalThis as any).document=previous;await w.happyDOM.close();}
}
const displayed=(root:HTMLElement)=>[...root.querySelectorAll('.review-notices li')].map(row=>row.textContent);

test('reopening an old successful benchmark shows one current status without rewriting the stored capture',async()=>{
 const warning='A private attached lorebook was not downloaded.';
 const cleanup='Janitor settings could not be restored. Earlier cleanup details were retained.';
 const card=stored([warning,completed,cleanup,incomplete],{runId:'latest-run',recoveryMode:'benchmark',outcome:'completed'});
 await render(card,root=>{
  const notices=displayed(root);
  expect(notices).toHaveLength(3);expect(notices.filter(row=>row===completed)).toHaveLength(1);expect(notices).not.toContain(incomplete);
  expect(notices.filter(row=>row!==completed)).toEqual([warning,cleanup]);
  expect(root.querySelector('.review-notices summary')?.textContent).toBe('3 extraction notices');
 });
});

test('the latest incomplete test preserves its failure details and removes only the old completed status',async()=>{
 const failure='Lore follow-up could not finish. Timed out waiting for the response.';
 const cleanup='Temporary Janitor chat old-chat could not be removed. Saved cleanup details.';
 await render(stored([completed,incomplete,failure,cleanup],{runId:'latest-run',recoveryMode:'benchmark',outcome:'recovery-failed'}),root=>{
  const notices=displayed(root);
  expect(notices).toHaveLength(3);expect(notices.filter(row=>row===incomplete)).toHaveLength(1);expect(notices).not.toContain(completed);
  expect(notices.filter(row=>row!==incomplete)).toEqual([failure,cleanup]);
  expect(root.querySelector('.review-notices summary')?.textContent).toBe('3 extraction notices');
 });
});

test('status-like source notices are preserved because only the two exact generated strings are normalized',async()=>{
 const other=completed+' This longer notice is separate historical detail.';
 await render(stored([incomplete,other,completed],{runId:'latest-run',recoveryMode:'benchmark',outcome:'completed'}),root=>{
  expect(displayed(root)).toHaveLength(2);expect(displayed(root)).toContain(other);expect(displayed(root)).toContain(completed);
  expect(root.querySelector('.review-notices summary')?.textContent).toBe('2 extraction notices');
 });
});

test('an old capture without a current benchmark report keeps its original notices',async()=>{
 for(const diagnostics of [undefined,{recoveryMode:'standard',outcome:'completed'}]){
  await render(stored([completed,incomplete],diagnostics),root=>{
   expect(displayed(root)).toEqual([completed,incomplete]);
   expect(root.querySelector('.review-notices summary')?.textContent).toBe('2 extraction notices');
  });
 }
});
