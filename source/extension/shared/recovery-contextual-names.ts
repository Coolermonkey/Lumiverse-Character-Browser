import {appendRecoveryClues,groundRecoveryClues} from './recovery-clue-queue';

const atom=String.raw`\p{Lu}[\p{Ll}\p{M}][\p{L}\p{M}'’\-]*`;
const name=String.raw`${atom}(?:[ \t]+(?:(?:de|del|van|von|la|le)[ \t]+)?${atom}){0,2}`;
const initialCase=(words:string)=>words.split('|').map(word=>`[${word[0]}${word[0].toUpperCase()}]${word.slice(1)}`).join('|');
const modifiers=initialCase('best|close|good|very good|childhood|former|old|younger|older|eldest|youngest|twin|half|step|adoptive');
const relationships=initialCase('friend|teammate|brother|sister|father|mother|parent|son|daughter|cousin|uncle|aunt|husband|wife|partner|girlfriend|boyfriend|rival|enemy|mentor|roommate');
const relation=String.raw`(?:(?:${modifiers})[ \t]+){0,2}(?:${relationships})`;
const nonNames=new Set(('the a an name names age gender personality appearance background backstory description scenario role occupation relationships relationship connections connection social circle friends friend family relatives teammates athletes students characters factions classes class races race warrior warriors mage mages wizard wizards rogue rogues fighter fighters cleric clerics paladin paladins ranger rangers human humans elf elves dwarf dwarves orc orcs').split(' '));
const validName=(value:string)=>value.length<=80&&!value.split(/\s+/u).some(word=>nonNames.has(word.toLowerCase()));

/** Supplement only explicit local naming structures. These are literal names,
 * never inferred identities, generic class lists, or downloaded reference keys. */
export function contextualRecoveryNames(source:string):string[]{
 const text=source.replace(/<[^>]*>|https?:\/\/[^\s<]+|\{\{[^}]*\}\}/gu,' | ');
 const result:string[]=[],seen=new Set<string>();
 const add=(term:string)=>{const key=term.toLocaleLowerCase('en-US');if(!validName(term)||seen.has(key)||result.length>=400)return;seen.add(key);result.push(term);};
 // A relationship heading is stronger evidence than dictionary membership:
 // "James: Best friend" and "Thane: Teammate" are explicit people references.
 const labelled=new RegExp(String.raw`(?:^|\n)[ \t]*(?:[-*•][ \t]+)?(${name})[ \t]*(?::|[-–—])[ \t]*(?:${relation})\b`,'gmu');
 for(const match of text.matchAll(labelled))add(match[1]);
 // A title/name after a plural human role, with at least two named members.
 const list=String.raw`${name}(?:(?:[ \t]*,[ \t]*(?:and[ \t]+)?|[ \t]+and[ \t]+)${name}){1,15}`;
 const roles=new RegExp(String.raw`\b(?:athletes|teammates|friends|siblings|brothers|sisters|students|members|characters)[ \t]+(?:like|such as|named)[ \t]+(${list})(?=[.,;!?\n]|$)`,'gu');
 const collect=(value:string)=>{for(const term of value.split(/[ \t]*,[ \t]*(?:and[ \t]+)?|[ \t]+and[ \t]+/u))add(term);};
 for(const match of text.matchAll(roles))collect(match[1]);
 // Preserve the first member of a sentence-leading roster, without accepting
 // every sentence-leading capital or arbitrary comma-separated category list.
 const roster=new RegExp(String.raw`(?<![\p{L}\p{N}])(${list})[ \t]+(?:are|were)[ \t]+(?:the[ \t]+)?(?:names|friends|siblings|teammates|members|students|characters)\b`,'gu');
 for(const match of text.matchAll(roster))collect(match[1]);
 // Numeric prefixes belong to the authored faction name ("212 Kings").
 // Limit both the shape and the surrounding organization context.
 const faction=new RegExp(String.raw`(?<![\p{L}\p{N}])([1-9]\d{0,3}[ \t]+(?:${atom}[ \t]+){0,2}(?:Kings|Wolves|Dragons|Knights|Crew|Syndicate|Legion|Order|Clan|Guild|Gang))\b`,'gu');
 for(const match of text.matchAll(faction)){
  const at=match.index!,left=text.slice(Math.max(0,at-100),at),right=text.slice(at+match[0].length,at+match[0].length+100);
  const local=(left.split(/[.!?\n]/u).pop()||'')+' '+right.split(/[.!?\n]/u)[0];
  if(/\b(?:gang|faction|syndicate|crew|clan|guild|alliance|allied|partnership|rivals?|territory|led by)\b/iu.test(local))add(match[1]);
 }
 return result;
}

/** Existing selections always win the budget. New explicit names may use only
 * remaining slots; overflow retains its witness for the existing clue queue. */
export function supplementContextualNames(baseline:string[],sources:string[],attemptedText:string){
 const candidates=sources.flatMap(text=>contextualRecoveryNames(text).map(term=>({term,priority:true})));
 const clues=groundRecoveryClues(candidates,sources);
 return {...appendRecoveryClues(baseline,clues,attemptedText),clues};
}
