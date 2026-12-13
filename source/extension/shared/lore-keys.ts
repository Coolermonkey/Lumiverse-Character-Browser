import {recoveredContentKind} from './lore-content-kind';
import {loreLabels} from './lore-labels';
import {loreIdentity,wrapperIdentity} from './lore-identity';

const normalized=(value:string)=>value.normalize('NFKC').trim().toLocaleLowerCase('en-US');
const unique=(values:string[])=>{const seen=new Set<string>();return values.map(value=>value.trim()).filter(value=>{const key=normalized(value);if(!value||seen.has(key))return false;seen.add(key);return true;});};
const ambiguous=/^(?:ash|blue|mark|steel|ghost|king|grit|pyre|tyrant|heir|archer|skipper|alpha|beta|gamma|omega|human|humans|world|setting|history|notes?|appearance|personality|transformation|gestation|shared bond|religions?|beliefs?|research center)$/i;
const weak=/^(?:known\b|recovered section\b|unsorted\b)|\b(?:in the world|applied only|physical particularity|information|informations)\b/i;
export function characterLore(content:string,modern=false){return modern&&!!loreIdentity(content)||/^\s*\[?\s*(?:description\s+characters?\b|(?:inmates?\s+)?characters?\b|details regarding the character\b|(?:full\s+)?name\s*[:(=])/i.test(content);}

/** Plain keys use whole-word, case-insensitive matching. A title is not an
 * automatic trigger. Do not inherit every key from merged child sections. */
export function selectLoreKeys(originalName:string,content:string,version:5|6|7=7){
 let name=originalName,keys:string[]=[];
 const text=content.replace(/\\n/g,'\n').replace(/\\"/g,'"'),heading=text.trim().replace(/^\[/,'').split('\n')[0];
 const labels=loreLabels(text,originalName,version>=7),profile=characterLore(text);
 if(version>=7&&recoveredContentKind(text)==='instructions')return {name,keys:[]};
 const identity=version>=6?loreIdentity(text):undefined,wrapper=version>=6?wrapperIdentity(text):undefined;
 if(identity){name=identity.name;keys=identity.keys;}
 else if(wrapper){name=wrapper.name;keys=wrapper.keys;}
 else if(profile){
  if(version>=7&&labels.name)name=labels.name;
  const candidates=unique(labels.keys).map(key=>key.replace(/^the\s+/i,'')).filter(key=>!/[(),&]/.test(key)&&!weak.test(key));
  // Full names are retained when the short form is ambiguous. Otherwise the
  // short form already matches the same full name with whole-word matching.
  keys=candidates.filter(key=>!ambiguous.test(key)).filter(key=>!candidates.some(other=>other!==key&&!ambiguous.test(other)&&!other.includes(' ')&&normalized(key).startsWith(normalized(other)+' ')));
 }else if(/^Known\s+human\s+syndicate/i.test(heading)){
  name='Human Factions';keys=[...text.matchAll(/^((?:The\s+)?[\p{Lu}][\p{L}'’ -]{1,70}):/gmu)].map(match=>match[1].replace(/^The\s+/,''));
 }else if(/^Known\s+(?:lycans?\s+pack|mage\s+sub-clan)/i.test(heading)){
  name=/mage/i.test(heading)?'Mage Factions':'Lycan Packs';
  keys=[...text.matchAll(/^((?:The\s+)?[\p{Lu}][\p{L}'’ /-]{1,70}):/gmu)].flatMap(match=>match[1].replace(/^The\s+/,'').split(/\s*\/\s*/));
 }else if(/^\d+\s+.+members/i.test(heading)){
  const faction=heading.replace(/^\d+\s+/,'').replace(/(?:'s)?\s+members.*$/i,'').trim();name=faction+' Members';keys=[faction];
 }else if(/^omegas?$/i.test(name)){
  name='Omegas';keys=['omega','omegas'];
 }else if(/^marking$/i.test(name)){
  keys=['marking'];for(const term of ['fated mates',"Beast's Link"])if(normalized(text).includes(normalized(term)))keys.push(term);
 }else if(/family tree/i.test(name)){
  keys=[name.split(/\s+[—–-]\s+/)[0]].filter(key=>!/(?:secret|family|tree)/i.test(key));
 }else{
  const acronym=name.match(/^(?:[A-Z]\.){2,}[A-Z]?/)?.[0];
  if(acronym)keys=[acronym,acronym.replace(/\./g,'')];
  else{
   const topic=name.replace(/^The\s+/,'').replace(/\s+(?:informations?|details|structure|layout|main mission)$/i,'').trim();
   if(topic!==name)name=topic;
   if(/\bProject\s+[\p{Lu}][\p{L}'’-]+/u.test(topic))keys=[topic.match(/\bProject\s+[\p{Lu}][\p{L}'’-]+/u)![0]];
   else if(/\s+Penitentiary$/i.test(topic))keys=[topic.replace(/\s+Penitentiary$/i,'')];
   else if(!weak.test(topic)&&!/[,&;()]/.test(topic)&&topic.split(/\s+/).length<=4&&!/\b(?:world|religions|beliefs|physical particularity)\b/i.test(topic))keys=[topic];
   if(!keys.length){
    const definition=text.slice(0,650).match(/(?:known as|called|referred to as)\s*["“]([^"”]{2,60})["”]/i);
    if(definition)keys.push(definition[1]);
   }
  }
 }
 keys=unique(keys.map(key=>key.replace(/^[\s,;:]+|[\s,;:.!?]+$/g,''))).filter(key=>key.length<=80&&!weak.test(key)&&(!ambiguous.test(key)||/^omegas?$/i.test(key)&&/^omegas?$/i.test(name))).slice(0,6);
 return {name,keys};
}

export function keyReviewReasons(name:string,keys:string[],content:string,version:5|6|7=7){
 const reasons:string[]=[];
 if(version>=7&&recoveredContentKind(content)==='instructions')reasons.push('Content type: this appears to be model instructions or an RP guide, rather than world lore. It is kept for review and disabled by default. Deselect it to leave it out of the lorebook.');
 const identity=version>=6?loreIdentity(content):undefined;
 if(version>=7&&/^description characters?$/i.test(name))reasons.push('Name uncertainty: this is a profile heading, not an identified character. Check the opening text for their name.');
 if(!name.trim()||/^(?:unsorted lore|recovered section\b|new entry$|character details$)/i.test(name))reasons.push('Name uncertainty: the subject could not be identified clearly. Give this entry a descriptive name.');
 if(!keys.length)reasons.push('Missing activation keys: no clear trigger was found. Add a relevant name, nickname or topic that should activate this entry.');
 for(const key of keys){
  if(ambiguous.test(key)&&!(/^omegas?$/i.test(name)&&/^omegas?$/i.test(key)))reasons.push(`Tag uncertainty: “${key}” could activate this entry during unrelated conversation. Keep it as an activation key only if that match is intended.`);
  else if(weak.test(key)||key.length>80||key.split(/\s+/).length>5)reasons.push(`Tag uncertainty: “${key}” looks like a heading. Consider a shorter name or topic likely to appear in conversation.`);
 }
 if(keys.length>6)reasons.push('Tag uncertainty: this entry has many activation keys. Check that each one should trigger the entire entry.');
 if(characterLore(content,version>=6)){
  const omitted=unique((identity?.keys||loreLabels(content,name,version>=7).keys).filter(key=>ambiguous.test(key)&&!keys.some(selected=>normalized(selected)===normalized(key))));
  if(omitted.length)reasons.push(`Tag uncertainty: omitted activation keys: ${omitted.join(', ')}. These names or nicknames could also match ordinary conversation. They remain in the entry text; add them as keys if those matches are intended.`);
 }
 if(/\b(?:religions|beliefs|world overview)\b/i.test(name))reasons.push('Tag uncertainty: this entry covers a broad topic. Check whether its activation keys cover the subjects that should trigger it.');
 if(characterLore(content,version>=6)&&!identity?.singleTitled&&/[,]|\s+&\s+/.test(name))reasons.push('Grouping uncertainty: this entry contains multiple character profiles. Check whether mentioning one should activate all of them together.');
 return unique(reasons);
}
