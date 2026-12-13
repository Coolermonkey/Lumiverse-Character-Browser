/** A benchmark score is returned-body coverage, not activation eligibility.
 * Downloaded books supply only the reference denominator. This module consumes
 * diagnostic hashes and statuses; it never reads bodies, keys, or prompts. */
export type RecoveryBenchmarkScore={full:number;total:number;partialEvidence:number;absent:number;unscoreable:number;uniqueFullBodies:number;sharedBodyFullEntries:number;observedTurns:number;percentage:number|null};
export type RecoveryBenchmarkBook={bookId:string;eligible:boolean;exclusionReason:string|null;originalEntries:number|null;scoreableEntries:number;excludedEntries:number|null;bootstrap:RecoveryBenchmarkScore;final:RecoveryBenchmarkScore;union:RecoveryBenchmarkScore};
export type RecoveryBenchmarkSummary={version:1;scoredBooks:number;excludedBooks:number;books:RecoveryBenchmarkBook[];bootstrap:RecoveryBenchmarkScore;final:RecoveryBenchmarkScore;union:RecoveryBenchmarkScore;warnings:string[]};
type Row=Record<string,any>;
type Prepared={book:RecoveryBenchmarkBook;entries:Row[]};
const object=(value:unknown):value is Row=>!!value&&typeof value==='object'&&!Array.isArray(value);
const count=(value:unknown)=>Number.isSafeInteger(value)&&Number(value)>=0?Number(value):null;
const empty=():RecoveryBenchmarkScore=>({full:0,total:0,partialEvidence:0,absent:0,unscoreable:0,uniqueFullBodies:0,sharedBodyFullEntries:0,observedTurns:0,percentage:null});
const digest=(value:unknown)=>typeof value==='string'&&/^[a-f0-9]{64}$/i.test(value)?value.toLowerCase():null;

