export type LorePassage={content:string;name:string;reason:string};
type Line={text:string;start:number;visible:string;allowed:boolean;wrapper?:{name:string;closing:boolean}};
type Boundary={start:number;name:string;reason:string;level:number;kind:'identity'|'heading'|'profile'|'bracket'|'wrapper'};
const htmlTags=new Set('html head body title base link meta style script noscript template slot div span p a br hr img picture source video audio track canvas svg math iframe object embed param section article aside header footer main nav address h1 h2 h3 h4 h5 h6 hgroup blockquote pre code kbd samp var b strong i em u s small sub sup mark q cite time data abbr dfn ruby rt rp bdi bdo wbr ul ol li dl dt dd menu table caption colgroup col thead tbody tfoot tr td th form label input button select option optgroup textarea fieldset legend datalist output progress meter details summary dialog figure figcaption ins del search'.split(' '));
export const isLoreWrapperTag=(name:string)=>!htmlTags.has(name.toLowerCase())&&!/^(?:examples?|instructions?|system|developer|assistant|user|context|appearance|personality|behaviou?r|background|history|relationships?|abilities|skills|powers|speech|dialogue|goals?|notes?|traits|description)$/i.test(name);
const attributes=/^(?:age|sex|gender|species|race|appearance|personality|occupation|role|height|hair|eyes|body|background|behavior|behaviour)\s*[:=(]/i;
const subsection=/^(?:appearance|personality|behavior|behaviour|background|history|relationships?|abilities|skills|powers|speech|dialogue|goals?|likes|dislikes|outfit|clothing|notes?|traits|description|physical description)(?:\s*[:：])?$/i;
const generic=/^(?:on the road|overview|rules?|setting|world|scenario|description|example(?: dialogue)?|other|misc(?:ellaneous)?)$/i;
const proper=String.raw`[\p{Lu}][\p{L}'’\-]+(?:[ \t]+[\p{Lu}][\p{L}'’\-]+){0,3}`;
const normalized=(value:string)=>value.trim().toLocaleLowerCase('en-US');
const unmark=(text:string)=>text.trim().replace(/^(?:[-*+]\s+)/,'').replace(/\*\*|__/g,'').trim();

/** A mask with original offsets excludes code, comments and nested markup from
 * classification. The source itself is never normalized or reconstructed. */
function sourceLines(text:string):Line[]{
 const result:Line[]=[];let start=0,fence='',comment=false;const tags:string[]=[];
 for(const line of text.match(/[^\n]*\n|[^\n]+$/g)||[]){
  let visible='',cursor=0;
  if(fence)visible=line;
  else while(cursor<line.length){
   if(comment){const end=line.indexOf('-->',cursor);if(end<0){visible+=' '.repeat(line.length-cursor);break;}visible+=' '.repeat(end+3-cursor);cursor=end+3;comment=false;}
   else{const next=line.indexOf('<!--',cursor);if(next<0){visible+=line.slice(cursor);break;}visible+=line.slice(cursor,next);cursor=next;comment=true;}
  }
  const marker=visible.trim().match(/^(`{3,}|~{3,})(.*)$/),inside=!!fence;
  if(marker){if(!fence)fence=marker[1];else if(marker[1][0]===fence[0]&&marker[1].length>=fence.length&&!marker[2].trim())fence='';}
  const allowed=!inside&&!marker&&!tags.length;
  // A line containing markup is not a prose-profile boundary. Explicit HTML
  // layouts remain intact; closing a different tag cannot expose their text.
  const hasTags=/<\/?[a-z][^>]*>/i.test(visible);
  const wrapper=!inside&&!marker?visible.trim().match(/^<(\/?)([a-z][\w-]{0,79})>$/i):null;
  const topWrapper=wrapper&&isLoreWrapperTag(wrapper[2])&&(!wrapper[1]&&!tags.length||!!wrapper[1]&&tags.length===1&&tags[0]===wrapper[2].toLowerCase());
  result.push({text:line,start,visible:allowed&&!hasTags?visible:line.replace(/[^\r\n]/g,' '),allowed:allowed&&!hasTags,
    ...(topWrapper?{wrapper:{name:wrapper![2],closing:!!wrapper![1]}}:{})});
  if(!inside&&!marker)for(const tag of visible.matchAll(/<\s*(\/?)\s*([a-z][\w-]*)\b[^>]*>/gi)){
   const name=tag[2].toLowerCase();if(tag[1]){if(tags.at(-1)===name)tags.pop();}
   else if(!/\/\s*>$/.test(tag[0])&&!/^(?:br|hr|img|input|meta|link)$/.test(name))tags.push(name);
  }
  start+=line.length;
 }
 return result;
}
function identityField(text:string):{name:string;rest:string}|undefined{
 const value=unmark(text).replace(/^\[\s*/,'');
 const match=value.match(/^(?:full\s+name|character(?:\s+name)?|name|npc)\s*(?:\(([^()\r\n]{1,160})\)|[:=]\s*([^;|\r\n]{1,160}?)(?=\s*\]|$|[;|]))(.*)$/i);
 if(!match)return;
 const name=(match[1]||match[2]).trim().replace(/^["“']|["”']$/g,'').trim();
 if(!name||/[.!?]$/.test(name))return;
 return {name,rest:match[3].replace(/^[\s;|\]]+/,'')};
}

function bracketName(header:string){
 const character=header.match(/^(?:description\s+characters?\s+|(?:inmates?\s+)?characters?\s*:\s*)(.+)$/i)
  ||header.match(/^character\s+(.+?)\s+description\s*:/i)
  ||header.match(/^details regarding the character\s+(.+)$/i);
 if(character)return character[1].split(/\s*[:=,(]|\.\s/)[0].trim().slice(0,160);
 // A short label is useful; a whole opening sentence is not an activation key.
 const label=header.split(/[:：\r\n]/)[0].trim().replace(/\]\s*$/,'').trim();
 return label.length<=100&&!/[.!?;]/.test(label)?label:'';
}

/** Recovered prompt sections often use [Title\nbody], rather than [Title].
 * Treat repeated line-start records as candidates without trusting global
 * bracket balance: an unmatched bracket must not swallow every later record.
 * Code, comments, markup, links and checkboxes are excluded by the source mask.
 */
function bracketSections(lines:Line[],length:number){
 const starts:{start:number;body:number;name:string}[]=[];
 for(const line of lines){
  if(!line.allowed)continue;
  const value=line.visible.trim(),match=value.match(/^\[([\p{L}\p{N}][^\r\n]*)/u);
  if(!match||/^\[[ xX]\](?:\s|$)/.test(value)||/^\[[^\]\r\n]+\]\s*[:(\[]/.test(value))continue;
  const close=value.indexOf(']');
  if(close>=0){
   if(value.slice(close+1).trim()||identityField(value))continue;
   // Leave ordinary [Heading] syntax to the existing heading parser.
   if(close<=160&&!/[:：]\s*\S|[.!?]\s/.test(value.slice(1,close)))continue;
  }
  starts.push({start:line.start,body:line.start+line.text.length,name:bracketName(match[1])});
  if(starts.length>256)throw Error('This recovery has too many sections for cleanup. Its original entries are still available.');
 }
 const visible=lines.map(line=>line.visible).join('');
 // Multiple closing delimiters provide evidence that these are records, not
 // two incidental unmatched '[' characters in ordinary prose.
 if(starts.filter((entry,i)=>visible.slice(entry.start,starts[i+1]?.start??length).includes(']')).length<2)return [];
 const result:{start:number;end:number;name:string}[]=[];
 let prefix:number|undefined;
 starts.forEach((entry,i)=>{
  const end=starts[i+1]?.start??length,chunk=visible.slice(entry.start,end);
  if(starts[i+1]&&entry.name&&!visible.slice(entry.body,end).trim()&&!chunk.includes(']')){
   prefix??=entry.start;return; // [Category:\n[First record ...] belongs together.
  }
  const close=chunk.lastIndexOf(']');
  result.push({start:prefix??entry.start,end:close<0?end:entry.start+close+1,name:entry.name});prefix=undefined;
 });
 return result;
}

/** Repeated record starts end the preceding record. Subheadings and ordinary
 * mentions are not ends. Uncertain opening/trailing prose stays verbatim. */
export function lorePassages(text:string,version:2|3|4|5=4):LorePassage[]{
 const lines=sourceLines(text),boundaries:Boundary[]=[];
 const add=(boundary:Boundary)=>{
  if(boundaries.some(b=>b.start===boundary.start))return;
  if(boundaries.length>=256)throw Error('This recovery has too many sections for cleanup. Its original entries are still available.');
  boundaries.push(boundary);
 };
 const bracketed=version>=3?bracketSections(lines,text.length):[];
 const inBracket=(offset:number)=>bracketed.some(section=>offset>=section.start&&offset<section.end);
 if(version>=5){
  // Only complete outer custom wrappers establish records. Their contents
  // remain masked, so nested headings, brackets and profiles stay together.
  let opening:Line|undefined;
  const wrappers:{start:number;end:number;name:string}[]=[];
  for(const line of lines){
   if(!line.wrapper)continue;
   if(!line.wrapper.closing)opening=line;
   else if(opening?.wrapper?.name.toLowerCase()===line.wrapper.name.toLowerCase()){
    wrappers.push({start:opening.start,end:line.start+line.text.length,name:opening.wrapper.name.replace(/[_-]+/g,' ')});opening=undefined;
   }
  }
  // Mixed prose and tagged subfields are not a tagged-record layout. Requiring
  // complete coverage avoids pulling a profile's tagged attributes out of it.
  const complete=wrappers.length>0&&wrappers.every((wrapper,index)=>!text.slice(wrappers[index-1]?.end??0,wrapper.start).trim())&&!text.slice(wrappers.at(-1)!.end).trim();
  if(complete)for(const wrapper of wrappers)add({start:wrapper.start,name:wrapper.name,reason:'Matched outer lore wrapper; nested sections kept together.',level:0,kind:'wrapper'});
 }
 for(let i=0;i<lines.length;i++){
  const line=lines[i],section=bracketed.find(section=>section.start===line.start);
  if(section)add({start:section.start,name:section.name,reason:'Bracketed source section; entry boundaries inferred for review.',level:0,kind:'bracket'});
  // An explicit new character introduction is stronger evidence than malformed
  // enclosing brackets. Ordinary Appearance/Personality fields stay with it.
  if(version>=4&&line.allowed){
   const description=line.visible.match(/^\s*(?:Details regarding the character|Description Character)\s+([^:\r\n]{2,160}):/i);
   if(description&&/\b(?:Age|Gender|Gene|Registered Alpha)\s*:/i.test(line.visible.slice(0,700)))
    add({start:line.start,name:description[1].split(',')[0].trim(),reason:'Explicit new character description with identifying attributes.',level:0,kind:'identity'});
  }
  if(!line.allowed||inBracket(line.start))continue;
  const fieldText=(value:string)=>version>=5?value.replace(/^(?:[ \t]*>[ \t]*)+/,''):value;
  const trim=unmark(line.visible);let next=i+1;while(next<lines.length&&!fieldText(lines[next].visible).trim())next++;
  const field=identityField(fieldText(line.visible));
  if(field&&(attributes.test(field.rest)||(next<lines.length&&lines[next].allowed&&attributes.test(unmark(fieldText(lines[next].visible)))))){
   // A heading followed immediately by its Name field is one entry.
   const previous=boundaries.at(-1);
   if(previous?.kind==='heading'&&normalized(previous.name)===normalized(field.name)&&!text.slice(previous.start, line.start).split('\n').slice(1).join('').trim()){
    previous.kind='identity';previous.reason='Heading confirmed by an explicit name field.';
   }else add({start:line.start,name:field.name,reason:'Explicit name field followed by character attributes.',level:0,kind:'identity'});
   continue;
  }
  const markdown=line.visible.trim().match(/^(#{1,6})\s+(.+?)\s*#*$/);
  const bold=line.visible.trim().match(/^\*\*([^*\r\n]{1,160})\*\*\s*$/);
  const bracket=trim.match(/^\[([^\[\]\r\n]{1,160})\]\s*$/);
  const uppercase=/^[\p{Lu}\p{N}][\p{Lu}\p{N} '\-’]{1,63}$/u.test(trim)&&trim.split(/\s+/).length<=6;
  const heading=markdown?.[2]||bold?.[1]||bracket?.[1]||(uppercase?trim:'');
  if(!heading||heading.length>160||next>=lines.length||(!markdown&&!bold&&!bracket&&i>0&&lines[i-1].visible.trim()))continue;
  const previous=boundaries.at(-1),level=markdown?.[1].length||0;
  if(subsection.test(heading))continue;
  if(previous?.kind==='heading'&&previous.level&&level>previous.level)continue;
  const subject=unmark(lines[next].visible).match(new RegExp(String.raw`^(${proper})(?=,|\s+(?:is|was|keeps|lives|works|has)\b)`,'u'))?.[1];
  const namedSubject=subject&&!/^(?:The|A|An|You|Your|Travelers|People|Someone)(?:\s|$)/.test(subject)?subject:'';
  const name=namedSubject||(generic.test(heading)||/^(?:the|a|an|on|in|at|for)\s/i.test(heading)?'':heading===heading.toUpperCase()?heading.toLowerCase().replace(/(^|\s)\p{L}/gu,letter=>letter.toUpperCase()):heading);
  add({start:line.start,name,reason:'Explicit entry heading.',level,kind:'heading'});
 }
 // Some creators place the whole cast on one line: Name (role). 20, ...
 // Require repeated introductions with an age cue, not just a name mention.
 const mask=lines.map(line=>line.visible).join('');
 const pattern=new RegExp(String.raw`(^|[.!?][\t \r\n]+)(${proper})[ \t]*\([^()\r\n]{1,160}\)[ \t]*[.:][\t \r\n]*(?:[Aa]ge[ \t]*:[ \t]*)?\d{1,3}\b(?=[,.;\s])`,'gu');
 const profiles:Boundary[]=[];
 for(const match of mask.matchAll(pattern)){
  if(inBracket(match.index!+match[1].length))continue;
  if(match[2].length>160)continue;
  if(profiles.length>=256)throw Error('This recovery has too many sections for cleanup. Its original entries are still available.');
  profiles.push({start:match.index!+match[1].length,name:match[2],reason:'Repeated character introduction: name, role and age.',level:0,kind:'profile'});
 }
 if(new Set(profiles.map(profile=>normalized(profile.name))).size>=2)for(const profile of profiles)add(profile);
 boundaries.sort((a,b)=>a.start-b.start);
 if(!boundaries.length)return [{content:text,name:'',reason:'No reliable entry boundary; kept intact for review.'}];
 const result:LorePassage[]=[];
 if(text.slice(0,boundaries[0].start).trim())result.push({content:text.slice(0,boundaries[0].start),name:'',reason:'Opening text without a clear owner.'});
 else boundaries[0].start=0;
 boundaries.forEach((boundary,index)=>result.push({content:text.slice(boundary.start,boundaries[index+1]?.start??text.length),name:boundary.name,reason:boundary.reason}));
 return result;
}
