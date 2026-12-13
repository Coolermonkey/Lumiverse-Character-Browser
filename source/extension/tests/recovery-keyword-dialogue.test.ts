import {test,expect} from 'bun:test';
import {extractKeywords} from '../shared/public-lore/algorithm/keywordExtractor';
import {loadDictionary,loadFrequency} from '../shared/public-lore/algorithm/dictionary';
const options={isWord:loadDictionary(),frequencyPerMillion:loadFrequency(),maxMaybe:0,maxResults:1000};
const forms=(text:string)=>extractKeywords(text,options).flatMap(row=>[row.key,...row.aliases]);

test('dialogue contractions do not become part of a name or its aliases',()=>{
  const rows=extractKeywords("I'm Nera Valen. I’m Nera Valen. I'd ask Nera. I’d ask Nera. Nera Valen: The harbor pilot.",options);
  const name=rows.find(row=>row.key==='Nera Valen');
  expect(name).toBeDefined();expect(name!.aliases).toContain('Nera');
  expect(rows.flatMap(row=>[row.key,...row.aliases]).some(key=>/\bI['’](m|d)\b/i.test(key))).toBe(false);
});
test('ordinary contracted dialogue stays out of name suggestions',()=>{
  expect(forms('They’ll tell you I’ve gone north. They’ll tell you I’ve gone south. We’re waiting here. We’re waiting there.').some(key=>/(?:they’ll|i’ve|we’re)/i.test(key))).toBe(false);
});
test('apostrophes within surnames remain intact',()=>{
  const result=forms("O’Varyn: Keeper of the harbor.\nO'Ranna: Pilot of the ferry.\nAt dawn O’Varyn met O'Ranna. O'Ranna followed O’Varyn.");
  expect(result).toContain('O’Varyn');expect(result).toContain("O'Ranna");
});
test('contraction suffixes embedded in longer names remain intact',()=>{
  const result=forms("I'mara: A pilot from the northern islands.\nWe’rella: A harbor navigator.\nAt dawn I'mara greeted We’rella. I'mara helped We’rella.");
  expect(result).toContain("I'mara");expect(result).toContain('We’rella');
});
for(const name of ["Va'he's","Teren-I'd","Teren-I'm","I'm-Teren","Teren'We're","XéI'm","I'mé","Aéwe're","We'reé","Éshe'll"]){
  test(`embedded contraction-shaped text preserves the fictional name ${name}`,()=>{
    expect(forms(`${name}: A harbor pilot.\nAt dawn ${name} arrived. ${name} guards Dorvale Gate.`)).toContain(name);
  });
}
for(const [left,right]of [["'","'"],['“','”'],['"','"']]){
  test(`quoted dialogue separates contractions: ${left}${right}`,()=>{
    const found=forms(`${left}I'm Nera Valen.${right} Nera Valen steers the ferry. ${left}I’m Nera Valen.${right} Nera Valen keeps the beacon.`);
    expect(found).toContain('Nera Valen');expect(found.some(name=>/I['’]m/i.test(name))).toBe(false);
  });
}
test('curly apostrophes and hyphens inside names survive',()=>{
  const found=forms('Va’he’s: A harbor pilot.\nAt dawn Va’he’s arrived. Va’he’s guards the gate.\nTeren-I’d: A harbor navigator. Teren-I’d sails the channel.');
  expect(found).toContain('Va’he’s');expect(found).toContain('Teren-I’d');
});
