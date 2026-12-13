import {describeAssistDiagnostics} from './recovery-assist-summary';

/** Read-only retrieval/history. No request callback, timer, or job controls. */
export function createLoreRetrievalSummary(parent:HTMLElement,card:any){
 if(!['janitor','janitor-native'].includes(card.source))return;
 const report=card.loreRetrieval,diagnostics=card.extractionDiagnostics;
 const books=report?.version===1&&Array.isArray(report.books)?report.books.filter((book:any)=>book&&typeof book==='object'):[];
 const hasHistory=!!card.loreRecoveryJob||report?.attempted===true||diagnostics?.recoveryMode==='benchmark'||!!diagnostics?.followUp||!!diagnostics?.thirdPass||!!diagnostics?.keywordScan?.llmAssist||!!diagnostics?.clueTrace||
  (Array.isArray(card.books)&&card.books.some((book:any)=>['raw','reconstructed'].includes(book?.kind)));
 if(!books.length&&!hasHistory)return;
 const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='',host:HTMLElement=parent)=>{const node=document.createElement(tag);node.textContent=text;host.append(node);return node;};
 const root=el('section');root.className='review-lore-summary';root.setAttribute('aria-label','Lorebook retrieval');
 if(books.length){
  const missing=books.filter((book:any)=>book.state!=='complete');
  el('strong',`${books.length-missing.length} of ${books.length} attached lorebooks fully downloaded`,root);
  el('p',missing.length?'Some lorebooks could not be downloaded. You can save the retrieved data; this basic build does not recover unavailable lore.':'Every attached lorebook was downloaded. Ready to review and save.',root);
  if(missing.length){
   const details=el('details','',root);details.className='cp-disclosure';el('summary','Unavailable lorebooks',details);
   const list=el('ul','',details);
   for(const book of missing)el('li',`${typeof book.title==='string'&&book.title.trim()?book.title:'Untitled lorebook'} — full download unavailable`,list);
  }
 }
 if(!hasHistory)return;
 const history=el('details','',root);history.className='cp-disclosure';history.dataset.role='saved-recovery-results';
 el('summary','Saved recovery results',history);
 el('p','Results from an earlier extractor are kept for review. This build does not run or resume lore recovery.',history).className='muted';
 if(card.loreRecoveryJob?.status==='running')el('p','An older recovery was recorded as running. Only its saved results are shown here.',history);
 if(report?.attempted)el('p','Recovery was previously attempted; completeness of recovered text is unknown.',history);
 const score=diagnostics?.recoveryMode==='benchmark'?diagnostics.benchmarkSummary?.union:undefined;
 if(score){
  const scored=Number.isSafeInteger(score.full)&&Number.isSafeInteger(score.total)&&score.total>0&&score.full>=0&&score.full<=score.total&&typeof score.percentage==='number'&&Number.isFinite(score.percentage)&&score.percentage>=0&&score.percentage<=100;
  const result=el('p',scored?`Saved recovery test: ${score.full} of ${score.total} comparable entries returned (${score.percentage.toFixed(1)}%).`:'Saved recovery test: comparable coverage could not be scored.',history);result.dataset.role='recovery-test-result';
  el('p','This is the recorded raw benchmark, not a relevance-adjusted score. It excludes unavailable books and disabled or unsupported original entries.',history).className='muted';
  if(score.sharedBodyFullEntries>0)el('p','Some original entries share identical text; this does not prove separate activations.',history).className='muted';
 }
 const assistance=[['First pass',diagnostics?.keywordScan?.llmAssist],['Second pass',diagnostics?.followUp?.keywordScan?.llmAssist]] as const;
 for(const [label,value]of assistance){
  if(!value)continue;
  const result=el('p',`${label}: saved model assistance ${value.status==='assisted'?'was used':value.status==='skipped'?'was skipped':'fell back to the algorithm'}. ${describeAssistDiagnostics(value)}`.trim(),history);result.dataset.role='recovery-assist-result';
 }
 const third=diagnostics?.thirdPass;
 if(third){
  const status=third.status==='captured'?'captured':third.status==='skipped'?'skipped':third.status==='failed'?'failed':third.status==='interrupted'?'interrupted':'not completed';
  const result=el('p',`Saved third pass: ${status}. Algorithm only; no additional model call.`,history);result.dataset.role='recovery-third-pass';
 }
 const trace=diagnostics?.clueTrace;
 if(trace){
  const saved=trace.status==='saved'&&Number.isSafeInteger(trace.records)&&trace.records>=0&&Number.isSafeInteger(trace.confirmed)&&trace.confirmed>=0;
  const result=el('p',saved?`Local clue trace saved: ${trace.records} candidate records; ${trace.confirmed} verified in submitted recovery input.`:'The earlier clue trace is unavailable.',history);result.dataset.role='recovery-clue-trace';
 }
}
