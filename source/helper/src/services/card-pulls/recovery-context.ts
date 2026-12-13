import data from './vendor/character-data.js';
import {pageTags} from './page-info';
import type {RecoveryMode} from './lore-retrieval';

export type CapturedKeywordContext={definition?:string;scenario?:string;example?:string;greeting?:string;lore?:string};
export const recoveryScanLimit=960000, recoveryChunkSize=24000;

/** Sampling is only needed above the total scan budget. Spread windows across
 * each field instead of silently discarding its later sections. */
function sampleField(text:string,budget:number){
  if(text.length<=budget)return text;
  const count=Math.min(12,Math.max(1,Math.ceil(budget/4000))),width=Math.floor((budget-(count-1)*2)/count);
  if(width<=0)return '';
  const windows:string[]=[];
  for(let i=0;i<count;i++){
    let start=count===1?0:Math.floor((text.length-width)*i/(count-1)),end=start+width;
    // Discard cut word fragments so artificial names cannot form at a gap.
    if(start>0)while(start<end&&!/\s/.test(text[start-1]))start++;
    if(end<text.length)while(end>start&&!/\s/.test(text[end]))end--;
    windows.push(text.slice(start,end));
  }
  return windows.filter(Boolean).join('\n\n');
}

export function recoveryChunks(text:string){
  const chunks:string[]=[];let start=0;
  while(start<text.length){
    let end=Math.min(start+recoveryChunkSize,text.length);
    if(end<text.length){
      const tail=text.slice(Math.max(start,end-2000),end),breakAt=Math.max(tail.lastIndexOf('\n\n'),tail.lastIndexOf('\n'),tail.lastIndexOf(' '));
      if(breakAt>=0)end=end-tail.length+breakAt+1;
    }
    chunks.push(text.slice(start,end));if(end===text.length)break;
    // Overlap protects names and short definitions that cross a chunk edge.
    start=Math.max(start+1,end-512);
    while(start<end&&!/\s/.test(text[start-1]))start++;
  }
  return chunks;
}

// One bounded corpus for recovery ranking, assembled after the available
// fields and public books have finished loading. Never include account settings,
// persona data, whole response envelopes or arbitrary object serialization.
export function recoveryKeywordContext(meta:any,records:any[],books:any[],captured:CapturedKeywordContext={},mode:RecoveryMode='standard'){
  const benchmark=mode==='benchmark';
  const fields=data.buildContextParts({...meta,scripts:!benchmark&&Array.isArray(meta?.scripts)?meta.scripts.filter((ref:any)=>ref?.type==='lorebook'):[]}),parts:string[]=[],seen=new Set<string>();
  const sourceKinds:string[]=[];
  const add=(value:unknown,kind='downloaded-lore')=>{
    if(typeof value!=='string'||!value.trim())return;
    const text=value.trim(),key=text.replace(/\s+/g,' ');
    if(seen.has(key))return;seen.add(key);
    parts.push(text);sourceKinds.push(kind);
  };
  add(captured.definition||meta?.personality,'card-definition');
  add(captured.scenario||meta?.scenario,'scenario');
  add(captured.example||meta?.example_dialogs,'example-dialogue');
  add(fields.description,'creator-description');add(pageTags(meta?.tags,meta?.custom_tags).join(', '),'tags');
  for(const [index,greeting] of data.collectGreetings(meta,captured.greeting||'').entries())add(greeting,'greeting-'+(index+1));
  // In a test the originals are held aside for comparison. This excludes
  // downloaded and cached copies as well as attachment titles/descriptions.
  if(!benchmark){
   add(fields.lorebooks);
   for(const record of records){add(record?.title);add(record?.description);}
   for(const book of books){
    add(book?.name);
    for(const entry of Object.values<any>(book?.worldInfo?.entries||{})){
      add(entry?.comment);
      for(const keys of [entry?.key,entry?.keysecondary])if(Array.isArray(keys))add(keys.filter((key:unknown)=>typeof key==='string').join(', '));
      add(entry?.content);
    }
   }
  }
  add(captured.lore,'observed-lore');
  const sourceCharacters=parts.reduce((sum,part)=>sum+part.length,0);
  const truncated=sourceCharacters+Math.max(0,parts.length-1)*2>recoveryScanLimit;
  let selected=parts;
  if(truncated){
    // Short fields keep their full allocation. Share the remaining budget
    // among longer fields so definitions cannot crowd out later greetings.
    let remaining=Math.max(0,recoveryScanLimit-Math.max(0,parts.length-1)*2);
    const budgets=new Array(parts.length).fill(0),pending=new Set(parts.map((_,index)=>index));
    while(pending.size){
      const share=Math.floor(remaining/pending.size),small=[...pending].filter(index=>parts[index].length<=share);
      if(!small.length){for(const index of pending)budgets[index]=share;break;}
      for(const index of small){budgets[index]=parts[index].length;remaining-=budgets[index];pending.delete(index);}
    }
    selected=parts.map((part,index)=>sampleField(part,budgets[index])).filter(Boolean);
  }
  const text=selected.join('\n\n');
  return {text,chunks:recoveryChunks(text),truncated,sourceCharacters,scannedCharacters:selected.reduce((sum,part)=>sum+part.length,0),
    sourceFields:parts.map((text,index)=>({kind:sourceKinds[index],id:String(index+1),text}))};
}
