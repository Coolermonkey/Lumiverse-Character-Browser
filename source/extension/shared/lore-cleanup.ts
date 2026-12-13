import {entries,type Book,type Capture} from './model';
import {recoveredSections} from './recovered-lore';
import {lorePassages} from './lore-boundaries';
import {loreLabels,parentLoreTopic,continuesParentTopic} from './lore-labels';
import {selectLoreKeys,keyReviewReasons,characterLore} from './lore-keys';
import {tagBook,type TaggedEntry} from './lore-tagger/tagger';
import {tagBook as tagBookV1} from './lore-tagger/v1/tagger';

export type CleanupAtom={id:string;bookId:string;entry:number;part:number;content:string;name:string;keys:string[];reason:string};
export type CleanupGroup={id:string;name:string;keys:string[];parts:string[];reviewed?:boolean;activation?:'auto'|'enabled'|'disabled'};
export type CleanupPlan={version:1|2|3|4|5|6|7|8|9;groups:CleanupGroup[]};
const limit=256;
const generic=/^(?:on the road|overview|background|notes?|rules?|setting|world|scenario|description|personality|appearance|behavior|behaviour|history|example(?: dialogue)?|relationships?|other|misc(?:ellaneous)?)$/i;
const proper=String.raw`[\p{Lu}][\p{L}'’\-]+(?:[ \t]+[\p{Lu}][\p{L}'’\-]+){0,3}`;
const distinct=(values:string[])=>[...new Map(values.filter(Boolean).map(value=>[value.toLocaleLowerCase('en-US'),value])).values()];

