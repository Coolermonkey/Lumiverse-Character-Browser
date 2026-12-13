import {createHash,randomUUID} from 'node:crypto';
import {existsSync,mkdirSync,renameSync,unlinkSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';

export type TracePhase='initial'|'follow-up'|'third-pass';
export type TraceSource={kind:string;id?:string;text:string};
const hash=(value:string)=>createHash('sha256').update(value).digest('hex');
const key=(value:string)=>value.normalize('NFKC').toLocaleLowerCase('en-US').replace(/\s+/gu,' ').trim();
const pattern=(term:string)=>new RegExp('(?<![\\p{L}\\p{N}])'+term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?![\\p{L}\\p{N}])','iu');
const valid=(s:unknown):s is string=>typeof s==='string'&&s.trim()===s&&s.length>=2&&s.length<=120&&s.split(/\s+/u).length<=8&&!/[\r\n<>\[\]{}@`]|https?:|www\./iu.test(s);
const tag=(s:string)=>/^[a-zA-Z0-9_.:-]{1,100}$/.test(s)?s:'unlabeled';
export const clueTraceLimits={records:1500,sourcesPerClue:4,originsPerClue:4,submissionsPerClue:4,reportBytes:2*1024*1024} as const;
type Row={phase:TracePhase;term:string;termSha256:string;origins:string[];sources:{kind:string;id:string;sha256:string;offset:number}[];decision:string;reason:string;submissions:{index:number;status:string}[]};

/** Observation only. No trace result is ever used for keyword selection.
 * Plain clue phrases live in a local sidecar, never the capture/model request.
 * Full source text, quotes, provider responses and reference books are absent. */
export function createRecoveryClueTrace(runId:string,engineVersion:string){
 const rows=new Map<string,Row>();let omitted=0,unsupported=0,unwitnessed=0,failures=0;
 const safe=(fn:()=>void)=>{try{fn();}catch{failures++;}};
 return {
  observe(phase:TracePhase,origin:string,terms:string[],sources:TraceSource[]){safe(()=>{
   const prepared=sources.map((s,i)=>({...s,id:tag(s.id||String(i+1)),sha256:hash(s.text)}));
   for(const term of terms){
    if(!valid(term)){unsupported++;continue;}
    const re=pattern(term),matches=prepared.flatMap(source=>{const match=re.exec(source.text);return match?[{kind:tag(source.kind),id:source.id,sha256:source.sha256,offset:match.index}]:[];});
    if(!matches.length){unwitnessed++;continue;}
    const id=phase+':'+key(term);let row=rows.get(id);
    if(!row){if(rows.size>=clueTraceLimits.records){omitted++;continue;}row={phase,term,termSha256:hash(key(term)),origins:[],sources:[],decision:'observed',reason:'planning-not-completed',submissions:[]};rows.set(id,row);}
    if(!row.origins.includes(tag(origin))&&row.origins.length<clueTraceLimits.originsPerClue)row.origins.push(tag(origin));
    for(const source of matches){if(row.sources.length>=clueTraceLimits.sourcesPerClue)break;if(!row.sources.some(s=>s.kind===source.kind&&s.id===source.id&&s.sha256===source.sha256))row.sources.push(source);}
   }
  });},
  decide(phase:TracePhase,selected:string[],deferred:string[],attemptedText:string){safe(()=>{
   const chosen=new Set(selected.map(key)),waiting=new Set(deferred.map(key));
   for(const row of rows.values()){if(row.phase!==phase)continue;
    if(chosen.has(key(row.term))){row.decision='selected';row.reason='included-in-keyword-list';}
    else if(pattern(row.term).test(attemptedText)){row.decision='already-present';row.reason='covered-by-earlier-input';}
    else if(selected.some(word=>pattern(row.term).test(word))){row.decision='covered';row.reason='included-in-a-selected-phrase';}
    else if(waiting.has(key(row.term))){row.decision='deferred';row.reason=phase==='initial'?'queued-for-second-pass':phase==='third-pass'?'three-pass-limit':'two-pass-limit';}
    else{row.decision='not-selected';row.reason='not-retained-by-planner';}
   }
  });},
  submission(phase:TracePhase,index:number,text:string,status:'attempted'|'send-completed'|'response-confirmed'|'response-unverified'|'failed'){safe(()=>{
   for(const row of rows.values()){if(row.phase!==phase||!pattern(row.term).test(text))continue;
    const existing=row.submissions.find(s=>s.index===index);
    if(existing){if(existing.status!=='response-confirmed'&&(status!=='send-completed'||existing.status==='attempted'))existing.status=status;}
    else if(row.submissions.length<clueTraceLimits.submissionsPerClue)row.submissions.push({index,status});
   }
  });},
  snapshot(){return {version:1,runId,engineVersion,scope:'observed-planner-candidates-only',limits:clueTraceLimits,
   interpretation:'A selected clue is not necessarily sent. A response-confirmed clue was present in the verified submitted input; this does not prove activation or recovery. Not-selected does not imply a specific budget or safety reason. Source offsets are UTF-16 positions within the identified source field/window. No hidden benchmark reference supplied to this trace.',
   omittedObservations:omitted,unsupportedObservations:unsupported,unwitnessedObservations:unwitnessed,diagnosticFailures:failures,
   records:[...rows.values()].map(row=>({...row,origins:[...row.origins],sources:row.sources.map(s=>({...s})),submissions:row.submissions.map(s=>({...s}))}))};},
 };
}

export function saveRecoveryClueTrace(directory:string,report:ReturnType<ReturnType<typeof createRecoveryClueTrace>['snapshot']>){
 if(!/^[a-zA-Z0-9_-]{1,128}$/.test(report.runId))throw Error('Invalid clue trace run identifier.');
 const folder=join(directory,'extraction-clue-traces'),path=join(folder,report.runId+'.json'),text=JSON.stringify(report);
 if(Buffer.byteLength(text)>clueTraceLimits.reportBytes)throw Error('Clue trace exceeds its local report limit.');
 mkdirSync(folder,{recursive:true});if(existsSync(path))throw Error('Clue trace already recorded.');
 const temporary=join(folder,report.runId+'.'+randomUUID()+'.tmp');
 try{writeFileSync(temporary,text,{flag:'wx',mode:0o600});if(existsSync(path))throw Error('Clue trace already recorded.');renameSync(temporary,path);}
 finally{if(existsSync(temporary))unlinkSync(temporary);}
 return {version:1,status:'saved',records:report.records.length,selected:report.records.filter(r=>r.decision==='selected').length,
  confirmed:report.records.filter(r=>r.submissions.some(s=>s.status==='response-confirmed')).length,
  deferred:report.records.filter(r=>r.decision==='deferred').length,omittedObservations:report.omittedObservations,diagnosticFailures:report.diagnosticFailures};
}
