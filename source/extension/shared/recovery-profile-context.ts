/** Descriptive evidence for the assistant, never a keyword filter or a claim
 * that every entry about a person has been recovered. No reference-book inputs. */
export type ProfileContextSource={id:string;kind:string;text:string};
export type ProfileContextPassage={id:string;sourceId:string;sourceOffset:number;text:string;kind?:string};
export type ObservedProfileState='recovered-profile-observed'|'available-card-profile-observed';
export type ProfileEvidence={start:number;end:number;quote:string};
export type ObservedProfileSubject={
 subject:string;state:ObservedProfileState;sourceId:string;start:number;end:number;
 structure:'named-heading-fields'|'named-record-fields'|'explicit-name-fields';
 completeness:'not-assessed';nameEvidence:ProfileEvidence;
 fieldEvidence:(ProfileEvidence&{field:string;family:string})[];passageIds:string[];
};
export const profileFieldFamilies=['identity','appearance','personality','history','behavior','speech','relationships'] as const;
export type ProfileFieldFamily=typeof profileFieldFamilies[number];
export const descriptiveProfileFields=['appearance','personality','history','behavior','speech'] as const;
export type CompactObservedProfile={subject:string;state:ObservedProfileState;sourceId:string;nameOffset:number;fields:{field:ProfileFieldFamily;start:number;end:number}[];passageIds:string[]};
export const profileContextLimits={sources:64,sourceCharacters:160000,totalCharacters:200000,subjects:64,profileCharacters:18000,proofCharacters:20000,fieldEvidence:3,fieldQuoteCharacters:140,passages:64,visibleCharacters:56000} as const;
const normalized=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/\s+/gu,' ').trim();
const fieldNames='identity|age|gender|sex|species|height|occupation|appearance|physical appearance|personality|traits|temperament|origin|backstory|background|history|behavior|behaviour|mannerisms|habits|speech|speaking style|voice|relationships|connections';
const family=(field:string):ProfileFieldFamily=>/^(?:appearance|physical appearance)$/iu.test(field)?'appearance':/^(?:personality|traits|temperament)$/iu.test(field)?'personality':/^(?:origin|backstory|background|history)$/iu.test(field)?'history':/^(?:behavior|behaviour|mannerisms|habits)$/iu.test(field)?'behavior':/^(?:speech|speaking style|voice)$/iu.test(field)?'speech':/^(?:relationships|connections)$/iu.test(field)?'relationships':'identity';
const descriptive=new Set<string>(descriptiveProfileFields);
const labelOnly=/^(?:(?:character|personal|physical)\s+)?(?:name|profile|overview|summary|details|attributes|information|description|identity|appearance|personality|background|history|relationships|connections|family|notes|world|setting|roster)$/iu;
const validName=(value:unknown):value is string=>typeof value==='string'&&value.length>=2&&value.length<=120&&value.split(/\s+/u).length<=8&&!labelOnly.test(value)&&/^[\p{L}][\p{L}\p{M}\p{N}.'’\-]*(?:[ \t]+[\p{L}][\p{L}\p{M}\p{N}.'’\-]*)*$/u.test(value);
const recoveredKinds=new Set(['observed-lore','newly-recovered-lore']);
const availableKinds=new Set(['card-definition','creator-description','scenario','example-dialogue','public-page']);
function stateFor(kind:string):ObservedProfileState|undefined{return recoveredKinds.has(kind)?'recovered-profile-observed':availableKinds.has(kind)||/^greeting-\d+$/u.test(kind)?'available-card-profile-observed':undefined;}
type Anchor={subject:string;start:number;end:number;nameStart:number;structure:ObservedProfileSubject['structure']};
type Line={text:string;start:number;end:number};
function lines(text:string){const rows:Line[]=[];let start=0;for(const match of text.matchAll(/[^\r\n]*(?:\r\n|\n|\r|$)/gu)){if(!match[0])continue;const value=match[0].replace(/[\r\n]+$/u,'');rows.push({text:value,start:match.index!,end:match.index!+value.length});start=match.index!+match[0].length;}return rows;}
function anchors(text:string):Anchor[]{
 const rows=lines(text),result:Anchor[]=[];
 const add=(subject:string,nameStart:number,start:number,end:number,structure:Anchor['structure'])=>{if(validName(subject)&&text.slice(nameStart,nameStart+subject.length)===subject&&!result.some(a=>a.nameStart===nameStart))result.push({subject,nameStart,start,end,structure});};
 for(let i=0;i<rows.length;i++){
  const line=rows[i],trimmed=line.text.trim();if(!trimmed)continue;
  // A name field must identify the record itself. An inline roster fragment or
  // a sentence mentioning "name:" does not begin a profile.
  const explicit=/^[ \t]*(?:[-*][ \t]+)?(?:full name|character name|name)[ \t]*[:=][ \t]*(?:\([ \t]*|["']?)([\p{L}][\p{L}\p{M}\p{N}.'’ \t-]{0,119}?)(?=[ \t]*(?:\)|["']?[ \t]*$|[,;]))/iu.exec(line.text);
  if(explicit){const subject=explicit[1].trim(),at=line.text.indexOf(explicit[1])+explicit[1].indexOf(subject);add(subject,line.start+at,line.start,line.start+explicit[0].length,'explicit-name-fields');continue;}
  // Authored compact records commonly start [Name:age,gender,species,...].
  // Requiring a demographic value avoids mistaking [Relative: Some Name] for
  // the profile's subject; the substantive fields below still must corroborate.
  const record=/^[ \t]*\[([\p{L}][\p{L}\p{M}\p{N}.'’ \t-]{1,119}?)[ \t]*:[ \t]*(?:age[ \t]*=[ \t]*)?\d{1,3}[ \t]*[,;]/iu.exec(line.text);
  if(record){const subject=record[1].trim(),at=line.text.indexOf(record[1])+record[1].indexOf(subject);add(subject,line.start+at,line.start,line.start+record[0].length,'named-record-fields');continue;}
  // A standalone subject heading must immediately precede a structured
  // profile field, not a paragraph about someone or a bare family roster.
  const heading=/^[ \t]*(?:#{1,6}[ \t]+|\*\*)?([\p{L}][\p{L}\p{M}\p{N}.'’ \t-]{1,119}?)(?:\*\*)?[ \t]*$/u.exec(line.text);
  if(!heading)continue;let next=i+1;while(next<rows.length&&!rows[next].text.trim())next++;
  if(next>=rows.length||!new RegExp('^[ \\t]*(?:[-*][ \\t]+)?(?:'+fieldNames+')[ \\t]*[:=]','iu').test(rows[next].text))continue;
  const subject=heading[1].trim(),at=line.text.indexOf(heading[1])+heading[1].indexOf(subject);add(subject,line.start+at,line.start,line.end,'named-heading-fields');
 }
 return result.sort((a,b)=>a.start-b.start);
}
function fieldProof(text:string,start:number,end:number){
 const block=text.slice(start,end),pattern=new RegExp('(?:^|[\\r\\n]|[,;])[ \\t]*(?:[-*][ \\t]+)?('+fieldNames+')[ \\t]*[:=][ \\t]*','giu');
 const fields=[...block.matchAll(pattern)],proofs:(ProfileEvidence&{field:string;family:string;valueCharacters:number})[]=[];
 for(let i=0;i<fields.length;i++){
  const match=fields[i],field=match[1],labelAt=match.index!+match[0].indexOf(field),valueAt=match.index!+match[0].length;
  const limit=i+1<fields.length?fields[i+1].index!:block.length,value=block.slice(valueAt,limit).replace(/^[\s(["']+/u,'').replace(/[\s)\]"']+$/u,'').trim();
  // Three short demographic cells are a roster, not a substantive profile.
  if(value.length<12||!/[\p{L}]/u.test(value)||/^(?:unknown|unspecified|not (?:yet )?(?:known|specified|provided|defined)|to be (?:filled|defined|written|determined)|insert\b.*|\{[^}]*\}|<[^>]*>)\.?$/iu.test(value))continue;
  let quoteEnd=Math.min(limit,labelAt+profileContextLimits.fieldQuoteCharacters);if(quoteEnd<limit)while(quoteEnd>labelAt+field.length+4&&!/\s/u.test(block[quoteEnd]))quoteEnd--;
  while(quoteEnd>labelAt&&/\s/u.test(block[quoteEnd-1]))quoteEnd--;
  proofs.push({field,family:family(field),start:start+labelAt,end:start+quoteEnd,quote:block.slice(labelAt,quoteEnd),valueCharacters:value.length});
 }
 return proofs;
}

export function annotateObservedProfiles(sources:ProfileContextSource[],passages:ProfileContextPassage[]=[]){
 const subjects:ObservedProfileSubject[]=[],seenSources=new Set<string>();let sourceCharacters=0,eligibleSources=0,unsupportedSources=0,omittedSources=0,omittedCharacters=0,unconfirmedHeadings=0,omittedSubjects=0,proofCharacters=0;
 // Recovered observations take priority over available card text when bounded.
 const ordered=(sources||[]).map((source,index)=>({source,index,state:stateFor(source?.kind)})).sort((a,b)=>Number(b.state==='recovered-profile-observed')-Number(a.state==='recovered-profile-observed')||a.index-b.index);
 for(const {source,state} of ordered){
  if(!source||typeof source.id!=='string'||!source.id||typeof source.text!=='string'||!source.text.trim()||seenSources.has(source.id))continue;seenSources.add(source.id);
  if(!state){unsupportedSources++;continue;}
  if(eligibleSources>=profileContextLimits.sources||sourceCharacters>=profileContextLimits.totalCharacters){omittedSources++;omittedCharacters+=source.text.length;continue;}
  eligibleSources++;const budget=Math.min(profileContextLimits.sourceCharacters,profileContextLimits.totalCharacters-sourceCharacters),text=source.text.slice(0,budget);sourceCharacters+=text.length;omittedCharacters+=source.text.length-text.length;
  const candidates=anchors(text);
  for(let i=0;i<candidates.length;i++){
   const anchor=candidates[i];let end=Math.min(text.length,anchor.start+profileContextLimits.profileCharacters,candidates[i+1]?.start??text.length);
   // Compact records have an explicit boundary even when the following record
   // is malformed or unnamed. Never borrow its descriptive fields. Balanced
   // brackets inside values are allowed; ambiguous unmatched punctuation can
   // only shorten evidence, not extend it into another record.
   let opener=anchor.structure==='named-record-fields'?text.indexOf('[',anchor.start):-1;
   if(opener<0&&anchor.structure==='explicit-name-fields'){
    let before=anchor.start-1;while(before>=0&&/\s/u.test(text[before]))before--;
    if(before>=0&&/[\[{]/u.test(text[before]))opener=before;
   }
   if(opener>=0&&opener<anchor.nameStart){const opening=text[opener],closing=opening==='['?']':'}';let depth=0;for(let at=opener;at<end;at++){if(text[at]===opening)depth++;else if(text[at]===closing&&!--depth){end=at;break;}}}
   // A closing record tag is a hard boundary. Never borrow a field from the
   // next XML record just because it has no recognizable subject heading.
   const close=/(?:^|[\r\n])[ \t]*<\/?[\p{L}\p{N}_:.-]+[ \t]*>/u.exec(text.slice(anchor.end,end));if(close)end=anchor.end+close.index;
   const fields=fieldProof(text,anchor.end,end),families=new Set(fields.map(f=>f.family));
   if(families.size<3||[...families].filter(f=>descriptive.has(f)).length<2){unconfirmedHeadings++;continue;}
   const distinct=fields.filter((f,index)=>fields.findIndex(other=>other.family===f.family)===index);
   // Include three distinct corroborating field families, preferring the
   // descriptive fields that distinguish a profile from a demographic list.
   const selected=[...distinct.filter(f=>descriptive.has(f.family)),...distinct.filter(f=>!descriptive.has(f.family))].slice(0,profileContextLimits.fieldEvidence).sort((a,b)=>a.start-b.start);
   const nameEvidence={start:anchor.nameStart,end:anchor.nameStart+anchor.subject.length,quote:anchor.subject},cost=anchor.subject.length+selected.reduce((n,f)=>n+f.quote.length,0);
   if(subjects.length>=profileContextLimits.subjects||proofCharacters+cost>profileContextLimits.proofCharacters){omittedSubjects++;continue;}
   const fieldEvidence=selected.map(({valueCharacters,...f})=>f),proofEnd=Math.max(nameEvidence.end,...fieldEvidence.map(f=>f.end));
   const passageIds=(passages||[]).filter(p=>p?.sourceId===source.id&&typeof p.id==='string'&&Number.isSafeInteger(p.sourceOffset)&&p.sourceOffset>=0&&typeof p.text==='string'&&source.text.slice(p.sourceOffset,p.sourceOffset+p.text.length)===p.text&&p.sourceOffset<proofEnd&&p.sourceOffset+p.text.length>anchor.start).map(p=>p.id);
   subjects.push({subject:anchor.subject,state,sourceId:source.id,start:anchor.start,end:proofEnd,structure:anchor.structure,completeness:'not-assessed',nameEvidence,fieldEvidence,passageIds:[...new Set(passageIds)]});proofCharacters+=cost;
  }
 }
 return {subjects,evidence:{policy:'observed-structured-profiles-v1',eligibleSources,unsupportedSources,sourceCharacters,omittedSources,omittedCharacters,unconfirmedHeadings,omittedSubjects,proofCharacters,subjects:subjects.length,recoveredSubjects:subjects.filter(s=>s.state==='recovered-profile-observed').length,availableSubjects:subjects.filter(s=>s.state==='available-card-profile-observed').length,duplicateSubjectNames:subjects.length-new Set(subjects.map(s=>normalized(s.subject))).size,sampled:omittedSources>0||omittedCharacters>0||omittedSubjects>0}};
}

/** Exact full-name evidence only. Mentions, shortened names and possible
 * aliases remain unknown; unknown must never be treated as an exclusion. */
export function observedProfileStatus(result:ReturnType<typeof annotateObservedProfiles>,term:string):ObservedProfileState|'unknown'{
 const key=typeof term==='string'?normalized(term):'';if(!key)return 'unknown';
 const matching=result.subjects.filter(subject=>normalized(subject.subject)===key);
 return matching.some(s=>s.state==='recovered-profile-observed')?'recovered-profile-observed':matching.length?'available-card-profile-observed':'unknown';
}

function visibleProfiles(passages:ProfileContextPassage[]):CompactObservedProfile[]{
 if(!Array.isArray(passages)||passages.length>profileContextLimits.passages||passages.reduce((n,p)=>n+(typeof p?.text==='string'?p.text.length:profileContextLimits.visibleCharacters+1),0)>profileContextLimits.visibleCharacters)return [];
 type Segment={sourceId:string;kind:string;offset:number;text:string;passages:ProfileContextPassage[]};
 const groups=new Map<string,ProfileContextPassage[]>();
 for(const p of passages){if(!p||typeof p.id!=='string'||!p.id||typeof p.sourceId!=='string'||!p.sourceId||typeof p.kind!=='string'||!stateFor(p.kind)||typeof p.text!=='string'||!p.text||!Number.isSafeInteger(p.sourceOffset)||p.sourceOffset<0)continue;const group=groups.get(p.sourceId)||[];group.push(p);groups.set(p.sourceId,group);}
 const segments:Segment[]=[];
 for(const [sourceId,group] of groups){
  if(new Set(group.map(p=>p.kind)).size!==1)continue;const sourceSegments:Segment[]=[];let invalid=false;
  for(const p of [...group].sort((a,b)=>a.sourceOffset-b.sourceOffset||b.text.length-a.text.length)){
   const last=sourceSegments.at(-1),end=last?last.offset+last.text.length:-1;
   if(!last||p.sourceOffset>end){sourceSegments.push({sourceId,kind:p.kind!,offset:p.sourceOffset,text:p.text,passages:[p]});continue;}
   const overlap=Math.min(end-p.sourceOffset,p.text.length),relative=p.sourceOffset-last.offset;
   if(last.text.slice(relative,relative+overlap)!==p.text.slice(0,overlap)){invalid=true;break;}
   if(p.sourceOffset+p.text.length>end)last.text+=p.text.slice(overlap);last.passages.push(p);
  }
  if(!invalid)segments.push(...sourceSegments);
 }
 const result:CompactObservedProfile[]=[];
 for(const segment of segments){
  // At a sampled boundary the preceding character is unknown. A synthetic
  // continuation prefix prevents a clipped prose fragment becoming a heading.
  const prefix=segment.offset?'__CONTINUED_SOURCE_FRAGMENT__':'',parsed=annotateObservedProfiles([{id:segment.sourceId,kind:segment.kind,text:prefix+segment.text}]);
  for(const subject of parsed.subjects){
   const nameOffset=segment.offset+subject.nameEvidence.start-prefix.length,fields=subject.fieldEvidence.map(f=>({field:f.family as ProfileFieldFamily,start:segment.offset+f.start-prefix.length,end:segment.offset+f.end-prefix.length}));
   if(nameOffset<segment.offset||fields.some(f=>f.start<segment.offset))continue;
   const covers=(start:number,end:number)=>segment.passages.filter(p=>p.sourceOffset<=start&&p.sourceOffset+p.text.length>=end);
   // Every proof slice is wholly visible, even if contiguous overlapping
   // passages were merged to establish that no intervening record was hidden.
   const namePassages=covers(nameOffset,nameOffset+subject.subject.length);if(!namePassages.length||fields.some(f=>!covers(f.start,f.end).length))continue;
   const ids=[...namePassages,...fields.flatMap(f=>covers(f.start,f.end))].map(p=>p.id);
   result.push({subject:subject.subject,state:subject.state,sourceId:segment.sourceId,nameOffset,fields,passageIds:[...new Set(ids)]});
  }
 }
 return result.slice(0,profileContextLimits.subjects);
}

/** Compact only independently visible, structurally corroborated annotations.
 * A profile hidden at a sampling gap stays unknown in the model prompt. */
export function compactObservedProfileContext(annotation:ReturnType<typeof annotateObservedProfiles>,passages:ProfileContextPassage[]):CompactObservedProfile[]{
 const visible=visibleProfiles(passages);
 return visible.filter(row=>annotation.subjects.some(s=>s.sourceId===row.sourceId&&s.state===row.state&&s.nameEvidence.start===row.nameOffset&&s.subject===row.subject));
}

export function validObservedProfileContext(rows:unknown,passages:ProfileContextPassage[]):rows is CompactObservedProfile[]{
 if(!Array.isArray(rows)||rows.length>profileContextLimits.subjects)return false;
 const visible=visibleProfiles(passages),seen=new Set<string>();
 for(const row of rows){
  if(!row||!validName(row.subject)||!Number.isSafeInteger(row.nameOffset)||!Array.isArray(row.fields)||row.fields.length!==3||!Array.isArray(row.passageIds)||!row.passageIds.length||new Set(row.passageIds).size!==row.passageIds.length)return false;
  const key=row.sourceId+'|'+row.nameOffset+'|'+row.subject;if(seen.has(key))return false;seen.add(key);
  const candidate=visible.find(c=>c.sourceId===row.sourceId&&c.state===row.state&&c.subject===row.subject&&c.nameOffset===row.nameOffset);if(!candidate)return false;
  if(new Set(row.fields.map((f:any)=>f?.field)).size!==3||!row.fields.every((f:any)=>candidate.fields.some(c=>c.field===f?.field&&c.start===f.start&&c.end===f.end))||row.passageIds.length!==candidate.passageIds.length||!row.passageIds.every((id:any)=>candidate.passageIds.includes(id)))return false;
 }
 return true;
}
