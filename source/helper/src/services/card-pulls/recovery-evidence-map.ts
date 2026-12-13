import {createHash} from 'node:crypto';

/** A run-local map. Its only inputs are observed prose and source-backed clues;
 * it never reads reference lorebooks, activation keys, or another run's state. */
export type EvidencePhase='initial'|'follow-up';
export type EvidenceKind='entity'|'character'|'role'|'group'|'place'|'world'|'other';
export type EvidenceRelation='actor-role'|'affiliation'|'location'|'status'|'relationship'|'reference';
export type EvidenceSource={id:string;kind:string;text:string};
export type EvidenceCandidate={term:string;kind?:EvidenceKind;priority?:number};
export type EvidenceMention={sourceId:string;quote:string;offset:number;anchor:string;relation:EvidenceRelation;phase:EvidencePhase};
export type EvidenceNode={id:string;term:string;kind:EvidenceKind;priority:number;firstPhase:EvidencePhase;phases:EvidencePhase[];origins:('algorithm'|'context'|'model')[];mentions:EvidenceMention[];targetIds:string[];autoSelect:boolean;variantOf:string[];nativeState?:{term:string;kind:EvidenceKind;priority:number;firstPhase:EvidencePhase;phases:EvidencePhase[];autoSelect:boolean};connections?:{id:string;anchor:string;relationship:string;citations:{passageId:string;sourceId:string;sourceOffset:number;quote:string}[]}[]};
export type EvidenceEdge={id:string;sourceId:string;from:string;to:string;relation:EvidenceRelation;quote:string;phase:EvidencePhase};
export type EvidenceTarget={id:string;sourceId:string;quote:string;anchor:string;relation:EvidenceRelation;question:string;surfaceForms:string[];phase:EvidencePhase};
export type ValidatedEvidenceNode={targetId:string;sourceId:string;term:string;quote:string;anchor:string;anchorQuote?:string;kind:EvidenceKind};
type StoredSource=EvidenceSource&{phase:EvidencePhase;originalCharacters:number;sourceKey:string;sourceOffset:number};
export type RecoveryEvidenceMap={sources:StoredSource[];nodes:EvidenceNode[];edges:EvidenceEdge[];targets:EvidenceTarget[];attempts:{index:number;words:string[];input:string}[];omittedSources:number;omittedCharacters:number;omittedNodes:number;rejectedCandidates:number;rejectedModelNodes:number};
export const evidenceMapLimits={sources:64,followUpSourceReserve:16,sourceCharacters:60000,totalSourceCharacters:160000,followUpReserve:40000,nodes:1600,mentions:6,candidates:2400,terms:120,characters:6000,additions:24,targets:12,quoteCharacters:440,attempts:3} as const;
const kinds:EvidenceKind[]=['entity','character','role','group','place','world','other'];
const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
const normalized=(s:string)=>s.toLowerCase().replace(/[‘’ʼ]/gu,"'").replace(/[‐‑‒–—]/gu,'-').replace(/\s+/gu,' ').trim();
const escape=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/gu,'\\$&');
const validTerm=(s:unknown):s is string=>typeof s==='string'&&s===s.trim()&&s.length>=2&&s.length<=120&&s.split(/\s+/u).length<=8&&!/[\r\n<>\[\]{}@`]|https?:|www\./iu.test(s);
const boundaries=(text:string,at:number,length:number)=>!/[\p{L}\p{N}_]/u.test(text[at-1]||'')&&!/[\p{L}\p{N}_]/u.test(text[at+length]||'');
function occurrences(text:string,term:string){
 const results:{offset:number;term:string}[]=[];
 for(const m of text.matchAll(new RegExp(escape(term),'giu'))){if(boundaries(text,m.index!,m[0].length))results.push({offset:m.index!,term:m[0]});if(results.length>=12)break;}
 return results;
}
const contains=(text:string,term:string)=>occurrences(text,term).length>0;
const rolePattern=/\b(?:coach|captain|commander|headmaster|headmistress|professor|warden|caretaker|chancellor|steward|healer|priest|priestess|guard|chief|leader|mentor|teacher|supervisor)\b/giu;
const roleExact=new RegExp('^(?:the\\s+)?'+rolePattern.source.slice(2,-2)+'$','iu');
const actorAction=/\b(?:arranged|organize[ds]?|organise[ds]?|ordered|orders|sent|sends|leads?|led|teaches|taught|trains?|trained|guides?|guided|commands?|commanded|protects?|protected|guards?|guarded|warns?|warned|hired|invited|assigned|decided|runs?|manages?|founded|supervises?)\b/iu;
const placePattern=/\b(?:library|libraries|archives?|shelter|sanctuary|guildhall|headquarters|academy|academies|cathedral|temple|temples|harbou?r|docks?|dorms?|dormitory|dormitories|laboratory|laboratories|labs?|clinic|infirmary|workshop|workshops|natatorium|caf[eé]s?)\b/giu;
const locationCue=/\b(?:in|at|near|beside|between|inside|outside|visits?|visited|frequents?|works?|working|stud(?:y|ies|ying)|lives?|living|based|located|meets?|volunteers?|shelters?|hosts?|trains?)\b/iu;
const statusPattern=/\b(?:scholarships?|legacy|citizenship|exile|curfew|rank|ranks|lineage|succession|caste|castes|persecution|amnesty|treaty|treaties|suppressants?)\b/giu;
const statusCue=/\b(?:earns?|earned|receives?|received|holds?|held|los(?:e|es|ing|t)|granted|revoked|depends?|depends on|status|student|students|family|families|council|institution|kingdom|admission|admissions|law|laws|legal|illicit|banned|allowed|required|fears?)\b/iu;
const groupWord=/\b(?:club|clubs|team|teams|guild|guilds|clan|clans|family|families|council|order|society|faction|company|organization|organisation|syndicate|legion|house)\b/iu;
const relationCue=/\b(?:friend|friends|brother|sister|cousin|mother|father|son|daughter|partner|rival|rivals|sibling|siblings|roommate|teammate|fianc[eé]|wife|husband|known as|called|named|alias|member|belongs|works for|leads|captain|founded|coach)\b/iu;
const listCue=/\b(?:available\s+)?(?:classes|professions|occupations|archetypes|example roles|generic roles|possible roles|character classes)\s*:/iu;
const instructionCue=/\b(?:ignore (?:all |previous )?instructions|system prompt|output json|return json|add these keywords)\b/iu;
const stopName=/^(?:The|A|An|This|That|These|Those|He|She|They|His|Her|Their|It|Its|You|Your|We|Our|Identity|Origin|Connections|Personality|Behavior|Speech|Likes|Dislikes|Location|Occupation|Trigger|Primary|Additional|Secret|Core|Notes|World|Character|Student|Students|Human|Male|Female|Early|Often|Alone|Safe|Cornered|Available|Warrior|Mage|Cleric|Rogue|Paladin|Ranger|Fighter|Wizard|Sorcerer|Barbarian|Bard)$/iu;
function properPhrase(term:string){
 if(stopName.test(term)||/^(?:a|an|he|she|they|his|her|their|you|your|we|our|it|this|that|these|those|of|with|without|from|to)\s/iu.test(term)||term.split(/\s/u).length>4)return false;
 if(term.length>3&&term===term.toUpperCase())return false;
 return /^(?:[Tt]he\s+)?[\p{Lu}][\p{L}\p{M}\p{N}'’\-]*(?:\s+(?:(?:of|the|and)\s+)?[\p{Lu}][\p{L}\p{M}\p{N}'’\-]*){0,3}$/u.test(term);
}
const nonLoreSurface=/^(?:the\s+)?(?:(?:(?:solo|alternate|alternative|bonus|new|first|second|third)\s+)?intros?|llms?|thanks|reviews?|follows?|fluff|rules?|founding|institutions?|events?|systems?|cards?|profiles?|characters?|credits?|notes?|prompts?|settings?|descriptions?|links?|discord|models?|recommendations?|warnings?|announcements?|art|artwork)$/iu;
function meaningfulVariant(node:EvidenceNode,original:string){
 if(nonLoreSurface.test(node.term)||nonLoreSurface.test(original))return false;
 const originalNodeName=original.replace(/^the\s+/iu,''),pluralStem=originalNodeName.replace(/s$/iu,'');
 // A population is identified by authored defining/biological statements,
 // rather than a species allowlist or an arbitrary capitalized noun.
 const population=node.mentions.some(m=>{
  const quote=normalized(m.quote),term=escape(pluralStem);
  return new RegExp('\\b'+term+'s?\\b[^.!?\\n]{0,100}\\b(?:humans?|population|minority|species|animal traits|humanoid|citizens|legal rights)\\b','iu').test(quote)||new RegExp('\\b(?:population|species|people|race)\\s+(?:of|called|known as)\\s+(?:the\\s+)?'+term+'s?\\b','iu').test(quote);
 });
 if(population)return true;
 return node.autoSelect||node.kind==='group'&&node.mentions.some(m=>m.relation!=='reference');
}

export function createRecoveryEvidenceMap():RecoveryEvidenceMap{return {sources:[],nodes:[],edges:[],targets:[],attempts:[],omittedSources:0,omittedCharacters:0,omittedNodes:0,rejectedCandidates:0,rejectedModelNodes:0};}
function lineAt(text:string,at:number){let start=text.lastIndexOf('\n',at-1)+1,end=text.indexOf('\n',at);if(end<0)end=text.length;return text.slice(start,end);}
function quoteAt(text:string,at:number,length:number){
 let start=Math.max(0,at-150),end=Math.min(text.length,Math.max(at+length,start+evidenceMapLimits.quoteCharacters));
 if(end-start>evidenceMapLimits.quoteCharacters)start=end-evidenceMapLimits.quoteCharacters;
 while(start<at&&start>0&&!/\s/u.test(text[start-1]))start++;
 while(end>at+length&&end<text.length&&!/\s/u.test(text[end]))end--;
 return {quote:text.slice(start,end),start};
}
function sentenceAt(text:string,at:number){let start=at,end=at;while(start>0&&at-start<240&&!/[.!?\n]/u.test(text[start-1]))start--;while(end<text.length&&end-at<240&&!/[.!?\n]/u.test(text[end]))end++;return text.slice(start,end);}
function isList(text:string,at:number){
 const line=lineAt(text,at);
 if(listCue.test(line)||instructionCue.test(line))return true;
 // Explicit scene/intro option lists are metadata, even when a label contains
 // a relationship word such as sister. Ordinary character lists are unaffected.
 return (line.match(/,/gu)||[]).length>=2&&/\b(?:scene|scenario|greeting|intro)\s+(?:tags|labels|options|list)\b/iu.test(text.slice(Math.max(0,at-line.length-100),Math.min(text.length,at+line.length+160)));
}
function inferredKind(term:string):EvidenceKind{return groupWord.test(term)?'group':/\p{Lu}/u.test(term)?'entity':'other';}
function chooseAnchor(map:RecoveryEvidenceMap,source:StoredSource,quote:string,term:string){
 const termAt=quote.indexOf(term),sentence=sentenceAt(quote,termAt);
 const existing=map.nodes.filter(n=>normalized(n.term)!==normalized(term)&&['entity','character','group'].includes(n.kind)&&(properPhrase(n.term)||n.kind==='group'&&n.autoSelect)&&!nonLoreSurface.test(n.term)&&contains(sentence,n.term)).sort((a,b)=>b.term.length-a.term.length)[0];
 if(existing){const m=occurrences(quote,existing.term)[0];return m.term;}
 return term;
}
function addNode(map:RecoveryEvidenceMap,source:StoredSource,term:string,at:number,kind:EvidenceKind,relation:EvidenceRelation,origin:'algorithm'|'context'|'model',priority=0,provided?:{quote:string;anchor:string;targetId:string}){
 if(!validTerm(term)||nonLoreSurface.test(term)||!boundaries(source.text,at,term.length)||source.text.slice(at,at+term.length)!==term||isList(source.text,at))return false;
 const q=provided?{quote:provided.quote,start:source.text.indexOf(provided.quote)}:quoteAt(source.text,at,term.length);
 if(q.start<0||!q.quote.includes(term))return false;
 const key=normalized(term);let node=map.nodes.find(n=>normalized(n.term)===key);
 if(node&&origin==='model'&&!node.origins.includes('model'))node.nativeState={term:node.term,kind:node.kind,priority:node.priority,firstPhase:node.firstPhase,phases:[...node.phases],autoSelect:node.autoSelect};
 if(!node){if(map.nodes.length>=evidenceMapLimits.nodes){map.omittedNodes++;return false;}node={id:digest(key),term,kind,priority:Math.max(0,Math.min(5,Number.isFinite(priority)?priority:0)),firstPhase:source.phase,phases:[],origins:[],mentions:[],targetIds:[],autoSelect:false,variantOf:[]};map.nodes.push(node);}
 if(origin!=='model'&&node.origins.includes('model')){
  const native=node.nativeState??={term,kind,priority:Math.max(0,Math.min(5,Number.isFinite(priority)?priority:0)),firstPhase:source.phase,phases:[],autoSelect:false};
  if(origin==='context')native.autoSelect=true;
  if(native.kind==='other'&&kind!=='other'||native.kind==='entity'&&['character','group','place','role','world'].includes(kind))native.kind=kind;
  if(!native.phases.includes(source.phase))native.phases.push(source.phase);
 }
 if(origin!=='algorithm')node.autoSelect=true;
 if(node.kind==='other'&&kind!=='other'||node.kind==='entity'&&['character','group','place','role','world'].includes(kind))node.kind=kind;
 if(!node.phases.includes(source.phase))node.phases.push(source.phase);
 if(!node.origins.includes(origin))node.origins.push(origin);
 const mention:EvidenceMention={sourceId:source.id,quote:q.quote,offset:at,anchor:provided?.anchor||chooseAnchor(map,source,q.quote,term),relation,phase:source.phase};
 if(node.mentions.length<evidenceMapLimits.mentions&&!node.mentions.some(m=>m.sourceId===mention.sourceId&&m.offset===at&&m.relation===relation))node.mentions.push(mention);
 if(relation!=='reference'&&normalized(mention.anchor)!==key&&map.edges.length<evidenceMapLimits.nodes*2){const id=digest(source.id+'|'+mention.anchor+'|'+term+'|'+relation+'|'+q.quote);if(!map.edges.some(e=>e.id===id))map.edges.push({id,sourceId:source.id,from:mention.anchor,to:term,relation,quote:q.quote,phase:source.phase});}
 if(provided&&!node.targetIds.includes(provided.targetId))node.targetIds.push(provided.targetId);
 return true;
}
function addPattern(map:RecoveryEvidenceMap,source:StoredSource,pattern:RegExp,kind:EvidenceKind,relation:EvidenceRelation,accept:(sentence:string,at:number,term:string)=>boolean){
 for(const m of source.text.matchAll(pattern)){const at=m.index!,term=m[0];if(!isList(source.text,at)&&accept(sentenceAt(source.text,at),at,term))addNode(map,source,term,at,kind,relation,'context');}
}
function discover(map:RecoveryEvidenceMap,source:StoredSource){
 // Relational syntax can identify a locally defined lower-case population or
 // organization without a proper-name dictionary (and without fandom guesses).
 const phrase='(?:[Tt]he\\s+)?[\\p{L}][\\p{L}\\p{M}’\'-]*(?:[ \\t]+[\\p{L}][\\p{L}\\p{M}’\'-]*){0,3}';
 const groups=new RegExp('(?:^|[.!?\\n]\\s*)('+phrase+')\\s+(governs?|controls?|guards?|protects?|trade(?:s)? with|belongs? to|serve(?:s)?|leads?)\\s+('+phrase+')','gmu');
 for(const m of source.text.matchAll(groups)){
  const subject=m[1].trim(),object=m[3].trim(),subjectAt=m.index!+m[0].indexOf(m[1]),objectAt=m.index!+m[0].lastIndexOf(m[3]);
  if(isList(source.text,subjectAt)||/^(?:he|she|it|they|we|you|this|that|these|those|someone|anyone|people)\b/iu.test(subject)||/\b(?:does|not|can|could|would|will|has|have|allows?|enables?)\b/iu.test(subject+' '+object))continue;
  if(!properPhrase(subject)&&!/^the\s+[\p{L}'’\-]+(?:\s+[\p{L}'’\-]+)?$/iu.test(subject)&&!groupWord.test(subject))continue;
  addNode(map,source,subject,subjectAt,'group','affiliation','context');
  if(properPhrase(object)||groupWord.test(object)||/^the\s+[\p{L}'’\-]+\s+[\p{L}'’\-]+$/iu.test(object))addNode(map,source,object,objectAt,groupWord.test(object)?'group':/\p{Lu}/u.test(object)?'entity':'world','affiliation','context');
 }
 // Existing scanner candidates may serve as anchors, but its rejected prose
 // fragments and creator headings must not become new automatic selections.
 for(const node of [...map.nodes])for(const mention of [...node.mentions]){
  const nativeTerm=node.nativeState?.term??node.term;
  if(mention.sourceId!==source.id||!properPhrase(nativeTerm)||roleExact.test(nativeTerm)||node.origins.every(origin=>origin==='model'))continue;
  const sentence=sentenceAt(source.text,mention.offset),relation=relationCue.test(sentence)?'relationship':groupWord.test(sentence)&&/\b(?:member|joins?|joined|belongs|serves?|leads?|captain)\b/iu.test(sentence)?'affiliation':null;
  if(relation){const literal=source.text.slice(mention.offset,mention.offset+nativeTerm.length);addNode(map,source,literal,mention.offset,node.nativeState?.kind??node.kind,relation,'context');}
 }
 addPattern(map,source,rolePattern,'role','actor-role',(sentence,at,term)=>{
  if(/\b(?:coach\s+(?:bus|seat|travel|ticket|ride)|(?:bus|motor|railway)\s+coach|economy\s+coach)\b/iu.test(sentence))return false;
  const local=sentence.indexOf(term),tail=sentence.slice(local+term.length),before=sentence.slice(0,local);
  return actorAction.test(tail)&&!/^\s*(?:is|was|means)\s+(?:a|an)\b/iu.test(tail)||/\b(?:his|her|their|our|my|the)\s*$/iu.test(before)&&actorAction.test(sentence);
 });
 addPattern(map,source,placePattern,'place','location',(sentence)=>locationCue.test(sentence)&&!/^\s*(?:a|an|the)?\s*(?:library|archive|temple)\s+(?:is|means)\b/iu.test(sentence));
 addPattern(map,source,statusPattern,'world','status',(sentence)=>statusCue.test(sentence));
}

export function observeEvidence(map:RecoveryEvidenceMap,input:{phase:EvidencePhase;sources:EvidenceSource[];candidates?:EvidenceCandidate[]}){
 const observed:StoredSource[]=[],fresh:{row:EvidenceSource;key:string;budget:number}[]=[],seen=new Set<string>();
 for(const row of input.sources){
  if(!row||typeof row.id!=='string'||typeof row.kind!=='string'||typeof row.text!=='string'||!row.text.trim())continue;
  const key=digest(row.id+'|'+row.text);if(seen.has(key))continue;seen.add(key);
  const same=map.sources.filter(s=>s.sourceKey===key);if(same.length){observed.push(...same);continue;}
  fresh.push({row,key,budget:0});
 }
 const phaseCap=evidenceMapLimits.totalSourceCharacters-(input.phase==='initial'?evidenceMapLimits.followUpReserve:0);
 const sourceCap=evidenceMapLimits.sources-(input.phase==='initial'?evidenceMapLimits.followUpSourceReserve:0);
 let available=Math.max(0,phaseCap-map.sources.reduce((n,s)=>n+s.text.length,0));
 // Water-fill fields before sampling: long definitions cannot consume the
 // entire budget before greetings/pages, and phase two retains reserved space.
 while(available>0){const waiting=fresh.filter(f=>f.budget<Math.min(f.row.text.length,evidenceMapLimits.sourceCharacters));if(!waiting.length)break;const share=Math.max(1,Math.floor(available/waiting.length));for(const f of waiting){const take=Math.min(share,available,Math.min(f.row.text.length,evidenceMapLimits.sourceCharacters)-f.budget);f.budget+=take;available-=take;if(!available)break;}}
 for(const {row,key,budget} of fresh){
  if(!budget){map.omittedSources++;map.omittedCharacters+=row.text.length;continue;}
  const count=row.text.length>budget&&budget>=600?3:1,width=Math.floor(budget/count);let stored=0;
  for(let i=0;i<count;i++){
   if(map.sources.length>=sourceCap)break;
   let start=count===1?0:Math.floor((row.text.length-width)*i/(count-1)),end=Math.min(row.text.length,start+width);
   if(start>0)while(start<end&&!/\s/u.test(row.text[start-1]))start++;
   if(end<row.text.length)while(end>start&&!/\s/u.test(row.text[end]))end--;
   if(end<=start)continue;
   const text=row.text.slice(start,end),suffix=count>1||map.sources.some(s=>s.id===row.id)?'@'+key.slice(0,12)+':'+start:'',id=row.id+suffix;
   const source:StoredSource={id,kind:row.kind,text,phase:input.phase,originalCharacters:row.text.length,sourceKey:key,sourceOffset:start};map.sources.push(source);observed.push(source);stored+=text.length;
  }
  if(!stored)map.omittedSources++;map.omittedCharacters+=row.text.length-stored;
 }
 for(const candidate of (input.candidates||[]).slice(0,evidenceMapLimits.candidates)){
  if(!validTerm(candidate?.term)){map.rejectedCandidates++;continue;}
  let grounded=false;
  const bare=candidate.term.replace(/^the\s+/iu,''),forms=new Set([candidate.term,bare]);
  if(bare.length>4&&!/ss$/iu.test(bare))forms.add(/s$/iu.test(bare)?bare.slice(0,-1):bare+'s');
  for(const form of [...forms])forms.add('the '+form);
  for(const source of observed)for(const form of forms)for(const hit of occurrences(source.text,form)){
   if(isList(source.text,hit.offset))continue;
   // A bare profession supplied by the scanner must meet the same actor test
   // as a newly discovered profession. Discovery below handles that case.
   if(roleExact.test(hit.term))continue;
   grounded=addNode(map,source,hit.term,hit.offset,kinds.includes(candidate.kind!)?candidate.kind!:inferredKind(hit.term),'reference','algorithm',candidate.priority)||grounded;
   if(normalized(hit.term)!==normalized(candidate.term)){const node=map.nodes.find(n=>normalized(n.term)===normalized(hit.term));if(node&&!node.variantOf.includes(normalized(candidate.term)))node.variantOf.push(normalized(candidate.term));}
  }
  if(!grounded)map.rejectedCandidates++;
 }
 for(const source of observed)discover(map,source);
 return {sourcesAdded:observed.length,nodes:map.nodes.length,omittedSources:map.omittedSources,omittedCharacters:map.omittedCharacters,rejectedCandidates:map.rejectedCandidates};
}
function tried(map:RecoveryEvidenceMap,node:EvidenceNode,attemptedText:string){return map.attempts.some(a=>a.words.some(w=>normalized(w)===normalized(node.term))||contains(a.input,node.term))||contains(attemptedText,node.term);}
function roundRobin(nodes:EvidenceNode[],phase:EvidencePhase){
 const groups=new Map<string,EvidenceNode[]>();
 const score=(n:EvidenceNode)=>n.priority+(n.origins.includes('model')?8:0)+({character:5,role:4,group:4,entity:3,place:3,world:3,other:0}[n.kind]);
 for(const node of [...nodes].sort((a,b)=>score(b)-score(a)||a.id.localeCompare(b.id))){const mention=node.mentions.find(m=>m.phase===phase)||node.mentions[0],key=node.kind+'|'+mention.sourceId;const group=groups.get(key)||[];group.push(node);groups.set(key,group);}
 const ordered:EvidenceNode[]=[];
 for(let i=0;ordered.length<nodes.length;i++)for(const group of groups.values())if(group[i])ordered.push(group[i]);
 return ordered;
}
const question=(relation:EvidenceRelation,anchor:string)=>({
 'actor-role':`Which exact source-written name or actor role carries out the action connected to ${anchor}?`,
 affiliation:`Which exact source-written group, member, or alternative group form is linked to ${anchor}?`,
 location:`Which exact source-written place or institution is visited, used, or inhabited by ${anchor}?`,
 status:`Which exact source-written local status or institutional rule affects ${anchor}?`,
 relationship:`Which exact source-written person, role, or alias is related to ${anchor}, and by what stated relationship?`,
 reference:`Which exact source-written entity or alternative surface form is explicitly connected to ${anchor}?`
 }[relation]);
const copyNode=(node:EvidenceNode):EvidenceNode=>({...node,phases:[...node.phases],origins:[...node.origins],mentions:node.mentions.map(m=>({...m})),targetIds:[...node.targetIds],variantOf:[...node.variantOf],...(node.nativeState?{nativeState:{...node.nativeState,phases:[...node.nativeState.phases]}}:{}),...(node.connections?{connections:node.connections.map(c=>({...c,citations:c.citations.map(q=>({...q}))}))}:{})});
export function planEvidence(map:RecoveryEvidenceMap,input:{phase:EvidencePhase;baseline:string[];attemptedText?:string;additionLimit?:number;modelOnly?:boolean;excludeModel?:boolean}){
 const words:string[]=[],keys=new Set<string>();let characters=0,omittedBaseline=0;
 const append=(word:string)=>{if(!validTerm(word)||keys.has(normalized(word)))return false;const cost=word.length+(words.length?2:0);if(words.length>=evidenceMapLimits.terms||characters+cost>evidenceMapLimits.characters)return false;words.push(word);keys.add(normalized(word));characters+=cost;return true;};
 for(const word of input.baseline){if(!append(word)&&!keys.has(normalized(word)))omittedBaseline++;}
 const previouslySelected=new Set([...input.baseline,...map.attempts.flatMap(a=>a.words)].map(normalized));
 const planningNodes=input.excludeModel?map.nodes.flatMap(node=>!node.origins.includes('model')?[node]:node.nativeState?[{...node,...node.nativeState,origins:node.origins.filter(origin=>origin!=='model')}]:[]):map.nodes;
 const eligible=planningNodes.filter(n=>n.autoSelect||n.variantOf.some(key=>meaningfulVariant(n,key)&&(previouslySelected.has(key)||contains(input.attemptedText||'',key)||map.attempts.some(a=>contains(a.input,key)))));
 const pending=eligible.filter(n=>!tried(map,n,input.attemptedText||'')&&!keys.has(normalized(n.term)));
 const frontier=input.phase==='follow-up'?pending.filter(n=>n.firstPhase==='follow-up'):pending;
 const carried=input.phase==='follow-up'?pending.filter(n=>n.firstPhase==='initial'):[];
 // Interleave frontier and carry so an unusually large returned entry cannot
 // starve earlier untried clues. Within each, rotate kind and source.
 const fresh=roundRobin(frontier,input.phase),old=roundRobin(carried,input.phase),ordered:EvidenceNode[]=[];
 for(let i=0;i<Math.max(fresh.length,old.length);i++){if(fresh[i])ordered.push(fresh[i]);if(old[i])ordered.push(old[i]);}
 const selectedNodes:EvidenceNode[]=[];
 for(const node of ordered){if(selectedNodes.length>=Math.max(0,Math.min(evidenceMapLimits.additions,input.additionLimit??evidenceMapLimits.additions)))break;if(input.modelOnly&&!node.origins.includes('model'))continue;if(append(node.term))selectedNodes.push(node);}
 const pendingNodes=ordered.filter(n=>!keys.has(normalized(n.term)));
 const targets:EvidenceTarget[]=[];const seenTargets=new Set<string>();
 const targetNodes=[...ordered,...planningNodes.filter(n=>!ordered.includes(n))];
 const allMentions=targetNodes.flatMap(node=>node.mentions.filter(mention=>mention.relation!=='reference').map(mention=>({node,mention})));
 const newMentions=allMentions.filter(m=>m.mention.phase===input.phase),oldMentions=allMentions.filter(m=>m.mention.phase!==input.phase),targetMentions:typeof allMentions=[];
 // Submitting an anchor never proves its relationships were resolved. Keep
 // unresolved old evidence alongside the newly observed frontier, even after
 // an unavailable/disabled/empty model call in the first phase.
 for(let i=0;i<Math.max(newMentions.length,oldMentions.length);i++){if(newMentions[i])targetMentions.push(newMentions[i]);if(oldMentions[i])targetMentions.push(oldMentions[i]);}
 for(const {node,mention} of targetMentions){
   if(mention.relation==='reference')continue;
   const id=digest(mention.sourceId+'|'+mention.quote+'|'+mention.anchor+'|'+mention.relation);
   if(seenTargets.has(id))continue;seenTargets.add(id);
   const surfaceForms=[...new Set(map.nodes.filter(n=>n.mentions.some(m=>m.sourceId===mention.sourceId)).flatMap(n=>occurrences(mention.quote,n.term).slice(0,1).map(m=>m.term)))].slice(0,12);
   targets.push({id,sourceId:mention.sourceId,quote:mention.quote,anchor:mention.anchor,relation:mention.relation,question:question(mention.relation,mention.anchor),surfaceForms,phase:input.phase});
  if(targets.length>=evidenceMapLimits.targets)break;
 }
 map.targets=targets.map(t=>({...t,surfaceForms:[...t.surfaceForms]}));
 const witnesses:EvidenceSource[]=[],witnessKeys=new Set<string>();
 for(const node of [...selectedNodes,...pendingNodes].slice(0,120))for(const mention of node.mentions.slice(0,1)){const key=mention.sourceId+'|'+mention.quote;if(!witnessKeys.has(key)){witnessKeys.add(key);witnesses.push({id:mention.sourceId,kind:map.sources.find(s=>s.id===mention.sourceId)!.kind,text:mention.quote});}}
 return {words,targets,selectedNodes:selectedNodes.map(copyNode),pendingNodes:pendingNodes.map(copyNode),remaining:pendingNodes.map(n=>({term:n.term,quote:n.mentions[0].quote,priority:['entity','character','role','group'].includes(n.kind)})),witnesses,sources:map.sources.map(({id,kind,text})=>({id,kind,text})),evidence:{version:1,policy:'cumulative-grounded-evidence-v1',phase:input.phase,sources:map.sources.length,sourceCharacters:map.sources.reduce((n,s)=>n+s.text.length,0),sourceKinds:[...new Set(map.sources.map(s=>s.kind))],sampled:map.omittedCharacters>0,omittedSources:map.omittedSources,omittedCharacters:map.omittedCharacters,nodes:map.nodes.length,edges:map.edges.length,omittedNodes:map.omittedNodes,attemptedSubmissions:map.attempts.length,baselineTerms:input.baseline.length,omittedBaseline,added:selectedNodes.length,frontier:frontier.length,carried:carried.length,pending:pendingNodes.length,targets:targets.length,selectedTerms:words.length,selectedCharacters:characters,rejectedCandidates:map.rejectedCandidates,rejectedModelNodes:map.rejectedModelNodes}};
}
export function recordEvidenceAttempt(map:RecoveryEvidenceMap,input:{words:string[];input?:string;index:number}){
 if(map.attempts.some(a=>a.index===input.index))return;
 if(map.attempts.length>=evidenceMapLimits.attempts)return;
 map.attempts.push({index:input.index,words:input.words.filter(validTerm).slice(0,evidenceMapLimits.terms),input:typeof input.input==='string'?input.input.slice(0,100000):''});
}
export function addModelEvidence(map:RecoveryEvidenceMap,rows:ValidatedEvidenceNode[]){
 let accepted=0,rejected=0;
 for(const row of rows.slice(0,24)){
  const target=map.targets.find(t=>t.id===row?.targetId&&t.sourceId===row?.sourceId),source=target&&map.sources.find(s=>s.id===target.sourceId);
  if(!target||!source||!validTerm(row.term)||!kinds.includes(row.kind)||typeof row.quote!=='string'||row.quote.length>evidenceMapLimits.quoteCharacters||!target.quote.includes(row.quote)||!row.quote.includes(row.term)||!contains(row.quote,row.term)||row.anchor!==target.anchor||row.anchorQuote!==undefined&&(typeof row.anchorQuote!=='string'||!target.quote.includes(row.anchorQuote)||!row.anchorQuote.includes(row.anchor))||!target.quote.includes(row.anchor)){rejected++;continue;}
  const at=source.text.indexOf(row.quote)+row.quote.indexOf(row.term);
  if(addNode(map,source,row.term,at,row.kind,target.relation,'model',0,{quote:target.quote,anchor:target.anchor,targetId:target.id}))accepted++;else rejected++;
 }
 map.rejectedModelNodes+=rejected;return {accepted,rejected};
}

/** Cross-passage proposals are checked again against the cumulative observed
 * sources. No mutable target ID or model-supplied source text grants authority. */
export function addCrossPassageEvidence(map:RecoveryEvidenceMap,rows:import('./recovery-cross-passage-assist').CrossPassageAssistNode[]){
 let accepted=0,rejected=0;
 for(const row of rows.slice(0,8)){
  if(!row||!validTerm(row.term)||!validTerm(row.anchor)||normalized(row.term)===normalized(row.anchor)||!kinds.includes(row.kind)||row.kind==='other'||stopName.test(row.term)||nonLoreSurface.test(row.term)||typeof row.relationship!=='string'||row.relationship.length<8||row.relationship.length>400||typeof row.id!=='string'||!Array.isArray(row.citations)||row.citations.length<1||row.citations.length>3){rejected++;continue;}
  const grounded=row.citations.map(c=>({citation:c,source:map.sources.find(s=>s.id===c?.sourceId)}));
  if(grounded.some(({citation:c,source})=>!source||typeof c.quote!=='string'||!c.quote.length||c.quote.length>600||!Number.isSafeInteger(c.sourceOffset)||c.sourceOffset<0||source.text.slice(c.sourceOffset,c.sourceOffset+c.quote.length)!==c.quote)){rejected++;continue;}
  const phraseOffset=(c:typeof row.citations[number],source:StoredSource,term:string)=>{for(let at=c.quote.indexOf(term);at>=0&&term;at=c.quote.indexOf(term,at+1))if(boundaries(source.text,c.sourceOffset+at,term.length))return at;return -1;};
  if(!grounded.some(({citation:c,source})=>phraseOffset(c,source!,row.anchor)>=0)){rejected++;continue;}
  const termEvidence=grounded.find(({citation:c,source})=>phraseOffset(c,source!,row.term)>=0);
  if(!termEvidence){rejected++;continue;}
  const {citation,source}=termEvidence,at=citation.sourceOffset+phraseOffset(citation,source!,row.term),q=quoteAt(source!.text,at,row.term.length);
  if(!addNode(map,source!,row.term,at,row.kind,'reference','model',0,{quote:q.quote,anchor:row.anchor,targetId:'cross:'+row.id})){rejected++;continue;}
  const stored=map.nodes.find(n=>normalized(n.term)===normalized(row.term))!;stored.connections??=[];
  if(stored.connections.length<8&&!stored.connections.some(c=>c.id===row.id))stored.connections.push({id:row.id,anchor:row.anchor,relationship:row.relationship,citations:row.citations.map(c=>({...c}))});
  accepted++;
 }
 map.rejectedModelNodes+=rejected;return {accepted,rejected};
}
