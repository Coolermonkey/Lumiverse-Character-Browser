import {createHash} from 'node:crypto';
import {recoveryChunks} from './recovery-context';
import {interleave,scanRecoveryKeywords} from './recovery-keyword-scan';

export type PageKeywordDescription={bookId:string;sourceUrl:string;source:'lorebook-page';status:string;text?:string;sourceCharacters?:number;truncated?:boolean};
export type PageKeywordOptions={
 words:string[];descriptions:PageKeywordDescription[];message:string;
 rank:(text:string,max:number)=>Promise<any[]>;names:(text:string)=>string[];
 select:(suggestions:any[],names:string[],message:string)=>string[];
 beforeChunk?:(index:number,total:number)=>void;
 onCandidates?:(suggestions:any[],names:string[],sources:string[],sourceLocations:{kind:string;id:string;text:string}[])=>void;
};
export const pageKeywordLimits={terms:120,characters:6000,totalInputCharacters:192000,perSourceInputCharacters:48000} as const;
export type PageKeywordSourceEvidence={
 bookId:string;sourceUrl:string;source:'lorebook-page';status:string;
 state:'used'|'unused'|'skipped'|'failed';reason?:string;
 sourceHash?:string;inputHash?:string;sourceCharacters:number;availableCharacters:number;excludedCreditHandles?:number;
 scannedCharacters:number;inputCharacters:number;sections:number;failedSections:number;
 truncated:boolean;sampled:boolean;fullyScanned:boolean;addedTerms:string[];
};
export type PageKeywordEvidence={
 inputPolicy:'card-first-page-descriptions-only';
 reason:'added'|'no-descriptions'|'budget-full'|'no-new-terms'|'scan-failed';
 limits:typeof pageKeywordLimits;originalTerms:number;addedTerms:number;finalTerms:number;
 sourceCharacters:number;scannedCharacters:number;inputCharacters:number;sections:number;failedSections:number;excludedCreditHandles:number;
 counts:{provided:number;available:number;used:number;unused:number;full:number;skipped:number;failed:number};
 sources:PageKeywordSourceEvidence[];
};

const hash=(text:string)=>createHash('sha256').update(text).digest('hex');
const key=(text:string)=>text.normalize('NFKC').toLocaleLowerCase('en-US').replace(/\s+/gu,' ').replace(/['‘’ʼ]/g,"'").replace(/["“”]/g,'"').replace(/[-–—]/g,'-').trim();
const contains=(text:string,term:string)=>{
 if(!term||term.length>text.length)return false;
 for(let at=text.indexOf(term);at>=0;at=text.indexOf(term,at+1)){
  const before=text.slice(Math.max(0,at-2),at),after=text.slice(at+term.length,at+term.length+2);
  if(!/[\p{L}\p{N}]$/u.test(before)&&!(/^[\p{L}\p{N}]/u.test(after)))return true;
 }
 return false;
};

function withoutCreatorHandles(text:string){
 let excludedCreditHandles=0;
 const filtered=text.replace(/@[\p{L}\p{N}_](?:[\p{L}\p{N}_.-]*[\p{L}\p{N}_])?/gu,(handle,offset:number)=>{
  const line=text.slice(Math.max(text.lastIndexOf('\n',offset),text.lastIndexOf('\r',offset))+1,offset);
  const sentence=line.split(/[.!?][ \t]+/u).at(-1)||'';
  // A fictional online alias remains a name. A credit label or explicit
  // creator collaboration note is evidence only about this particular span.
  if(/\b(?:named|called|known\s+as|goes\s+by|handle(?:\s+is)?|alias(?:\s+is)?|username(?:\s+is)?|(?:character|npc)(?:\s+name)?|(?:(?:full|display|profile|chat)\s+)?name(?:\s+is)?)\s*[:=–—-]?\s*$/iu.test(sentence))return handle;
  const credit=/^\s*(?:(?:lorebook|card|bot|character|art|image|writing|code|script)\s+)?(?:credits?|creators?|authors?|contributors?)\s*(?:[:=–—-]|\bto\b)/iu.test(sentence);
  const attribution=/^\s*(?:(?:this\s+)?(?:lorebook|card|bot|art|artwork|image|illustration|story|script)\s+(?:(?:was|is)\s+)?)?(?:made|created|written|built|compiled|edited|illustrated|designed)\s+by\b/iu.test(sentence);
  const creator=/\b(?:i|we)\b[^.!?\n]{0,160}\b(?:add(?:ed|ing)?|write|writing|written|wrote|create|created|creating|make|made|making|build|built|compile|compiled|compiling)\b[^.!?\n]{0,80}\b(?:characters?|entries|lorebooks?|bots?|cards?)\b/iu.test(sentence);
  const collaborator=/\b(?:by|from|credits?\s+to|thanks\s+to|let|asked)\s*$/iu.test(sentence);
  if(!credit&&!attribution&&!(creator&&collaborator))return handle;
  excludedCreditHandles++;return ' '.repeat(handle.length);
 });
 return {text:filtered,excludedCreditHandles};
}

