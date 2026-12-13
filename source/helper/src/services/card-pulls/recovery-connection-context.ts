/** Select bounded, literal context windows for connection resolution. The model
 * sees source prose, not hidden reference keys or synthetic joined sentences. */
export const connectionContextLimits={characters:24000,window:1800,passages:40} as const;
const cues=/\b(?:relationship|affair|romance|fling|thing with|married|engaged|dating|dated|crush|friend|friends|sibling|siblings|brother|sister|father|mother|parent|son|daughter|cousin|uncle|aunt|husband|wife|partner|girlfriend|boyfriend|mentor|roommate|teammate|rival|rivals|enemy|enemies|ally|allies|alliance|truce|treaty|leader|led by|member|members|belongs to|known as|called|named|alias|refers to|govern|governs|rule|rules|regulates|controls|guards|protects|serves|captain|commander|works for|trade with|based in|located in|home of|guild|clan|council|syndicate|faction|society|company|team|order|church)\b/giu;

export function connectionContext(sources:string[]){
 const pools:{text:string;start:number;end:number;source:number}[][]=[];
 let matchedWindows=0;
 for(const source of sources){
  if(typeof source!=='string'||!source.trim()){pools.push([]);continue;}
  const windows:{text:string;start:number;end:number;source:number}[]=[],sourceIndex=pools.length;
  for(const match of source.matchAll(cues)){
   const at=match.index!,previous=windows.at(-1);if(previous&&at<previous.end-180)continue;
   let start=Math.max(0,at-650),end=Math.min(source.length,start+connectionContextLimits.window);
   if(start)while(start<at&&!/\s/u.test(source[start-1]))start++;
   if(end<source.length)while(end>at&&!/\s/u.test(source[end]))end--;
   if(end>start)windows.push({text:source.slice(start,end),start,end,source:sourceIndex});
   if(windows.length>=100)break;
  }
  matchedWindows+=windows.length;
  // A real source prefix can retain an identity heading outside a later window.
  // It remains a separate passage: no quote may cross this artificial boundary.
  if(windows.length&&windows[0].start>0){let end=Math.min(300,source.length);while(end>0&&!/\s/u.test(source[end]))end--;if(end)windows.splice(1,0,{text:source.slice(0,end),start:0,end,source:sourceIndex});}
  pools.push(windows);
 }
 type Window={text:string;start:number;end:number;source:number;order:number};
 const selected:Window[]=[],omitted:Window[]=[],seen=new Set<string>();let originalCharacters=0,order=0;
 const max=Math.max(0,...pools.map(p=>p.length));
 for(let i=0;i<max;i++)for(const pool of pools){
  const row=pool[i];if(!row||seen.has(row.text))continue;seen.add(row.text);
  const window={...row,order:order++};
  if(selected.length>=connectionContextLimits.passages||originalCharacters+row.text.length>connectionContextLimits.characters){omitted.push(window);continue;}
  selected.push(window);originalCharacters+=row.text.length;
 }
 function compact(rows:Window[]){
  const merged:Window[]=[];
  for(const row of [...rows].sort((a,b)=>a.source-b.source||a.start-b.start)){
   const previous=merged.at(-1);
   if(previous&&previous.source===row.source&&row.start<=previous.end){previous.end=Math.max(previous.end,row.end);previous.order=Math.min(previous.order,row.order);}
   else merged.push({...row});
  }
  // Only contiguous spans of one original source are joined. Every original
  // selected quote remains literal, including quotes crossing an old overlap.
  const passages=[...new Set(merged.sort((a,b)=>a.order-b.order).map(row=>sources[row.source].slice(row.start,row.end)))];
  return {passages,characters:passages.reduce((n,p)=>n+p.length,0),coveredCharacters:merged.reduce((n,row)=>n+row.end-row.start,0)};
 }
 // Preserve the previous selection before spending saved space. Greedily
 // charging only unique characters from the start could displace a later
 // window that fitted the original budget, losing previously available clues.
 let result=compact(selected),additionalWindows=0;
 for(const row of omitted){
  const expanded=compact([...selected,row]);
  if(expanded.passages.length>connectionContextLimits.passages||expanded.characters>connectionContextLimits.characters)continue;
  selected.push(row);result=expanded;additionalWindows++;
 }
 const omittedWindows=omitted.length-additionalWindows;
 return {passages:result.passages,evidence:{policy:'relationship-and-entity-context-v2',matchedWindows,passages:result.passages.length,characters:result.characters,coveredCharacters:result.coveredCharacters,
  originalCharacters,overlapCharactersSaved:selected.reduce((n,row)=>n+row.text.length,0)-result.characters,additionalWindows,omittedWindows,budgetLimited:omittedWindows>0}};
}
