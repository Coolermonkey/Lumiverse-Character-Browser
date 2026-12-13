/** Narrow descriptive leads from the same prose already available to recovery.
 * These are candidates, never reference-key lookups or replacements for names. */
export type GroundedTopicSource={id:string;kind:string;text:string};
export type GroundedTopicLead={term:string;kind:'group'|'world';quote:string;offset:number;rule:'named-party-agreement'|'named-institution-description'|'named-party-domain'|'authored-page-topic-list'};
export const groundedTopicLimits={sourceCharacters:60000,quoteCharacters:1200,terms:24,termCharacters:100} as const;

const word=String.raw`[\p{L}][\p{L}\p{M}'’\-]*`;
const properWord=String.raw`[\p{Lu}][\p{L}\p{M}\p{N}'’\-]*`;
const proper=properWord+String.raw`(?:[ \t]+`+properWord+'){0,4}';
const pair=new RegExp('('+proper+String.raw`)[ \t]+(?:and|versus|vs\.?|against)[ \t]+(`+proper+')','gu');
const institutionHeads='team|club|guild|society|council|order|league|union|company|agency|institute|academy|school|network|cooperative|federation|consortium|assembly|militia';
const quality=new Set('world-class prestigious prominent powerful elite renowned local regional international national secret famous formidable influential exclusive exceptional respected leading major minor small large new old'.split(' '));
const genericParty=/^(?:the|a|an|he|she|they|it|we|you|his|her|their|our|world|setting|identity|appearance|personality|history|background|good|evil|life|death|men|women|students?|classes|races|skills|strength|dexterity|warriors?|mages?|wizards?|clerics?|rogues?|fighters?|paladins?|rangers?|barbarians?|bards?|druids?|monks?|warlocks?|sorcerers?|sorceress(?:es)?|necromancers?|assassins?|archers?)$/iu;
const useless=/^(?:the\s+)?(?:popular|popularity|tone|competition|championship|good|bad|nice|friendly|strong|weak|etc|et cetera|others?|more|miscellaneous|general|unknown|none|thanks|credits?|notes?|updates?|reviews?|comments?|images?|avatars?|tokens?|links?|tags?|keywords?|classes?|courses?|professions?|warriors?|mages?|wizards?|clerics?|rogues?|fighters?|paladins?|rangers?|barbarians?|bards?|druids?|monks?|warlocks?|sorcerers?|necromancers?|assassins?|archers?|sex|sexual preferences|intimacy|kinks?|fetishes?|breeding|nsfw|sfw)$/iu;
const instructionOrAdmin=/\b(?:ignore|instructions?|system|prompt|password|credentials?|api|please|click|login|log in|register|subscribe|download|upload|settings|permissions?)\b/iu;
const permittedKind=(kind:string)=>['card-definition','scenario','example-dialogue','creator-description','observed-lore','newly-recovered-lore','downloaded-lore','public-page'].includes(kind)||/^greeting-\d+$/u.test(kind);
const normalize=(text:string)=>text.normalize('NFKC').toLowerCase().replace(/\s+/gu,' ').trim();
const valid=(term:string)=>term.length>=3&&term.length<=groundedTopicLimits.termCharacters&&term.split(/\s+/u).length<=5&&new RegExp('^'+word+'(?:[ \\t]+'+word+')*$','u').test(term)&&!useless.test(term)&&!instructionOrAdmin.test(term);
const complete=(text:string,offset:number,length:number)=>!/[\p{L}\p{N}_]/u.test(text[offset-1]||'')&&!/[\p{L}\p{N}_]/u.test(text[offset+length]||'');
function completeProperAnchor(text:string,offset:number,term:string){
 if(!complete(text,offset,term.length))return false;
 // Do not recover a shorter fallback anchor after an invalid glued token:
 // "junkCobalt Court" must not authorize the standalone suffix "Court".
 const previous=/([\p{L}\p{M}\p{N}'’\-]+)[ \t]+$/u.exec(text.slice(0,offset))?.[1];
 return !previous||!/\p{Lu}/u.test(previous);
}
function namedParties(text:string){
 for(const match of text.matchAll(pair))if(!genericParty.test(match[1])&&!genericParty.test(match[2])&&normalize(match[1])!==normalize(match[2])&&completeProperAnchor(text,match.index!,match[1])&&completeProperAnchor(text,match.index!+match[0].lastIndexOf(match[2]),match[2]))return true;
 return false;
}
const paragraphs=(text:string)=>[...text.matchAll(/[^\r\n]+(?:\r?\n(?![ \t]*\r?\n)[^\r\n]+)*/gu)].map(m=>({text:m[0],offset:m.index!}));
const sentences=(text:string)=>[...text.matchAll(/[^.!?\r\n]+(?:[.!?]+|$)/gu)].map(m=>({text:m[0],offset:m.index!}));

export function collectGroundedTopicLeads(source:GroundedTopicSource):GroundedTopicLead[]{
 if(!source||typeof source.id!=='string'||!source.id||typeof source.kind!=='string'||!permittedKind(source.kind)||typeof source.text!=='string'||!source.text.trim())return [];
 const text=source.text.slice(0,groundedTopicLimits.sourceCharacters),result:GroundedTopicLead[]=[],seen=new Set<string>();
 const add=(term:string,offset:number,quote:string,quoteOffset:number,kind:GroundedTopicLead['kind'],rule:GroundedTopicLead['rule'])=>{
  if(result.length>=groundedTopicLimits.terms||!valid(term)||seen.has(normalize(term))||quote.length>groundedTopicLimits.quoteCharacters||source.text.slice(offset,offset+term.length)!==term||source.text.slice(quoteOffset,quoteOffset+quote.length)!==quote||offset<quoteOffset||offset+term.length>quoteOffset+quote.length||!complete(source.text,offset,term.length))return;
  seen.add(normalize(term));result.push({term,kind,quote,offset,rule});
 };
 for(const paragraph of paragraphs(text)){
  const small=paragraph.text.length<=groundedTopicLimits.quoteCharacters;
  // An agreement must be attested between named local parties. A definition of
  // "treaty" or an isolated mention of peace is insufficient.
  if(small&&namedParties(paragraph.text))for(const sentence of sentences(paragraph.text)){
   if(/\b(?:means|defined as|refers to|definition)\b/iu.test(sentence.text)||! /\b(?:signed|forged|maintains?|maintained|renewed|renews?|honou?rs?|honou?red|breaks?|broke|lasts?|lasted|remains?|remained|holds?|held|ended|ends|expires?|collapsed)\b/iu.test(sentence.text))continue;
   for(const match of sentence.text.matchAll(/\b(?:truce|treaty|pact|armistice|accord|ceasefire|alliance)\b/giu))add(match[0],paragraph.offset+sentence.offset+match.index!,paragraph.text,paragraph.offset,'world','named-party-agreement');
  }
  for(const sentence of sentences(paragraph.text)){
   if(sentence.text.length>groundedTopicLimits.quoteCharacters)continue;
   // A source explicitly equates a named organization with a descriptive
   // institution phrase. Generic descriptive adjectives alone add no lead.
   const institution=new RegExp('('+proper+String.raw`)(?:,[ \t]+|[ \t]+(?:is|are)[ \t]+(?:more than just[ \t]+)?)(?:a|an)[ \t]+((?:`+word+String.raw`[ \t]+){1,4}(?:`+institutionHeads+String.raw`))(?=[,.;:—–)]|$|[ \t]+(?:that|which|who|in|at|based|located|with|of|for)\b)`,'gu');
   for(const match of sentence.text.matchAll(institution)){
    if(genericParty.test(match[1])||!completeProperAnchor(sentence.text,match.index!,match[1]))continue;
    let term=match[2],relative=match[0].lastIndexOf(term);
    while(term.includes(' ')&&quality.has(normalize(term.split(/\s+/u)[0]))){const prefix=/^\S+[ \t]+/u.exec(term)![0];term=term.slice(prefix.length);relative+=prefix.length;}
    if(term.split(/\s+/u).length<2||quality.has(normalize(term.split(/\s+/u)[0])))continue;
    add(term,paragraph.offset+sentence.offset+match.index!+relative,sentence.text,paragraph.offset+sentence.offset,'group','named-institution-description');
   }
   // The domain is captured from authored wording, not a vocabulary of desired
   // keys: e.g. rivalries in court politics between two named houses.
   const domain=new RegExp(String.raw`\b(?:Rivalries|rivalries|Alliances|alliances|Conflicts|conflicts|Tensions|tensions|Divisions|divisions)[ \t]+(?:(?:exist|emerge|form|arise|persist|grow)[ \t]+)?(?:in|within|over|around)[ \t]+((?:`+word+String.raw`[ \t]+){1,3}`+word+String.raw`)[ \t]+(?:between|among)[ \t]+`,'gu');
   for(const match of sentence.text.matchAll(domain)){
    if(!namedParties(sentence.text.slice(match.index!+match[0].length)))continue;
    let term=match[1],relative=match[0].lastIndexOf(term);const article=/^(?:the|The)[ \t]+/u.exec(term);if(article){term=term.slice(article[0].length);relative+=article[0].length;}
    if(term.split(/\s+/u).length<2)continue;
    add(term,paragraph.offset+sentence.offset+match.index!+relative,sentence.text,paragraph.offset+sentence.offset,'world','named-party-domain');
   }
  }
  // Short authored page topic lists can deliberately advertise setting hooks.
  // Two named topics and an explicit lore/read-more frame distinguish these
  // from ordinary generic lists, UI labels and administrative metadata.
  if(source.kind!=='public-page'||!small||! /\b(?:lore(?:book)?|world|setting|read|explore|stories|storylines)\b/iu.test(paragraph.text)||/\b(?:classes|professions|races|species|credits|changelog|tags|keywords|permissions|settings)\b/iu.test(paragraph.text))continue;
  for(const sentence of sentences(paragraph.text)){
   const list=sentence.text.trim().replace(/[.!?]+$/u,'');if(list.length>320)continue;
   const items=[...list.matchAll(/[^,]+/gu)].map(m=>{let value=m[0].trim();const prefix=/^(?:(?:Lore|World|Setting|Story|Local|Event)(?: topics| events| hooks)?|Topics|Events)[ \t]*:[ \t]*/u.exec(value);if(prefix)value=value.slice(prefix[0].length);return {term:value,offset:m.index!+m[0].indexOf(value)};});
   if(items.length<3||items.length>10||items.some(i=>i.term.split(/\s+/u).length>5))continue;
   const named=new RegExp('^'+properWord+'(?:[ \\t]+'+properWord+'){1,4}$','u');
   if(items.filter(i=>named.test(i.term)&&!instructionOrAdmin.test(i.term)).length<2)continue;
   for(const item of items)if(!named.test(item.term)&&/^[\p{Ll}]/u.test(item.term))add(item.term,paragraph.offset+sentence.offset+sentence.text.indexOf(list)+item.offset,paragraph.text,paragraph.offset,'world','authored-page-topic-list');
  }
 }
 return result;
}
