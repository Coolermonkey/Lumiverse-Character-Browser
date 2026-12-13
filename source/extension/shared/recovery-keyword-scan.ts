/** Each section gets a turn before any section contributes its second item. */
export function* interleave<T>(lists:T[][]):Generator<T>{
  const longest=Math.max(0,...lists.map(list=>list.length));
  for(let index=0;index<longest;index++)for(const list of lists)if(index<list.length)yield list[index];
}

const normalized=(value:string)=>value.normalize('NFKC').trim().toLocaleLowerCase('en-US').replace(/\s+/g,' ');
export async function scanRecoveryKeywords(chunks:string[],rank:(text:string,max:number)=>Promise<any[]>,beforeChunk:(index:number,total:number)=>void=()=>{}){
  const lists:any[][]=[];let failedChunks=0;
  for(const [index,chunk]of chunks.entries()){
    beforeChunk(index,chunks.length);
    // Sequential: the existing ranker keeps per-run parsing state.
    try{lists.push(await rank(chunk,80));}catch{failedChunks++;lists.push([]);}
  }
  const merged=new Map<string,any>();
  for(const suggestion of interleave(lists)){
    if(typeof suggestion?.key!=='string'||!suggestion.key.trim()||suggestion.section==='maybe')continue;
    const key=normalized(suggestion.key),old=merged.get(key);
    const aliases=Array.isArray(suggestion.aliases)?suggestion.aliases.filter((value:unknown)=>typeof value==='string'):[];
    const risks=Array.isArray(suggestion.riskyKeys)?suggestion.riskyKeys.filter((value:unknown)=>typeof value==='string'):[];
    if(!old)merged.set(key,{...suggestion,aliases:[...aliases],riskyKeys:[...risks]});
    else{old.aliases=[...new Set([...old.aliases,...aliases])];old.riskyKeys=[...new Set([...old.riskyKeys,...risks])];}
  }
  return {suggestions:[...merged.values()],failedChunks};
}

