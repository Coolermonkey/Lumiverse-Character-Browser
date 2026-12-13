import {test,expect} from 'bun:test';
import {triggerWords} from '../shared/engine';
import {triggerWords as baseline} from './fixtures/keyword-selection-v1';
const literal=(text:string,term:string)=>new RegExp('(?<![\\p{L}\\p{N}])'+term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?![\\p{L}\\p{N}])','u').test(text);

test('compaction keeps full names, frees redundant alias slots, and backfills without losing baseline terms',()=>{
 const suggestions=Array.from({length:150},(_,i)=>({key:'Person '+i+' Vale',aliases:i===0?['Person 0']:[]}));
 const old=baseline(suggestions,[],''),next=triggerWords(suggestions,[],'');
 expect(old).toHaveLength(120);expect(next).toHaveLength(120);expect(old).toContain('Person 0');expect(next).not.toContain('Person 0');expect(next).toContain('Person 0 Vale');
 expect(next.some(word=>!old.includes(word))).toBe(true);
 for(const term of old)expect(next.some(word=>literal(word,term))).toBe(true);
 expect(next.filter(word=>old.includes(word))).toEqual(old.filter(word=>next.includes(word)));
});

test('compaction requires literal case, punctuation and Unicode whole-word boundaries',()=>{
 for(const [short,long,remove] of [['Mira','Mira Vale',true],['Blue','Bluebird',false],['VAEL','Vael Harbor',false],["O'Neil",'O’Neil Harbor',false],['Arkon','Arkonije',false],['海','海港',false],['Zoë','Zoë Vale',true],['A.B','A.B Harbor',true]] as const){
  const result=triggerWords([{key:long},{key:short}],[],'');expect(result.includes(short)).toBe(!remove);expect(result).toContain(long);
 }
});

test('selection preserves baseline literal terms and budgets across mixed ranking and alias pools',()=>{
 for(let seed=0;seed<40;seed++){
  const suggestions=Array.from({length:160},(_,i)=>({key:`House ${i} ${'Vale'.repeat((i+seed)%8+1)}`,aliases:[`House ${i}`,`Alias ${i}`],riskyKeys:i%7===0?[`Alias ${i}`]:[],section:i%19===0?'maybe':'main'}));
  const names=Array.from({length:60},(_,i)=>'Fallback '+i),message=seed%2?'House 3 ValeValeValeVale':'';
  const old=baseline(suggestions,names,message),next=triggerWords(suggestions,names,message);
  expect(next.length).toBeLessThanOrEqual(120);expect(next.join(', ').length).toBeLessThanOrEqual(6000);
  for(const word of old)expect(next.some(term=>literal(term,word))).toBe(true);
  expect(triggerWords(suggestions,names,message)).toEqual(next);expect(next).not.toContain('Alias 0');
 }
 const huge=Array.from({length:130},(_,i)=>({key:'Entity '+i+' '+'x'.repeat(170),aliases:['Entity '+i]}));
 const old=baseline(huge,[],''),next=triggerWords(huge,[],'');expect(next.join(', ').length).toBeLessThanOrEqual(6000);
 for(const term of old)expect(next.some(word=>literal(word,term))).toBe(true);
});