// Retain beginning, middle and end without joining cut words into new names.
function windows(text:string,budget:number):string[]{
 if(text.length<=budget)return [text];
 const count=Math.min(12,Math.max(1,Math.ceil(budget/4000))),width=Math.floor((budget-(count-1)*2)/count);
 if(width<=0)return [];
 const parts:string[]=[];
 for(let i=0;i<count;i++){
  let start=count===1?0:Math.floor((text.length-width)*i/(count-1)),end=start+width;
  if(start>0)while(start<end&&!/\s/u.test(text[start-1]))start++;
  if(end<text.length)while(end>start&&!/\s/u.test(text[end]))end--;
  if(end>start)parts.push(text.slice(start,end));
 }
 return parts;
}
function boundedInput(text:string,budget:number){
 let size=budget,parts:string[]=[],chunks:string[]=[];
 // Account for recoveryChunks' overlap as input too, not just unique text.
 while(size>0){
  parts=windows(text,size);chunks=recoveryChunks(parts.join('\n\n'));
  const inputCharacters=chunks.reduce((sum,chunk)=>sum+chunk.length,0);
  if(inputCharacters<=budget)return {parts,chunks,inputCharacters};
  size-=inputCharacters-budget;
 }
 return {parts:[],chunks:[],inputCharacters:0};
}
function balancedBudgets(demands:number[],limit:number){
 const budgets=new Array(demands.length).fill(0),pending=new Set(demands.map((_,i)=>i));let remaining=limit;
 while(pending.size){
  const share=Math.floor(remaining/pending.size),small=[...pending].filter(i=>demands[i]<=share);
  if(!small.length){for(const i of pending)budgets[i]=share;break;}
  for(const i of small){budgets[i]=demands[i];remaining-=budgets[i];pending.delete(i);}
 }
 return budgets;
}

/** Public page descriptions can add clues, never replace card-derived terms.
 * Reference books, worldInfo, entry bodies and arbitrary metadata are not read. */
