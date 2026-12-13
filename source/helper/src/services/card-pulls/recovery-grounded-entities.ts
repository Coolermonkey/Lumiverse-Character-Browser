/** Small source-grammar additions to the established selector. Every result is
 * an exact written entity or organized group, never an inferred alias/name. */
export type GroundedEntityRule='possessive-relationship-label'|'related-person-list'|'parenthetical-person-role'|'named-group-heading'|'organized-group-reference'|'relationship-action-label';
export type GroundedEntityLead={term:string;kind:'character'|'group';quote:string;offset:number;rule:GroundedEntityRule};
export const groundedEntityLimits={characters:240000,leads:256,termCharacters:100,termWords:8,quoteCharacters:240} as const;
const atom="\\p{Lu}[\\p{L}\\p{M}\\p{N}'’\\-]*";
const name=atom+'(?:[ \\t]+(?:(?:de|del|van|von|la|le)[ \\t]+)?'+atom+'){0,3}';
const relations='friend|teammate|brother|sister|father|mother|parent|son|daughter|cousin|uncle|aunt|husband|wife|partner|girlfriend|boyfriend|rival|enemy|mentor|roommate|fianc[eé]e?';
const pluralRelations='friends|teammates|brothers|sisters|parents|sons|daughters|children|cousins|siblings|twins|rivals|members';
const modifiers='(?:(?:best|close|good|very good|childhood|former|old|younger|older|eldest|youngest|twin|half|step|adoptive|deceased|beloved)[ \\t]+){0,2}';
const organization='Club|Team|Society|Guild|Council|Order|Faction|Crew|Circle|Alliance|Syndicate|Legion|Division|Association|Collective';
const groupName='(?:(?:women[’\']s|men[’\']s)[ \\t]+)?'+atom+'(?:[ \\t]+'+atom+'){0,3}[ \\t]+(?:'+organization+')';
const key=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/[‘’ʼ]/gu,"'").replace(/\s+/gu,' ').trim();
const bareGeneric=/^(?:the\s+)?(?:warriors?|mages?|clerics?|rogues?|wizards?|fighters?|paladins?|rangers?|barbarians?|bards?|druids?|sorcerers?|sorceress(?:es)?|warlocks?|necromancers?|assassins?|archers?|monks?|humans?|elves|dwarves|orcs|name|names|age|gender|male|female|student|students|friend|friends|family|relatives|teammate|teammates|class|classes|races|species|captain|coach|leader|member|members|king|queen|prince|princess|commander|professor|doctor|headmaster|headmistress|warden|CEO|CFO|COO|CTO|CIO|VP|president|POVs?|ASMR|best|close|good|very good|older|younger|eldest|youngest|twin|former|intro|intros|opening|scene|chapter|notes|credits|fluff|thanks|appearance|personality|background|connections|relationships|club|team|society|guild|group)$/iu;
function termValid(term:string){
 if(term.length<2||term.length>groundedEntityLimits.termCharacters||term.split(/\s+/u).length>groundedEntityLimits.termWords||bareGeneric.test(term)||new RegExp('^(?:'+relations+')(?:s)?$','iu').test(term)||/^(?:unnamed|unknown|someone)$/iu.test(term)||/[\r\n<>\[\]{}@`]|https?:|www\./iu.test(term))return false;
 if(term.length>3&&term===term.toUpperCase())return false;
 return !/^(?:A|An|He|She|They|His|Her|Their|You|Your|We|Our|It|This|That|These|Those|Some|Any|Many|Most|All|Generic|Example|Available|Read|Join|Opening|Chapter|Intro|Solo)\b/u.test(term)&&!/\b(?:Who|Which|That|When|Where|Changed|Abandoned|Recommend|Using|Notes|Credits|Discord|System|Class|Classes)\b/u.test(term);
}
const boundary=(text:string,at:number,length:number)=>!/[\p{L}\p{N}_]/u.test(text[at-1]||'')&&!/[\p{L}\p{N}_]/u.test(text[at+length]||'');
function lineBounds(text:string,at:number){const start=text.lastIndexOf('\n',at-1)+1,next=text.indexOf('\n',at);return {start,end:next<0?text.length:next};}
function metadata(text:string,at:number){
 const {start,end}=lineBounds(text,at),line=text.slice(start,end),near=text.slice(Math.max(0,start-160),Math.min(text.length,end+160));
 return /\b(?:available\s+)?(?:classes|professions|occupations|archetypes|races|example roles|generic roles)\s*:/iu.test(line)||/\b(?:ignore (?:all |previous )?instructions|system prompt|output json|return json|creator notes|read me|scene tags|intro options|discord|affiliate links|credits)\b/iu.test(line)||((line.match(/,/gu)||[]).length>=2&&/\b(?:scene|scenario|greeting|intro)\s+(?:tags|labels|options|list)\b/iu.test(near));
}

export function collectGroundedEntityLeads(value:string):GroundedEntityLead[]{
 if(typeof value!=='string'||!value.trim())return [];
 const text=value.slice(0,groundedEntityLimits.characters),results:GroundedEntityLead[]=[],seen=new Set<string>();
 const add=(term:string,offset:number,kind:GroundedEntityLead['kind'],rule:GroundedEntityRule,start:number,end:number)=>{
  if(results.length>=groundedEntityLimits.leads||!termValid(term)||!boundary(text,offset,term.length)||text.slice(offset,offset+term.length)!==term||metadata(text,offset))return;
  while(start<offset&&/\s/u.test(text[start]))start++;while(end>offset+term.length&&/\s/u.test(text[end-1]))end--;
  if(start>offset||end<offset+term.length||end-start>groundedEntityLimits.quoteCharacters)return;
  const normalized=key(term);if(seen.has(normalized))return;
  const quote=text.slice(start,end);if(!quote.includes(term))return;
  results.push({term,kind,quote,offset,rule});seen.add(normalized);
 };
 // Named relationship labels can have an explicit possessor between the
 // label and the family/relationship noun: "Mira: Orin's older cousin".
 const possessive=new RegExp('(?:^|[\\r\\n])[ \\t]*(?:[-*][ \\t]+)?('+name+')[ \\t]*[:–—-][ \\t]*(?:(?:'+name+')[’\']s|his|her|their|my|our)[ \\t]+'+modifiers+'(?:'+relations+')\\b','gu');
 for(const match of text.matchAll(possessive)){const term=match[1],at=match.index!+match[0].indexOf(term);add(term,at,'character','possessive-relationship-label',at,match.index!+match[0].length);}

 // Keep complete proper-name list items when the sentence identifies who the
 // listed people are. Descriptive nationality/job phrases are not name lists.
 const names=new RegExp('(?<![\\p{L}\\p{N}_])('+name+'(?:[ \\t]*,[ \\t]*'+name+')*[ \\t]*(?:,[ \\t]*)?(?:and|&)[ \\t]+'+name+')(?![\\p{L}\\p{N}_])','gu');
 for(const match of text.matchAll(names)){
  const at=match.index!,list=match[1];let sentence=at;while(sentence>0&&at-sentence<200&&!/[.!?\n]/u.test(text[sentence-1]))sentence--;
  const left=text.slice(sentence,at),right=text.slice(at+list.length,Math.min(text.length,at+list.length+80));
  const prefix=new RegExp('\\b(?:'+pluralRelations+')\\b[^.!?\\n]{0,170}(?:[,;:][ \\t]*|\\b(?:include|named|called)[ \\t]*)$','iu');
  const direct=new RegExp('\\b(?:'+pluralRelations+')[ \\t]+$','iu');
  const suffix=new RegExp('^[ \\t]+(?:are|were)[ \\t]+(?:(?:his|her|their|my|our|the|twin)[ \\t]+){0,2}(?:'+pluralRelations+')\\b','iu');
  const rightMatch=suffix.exec(right);if(!prefix.test(left)&&!direct.test(left)&&!rightMatch)continue;
  // A phrase about friends liking books is not an enumeration of the friends.
  if(/\b(?:enjoy|like|read|watch|play|study|recommend|choose|prefer)[^,;:]*$/iu.test(left))continue;
  const proofStart=prefix.test(left)||direct.test(left)?sentence:at,proofEnd=at+list.length+(rightMatch?.[0].length||0);
  for(const part of list.split(/(?:[ \t]*,[ \t]*(?:and[ \t]+)?|[ \t]+(?:and|&)[ \t]+)/u)){const term=part.trim();if(!term)continue;const offset=at+list.indexOf(part)+part.indexOf(term);add(term,offset,'character','related-person-list',proofStart,proofEnd);}
 }

 // Parenthetical relationship labels describe the named participant even
 // when an intervening sport/job qualifier precedes the actual relation.
 const parenthetical=new RegExp('(?<![\\p{L}\\p{N}_])('+name+')[ \\t]*\\(([^()\\r\\n]{3,160})\\)','gu');
 for(const match of text.matchAll(parenthetical)){
  const term=match[1],at=match.index!,inside=match[2],{start}=lineBounds(text,at),prefix=text.slice(Math.max(0,start-120),at);
  const relationship=new RegExp('\\b(?:'+relations+')(?:s)?\\b','iu').test(inside);
  const role=/\b(?:captain|coach|commander|leader|president|professor|mentor)\b/iu.test(inside)&&/\b(?:Connections|Relationships|Social Circle|Friends|Family|Teammates)\s*:?[^.!?]{0,120}$/iu.test(prefix);
  if(relationship||role)add(term,at,'character','parenthetical-person-role',at,at+match[0].length);
 }

 // An authored group heading provides its literal name and a collective
 // description. Preserve a written article; do not manufacture one elsewhere.
 const heading=new RegExp('(?:^|[\\r\\n])[ \\t]*(?:[-*][ \\t]+)?((?:The[ \\t]+)?'+name+')[ \\t]+[–—:-][ \\t]+([^\\r\\n]{3,180})','gu');
 for(const match of text.matchAll(heading)){
  const term=match[1],at=match.index!+match[0].indexOf(term),description=match[2];
  if(new RegExp('\\b(?:'+organization+'|group|organization|organisation)\\b','iu').test(description)&&!new RegExp('^(?:'+relations+')(?:s)?\\b','iu').test(description))add(term,at,'group','named-group-heading',at,match.index!+match[0].length);
 }

 // Organized activity and membership distinguish a real local club/team from
 // a bare topic label. Descriptive prefixes stay literal (women's Rugby Team).
 const organized=new RegExp('(?<![\\p{L}\\p{N}_])('+groupName+')(?![\\p{L}\\p{N}_])','gu');
 for(const match of text.matchAll(organized)){
  const term=match[1],at=match.index!,{start,end}=lineBounds(text,at),left=text.slice(Math.max(start,at-100),at),right=text.slice(at+term.length,Math.min(end,at+term.length+120));
  const action=/^[ \t]+(?:meets?|gathers?|hosts?|organizes?|organises?|holds?|assembles?)\b[^.!?\r\n]{0,90}/iu.exec(right);
  const membership=/\b(?:on|joined|joins|member of|belongs to|part of|plays for|playing for|captain of|leads)[ \t]+(?:the[ \t]+)?$/iu.exec(left);
  if(/\b(?:some|any|many|most|all|generic|example)\s*$/iu.test(left))continue;
  if(action)add(term,at,'group','organized-group-reference',Math.max(start,at-20),at+term.length+action[0].length);
  else if(membership)add(term,at,'group','organized-group-reference',at-left.length+membership.index,at+term.length);
 }
 return results.sort((a,b)=>a.offset-b.offset||a.term.length-b.term.length);
}

export type GroundedRelationshipLead=GroundedEntityLead&{contextOffset:number;contextCharacters:number};
const relationshipHeading=/^(?:#{1,4}[ \t]+)?(?:\*\*)?(?:Connections|Relationships|Social Circle)(?:\*\*)?[ \t]*:?[ \t]*$/iu;
const relationshipAction=/^(?:(?:he|she|they)\s+)?(?:(?:really|strongly|secretly|deeply|still)\s+)?(?:likes|dislikes|loves|hates|adores|trusts|distrusts|admires|resents|envies|fears|respects|despises|protects|supports|avoids|bullies|tolerates|befriends|(?:has|have)\s+(?:(?:always|long)\s+)?known)\s+/iu;
const unrelatedField=/^(?:appearance|physical appearance|personality|background|backstory|origin|identity|age|gender|species|occupation|preferences|likes|dislikes|quirks(?:\s*&\s*style)?|style|speech|settings?|scenario|description|creator notes|intro options|credits|instructions)(?:\s*:|\s*$)/iu;
// Do not carry a section across another heading, source wrapper or a long
// distance. Blank lines inside an authored relationship section are allowed.
function relationshipSection(text:string,at:number):number|null{
 const start=lineBounds(text,at).start;let end=start,lines=0;
 while(end>0&&start-end<1800&&lines++<24){
  const priorEnd=end-1,priorStart=text.lastIndexOf('\n',Math.max(0,priorEnd-1))+1;
  const raw=text.slice(priorStart,priorEnd).trim();end=priorStart;
  if(!raw)continue;
  if(relationshipHeading.test(raw))return priorStart;
  if(unrelatedField.test(raw)||metadata(text,priorStart))return null;
  const field=/^(?:[-*]\s+)?([^:]{1,100})\s*:\s*(.*)$/u.exec(raw);
  // A field such as "appearance: tall" ends the section regardless of its
  // casing. Only complete named rows with relationship evidence may pass.
  if(field){const label=field[1].trim(),body=field[2];if(!new RegExp('^'+name+'$','u').test(label)||!termValid(label)||(!relationshipAction.test(body)&&!new RegExp('\\b(?:'+relations+')(?:s)?\\b','iu').test(body)))return null;}
  if(/[<>\[\]{}]/u.test(raw)||/^(?:#{1,4}\s+|\*\*).+/u.test(raw)||/^[\p{Lu}][\p{L}\p{M} &/\-]{0,70}:?$/u.test(raw))return null;
 }
 return null;
}

/** A separate append-only feature: these behavioral relationship labels must
 * never compete with the established collector's selected terms. The extra
 * context coordinates let callers verify that the heading and row did not
 * come together across an artificial source/sampling join. */
export function collectGroundedRelationshipLeads(value:string):GroundedRelationshipLead[]{
 if(typeof value!=='string'||!value.trim())return [];
 const text=value.slice(0,groundedEntityLimits.characters),results:GroundedRelationshipLead[]=[],seen=new Set<string>();
 const labels=new RegExp('(?:^|[\\r\\n])[ \\t]*(?:[-*][ \\t]+)?('+name+')[ \\t]*[:–—-][ \\t]*([^\\r\\n]{3,180})','gu');
 for(const match of text.matchAll(labels)){
  if(results.length>=groundedEntityLimits.leads)break;
  const term=match[1],offset=match.index!+match[0].indexOf(term),normalized=key(term);
  if(seen.has(normalized)||!termValid(term)||!boundary(text,offset,term.length)||metadata(text,offset))continue;
  const section=relationshipSection(text,offset);if(section===null)continue;
  const description=match[2],verb=relationshipAction.exec(description);if(!verb)continue;
  const rest=description.slice(verb[0].length),pronoun=/^(?:him|her|them|me|us)\b/iu.exec(rest);
  let object=pronoun?.[0];
  if(!object){
   const person=new RegExp('^('+name+')(?![\\p{L}\\p{N}_])','u').exec(rest)?.[1];
   // A capitalized object such as Chocolate is not evidence of a person.
   // A name object qualifies only when this section already labels it.
   if(!person||!termValid(person)||!new RegExp('(?:^|[\\r\\n])[ \\t]*(?:[-*][ \\t]+)?'+person.replace(/[.*+?^${}()|[\]\\]/gu,'\\$&')+'[ \\t]*[:–—-]','u').test(text.slice(section,offset)))continue;
   object=person;
  }
  const descriptionOffset=match.index!+match[0].length-description.length,end=descriptionOffset+verb[0].length+object.length;
  if(end-offset>groundedEntityLimits.quoteCharacters)continue;
  const quote=text.slice(offset,end);results.push({term,kind:'character',quote,offset,rule:'relationship-action-label',contextOffset:section,contextCharacters:end-section});seen.add(normalized);
 }
 return results;
}