// Only suggest aliases explicitly introduced by the source. Ordinary mentions
// and isolated first names are not evidence of an alternate name.
function aliases(text:string){
  const result:string[]=[];
  const pattern=new RegExp(String.raw`\b(?:called|known as|answers to)\s+["“']?(${proper})(?=["”',.;:!?\r\n]|\s+(?:and|but|when|by)\b|$)`,'gu');
  for(const match of text.matchAll(pattern))if(match[1].length<=160)result.push(match[1]);
  return distinct(result).slice(0,8);
}
function headingName(heading:string,body:string){
  const subject=body.trim().match(new RegExp(String.raw`^(${proper})(?=,|\s+(?:is|was|keeps|lives|works|has)\b)`,'u'))?.[1];
  if(subject&&!/^(?:The|A|An|You|Your|Travelers|People|Someone)(?:\s|$)/.test(subject))return {name:subject,reason:'Subject named immediately below the heading.'};
  if(generic.test(heading)||/^(?:the|a|an|on|in|at|for)\s/i.test(heading))return {name:'',reason:'Heading found, but no clear subject. Keep separate or assign it.'};
  const name=heading===heading.toUpperCase()?heading.toLowerCase().replace(/(^|\s)\p{L}/gu,letter=>letter.toUpperCase()):heading;
  return {name,reason:'Suggested from an explicit heading. Review the name and keys.'};
}
/** Candidate boundaries only. Every returned slice remains verbatim. */
function passages(text:string){
  const structured=recoveredSections(text,[]);
  if(structured.some(section=>section.heading))return structured.map(section=>({content:section.content,name:section.heading||'',reason:section.heading?'Explicit Name field.':'No clear subject; kept separate.'}));
  const lines=text.match(/[^\n]*\n|[^\n]+$/g)||[];
  const starts:{offset:number;heading:string;body:number}[]=[];
  let offset=0,fence='',comment=false,depth=0;
  for(let i=0;i<lines.length;i++){
    const line=lines[i],trim=line.trim();
    const marker=trim.match(/^(`{3,}|~{3,})(.*)$/);
    if(fence){if(marker&&marker[1][0]===fence[0]&&marker[1].length>=fence.length&&!marker[2].trim())fence='';}
    else if(comment){if(line.includes('-->'))comment=false;}
    else if(line.includes('<!--')){comment=!line.slice(line.indexOf('<!--')+4).includes('-->');}
    else if(marker)fence=marker[1];
    else{
      const decorated=trim.match(/^(?:#{1,3}\s+(.+?)\s*#*|\*\*([^*]+)\*\*)$/);
      const uppercase=/^[\p{Lu}\p{N}][\p{Lu}\p{N} '\-’]{1,63}$/u.test(trim)&&trim.split(/\s+/).length<=6;
      const heading=decorated?.[1]||decorated?.[2]||(uppercase?trim:'');
      if(!depth&&heading&&heading.length<=160&&(i===0||!lines[i-1].trim())){
        let next=i+1;while(next<lines.length&&!lines[next].trim())next++;
        if(next<lines.length)starts.push({offset,heading,body:offset+line.length});
      }
      for(const tag of line.matchAll(/<\s*(\/?)\s*([a-z][\w-]*)\b[^>]*>/gi)){
        if(tag[1])depth=Math.max(0,depth-1);
        else if(!/\/\s*>$/.test(tag[0])&&!/^(?:br|hr|img|input|meta|link)$/i.test(tag[2]))depth++;
      }
    }
    offset+=line.length;
  }
  if(!starts.length)return [{content:text,name:'',reason:'No clear subject; kept separate.'}];
  const result:{content:string;name:string;reason:string}[]=[];
  if(text.slice(0,starts[0].offset).trim())result.push({content:text.slice(0,starts[0].offset),name:'',reason:'Unassigned opening text.'});
  else starts[0].offset=0;
  starts.forEach((start,index)=>{const end=starts[index+1]?.offset??text.length;result.push({content:text.slice(start.offset,end),...headingName(start.heading,text.slice(start.body,end))});});
  return result;
}

export function cleanupModel(capture:Pick<Capture,'books'>,version:CleanupPlan['version']=9):{atoms:CleanupAtom[];plan:CleanupPlan}{
  const atoms:CleanupAtom[]=[],groups:CleanupGroup[]=[];
  let chars=0;
  capture.books.forEach((book,bookIndex)=>{
    if(book.kind!=='raw')return;
    entries(book).forEach((row,entry)=>{
      chars+=row.content.length;if(chars>8_000_000)throw Error('This recovery is too large for cleanup. Its original entries are still available.');
      // Earlier versions remain frozen: saved receipts refer to exact slices.
      const pieces=version===1?passages(row.content):lorePassages(row.content,version>=6?5:version===5?4:version);
      pieces.forEach((piece,part)=>{
        if(atoms.length>=limit)throw Error('This recovery has too many sections for cleanup. Its original entries are still available.');
        const assigned=pieces.length===1&&row.extensions?.recovered_lore?.method==='identity-heading';
        const suggestion=version>=4?loreLabels(piece.content,piece.name):null;
        const name=assigned?book.name:suggestion?.name||piece.name;
        const keys=distinct([...(assigned&&Array.isArray(row.key)?row.key.filter((key:unknown):key is string=>typeof key==='string'):suggestion?suggestion.keys:name?[name]:[]),...(!suggestion&&name?aliases(piece.content):[])]).slice(0,24);
        const id=`r${bookIndex}-${entry}-${part}`;
        atoms.push({id,bookId:book.id,entry,part,content:piece.content,name,keys,reason:assigned?'Identity matched during extraction.':piece.reason});
        groups.push({id:`cleanup-${atoms.length-1}`,name:name||(version>=3&&pieces.length>1?`Recovered section ${atoms.length}`:'Unsorted lore'),keys,parts:[id]});
      });
    });
  });
  if(version>=4){
    for(let i=0;i<groups.length;i++){
      const atom=atoms.find(atom=>atom.id===groups[i].parts[0])!,topic=parentLoreTopic(atom.content);
      if(!topic)continue;
      groups[i].name=topic===topic.toUpperCase()?topic.toLowerCase().replace(/^\p{L}/u,c=>c.toUpperCase()):topic;
      groups[i].keys=[groups[i].name,...groups[i].keys.filter(key=>key.toLowerCase()!==groups[i].name.toLowerCase())];
      while(i+1<groups.length){
        const next=atoms.find(atom=>atom.id===groups[i+1].parts[0])!;
        if(next.bookId!==atom.bookId||next.entry!==atom.entry||!continuesParentTopic(next.content,topic))break;
        groups[i].parts.push(...groups[i+1].parts);groups[i].keys=distinct([...groups[i].keys,...groups[i+1].keys]).slice(0,24);groups.splice(i+1,1);
      }
    }
  }
  if(version>=5)for(const group of groups){
    const sources=atoms.filter(atom=>group.parts.includes(atom.id)),content=sources.map(atom=>atom.content).join('');
    const suggestion=selectLoreKeys(group.name,content,version>=7?7:version>=6?6:5);
    const original=sources.length===1?entries(capture.books.find(book=>book.id===sources[0].bookId)!)[sources[0].entry]:null;
    if(original?.extensions?.recovered_lore?.method==='identity-heading'&&group.keys.length)suggestion.keys=[...group.keys];
    group.name=suggestion.name;group.keys=suggestion.keys;group.reviewed=false;group.activation='auto';
  }
  return {atoms,plan:{version,groups}};
}

function cleanupContent(sources:CleanupAtom[]){
  return sources.map((atom,index)=>{
    const previous=sources[index-1];
    return (previous&&(previous.bookId!==atom.bookId||previous.entry!==atom.entry||previous.part+1!==atom.part)?'\n\n':'')+atom.content;
  }).join('');
}

/** Entry classification is advisory. It never replaces activation keys, changes
 * source boundaries, or disables an otherwise usable entry. Raw extraction rows
 * are intentionally disabled; analyze enabled draft rows, not the source flags. */
export function cleanupAnnotations(atoms:CleanupAtom[],plan:CleanupPlan):Map<string,TaggedEntry>{
  if(plan.version<8)return new Map();
  const rows=plan.groups.map(group=>({
    uid:group.id,
    comment:/^(?:unsorted lore|recovered section\b.*|new entry|character details)$/i.test(group.name.trim())?'':group.name,
    content:cleanupContent(atoms.filter(atom=>group.parts.includes(atom.id))),
    key:[...group.keys],
  }));
  // Saved version-8 receipts include their exact annotation in the source record.
  // Keep the original classifier so retries/reconciliation remain deterministic.
  return new Map((plan.version>=9?tagBook:tagBookV1)({bookId:'recovered-lore',entries:rows}).entries.map(entry=>[entry.id,entry]));
}

/** Confidence concerns the proposed entry, not whether extraction was complete.
 * Use the same rules for the review UI and the actual saved activation state. */
export function cleanupReview(group:CleanupGroup,atoms:CleanupAtom[],plan:CleanupPlan){
  const sources=atoms.filter(atom=>group.parts.includes(atom.id)),content=sources.map(atom=>atom.content).join('');
  const reasons=keyReviewReasons(group.name,group.keys,content,plan.version>=7?7:plan.version>=6?6:5);
  if(group.parts.length>1)reasons.push(`Grouping uncertainty: ${group.parts.length} source sections were combined. Check whether they belong in one entry or should be separated.`);
  else if(sources.some(atom=>/No reliable|No clear|Opening text|Unassigned opening/i.test(atom.reason)))reasons.push('Boundary uncertainty: the source has no clear entry heading. Check the source text to confirm where this entry should start and end.');
  if(content.trim().startsWith('[')&&(content.match(/\[/g)||[]).length!==(content.match(/\]/g)||[]).length)reasons.push('Boundary uncertainty: the source has mismatched brackets, which may only be a formatting issue. Check the first and last sentences to confirm this entry starts and ends in the right place.');
  if(characterLore(content,plan.version>=6))for(const key of group.keys.filter(key=>!key.includes(' '))){
    const collisions=plan.groups.filter(other=>other.id!==group.id&&other.name.toLowerCase()!==group.name.toLowerCase()&&other.keys.some(otherKey=>otherKey.toLowerCase()===key.toLowerCase())&&characterLore(atoms.filter(atom=>other.parts.includes(atom.id)).map(atom=>atom.content).join(''),plan.version>=6));
    if(collisions.length)reasons.push(`Tag uncertainty: “${key}” is also an activation key for another character entry. Check whether both entries should activate when this name appears.`);
  }
  if(plan.version<5)reasons.push('Earlier saved review: this plan retains the older disabled setting. This notice does not indicate a problem with the entry text.');
  const needsReview=group.reviewed!==true&&reasons.length>0;
  const enabled=plan.version>=5&&(group.activation==='enabled'||group.activation!=='disabled'&&!needsReview);
  return {reasons:[...new Set(reasons)],needsReview,enabled};
}

/** Validate the entire partition before any host writes. The client submits
 * references, names, keys and explicit review choices, never replacement lore text. */
export function validateCleanup(capture:Pick<Capture,'books'>,value:unknown):CleanupPlan{
  const plan=value as CleanupPlan;
  if(!plan||![1,2,3,4,5,6,7,8,9].includes(plan.version))throw Error('Invalid lore cleanup plan. Reopen the review.');
  const {atoms}=cleanupModel(capture,plan.version),known=new Set(atoms.map(atom=>atom.id)),used=new Set<string>();
  if(!Array.isArray(plan.groups)||!atoms.length||!plan.groups.length||plan.groups.length>limit)throw Error('Invalid lore cleanup plan. Reopen the review.');
  const ids=new Set(capture.books.filter(book=>book.kind!=='raw').map(book=>book.id));
  const groups=plan.groups.map(group=>{
    if(!group||typeof group.id!=='string'||!/^cleanup-[a-zA-Z0-9_-]{1,80}$/.test(group.id)||ids.has(group.id))throw Error('Invalid cleanup group identifier.');ids.add(group.id);
    if(typeof group.name!=='string'||!group.name.trim()||group.name.length>160)throw Error('Give each cleanup entry a name of at most 160 characters.');
    if(!Array.isArray(group.keys)||group.keys.length>24||group.keys.some(key=>typeof key!=='string'||!key.trim()||key.length>160))throw Error('Use at most 24 nonempty activation keys, each at most 160 characters.');
    if(!Array.isArray(group.parts)||!group.parts.length||group.parts.length>limit)throw Error('A cleanup group has no source passages.');
    const parts=group.parts.map(id=>{if(typeof id!=='string'||!known.has(id)||used.has(id))throw Error('Cleanup passages are missing, duplicated or changed. Reopen the review.');used.add(id);return id;});
    if(plan.version>=5){
      if(group.reviewed!==undefined&&typeof group.reviewed!=='boolean')throw Error('Invalid entry review status.');
      if(group.activation!==undefined&&!['auto','enabled','disabled'].includes(group.activation))throw Error('Choose a valid entry activation setting.');
    }
    return {id:group.id,name:group.name.trim(),keys:distinct(group.keys.map(key=>key.trim())),parts,...(plan.version>=5?{reviewed:group.reviewed===true,activation:group.activation||'auto' as const}:{})};
  });
  if(used.size!==known.size)throw Error('Cleanup must preserve every source passage. Uncheck a book to omit it from this save.');
  return {version:plan.version,groups};
}

export function applyCleanup(capture:Capture,value:unknown):Capture{
  const plan=validateCleanup(capture,value),{atoms}=cleanupModel(capture,plan.version);
  const annotations=cleanupAnnotations(atoms,plan);
  const books:Book[]=plan.groups.map(group=>{
    const sources=atoms.filter(atom=>group.parts.includes(atom.id));
    // Adjacent slices already carry their separators; source text stays verbatim.
    const content=cleanupContent(sources);
    const review=cleanupReview(group,atoms,plan);
    const row={content,comment:group.name,key:[...group.keys],disable:plan.version<5||!review.enabled,useRegex:false,
      ...(plan.version>=5?{matchWholeWords:true,caseSensitive:false}:{}),
      extensions:{
        recovered_lore:{suggestedKeys:[...group.keys],keySource:'review-cleanup',originalActivationKnown:false,sourceBoundariesKnown:false},
        lore_cleanup:{version:plan.version,sources:sources.map(({id,bookId,entry,part})=>({id,bookId,entry,part})),...(plan.version>=5?{reviewed:group.reviewed===true,activation:group.activation||'auto',needsReview:review.needsReview}:{})},
        ...(annotations.has(group.id)?{lore_tagger:{version:plan.version>=9?2:1,bookId:capture.id,...annotations.get(group.id)!}}:{}),
      }};
    return {id:group.id,name:group.name,kind:plan.version>=5?'reconstructed':'raw',worldInfo:{entries:{0:row}}};
  });
  return {...capture,books:[...capture.books.filter(book=>book.kind!=='raw'),...books]};
}