export async function supplementPageKeywords(options:PageKeywordOptions):Promise<{words:string[];evidence:PageKeywordEvidence}>{
 const sources:PageKeywordSourceEvidence[]=[],eligible:{text:string;source:PageKeywordSourceEvidence;demand:number}[]=[];
 for(const description of options.descriptions){
  const valid=description?.source==='lorebook-page',text=valid&&description.status==='available'&&typeof description.text==='string'?description.text.trim():'';
  const availableCharacters=text.length,reported=description?.sourceCharacters;
  const source:PageKeywordSourceEvidence={bookId:String(description?.bookId??''),sourceUrl:String(description?.sourceUrl??''),source:'lorebook-page',status:String(description?.status??''),
   state:'skipped',reason:!valid?'invalid-source':description.status!=='available'?'unavailable':!text?'empty':undefined,
   sourceCharacters:Math.max(availableCharacters,typeof reported==='number'&&Number.isFinite(reported)&&reported>=0?reported:0),availableCharacters,
   scannedCharacters:0,inputCharacters:0,sections:0,failedSections:0,truncated:description?.truncated===true,sampled:false,fullyScanned:false,addedTerms:[]};
  sources.push(source);if(!text)continue;
  source.sourceHash=hash(text);
  const filtered=withoutCreatorHandles(text);
  if(filtered.excludedCreditHandles)source.excludedCreditHandles=filtered.excludedCreditHandles;
  eligible.push({text:filtered.text,source,demand:boundedInput(filtered.text,pageKeywordLimits.perSourceInputCharacters).inputCharacters});
 }
 const evidence:PageKeywordEvidence={inputPolicy:'card-first-page-descriptions-only',reason:'no-descriptions',limits:{...pageKeywordLimits},
  originalTerms:options.words.length,addedTerms:0,finalTerms:options.words.length,sourceCharacters:0,scannedCharacters:0,inputCharacters:0,sections:0,failedSections:0,excludedCreditHandles:0,
  counts:{provided:sources.length,available:eligible.length,used:0,unused:0,full:0,skipped:0,failed:0},sources};
 const finish=(words=options.words)=>{
  evidence.finalTerms=words.length;evidence.addedTerms=words.length-options.words.length;
  for(const field of ['sourceCharacters','scannedCharacters','inputCharacters','sections','failedSections'] as const)evidence[field]=sources.reduce((sum,source)=>sum+source[field],0);
  evidence.excludedCreditHandles=sources.reduce((sum,source)=>sum+(source.excludedCreditHandles||0),0);
  for(const state of ['used','unused','skipped','failed'] as const)evidence.counts[state]=sources.filter(source=>source.state===state).length;
  evidence.counts.full=sources.filter(source=>source.fullyScanned).length;
  return {words,evidence};
 };
 if(!eligible.length)return finish();
 const originalCharacters=options.words.join(', ').length;
 const additionalCharacters=pageKeywordLimits.characters-originalCharacters-(options.words.length?2:0);
 if(!options.onCandidates&&(options.words.length>=pageKeywordLimits.terms||additionalCharacters<1)){
  evidence.reason='budget-full';for(const item of eligible)item.source.reason='budget-full';return finish();
 }
 const budgets=balancedBudgets(eligible.map(item=>item.demand),pageKeywordLimits.totalInputCharacters);
 const prepared=eligible.map((item,i)=>({...item,...boundedInput(item.text,budgets[i])}));
 const totalSections=prepared.reduce((sum,item)=>sum+item.chunks.length,0);let section=0;
 const deferredSuggestions:any[][]=[],deferredNames:string[][]=[],deferredSources:string[]=[];
 const sourceLocations:{kind:string;id:string;text:string}[]=[];
 const suggestions:any[][]=[],nameLists:string[][]=[],groundedSources:{source:PageKeywordSourceEvidence;parts:string[]}[]=[];
 for(const item of prepared){
  const {source,chunks,parts}=item;source.scannedCharacters=parts.reduce((sum,part)=>sum+part.length,0);source.inputCharacters=item.inputCharacters;
  source.sections=chunks.length;source.sampled=source.scannedCharacters<item.text.length;
  source.fullyScanned=!source.truncated&&!source.sampled&&source.sourceCharacters<=source.scannedCharacters;
  if(!chunks.length){source.reason='input-budget';continue;}
  source.inputHash=hash(JSON.stringify(chunks));source.state='unused';source.reason=undefined;
  const successful:string[]=[];
  const scan=await scanRecoveryKeywords(chunks,async(text,max)=>{const rows=await options.rank(text,max);successful.push(text);return rows;},()=>options.beforeChunk?.(section++,totalSections));
  source.failedSections=scan.failedChunks;
  if(scan.failedChunks===chunks.length){source.state='failed';source.reason='scan-failed';source.fullyScanned=false;continue;}
  if(scan.failedChunks)source.fullyScanned=false;
  const normalized=parts.flatMap(part=>part.replace(/\r\n?/g,'\n').split(/\n(?:[ \t]*\n)+/).map(key).filter(Boolean));
  const grounded=(value:unknown):value is string=>typeof value==='string'&&!!key(value)&&normalized.some(part=>contains(part,key(value)));
  const eligibleTerm=(value:unknown):value is string=>grounded(value)&&value.trim().length<=additionalCharacters;
  if(options.onCandidates){
    deferredSuggestions.push(scan.suggestions.map(row=>({...row,key:grounded(row.key)?row.key:'',aliases:Array.isArray(row.aliases)?row.aliases.filter(grounded):[]})));
    deferredNames.push([...interleave(successful.map(chunk=>options.names(chunk)))].filter(grounded));deferredSources.push(...parts);
    sourceLocations.push(...parts.map((text,index)=>({kind:'public-page-window',id:source.bookId+':'+(index+1),text})));
  }
  // The selector's rank/alias suggestions are not evidence of a page mention.
  // Remove impossible fits before the selector's own quotas hide shorter terms.
  suggestions.push(scan.suggestions.map(row=>({...row,key:eligibleTerm(row.key)?row.key:'',aliases:Array.isArray(row.aliases)?row.aliases.filter(eligibleTerm):[]})));
  nameLists.push([...interleave(successful.map(chunk=>options.names(chunk)))].filter(eligibleTerm));
  groundedSources.push({source,parts:normalized});
 }
 if(!groundedSources.length){evidence.reason=evidence.failedSections||sources.some(source=>source.failedSections)?'scan-failed':'no-new-terms';return finish();}
 const names:string[]=[],seenNames=new Set<string>();
 for(const name of interleave(nameLists)){const normalized=key(name);if(!seenNames.has(normalized)){seenNames.add(normalized);names.push(name);if(names.length>=400)break;}}
 options.onCandidates?.([...interleave(deferredSuggestions)],[...interleave(deferredNames)],deferredSources,sourceLocations);
 const attempted=[options.message,options.words.join(', ')].filter(Boolean).join('\n\n');
 const selected=options.select([...interleave(suggestions)],names,attempted),known=new Set(options.words.map(key)),message=key(options.message);
 const words=[...options.words];let characters=originalCharacters;
 for(const value of selected){
  if(typeof value!=='string')continue;
  const word=value.trim(),normalized=key(word),cost=word.length+(words.length?2:0);
  const provenance=groundedSources.filter(item=>item.parts.some(part=>contains(part,normalized)));
  if(!normalized||known.has(normalized)||contains(message,normalized)||!provenance.length||words.length>=pageKeywordLimits.terms||characters+cost>pageKeywordLimits.characters)continue;
  known.add(normalized);words.push(word);characters+=cost;
  for(const {source} of provenance){source.state='used';source.addedTerms.push(word);}
 }
 evidence.reason=words.length>options.words.length?'added':options.words.length>=pageKeywordLimits.terms||additionalCharacters<1?'budget-full':'no-new-terms';return finish(words.length===options.words.length?options.words:words);
}
