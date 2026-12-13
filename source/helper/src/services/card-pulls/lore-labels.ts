const unique=(values:string[])=>{const seen=new Set<string>();return values.map(v=>v.trim()).filter(v=>{const key=v.toLocaleLowerCase('en-US');if(!v||v.length>160||seen.has(key))return false;seen.add(key);return true;});};
const clean=(value:string)=>value.replace(/^[\s\["“']+|[\s\]"”':：.]+$/g,'').trim();
const subject=(value:string)=>value.match(/^([\p{Lu}][\p{L}'’\-]*(?:[ \t]+(?:["“][^"”\r\n]{1,40}["”][ \t]+)?[\p{Lu}][\p{L}'’\-]*){0,4})(?=\s*(?:[,(:.]|$))/u)?.[1]||'';
const generic=/^(?:character details|details|description|overview|notes?|on the road|rules?|setting|world|scenario|example(?: dialogue)?|other|misc(?:ellaneous)?|unsorted lore|recovered section \d+)$/i;

/** Suggestions come from the entry's introduction, never from arbitrary names
 * mentioned later in relationships or backstory. Original trigger keys remain unknown. */
export function loreLabels(content:string,heading:string,modern=false){
 const text=content.trim().replace(/^\[/,'').replace(/\\n/g,'\n').replace(/\\"/g,'"');
 const header=text.split('\n')[0],short=header.slice(0,600),introduction=text.slice(0,800).replace(/\n+/g,' ');
 // The boundary parser masks code and markup. Do not reinterpret their raw
 // opening marker as a subject merely because it could not find a heading.
 if((!heading||generic.test(heading))&&/^(?:`{3,}|~{3,}|<!--|<\/?[a-z][^>]*>)/i.test(header))return {name:'',keys:[]};
 const character=(modern?introduction.match(/^description\s+characters?\s*:\s*(.+)$/i):null)||introduction.match(/^(?:description\s+characters?\s+|(?:inmates?\s+)?characters?\s*:\s*)(.+)$/i)
  ||introduction.match(/^details regarding the character\s+(.+)$/i);
 const reversed=introduction.match(/^character\s+(.+?)\s+description\s*:\s*(.*)$/i);
 let name=heading,keys:string[]=[];
 if(character||reversed||/^Character Details\s*:/i.test(header)){
  const intro=character?.[1]||reversed?.[1]||text.slice(header.length).trim();
  const rawLabel=clean(intro.split(/\s*[:=(]|\.\s/)[0].split(/,\s*(?:Male|Female|Age|Alpha|Beta|Gamma|Lycan|Werewolf)\b/i)[0]);
  const label=/^details regarding/i.test(short)?rawLabel.split(',')[0].trim():rawLabel;
  const after=(reversed?.[2]||intro.slice(intro.indexOf(':')+1).replace(/^(?:\s*(?:Details|Full Name|Name)\s*[:=]?\s*)+/i,'')).trim();
  const expanded=subject(after),base=label.split(/\s/)[0];
  name=label;
  if(expanded&&expanded.length>=label.length&&(expanded.toLocaleLowerCase('en-US').startsWith(base.toLocaleLowerCase('en-US'))||[...expanded.matchAll(/["“]([^"”]+)["”]/g)].some(match=>match[1].toLowerCase()===base.toLowerCase())))name=expanded;
  if(/^Character Details\s*:/i.test(header))name=subject(intro)||heading;
  // Lists are one entry with several explicitly named subjects.
  keys.push(...label.split(/\s+(?:or|and|&)\s+|,\s*/i));
  if(/\s+or\s+/i.test(label))name=label.split(/\s+or\s+/i).at(-1)!;
  const real=intro.match(/\breal\s+name\s*:\s*([^).;\r\n]{1,100})/i)?.[1];
  if(real){const full=clean(real);keys.push(full);if(expanded)keys.push(expanded);if(!name.toLowerCase().includes(full.toLowerCase()))name+=` (${full})`;}
  const aliases=intro.match(/\baliases\s*:\s*([^).;\r\n]{1,140})/i)?.[1];
  if(aliases)keys.push(...aliases.split(/,\s*|\s+&\s+/));
  const parenthetical=after.match(/^[\p{Lu}][\p{L}'’-]+\s+\(([\p{Lu}][\p{L}'’-]+)\)\s+[\p{Lu}][\p{L}'’-]+/u)?.[1];
  if(parenthetical&&!/^(?:Alpha|Beta|Gamma|Omega|Male|Female|Lycan|Werewolf)$/i.test(parenthetical))keys.push(parenthetical);
  for(const match of name.matchAll(/["“]([^"”]+)["”]/g))keys.push(match[1]);
  name=name.replace(/["“][^"”]+["”]\s*/g,'').trim();
  // A first name is an explicit part of this identified subject, not a guess
  // based on mentions elsewhere in the entry.
  for(const value of [name,...keys])if(/^[\p{Lu}][\p{L}'’\-]+\s+[\p{Lu}]/u.test(value))keys.push(value.split(/\s/)[0]);
 }else{
  const label=clean(header.split(/[:：]/)[0]);
  // Do not revive generic headings that the boundary parser left unnamed.
  // Other unheaded introductions and article-prefixed titles remain eligible.
  const plainLabel=label.replace(/^#{1,6}\s+/,'').replace(/\s+#+$/,'').replace(/^\*\*(.*)\*\*$/,'$1').trim();
  if(!generic.test(plainLabel)&&(!name||generic.test(name))&&label.length<=100&&!/[!?;]/.test(label)&&(!/\./.test(label)||/^(?:[A-Z]\.){2,}/.test(label)))name=label;
  const referred=short.match(/^(.{2,70}?),?\s+(?:referred to|known) as\s+["“]([^"”]+)["”]/i);
  const records=short.match(/\brecords on (?:the )?(.{2,70}?)\s+(?:date|go|were|are)\b/i);
  const topic=short.match(/^(.{2,80}?)\s+(?:is|are|was|were|consists? of|can|cannot)\b/i);
  if(referred){name=referred[2];keys.push(referred[1].replace(/^Existing\s+/i,''));}
  else if(records)name=records[1];
  else if(topic&&(!name||name.length>70))name=topic[1];
  const culture=short.match(/^In (.{2,50}? culture),/i);if(culture){name=culture[1];const action=short.match(/to ["“]([^"”]+)["”]/);if(action)keys.push(action[1]);}
  const quoted=header.match(/:\s*["“]([^"”]{2,80})["”]\s*$/);
  if(quoted){keys.push(name);name=quoted[1];}
  name=name.replace(/,\s*applied\s+.+$/i,'');
  const topicKey=name.replace(/^Known\s+|^The\s+|^\d+\s+/gi,'').replace(/\s+in the world$/i,'').replace(/(?:'s)?\s+(?:informations?|details|structure|layout|main mission|members)$/i,'').trim();
  if(topicKey!==name)keys.push(topicKey);
  if(!/[()]/.test(name)&&/\s+(?:and|&)\s+/.test(name))keys.push(...name.replace(/^The\s+/,'').split(/\s+(?:and|&)\s+/));
  if(/^(?:Known\b|\d+\b.*members)/i.test(header)){
   for(const match of text.matchAll(/^([\p{Lu}][\p{L}'’ -]{1,70})\s*[:,]/gmu))keys.push(match[1]);
  }
  if(/family tree/i.test(header)){
   const owner=text.slice(header.length).trim().match(/^([\p{Lu}][\p{L}'’-]+)\s+(?:has|is|was)\b/u)?.[1];
   if(owner){name=`${owner} — Family tree`;keys.push(owner);}
  }
 }
 name=clean(name).slice(0,160);
 if(!name||generic.test(name))return {name:'',keys:[]};
 keys.unshift(name);
 if(/^(?:[A-Z]\.){2,}/.test(name))keys.push(name.match(/^(?:[A-Z]\.)+[A-Z]?/)![0]);
 return {name,keys:unique(keys).slice(0,24)};
}

/** Only a heading-only parent establishes a group. Stop at the first unrelated
 * topic; malformed outer brackets cannot absorb the rest of the lorebook. */
export function parentLoreTopic(content:string){
 if(/^\s*\[In [^\n]{0,80}culture,[^\n]*mates to ["“]mark["”]/i.test(content))return 'Marking';
 return content.match(/^\s*\[([^\]\r\n]{2,70}):\s*\r?\n\s*\[/)?.[1].trim()||'';
}
export function continuesParentTopic(content:string,parent:string){
 const opening=content.trim().replace(/^\[/,'').split(/\n\s*\n/).slice(0,2).join(' ').slice(0,450);
 const words=parent.toLocaleLowerCase('en-US').split(/[^\p{L}\p{N}]+/u).filter(word=>word.length>3);
 const tokens=opening.toLocaleLowerCase('en-US').match(/[\p{L}\p{N}]+/gu)||[];
 if(words.some(word=>tokens.some(token=>token===word||token===word.replace(/s$/,'')||token.replace(/s$/,'')===word||word.endsWith('ing')&&token===word.slice(0,-3))))return true;
 return /^(?:transformation|appearance|personality|physical traits|gestation|postpartum|pre-heat|heat cycle|scent bloom|shared bond)\b/i.test(opening);
}
