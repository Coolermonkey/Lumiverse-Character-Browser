import {test,expect} from 'bun:test';
import {rankCardKeywords} from '../shared/public-lore/collect';

const keys=async(text:string)=>(await rankCardKeywords(text,80)).flatMap(s=>[s.key,...s.aliases]);

test('unfamiliar roster names survive compact badges when followed by descriptive prose',async()=>{
 const result=await keys('Qelvoria · B-RANK · STABLE\nA mountain realm powered by deep geothermal machinery.\n\nVarneth · C-RANK · FUNCTIONAL\nAn island port governed by a council of navigators.');
 expect(result).toContain('Qelvoria');expect(result).toContain('Varneth');
 for(const term of ['B-RANK','C-RANK','STABLE','FUNCTIONAL','Qelvoria B-RANK'])expect(result).not.toContain(term);
});

test('badges alone do not promote generic classes, traits, or labels without descriptions',async()=>{
 for(const text of [
  'Scout · B-RANK · STABLE\nA guide who protects the party from hazards.',
  'Friendly · CALM\nA companion who welcomes all visiting travelers.',
  'Qelvoria · B-RANK · STABLE',
  'Qelvoria · Ordinary descriptive prose\nA mountain realm sheltered by deep forests.',
 ]){
  const result=await keys(text);for(const term of ['Scout','Friendly','Qelvoria'])expect(result).not.toContain(term);
 }
});

test('dash definitions identify arbitrary unfamiliar subjects without needing repeated mentions',async()=>{
 for(const dash of ['—','–']){
  const text=`World locations:\nQelvoria ${dash} A northern realm sheltered by dense forests and deep lakes.\n\nVarneth ${dash} An island governed by a council of navigators.`;
  const result=await keys(text);expect(result).toContain('Qelvoria');expect(result).toContain('Varneth');
 }
 expect(await keys('Qelvoria: A northern realm sheltered by forests.')).toContain('Qelvoria');
});

test('dash prose, sheet labels, uppercase headings and simple traits do not become named subjects',async()=>{
 for(const text of [
  'The wind rises — A cold gust tears across the empty plain.',
  'Personality — A thoughtful traveler who is patient and kind.',
  'BACKSTORY — A long narrative describing an ordinary childhood.',
  'Route IV — A possible ending where the traveler returns home.',
  'Quest Rewards — Rare weapons, coin, maps and healing potions.',
  'Gentle Giant — A quiet and unusually patient companion.',
  'Competitive — Fierce, proud, stubborn, cold.',
 ]){
  const result=await keys(text);for(const unwanted of ['The wind rises','Personality','BACKSTORY','Competitive','Route IV','Quest Rewards','Gentle Giant'])expect(result).not.toContain(unwanted);
 }
});

test('explicit species enumerations admit lowercase coined members, not arbitrary rare words',async()=>{
 for(const category of ['species','races','peoples']){
  const result=await keys(`World lore:\nSeveral sapient ${category} share the planet: humans, elves, qelvari, zonthren. Their settlements trade peacefully.`);
  expect(result).toContain('qelvari');expect(result).toContain('zonthren');
 }
 for(const text of ['Inventory: rope, qelvari, zonthren.','Personality: quiet, qelvari, zonthren.','She saw a qelvari in the forest.','Species: qelvari.']){
  expect(await keys(text)).not.toContain('qelvari');
 }
});

test('incidental common terms and isolated compound modifiers stay filtered',async()=>{
 const result=await keys('Area denial munitions defend the border. Property seizure is illegal. The council studies anti-arcane research.');
 expect(result).not.toContain('denial');expect(result).not.toContain('property');expect(result).not.toContain('anti-arcane');
});