export function summarizeRecoveryBenchmark(value:unknown):RecoveryBenchmarkSummary|null{
 if(!object(value)||value.recoveryMode!=='benchmark')return null;
 const summary:RecoveryBenchmarkSummary={version:1,scoredBooks:0,excludedBooks:0,books:[],bootstrap:empty(),final:empty(),union:empty(),warnings:[]};
 const warn=(code:string)=>{if(!summary.warnings.includes(code))summary.warnings.push(code);};
 try{
  if(value.schemaVersion!==1||!object(value.references)||!Array.isArray(value.references.books)||!Array.isArray(value.turns)){
   warn('unsupported-diagnostic-report');return summary;
  }
  const prepared:Prepared[]=[],seenBooks=new Set<string>();
  const references=value.references.books;
  for(const source of references.slice(0,128)){
   if(!object(source)||typeof source.bookId!=='string'||seenBooks.has(source.bookId)){summary.excludedBooks++;warn('invalid-reference-book');continue;}
   seenBooks.add(source.bookId);
   const originalEntries=count(source.entryCount),rows=Array.isArray(source.entries)?source.entries:[];
   const scoreable=rows.filter((row:unknown):row is Row=>object(row)&&row.scoreable===true&&typeof row.refId==='string'&&!!digest(row.normalizedBodySha256));
   let reason:string|null=null;
   if(source.availability!=='available')reason='original-unavailable';
   else if(source.provenance!=='current')reason='original-not-current';
   else if(source.denominatorKnown!==true)reason='original-denominator-unknown';
   else if(originalEntries===null||count(source.examinedEntries)!==originalEntries||rows.length!==originalEntries||source.omittedEntries!==0||source.omittedEntryDetails!==0||rows.some((row:unknown)=>!object(row)||typeof row.refId!=='string')||new Set(rows.map((row:Row)=>row.refId)).size!==rows.length)reason='incomplete-reference-details';
   else if(!scoreable.length)reason='no-scoreable-original-entries';
   const book:RecoveryBenchmarkBook={bookId:source.bookId,eligible:reason===null,exclusionReason:reason,originalEntries,scoreableEntries:scoreable.length,excludedEntries:originalEntries===null?null:Math.max(0,originalEntries-scoreable.length),bootstrap:empty(),final:empty(),union:empty()};
   summary.books.push(book);
   if(book.eligible){summary.scoredBooks++;prepared.push({book,entries:scoreable});}else summary.excludedBooks++;
  }
  const omittedBooks=count(value.references.counts?.omittedBooks)||0;
  summary.excludedBooks+=omittedBooks+Math.max(0,references.length-128);
  if(summary.excludedBooks)warn('only-current-comparable-books-scored');
  if(value.details?.truncated)warn('diagnostic-details-omitted');
  const turns=value.turns.filter(object).slice(0,8);
  const bootstrap=turns.filter(turn=>turn.phase==='bootstrap');
  // A failed recovery cannot relabel its bootstrap as the final recovery.
  const final=turns.filter(turn=>turn.phase==='recovery').slice(-1);
  const union=turns.filter(turn=>turn.phase==='bootstrap'||turn.phase==='recovery');
  const rootWarnings=value.diagnosticWarnings!==undefined&&(!Array.isArray(value.diagnosticWarnings)||value.diagnosticWarnings.length>0);
  // Root-level analysis can fail before the collector sees a captured turn.
  // Its warnings and submission ledger therefore constrain these percentages
  // independently of the collector's own failure count.
  let capturedSequenceMatches=true;
  if(value.submissionAttempts!==undefined){
   if(!Array.isArray(value.submissionAttempts)||value.submissionAttempts.some((attempt:unknown)=>!object(attempt)||!['definition','bootstrap','recovery'].includes(attempt.phase)||typeof attempt.responseCaptured!=='boolean'))capturedSequenceMatches=false;
   else{
    const expected=value.submissionAttempts.filter((attempt:Row)=>attempt.responseCaptured).map((attempt:Row)=>attempt.phase);
    capturedSequenceMatches=expected.length===turns.length&&expected.every((phase:string,index:number)=>turns[index].phase===phase);
   }
  }
  const validTurnRows=turns.every(turn=>Array.isArray(turn.entries)&&turn.entries.every((row:unknown)=>object(row)&&typeof row.refId==='string')&&new Set(turn.entries.map((row:Row)=>row.refId)).size===turn.entries.length);
  const noFailures=value.diagnosticFailures===0&&(count(value.omittedTurns)||0)===0&&value.turns.length===turns.length&&!rootWarnings&&capturedSequenceMatches&&validTurnRows;
  const completedAttempt=value.outcome==='completed';
  const complete=completedAttempt&&final.length>0;
  if(!completedAttempt)warn('recovery-attempt-incomplete');
  if(!final.length)warn('no-recovery-response');
  if(!capturedSequenceMatches)warn('captured-turn-details-missing');
  if(!noFailures)warn('diagnostic-analysis-incomplete');
  const observationMaps=new Map<Row,Map<string,Row>>();
  const evidenceMap=(turn:Row)=>{
   let result=observationMaps.get(turn);
   if(!result){
    result=new Map();
    for(const row of (Array.isArray(turn.entries)?turn.entries:[]).filter(object))result.set(row.refId,result.has(row.refId)?{status:'unscoreable'}:row);
    observationMaps.set(turn,result);
   }
   return result;
  };

  function score(entries:Row[],observations:Row[],allowPercentage:boolean):RecoveryBenchmarkScore{
   const result=empty();result.total=entries.length;result.observedTurns=observations.length;
   const fullBodies=new Set<string>();
   const maps=observations.map(evidenceMap);
   let analysisComplete=noFailures&&observations.length>0&&observations.every(turn=>turn.coverageIncomplete===false&&turn.truncated===false&&turn.omittedEntryDetails===0&&turn.activationTextPresent===true&&turn.input?.supported===true);
   for(const entry of entries){
    const evidence=maps.map(map=>map.get(entry.refId));
    if(evidence.some(row=>!row))analysisComplete=false;
    const status=evidence.some(row=>row?.status==='full')?'full':evidence.some(row=>row?.status==='partial-evidence')?'partial':!evidence.length||evidence.some(row=>!row||!['full','partial-evidence','absent'].includes(row.status))?'unscoreable':'absent';
    if(status==='full'){
     result.full++;fullBodies.add(entry.normalizedBodySha256);
     if(entry.sharedBodyEntries>1)result.sharedBodyFullEntries++;
    }else if(status==='partial')result.partialEvidence++;
    else result[status]++;
   }
   result.uniqueFullBodies=fullBodies.size;
   if(allowPercentage&&analysisComplete&&result.total>0&&result.unscoreable===0)result.percentage=Math.round(result.full/result.total*10000)/100;
   return result;
  }
  const all=prepared.flatMap(row=>row.entries);
  for(const item of prepared){
   item.book.bootstrap=score(item.entries,bootstrap,true);
   item.book.final=score(item.entries,final,complete);
   item.book.union=score(item.entries,union,complete);
  }
  summary.bootstrap=score(all,bootstrap,true);
  summary.final=score(all,final,complete);
  summary.union=score(all,union,complete);
  if(all.some(entry=>entry.sharedBodyEntries>1))warn('shared-bodies-do-not-prove-unique-entry-activation');
  if(summary.union.total>0&&summary.union.percentage===null)warn('percentage-unavailable');
  return summary;
 }catch{
  // Do not publish a partly computed percentage if malformed data prevented
  // validation. The raw diagnostic record remains the review source.
  for(const book of summary.books)for(const key of ['bootstrap','final','union'] as const)book[key].percentage=null;
  summary.bootstrap.percentage=summary.final.percentage=summary.union.percentage=null;
  warn('benchmark-summary-failed');return summary;
 }
}
