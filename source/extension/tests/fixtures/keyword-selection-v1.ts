// Frozen pre-compaction selection for regression comparisons.
import {interleave} from '../../shared/recovery-keyword-scan';
const checkPlain=(value:string)=>value.toLowerCase().replace(/\s+/g,' ').replace(/['‘’ʼ]/g,"'").replace(/["“”]/g,'"').replace(/[-–—]/g,'-').trim();
// Whether normalised text holds a term as a whole word, ignoring case. A term
// that is not made of plain words is looked for as given.
const mentions=(text:string,term:string)=>{
  const value=checkPlain(term);
  if(!value)return false;
  return /^[\p{L}\p{N}][\p{L}\p{N}\s'-]*$/u.test(value)?new RegExp(String.raw`(?<![\p{L}\p{N}])${value}(?![\p{L}\p{N}])`,'u').test(text):text.includes(value);
};
export function triggerWords(suggestions:any[],names:string[],message:string){
  const text=checkPlain(message),words:string[]=[],seen=new Set<string>();let size=0;
  const add=(term:unknown,countLimit=120,sizeLimit=6000)=>{
    const word=String(term??'').trim(),key=checkPlain(word);
    const cost=word.length+(words.length?2:0);
    if(!key||mentions(text,word)||seen.has(key)||words.length>=countLimit||size+cost>sizeLimit)return;
    seen.add(key);words.push(word);size+=cost;
  };
  const primary:string[]=[],aliasLists:string[][]=[],riskyNames=new Set<string>();
  for(const suggestion of suggestions){
    if(suggestion?.section==='maybe')continue;
    const risky=new Set((Array.isArray(suggestion?.riskyKeys)?suggestion.riskyKeys:[]).map((value:any)=>checkPlain(String(value))));
    for(const key of risky)riskyNames.add(key);
    if(typeof suggestion?.key==='string'&&!risky.has(checkPlain(suggestion.key)))primary.push(suggestion.key);
    aliasLists.push((Array.isArray(suggestion?.aliases)?suggestion.aliases:[]).filter((value:any)=>typeof value==='string'&&!risky.has(checkPlain(value))));
  }
  const aliases=[...interleave(aliasLists)];
  const fallback=names.filter(name=>!riskyNames.has(checkPlain(name)));
  const fill=(values:string[],count:number,characters:number)=>{
    const countLimit=Math.min(120,words.length+count),sizeLimit=Math.min(6000,size+characters);
    for(const value of values)add(value,countLimit,sizeLimit);
  };
  fill(primary,80,4000);fill(aliases,20,1000);fill(fallback,20,1000);
  for(const values of [primary,aliases,fallback])fill(values,120,6000);
  return words;
}
