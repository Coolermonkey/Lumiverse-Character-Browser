import {createHash} from 'node:crypto';
import {entries,type Capture} from './model';
import {normalizeRecoveryTestNotices} from './recovery-test-notices';
import {preserveScriptSources} from './script-collection';
export type LoreRetrieval={version:1;books:{id:string;title:string;state:'complete'|'partial'|'missing'}[];attempted?:boolean};
export type RecoveryMode='standard'|'benchmark';
export function recoveryMode(value:unknown):RecoveryMode{
 if(value===undefined||value==='standard')return 'standard';
 if(value==='benchmark')return 'benchmark';
 throw Error('Choose a supported lore recovery mode.');
}
export function hasRecoveryReferences(capture:any):boolean{
 return Array.isArray(capture?.books)&&capture.books.some((book:any)=>book?.kind==='public'&&book.worldInfo?.entries&&typeof book.worldInfo.entries==='object'&&Object.values<any>(book.worldInfo.entries).some(row=>typeof row?.content==='string'&&row.content.trim()));
}
export function loreRetrieval(outcomes:any[]):LoreRetrieval{
 return {version:1,books:outcomes.filter(row=>row.state!=='script').map(row=>({id:String(row.id),title:String(row.title||'Untitled lorebook'),state:row.state==='downloaded'?'complete':row.state==='partial'?'partial':'missing'}))};
}
export function missingLore(capture:any){
 const report=capture?.loreRetrieval;
 return capture?.source==='janitor-native'&&report?.version===1&&Array.isArray(report.books)?report.books.filter((book:any)=>book.state!=='complete'):[];
}
export function requireLoreRecovery(capture:any,fingerprint:unknown,receipt:any,mode:unknown='standard'){
 const selected=recoveryMode(mode);
 if(!capture||capture.source!=='janitor-native'||!capture.ready)throw Error('Choose a completed Janitor extraction to review.');
 if(capture.fingerprint!==fingerprint)throw Error('This extraction changed. Reopen its review before recovering lore.');
 if(receipt)throw Error('This extraction already has a save record. Start a new extraction to recover additional lore.');
 if(selected==='benchmark'){
  if(capture.loreRetrieval?.version!==1||!Array.isArray(capture.loreRetrieval.books)||!capture.loreRetrieval.books.length||!hasRecoveryReferences(capture))throw Error('A recovery test needs a downloaded public lorebook with original entries for comparison.');
  return;
 }
 if(!missingLore(capture).length)throw Error('All known lorebooks were retrieved; recovery is not available.');
}
function latestRecoveryDiagnostics(original:Capture,fresh:Capture){
 // An attempt without a scan must not inherit stale successful statistics.
 const diagnosticRunIds=[...new Set([
  ...(Array.isArray(original.diagnosticRunIds)?original.diagnosticRunIds:[]),original.extractionDiagnostics?.runId,
  ...(Array.isArray(fresh.diagnosticRunIds)?fresh.diagnosticRunIds:[]),fresh.extractionDiagnostics?.runId,
 ].filter((id):id is string=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(id)))];
 return {lorebookPageDescriptions:structuredClone(fresh.lorebookPageDescriptions||[]),keywordScan:fresh.keywordScan?structuredClone(fresh.keywordScan):undefined,recoveryDiagnostics:structuredClone(fresh.recoveryDiagnostics||[]),
  extractionDiagnostics:fresh.extractionDiagnostics?structuredClone(fresh.extractionDiagnostics):undefined,
  ...(diagnosticRunIds.length?{diagnosticRunIds}:{})};
}
/** A comparison run updates evidence only. Downloaded books, edited recovery
 * groups, character data and normal retrieval states stay with the capture. */
