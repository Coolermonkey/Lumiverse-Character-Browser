import {recoveryKeywordContext} from './recovery-context';
import {interleave,scanRecoveryKeywords} from './recovery-keyword-scan';

export type RecoveryFollowUpReason='ready'|'no-new-lore'|'no-new-terms'|'scan-failed';
export type RecoveryFollowUpPlan={
 reason:RecoveryFollowUpReason;words:string[];sourceText:string;
 sourceCharacters:number;scannedCharacters:number;sections:number;failedSections:number;sampled:boolean;
};
export type RecoveryFollowUpOptions={
 initialLore:string;returnedLore:string;attemptedText:string;
 rank:(text:string,max:number)=>Promise<any[]>;
 names:(text:string)=>string[];
 select:(suggestions:any[],names:string[],attemptedText:string)=>string[];
 beforeChunk?:(index:number,total:number)=>void;
 observeCandidates?:(suggestions:any[],names:string[],sourceText:string)=>void;
};

const paragraphKey=(value:string)=>value.replace(/\s+/gu,' ').trim();
const paragraphs=(value:string)=>value.replace(/\r\n?/g,'\n').split(/\n(?:[ \t]*\n)+/).map(part=>part.trim()).filter(Boolean);
const termKey=(value:string)=>value.normalize('NFKC').toLocaleLowerCase('en-US').replace(/\s+/gu,' ').trim();
const containsTerm=(text:string,key:string)=>{
 if(!key||key.length>text.length)return false;
 for(let at=text.indexOf(key);at>=0;at=text.indexOf(key,at+1)){
  // Two UTF-16 units retain a supplementary Unicode code point at either edge.
  const before=text.slice(Math.max(0,at-2),at),after=text.slice(at+key.length,at+key.length+2);
  if(!/[\p{L}\p{N}]$/u.test(before)&&!(/^[\p{L}\p{N}]/u.test(after)))return true;
 }
 return false;
};

/** Plan one additional request from newly observed lore. Reference books and
 * card fields deliberately are not inputs to this planner. */
export async function planRecoveryFollowUp(options:RecoveryFollowUpOptions):Promise<RecoveryFollowUpPlan>{
 const empty:RecoveryFollowUpPlan={reason:'no-new-lore',words:[],sourceText:'',sourceCharacters:0,scannedCharacters:0,sections:0,failedSections:0,sampled:false};
 const initialText=paragraphKey(options.initialLore);
 if(!options.returnedLore.trim()||paragraphKey(options.returnedLore)===initialText)return empty;
 const seen=new Set(paragraphs(options.initialLore).map(paragraphKey)),delta:string[]=[];
 for(const paragraph of paragraphs(options.returnedLore)){
  // An observed passage can return with its blank lines merged. Skip only a
  // complete returned paragraph already present in the normalized old text;
  // never cut substrings out of a new paragraph or join the fragments.
  const key=paragraphKey(paragraph);if(seen.has(key)||containsTerm(initialText,key))continue;
  seen.add(key);delta.push(paragraph);
 }
 if(!delta.length)return empty;

 // Apply the same bounded, disclosed sampling used by the first scan. The
 // benchmark mode prevents downloaded books or attachment metadata entering.
 const context=recoveryKeywordContext({},[],[],{lore:delta.join('\n\n')},'benchmark');
 const scan=await scanRecoveryKeywords(context.chunks,options.rank,options.beforeChunk);
 const result:RecoveryFollowUpPlan={
  reason:'no-new-terms',words:[],sourceText:context.text,sourceCharacters:context.sourceCharacters,
  scannedCharacters:context.scannedCharacters,sections:context.chunks.length,
  failedSections:scan.failedChunks,sampled:context.truncated,
 };
 if(scan.failedChunks===context.chunks.length)return {...result,reason:'scan-failed'};

 const names:string[]=[],seenNames=new Set<string>();
 for(const value of interleave(context.chunks.map(chunk=>options.names(chunk)))){
  if(typeof value!=='string')continue;
  const name=value.trim(),key=termKey(name);if(!key||seenNames.has(key))continue;
  seenNames.add(key);names.push(name);if(names.length>=400)break;
 }
 try{options.observeCandidates?.(scan.suggestions,names,context.text);}catch{/* Trace observation cannot change the plan. */}
 const attempted=termKey(options.attemptedText),sources=paragraphs(context.text).map(termKey),used=new Set<string>();let characters=0;
 for(const value of options.select(scan.suggestions,names,options.attemptedText)){
  if(typeof value!=='string')continue;
  const word=value.trim(),key=termKey(word),cost=word.length+(result.words.length?2:0);
  // Selector output is not evidence: each literal must occur in the scanned
  // source and must not have already been offered in an earlier request.
  if(!key||used.has(key)||containsTerm(attempted,key)||!sources.some(source=>containsTerm(source,key))||result.words.length>=120||characters+cost>6000)continue;
  used.add(key);result.words.push(word);characters+=cost;
 }
 return result.words.length?{...result,reason:'ready'}:result;
}
