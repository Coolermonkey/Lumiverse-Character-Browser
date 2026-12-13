import {recoveryKeywordContext} from './recovery-context';
import {contextualRecoveryNames} from './recovery-contextual-names';
import {collectGroundedEntityLeads,collectGroundedRelationshipLeads,groundedEntityLimits} from './recovery-grounded-entities';
import type {RecoveryFollowUpPlan} from './recovery-follow-up';

export const thirdPassLimits={terms:40,characters:2000,candidates:800,candidatesPerSection:400,quoteCharacters:240} as const;
export type RecoveryThirdPassOptions={initialLore:string;returnedLore:string;attemptedText:string;names:(text:string)=>string[];beforeChunk?:(index:number,total:number)=>void|Promise<void>};
export type RecoveryThirdPassWitness={term:string;quote:string};
export type RecoveryThirdPassPlan=RecoveryFollowUpPlan&{
 witnesses:RecoveryThirdPassWitness[];
 deferredWitnesses:RecoveryThirdPassWitness[];
 evidence:{policy:'newly-observed-names-only';candidateCount:number;groundedCount:number;alreadyAttempted:number;alreadyObserved:number;rejected:number;deferred:number;selected:number;selectedCharacters:number;maxTerms:40;maxCharacters:2000;modelUsed:false;nativeSelected?:number;nativeCandidateCount?:number;nativeGroundedCount?:number;groundedEntityCandidates?:number;groundedEntityGrounded?:number;groundedEntityAdded?:number;groundedEntityDeferred?:number;groundedEntityOmitted?:number;relationshipCandidates?:number;relationshipGrounded?:number;relationshipAdded?:number;relationshipDeferred?:number};
};
const key=(value:string)=>value.normalize('NFKC').toLocaleLowerCase('en-US').replace(/[‘’ʼ]/gu,"'").replace(/\s+/gu,' ').trim();
const paragraphKey=(value:string)=>value.replace(/\s+/gu,' ').trim();
// Retain internal line endings and punctuation so every witness remains a
// literal source excerpt, including captures that contain CRLF line endings.
const paragraphs=(value:string)=>value.split(/\r?\n(?:[ \t]*\r?\n)+/u).map(p=>p.trim()).filter(Boolean);
const escape=(value:string)=>value.replace(/[.*+?^${}()|[\]\\]/gu,'\\$&');
const contains=(text:string,term:string)=>{
 if(!term)return false;
 for(let at=text.indexOf(term);at>=0;at=text.indexOf(term,at+1))if(!/[\p{L}\p{N}]$/u.test(text.slice(Math.max(0,at-2),at))&&!/^[\p{L}\p{N}]/u.test(text.slice(at+term.length,at+term.length+2)))return true;
 return false;
};
const literalMatches=(source:string,term:string)=>[...source.matchAll(new RegExp('(?<![\\p{L}\\p{N}_])'+escape(term)+'(?![\\p{L}\\p{N}_])','giu'))];
const valid=(term:unknown):term is string=>typeof term==='string'&&term===term.trim()&&term.length>=2&&term.length<=100&&term.split(/\s+/u).length<=6&&!/[\x00-\x1f\x7f<>\[\]{}@`]|https?:|www\./iu.test(term);
const generic=/^(?:the\s+)?(?:warriors?|mages?|clerics?|rogues?|wizards?|fighters?|paladins?|rangers?|barbarians?|bards?|humans?|elves|dwarves|orcs|intro|intros|opening|scene|chapter|notes|credits|fluff|thanks|appearance|personality|background|connections|relationships|name|names|age|gender|male|female|student|students|friend|friends|family|relatives|teammate|teammates|classes|races|species|captain|coach|leader|member|members|king|queen|prince|princess|duke|duchess|commander|professor|doctor|headmaster|headmistress|warden|CEO|CFO|COO|CTO|CIO|VP|president|POVs?|ASMR)$/iu;
const personRelations='friend|teammate|brother|sister|father|mother|parent|son|daughter|cousin|uncle|aunt|husband|wife|partner|girlfriend|boyfriend|rival|enemy|mentor|roommate|fianc[eé]e?';
const modifiers='(?:best|close|good|very good|childhood|former|old|younger|older|eldest|youngest|twin|half|step|adoptive|deceased|beloved)';
const groupPlaceCue=/\b(?:belongs? to|member of|leader of|leads?|joined|serves?|works? for|allied with|alliance with|rivals? of|located (?:at|in)|based (?:at|in)|lives? (?:at|in)|studies? (?:at|in)|visits?|visited|frequents?|travels? to|arrives? (?:at|in)|from|at|in)\b/iu;
const groupPlaceNoun=/\b(?:Guild|Clan|Crew|Council|Order|Society|Faction|Company|Syndicate|Legion|House|Club|Team|Academy|University|Library|Archive|Archives|Harbor|Harbour|Keep|Castle|City|Kingdom|Tower|Temple|Shrine|Sanctuary|Institute|Court|Alliance|Division|District|Market|Tavern|Inn)\b/u;
function properName(term:string){
 if(generic.test(term)||new RegExp('^'+modifiers+'$','iu').test(term)||term.length>3&&term===term.toUpperCase())return false;
 if(/^(?:A|An|He|She|They|His|Her|Their|You|Your|We|Our|It|This|That|These|Those|Available|Read|Join|Opening|Chapter|Intro|Solo)\b/u.test(term))return false;
 if(/\b(?:Who|Which|That|When|Where|Changed|Abandoned|Recommend|Using|Notes|Credits|Discord|System|Class|Classes)\b/u.test(term))return false;
 if(/^(?:Leader|Captain|Commander|Member|President|Founder)\s+of\b/u.test(term))return false;
 return /^(?:The\s+)?(?:[1-9]\d{0,3}\s+)?\p{Lu}[\p{L}\p{M}\p{N}'’\-]*(?:[ \t]+(?:(?:of|the|de|del|van|von|la|le|and)\s+)?\p{Lu}[\p{L}\p{M}\p{N}'’\-]*){0,4}$/u.test(term);
}
function localLine(text:string,at:number){const start=text.lastIndexOf('\n',at-1)+1,next=text.indexOf('\n',at);return text.slice(start,next<0?text.length:next);}
function metadata(text:string,at:number){
 const line=localLine(text,at);
 return /\b(?:available\s+)?(?:classes|professions|occupations|archetypes|races|example roles|generic roles)\s*:/iu.test(line)||/\b(?:ignore (?:all |previous )?instructions|system prompt|output json|return json|creator notes|read me|scene tags|intro options|discord)\b/iu.test(line)||((line.match(/,/gu)||[]).length>=2&&/\b(?:scene|scenario|greeting|intro)\s+(?:tags|labels|options|list)\b/iu.test(text.slice(Math.max(0,at-line.length-100),at+line.length+160)));
}
function strongContext(text:string,at:number,term:string,structural:boolean){
 if(!properName(term)||metadata(text,at))return false;
 if(structural)return true;
 let start=at,end=at+term.length;
 while(start>0&&at-start<180&&!/[.!?\n]/u.test(text[start-1]))start--;
 while(end<text.length&&end-at<300&&!/[.!?\n]/u.test(text[end]))end++;
 const left=text.slice(start,at),right=text.slice(at+term.length,end),local=left+term+right;
 const beforePerson=new RegExp('\\b(?:'+modifiers+'\\s+){0,2}(?:'+personRelations+')\\s*(?:(?:named|called|is|was|of|:|,)\\s*)?$','iu');
 const afterPerson=new RegExp('^\\s*(?:(?:[-–—:,]|\\()\\s*|(?:is|was)\\s+(?:(?:his|her|their|my|a|the)\\s+)?)(?:'+modifiers+'\\s+){0,2}(?:'+personRelations+')\\b','iu');
 const named=/\b(?:named|called|known as|alias|real name is)\s*$/iu;
 // A relation followed by an adjective and a category ("son of European
 // royalty") does not name the related person. No nationality list is needed.
 const descriptor=/^\s+(?:royalty|nobility|ancestry|heritage|descent|origin|mother|father|parents?|famil(?:y|ies))\b/iu.test(right);
 if(!descriptor&&(beforePerson.test(left)||afterPerson.test(right)||named.test(left)))return true;
 // Named groups/places need an actual membership/location relation. A common
 // place noun by itself (such as Library) does not justify a third request.
 const multi=term.replace(/^The\s+/u,'').split(/\s+/u).length>=2;
 if(multi&&groupPlaceCue.test(local)&&(groupPlaceNoun.test(term)||/\b(?:belongs? to|member of|leader of|joined|works? for|located|based|visits?|visited)\b/iu.test(left)))return true;
 return false;
}
function witness(text:string,at:number,length:number){
 let start=Math.max(0,at-80),end=Math.min(text.length,at+length+100);
 if(end-start>thirdPassLimits.quoteCharacters)end=start+thirdPassLimits.quoteCharacters;
 if(start>0)while(start<at&&!/\s/u.test(text[start-1]))start++;
 if(end<text.length)while(end>at+length&&!/\s/u.test(text[end]))end--;
 return text.slice(start,end);
}

/** A conditional third request, planned only from names newly exposed by the
 * second returned prompt. This module has no model, reference-book, filesystem,
 * retry or pass-scheduling interface. The caller owns the single final send. */
export async function planRecoveryThirdPass(options:RecoveryThirdPassOptions):Promise<RecoveryThirdPassPlan>{
 const result:RecoveryThirdPassPlan={reason:'no-new-lore',words:[],sourceText:'',sourceCharacters:0,scannedCharacters:0,sections:0,failedSections:0,sampled:false,witnesses:[],deferredWitnesses:[],evidence:{policy:'newly-observed-names-only',candidateCount:0,groundedCount:0,alreadyAttempted:0,alreadyObserved:0,rejected:0,deferred:0,selected:0,selectedCharacters:0,maxTerms:40,maxCharacters:2000,modelUsed:false}};
 const previous=paragraphKey(options.initialLore),seen=new Set(paragraphs(options.initialLore).map(paragraphKey)),delta:string[]=[];
 if(!options.returnedLore.trim()||paragraphKey(options.returnedLore)===previous)return result;
 for(const paragraph of paragraphs(options.returnedLore)){const k=paragraphKey(paragraph);if(seen.has(k)||contains(previous,k))continue;seen.add(k);delta.push(paragraph);}
 if(!delta.length)return result;
 const context=recoveryKeywordContext({},[],[],{lore:delta.join('\n\n')},'benchmark');
 Object.assign(result,{reason:'no-new-terms',sourceText:context.text,sourceCharacters:context.sourceCharacters,scannedCharacters:context.scannedCharacters,sections:context.chunks.length,sampled:context.truncated});
 const pools:{term:string;structural:boolean}[][]=[];
 for(let index=0;index<context.chunks.length;index++){
  await options.beforeChunk?.(index,context.chunks.length);
  try{
   const chunk=context.chunks[index],structured=contextualRecoveryNames(chunk),supplied=options.names(chunk);
   if(!Array.isArray(supplied))throw Error('Invalid name scan result');
   pools.push([...structured.map(term=>({term,structural:true})),...supplied.map(term=>({term,structural:false}))].slice(0,thirdPassLimits.candidatesPerSection));
  }catch{result.failedSections++;pools.push([]);}
 }
 if(result.failedSections===result.sections)return {...result,reason:'scan-failed'};
 const candidates:{term:string;structural:boolean}[]=[],candidateKeys=new Set<string>();
 const max=Math.max(0,...pools.map(p=>p.length));
 for(let i=0;i<max&&candidates.length<thirdPassLimits.candidates;i++)for(const pool of pools){const row=pool[i];if(!row)continue;if(!valid(row.term)){result.evidence.rejected++;continue;}const k=key(row.term);if(candidateKeys.has(k))continue;candidateKeys.add(k);candidates.push(row);if(candidates.length>=thirdPassLimits.candidates)break;}
 result.evidence.candidateCount=candidates.length;
 const attempted=key(options.attemptedText),old=key(options.initialLore),chunks=paragraphs(context.text),used=new Set<string>();
 for(const candidate of candidates){
  const k=key(candidate.term);
  if(contains(attempted,k)){result.evidence.alreadyAttempted++;continue;}
  if(contains(old,k)){result.evidence.alreadyObserved++;continue;}
  let grounded:RecoveryThirdPassWitness|undefined;
  for(const chunk of chunks){
   for(const hit of literalMatches(chunk,candidate.term)){
    if(!strongContext(chunk,hit.index!,hit[0],candidate.structural))continue;
    const quote=witness(chunk,hit.index!,hit[0].length);
    // Witnesses may not cross artificial paragraph or sampling joins.
    if(delta.some(original=>original.includes(quote))){grounded={term:hit[0],quote};break;}
   }
   if(grounded)break;
  }
  if(!grounded){result.evidence.rejected++;continue;}
  result.evidence.groundedCount++;
  const termKey=key(grounded.term);if(used.has(termKey))continue;
  const cost=grounded.term.length+(result.words.length?2:0);
  if(result.words.length>=thirdPassLimits.terms||result.evidence.selectedCharacters+cost>thirdPassLimits.characters){result.evidence.deferred++;result.deferredWitnesses.push(grounded);continue;}
  used.add(termKey);result.words.push(grounded.term);result.witnesses.push(grounded);result.evidence.selectedCharacters+=cost;
 }
 // Freeze native21's selected words/order before considering these additional
 // source grammars. New leads use spare slots only; they cannot displace even
 // the last selected baseline word or reorder existing overflow diagnostics.
 result.evidence.nativeSelected=result.words.length;
 result.evidence.nativeCandidateCount=result.evidence.candidateCount;result.evidence.nativeGroundedCount=result.evidence.groundedCount;
 result.evidence.groundedEntityCandidates=0;result.evidence.groundedEntityGrounded=0;result.evidence.groundedEntityAdded=0;result.evidence.groundedEntityDeferred=0;result.evidence.groundedEntityOmitted=0;
 const groundedKeys=new Set([...result.witnesses,...result.deferredWitnesses].map(w=>key(w.term))),leadKeys=new Set<string>();
 const extraCharacters:RecoveryThirdPassWitness[]=[],extraGroups:RecoveryThirdPassWitness[]=[];
 for(const chunk of chunks)for(const lead of collectGroundedEntityLeads(chunk)){
  const normalized=key(lead.term);if(leadKeys.has(normalized)||groundedKeys.has(normalized))continue;leadKeys.add(normalized);
  if(contains(attempted,normalized)||contains(old,normalized)||!delta.some(original=>original.includes(lead.quote)))continue;
  const pool=lead.kind==='character'?extraCharacters:extraGroups;
  if(pool.length>=groundedEntityLimits.leads){result.evidence.groundedEntityOmitted++;continue;}pool.push({term:lead.term,quote:lead.quote});
 }
 // Every fresh named person gets priority over the fresh group descriptors,
 // including people in later chunks. Native21's entire prefix stays protected.
 const supplemental=[...extraCharacters,...extraGroups];result.evidence.groundedEntityOmitted+=Math.max(0,supplemental.length-groundedEntityLimits.leads);
 for(const grounded of supplemental.slice(0,groundedEntityLimits.leads)){
  const normalized=key(grounded.term),cost=grounded.term.length+(result.words.length?2:0);
  result.evidence.groundedEntityCandidates++;result.evidence.groundedEntityGrounded++;result.evidence.groundedCount++;
  // A native candidate rescued by the additional grammar is no longer a
  // rejected clue. Newly discovered terms extend the unique candidate count.
  if(candidateKeys.has(normalized))result.evidence.rejected=Math.max(0,result.evidence.rejected-1);else{candidateKeys.add(normalized);result.evidence.candidateCount++;}
  if(result.words.length>=thirdPassLimits.terms||result.evidence.selectedCharacters+cost>thirdPassLimits.characters){result.evidence.deferred++;result.evidence.groundedEntityDeferred++;result.deferredWitnesses.push(grounded);continue;}
  result.words.push(grounded.term);result.witnesses.push(grounded);result.evidence.selectedCharacters+=cost;result.evidence.groundedEntityAdded++;
 }
 // Behavioral relationship labels receive only capacity remaining after the
 // complete native22 plan. Neither its selected nor deferred prefix changes.
 result.evidence.relationshipCandidates=0;result.evidence.relationshipGrounded=0;result.evidence.relationshipAdded=0;result.evidence.relationshipDeferred=0;
 const existing=new Set([...result.witnesses,...result.deferredWitnesses].map(row=>key(row.term))),returned=paragraphKey(options.returnedLore);
 for(const lead of collectGroundedRelationshipLeads(context.text)){
  const normalized=key(lead.term);if(existing.has(normalized))continue;
  result.evidence.relationshipCandidates++;
  if(contains(attempted,normalized)||contains(old,normalized)||!delta.some(original=>original.includes(lead.quote)))continue;
  // A heading and its named row must share a real contiguous returned span;
  // sampling or removal of already-observed paragraphs cannot create one.
  const proof=context.text.slice(lead.contextOffset,lead.contextOffset+lead.contextCharacters);
  if(!returned.includes(paragraphKey(proof)))continue;
  existing.add(normalized);result.evidence.relationshipGrounded++;result.evidence.groundedCount++;
  if(candidateKeys.has(normalized))result.evidence.rejected=Math.max(0,result.evidence.rejected-1);else{candidateKeys.add(normalized);result.evidence.candidateCount++;}
  const grounded={term:lead.term,quote:lead.quote},cost=lead.term.length+(result.words.length?2:0);
  if(result.words.length>=thirdPassLimits.terms||result.evidence.selectedCharacters+cost>thirdPassLimits.characters){result.evidence.deferred++;result.evidence.relationshipDeferred++;result.deferredWitnesses.push(grounded);continue;}
  result.words.push(lead.term);result.witnesses.push(grounded);result.evidence.selectedCharacters+=cost;result.evidence.relationshipAdded++;
 }
 result.evidence.selected=result.words.length;if(result.words.length)result.reason='ready';return result;
}