export function mergeLoreBenchmark(original:Capture,fresh:Capture):Capture{
 if(original.sourceUrl!==fresh.sourceUrl||fresh.source!=='janitor-native')throw Error('Recovery returned a different card.');
 if(fresh.extractionDiagnostics?.recoveryMode!=='benchmark')throw Error('The recovery test did not return an isolated comparison report.');
 // Engine failure details have already passed cleanupDetail. Preserve the
 // specific failure/cleanup notices without importing recovered test lore.
 const failurePrefixes=['Prompt recovery could not run. ','Lore follow-up could not finish. ',
  'Temporary Janitor chat ','Temporary persona ','Janitor settings could not be restored. '];
 const testNotices=(Array.isArray(fresh.notices)?fresh.notices:[]).filter((value):value is string=>typeof value==='string'&&(
  fresh.extractionDiagnostics.outcome!=='completed'&&failurePrefixes.some(prefix=>value.startsWith(prefix))||
  value.startsWith('Lorebook page descriptions: ')||
  value==='This extraction’s diagnostic archive could not be saved. Its report is still included in the capture.'
 )).map(value=>value.slice(0,2000));
 const result={...original,...latestRecoveryDiagnostics(original,fresh),notices:normalizeRecoveryTestNotices([...new Set([...original.notices.filter(notice=>!notice.startsWith('Lorebook page descriptions: ')),...testNotices])],fresh.extractionDiagnostics),benchmarkedAt:Date.now()};
 result.fingerprint=createHash('sha256').update(JSON.stringify({...result,fingerprint:undefined})).digest('hex');return result;
}
/** Keep the original definition, source ordering and complete books. Recovery
 * can replace a partial public copy with its verified full download, or append
 * newly recovered text. Repeating the same recovery cannot duplicate it. */
export function mergeLoreRecovery(original:Capture,fresh:Capture):Capture{
 if(original.sourceUrl!==fresh.sourceUrl||fresh.source!=='janitor-native')throw Error('Recovery returned a different card.');
 const books=structuredClone(original.books),held=new Set(books.flatMap(entries).map(row=>row.content.replace(/\s+/g,' ').trim()));
 for(const book of fresh.books){
  const previous=books.findIndex(row=>row.id===book.id);
  if(book.kind!=='raw'){
   if(previous<0)books.push(book);
   else if(books[previous].kind!=='public'&&book.kind==='public')books[previous]=book;
   else if(books[previous].kind!=='public'){
    const rows=entries(books[previous]),known=new Set(rows.map(row=>JSON.stringify(row)));
    for(const row of entries(book)){const key=JSON.stringify(row);if(!known.has(key)){known.add(key);rows.push(row);}}
    books[previous]={...books[previous],worldInfo:{...books[previous].worldInfo,entries:Object.fromEntries(rows.map((row,index)=>[index,row]))}};
   }
   continue;
  }
  const rows=entries(book).filter(row=>{const key=row.content.replace(/\s+/g,' ').trim();if(held.has(key))return false;held.add(key);return true;});
  if(!rows.length)continue;
  let id=book.id,index=1;while(books.some(row=>row.id===id))id=book.id+'-recovery-'+index++;
  books.push({...book,id,worldInfo:{entries:Object.fromEntries(rows.map((row,index)=>[index,row]))}});
 }
 const report=fresh.loreRetrieval as LoreRetrieval;
 if(!report||report.version!==1)throw Error('Recovery did not report its lorebook results.');
 // A temporarily failing retry cannot downgrade a previously complete copy.
 const old=original.loreRetrieval as LoreRetrieval;
 const scripts=preserveScriptSources(original.scripts,fresh.scripts);
 const scriptIds=new Set((scripts||[]).map((script:any)=>script.id));
 const bookStates=old.books.filter(book=>!scriptIds.has(book.id)).map(book=>{const next=report.books.find(row=>row.id===book.id);return book.state==='complete'||book.state==='partial'&&next?.state==='missing'?book:next||book;});
 for(const book of report.books)if(!bookStates.some(row=>row.id===book.id))bookStates.push(book);
 const oldNotices=original.notices.filter(notice=>!notice.startsWith('Lorebook page descriptions: ')&& !(scripts||[]).some((script:any)=>!bookStates.some(book=>book.title===script.title)&&(notice.startsWith(script.title+' was omitted.')||notice.startsWith(script.title+': full entries were unavailable'))));
 const diagnostics=latestRecoveryDiagnostics(original,fresh);
 const result={...original,...diagnostics,books,...(scripts?{scripts}:{}),loreRetrieval:{version:1,books:bookStates,attempted:true},notices:[...new Set([...oldNotices,...fresh.notices])],recoveredAt:Date.now()};
 result.fingerprint=createHash('sha256').update(JSON.stringify({...result,fingerprint:undefined})).digest('hex');return result;
}
