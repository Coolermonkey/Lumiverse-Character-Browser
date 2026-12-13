import {createHash} from 'node:crypto';

export type RecoveryClue={term:string;quote:string;priority:boolean};
export type ClueCandidate={term:string;priority:boolean};
const key=(s:string)=>s.normalize('NFKC').toLocaleLowerCase('en-US').replace(/\s+/gu,' ').trim();
const pattern=(term:string,flags='iu')=>new RegExp('(?<![\\p{L}\\p{N}])'+term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?![\\p{L}\\p{N}])',flags);
const valid=(s:unknown):s is string=>typeof s==='string'&&s.trim()===s&&s.length>=2&&s.length<=120&&s.split(/\s+/u).length<=8&&!/[\r\n<>\[\]{}@`]|https?:|www\./iu.test(s);
export const clueQueueLimit=400;

/** Candidates are not evidence. Retain a short literal witness from text that
 * was actually available to the initial scan, never a reference book lookup. */
export function groundRecoveryClues(candidates:ClueCandidate[],sources:string[]):RecoveryClue[]{
 const found:RecoveryClue[]=[],seen=new Set<string>();
 for(const candidate of [...candidates.filter(c=>c.priority),...candidates.filter(c=>!c.priority)]){
  if(!valid(candidate.term)||seen.has(key(candidate.term)))continue;
  const re=pattern(candidate.term);let quote:string|undefined;
  for(const source of sources){const match=re.exec(source);if(!match)continue;
   const start=Math.max(0,match.index-50),end=Math.min(source.length,match.index+match[0].length+50);
   quote=source.slice(start,end);break;
  }
  if(quote===undefined)continue;
  found.push({term:candidate.term,quote,priority:candidate.priority===true});seen.add(key(candidate.term));
  if(found.length>=clueQueueLimit)break;
 }
 return found;
}
function witnessed(clue:RecoveryClue){return valid(clue?.term)&&typeof clue.quote==='string'&&clue.quote.length<=240&&pattern(clue.term).test(clue.quote);}
export function untriedRecoveryClues(clues:RecoveryClue[],attemptedText:string):RecoveryClue[]{
 const seen=new Set<string>(),out:RecoveryClue[]=[];
 for(const clue of [...clues.filter(c=>c.priority),...clues.filter(c=>!c.priority)]){
  if(!witnessed(clue)||seen.has(key(clue.term))||pattern(clue.term).test(attemptedText))continue;
  seen.add(key(clue.term));out.push(clue);if(out.length>=clueQueueLimit)break;
 }
 return out;
}
/** Keep every already selected clue. Deferred names take the available slots
 * before other deferred concepts; neither the model nor this queue evicts them. */
export function appendRecoveryClues(baseline:string[],clues:RecoveryClue[],attemptedText:string){
 const words=[...baseline],available=untriedRecoveryClues(clues,attemptedText),selected:RecoveryClue[]=[],remaining:RecoveryClue[]=[];
 let characters=words.join(', ').length;
 for(const clue of available){
  if(words.some(word=>pattern(clue.term).test(word)))continue;
  const cost=clue.term.length+(words.length?2:0);
  if(words.length>=120||characters+cost>6000){remaining.push(clue);continue;}
  words.push(clue.term);characters+=cost;selected.push(clue);
 }
 const digest=(rows:RecoveryClue[])=>createHash('sha256').update(JSON.stringify(rows.map(c=>({term:c.term,priority:c.priority})))).digest('hex');
 return {words,remaining,evidence:{available:available.length,selected:selected.length,remaining:remaining.length,
  selectedNames:selected.filter(c=>c.priority).length,sourceSha256:digest(available),selectedSha256:digest(selected)}};
}
