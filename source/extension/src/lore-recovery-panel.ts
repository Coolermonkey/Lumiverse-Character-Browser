import {describeAssistDiagnostics} from './recovery-assist-summary';
/** Recovery is a separate user action after normal retrieval. The helper owns
 * the job; closing this view only stops polling, never deletes the capture. */
let sequence=0;
export function createLoreRecoveryPanel(parent:HTMLElement,card:any,request:(command:string,args:any)=>Promise<any>,hooks:{before:()=>void;busy:(value:boolean)=>void;complete:()=>void}){
 const report=card.loreRetrieval;
 if(card.source!=='janitor-native'||report?.version!==1||!Array.isArray(report.books)||!report.books.length)return {dispose(){},lock(_value:boolean){}};
 const root=document.createElement('section');root.className='review-lore-recovery';root.setAttribute('aria-label','Lorebook retrieval');parent.prepend(root);
 const row=document.createElement('div');row.className='review-recovery-row';
 const heading=document.createElement('strong'),status=document.createElement('p'),action=document.createElement('button'),testAction=document.createElement('button'),testHelp=document.createElement('p'),testResult=document.createElement('p');
 const details=document.createElement('div'),toggle=document.createElement('button'),explanation=document.createElement('p');
 details.className='review-recovery-details';details.id=`lore-recovery-details-${++sequence}`;details.hidden=true;
 toggle.type='button';toggle.className='review-recovery-toggle';toggle.textContent='▸ Details';toggle.setAttribute('aria-expanded','false');toggle.setAttribute('aria-controls',details.id);toggle.setAttribute('aria-label','Lorebook retrieval details');
 toggle.onclick=()=>{details.hidden=!details.hidden;toggle.setAttribute('aria-expanded',String(!details.hidden));toggle.textContent=details.hidden?'▸ Details':'▾ Details';};
 status.setAttribute('role','status');status.setAttribute('aria-live','polite');action.type='button';action.className='primary';
 testAction.type='button';testAction.textContent='Test recovery';testAction.className='secondary';testAction.dataset.action='test-recovery';
 testHelp.className='muted';testHelp.textContent='Test recovery with original lorebooks reserved for comparison. Your downloaded books stay unchanged.';
 testResult.className='muted';testResult.dataset.role='recovery-test-result';
 row.append(heading,action,testAction,toggle);details.append(explanation,testHelp,testResult);root.append(row,status,details);
 const missing=report.books.filter((book:any)=>book.state!=='complete'),complete=report.books.length-missing.length;
 const canBenchmark=card.ready&&Array.isArray(card.books)&&card.books.some((book:any)=>book?.kind==='public'&&book.worldInfo?.entries&&typeof book.worldInfo.entries==='object'&&Object.values<any>(book.worldInfo.entries).some(row=>typeof row?.content==='string'&&row.content.trim()));
 const score=card.extractionDiagnostics?.recoveryMode==='benchmark'?card.extractionDiagnostics.benchmarkSummary?.union:undefined;
 if(score){
  const comparable=Number.isSafeInteger(score.full)&&Number.isSafeInteger(score.total)&&score.total>0&&typeof score.percentage==='number'&&Number.isFinite(score.percentage);
  testResult.textContent=comparable?`Recovery test: ${score.full} of ${score.total} comparable entries returned across all captured responses (${score.percentage.toFixed(1)}%). Current public originals only; unavailable books and disabled or unsupported original entries are excluded.`:'Recovery test: comparable entry coverage could not be scored. See the extraction diagnostics.';
  if(score.sharedBodyFullEntries>0)testResult.textContent+=' Some original entries share identical text; this does not prove separate activations.';
 }
 const assistResult=document.createElement('p');assistResult.className='muted';assistResult.dataset.role='recovery-assist-result';
 const assistance=[['First pass',card.extractionDiagnostics?.keywordScan?.llmAssist],['Second pass',card.extractionDiagnostics?.followUp?.keywordScan?.llmAssist]] as const;
 const labels=assistance.filter(([,value])=>value).map(([label,value])=>{
  const crossPassage=value.policy==='connect-observed-passages-v1';
  const fallbackReasons:Record<string,string>={'timeout':'model request timed out','canceled':'model request canceled','permission':'generation permission unavailable','connection':'selected connection unavailable','disabled':'model assistance disabled','unavailable':'model request unavailable','request-failed':'model request failed','invalid-response':'model response could not be validated','invalid-context':'source context could not be validated','no-valid-connections':'no new supported clues','no-connections':'no new connections'};
  const result=crossPassage?(value.status==='assisted'?`${label}: ${value.model||'model'} proposed cross-passage clues.`:value.status==='skipped'?`${label}: model review skipped.`:`${label}: source-grounded plan retained${fallbackReasons[value.reason]?` (${fallbackReasons[value.reason]})`:''}.`):value.status==='assisted'?`${label}: ${value.model||'model'} ${value.policy==='expand-evidence-map-v1'?'expanded lore evidence':value.policy==='resolve-source-connections'?'resolved connections':'ranked clues'} (${Number.isSafeInteger(value.added)?value.added:0} additional).`:`${label}: ${value.policy==='expand-evidence-map-v1'?'source-grounded plan':'algorithm fallback'} (${String(value.reason||'unavailable')}).`;
  return [result,describeAssistDiagnostics(value)].filter(Boolean).join(' ');
 });
 assistResult.textContent=labels.length?labels.join(' '):'LLM assistance was not used in this run.';details.append(assistResult);
 const thirdResult=document.createElement('p');thirdResult.className='muted';thirdResult.dataset.role='recovery-third-pass';
 const third=card.extractionDiagnostics?.thirdPass;
 if(third){
  const terms=third.keywordScan?.keywords,blocks=third.addedBlocks;
  if(third.status==='captured')thirdResult.textContent=`Third pass: algorithm only${Number.isSafeInteger(terms)&&terms>=0?`; tried ${terms} newly observed name${terms===1?'':'s'}`:''}.${Number.isSafeInteger(blocks)&&blocks>=0?` Retained ${blocks} additional lore block${blocks===1?'':'s'}.`:''}`;
  else if(third.status==='skipped'){
   const reasons:Record<string,string>={'no-new-lore':'the second pass returned no new lore','no-new-terms':'no untried names were found in the new lore','no-second-pass':'the second pass was not needed','previous-pass-incomplete':'the second pass did not complete'};
   thirdResult.textContent=`Third pass: skipped${reasons[third.reason]?` because ${reasons[third.reason]}`:''}. No additional model call.`;
  }else thirdResult.textContent=`Third pass: ${third.status==='failed'?'failed':third.status==='interrupted'?'interrupted':'no completed response'}. Earlier recovered lore was kept. No additional model call.`;
 }
 details.append(thirdResult);
 const traceResult=document.createElement('p');traceResult.className='muted';traceResult.dataset.role='recovery-clue-trace';
 const trace=card.extractionDiagnostics?.clueTrace;
 if(trace?.status==='saved'&&Number.isSafeInteger(trace.records)&&Number.isSafeInteger(trace.confirmed))traceResult.textContent=`Local clue trace saved: ${trace.records} candidate records; ${trace.confirmed} verified in submitted recovery input. Counts cover all recorded recovery passes.${trace.omittedObservations?' The trace reached its recording limit.':''}`;
 else if(trace?.status==='unavailable')traceResult.textContent='The local clue trace could not be saved. Recovery results are still available.';
 details.append(traceResult);
 let job:any=card.loreRecoveryJob?.status==='running'?card.loreRecoveryJob:null,disposed=false,starting=false,startingMode:'standard'|'benchmark'='standard',locked=false,timer:ReturnType<typeof setTimeout>|undefined;
 function syncControls(){
  const busy=!!job||starting;
  action.hidden=(!missing.length&&!job)||!!card.receipt;
  action.disabled=locked||starting||!!job?.cancelRequested;
  testAction.hidden=!canBenchmark||!!card.receipt||busy;testAction.disabled=locked||busy;
  testHelp.hidden=testAction.hidden;testResult.hidden=!score||busy;assistResult.hidden=busy||!card.extractionDiagnostics;thirdResult.hidden=busy||!thirdResult.textContent;traceResult.hidden=busy||!traceResult.textContent;
 }
 function render(message?:string){
  const busy=!!job||starting,testing=job?job.recoveryMode==='benchmark':starting&&startingMode==='benchmark';hooks.busy(busy);root.dataset.state=busy?'running':missing.length?'partial':'complete';
  heading.textContent=busy?(testing?'Recovery test running':'Recovery extractor running'):`${complete} of ${report.books.length} retrieved`;
  const names=missing.map((book:any)=>book.title).join(', ');
  explanation.textContent=missing.length?`${names}: full download not retrieved. ${report.attempted?'Recovery was attempted; completeness of any recovered text is unknown. ':''}You can run recovery, or save the retrieved data.`:'Every attached lorebook was retrieved. Ready to review and save.';
  status.textContent=message||(busy?(testing?'Testing recovery with original lorebooks reserved for comparison.':'Trying to recover missing lore text. Retrieved data is kept.'):'');status.hidden=!status.textContent;
  action.textContent=job?(job.cancelRequested?(testing?'Canceling test…':'Canceling recovery…'):(testing?'Cancel test':'Cancel recovery')):report.attempted?'Retry recovery':'Run recovery';
  syncControls();
 }
 async function poll(){
  if(disposed||!job)return;
  try{
   const next=await request('job',{id:job.id});if(disposed)return;
   if(next.status==='running'){job=next;render(next.cancelRequested?'Canceling recovery and restoring source settings…':next.message);timer=setTimeout(poll,1000);}
   else{job=null;render(next.status==='canceled'?'Recovery canceled. Retrieved data is kept.':next.status==='done'?undefined:next.error||'Recovery was interrupted. Retrieved data is kept.');if(next.status==='done')hooks.complete();}
  }catch(error){
   if(disposed)return;
   if((error as any).code==='DOWNLOAD_JOB_MISSING'||(error as Error).message.includes('no longer available')){job=null;render('Checking the saved download after recovery was interrupted…');hooks.complete();return;}
   render((error as Error).message+' Checking recovery status again…');timer=setTimeout(poll,3000);
  }
 }
 const start=async(mode:'standard'|'benchmark')=>{
  if(disposed||starting||locked)return;
  starting=true;startingMode=mode;render();let errorMessage:string|undefined;
  try{
   if(job){job=await request('cancel-lore-recovery',{id:job.id});if(!disposed)render('Canceling recovery and restoring source settings…');}
   else{
    hooks.before();const result=await request('start-lore-recovery',{id:card.id,fingerprint:card.fingerprint,...(mode==='benchmark'?{recoveryMode:'benchmark'}:{})});
    if(result.safetyWait)throw Error('Janitor downloads are paused for request pacing. Try again after the wait shown in Character Browser.');
    if(!result?.id)throw Error('Recovery did not start. Reopen review and retry.');
    job={...result,recoveryMode:result.recoveryMode||mode};if(!disposed){render();void poll();}
   }
  }catch(error){errorMessage=(error as Error).message;}
  finally{starting=false;if(!disposed)render(errorMessage);}
 };
 action.onclick=()=>{void start('standard');};testAction.onclick=()=>{void start('benchmark');};
 render(card.loreRecoveryJob?.status==='failed'?card.loreRecoveryJob.error:undefined);if(job)void poll();
 // The host updates this lock from its busy callback. Refresh controls only:
 // rendering would notify busy again and recurse before a request can start.
 return {dispose(){disposed=true;clearTimeout(timer);},lock(value:boolean){locked=value;syncControls();}};
}
