import {test,expect} from 'bun:test';
import {createHash} from 'node:crypto';
import {supplementPageKeywords,pageKeywordLimits,type PageKeywordOptions,type PageKeywordDescription} from '../shared/recovery-page-keywords';
import {triggerWords,recoveryNames} from '../shared/engine';
import {rankCardKeywords} from '../shared/public-lore/collect';

const description=(text='Aster Vale, known as The Lantern, lives in Market Ward.',bookId='book-a'):PageKeywordDescription=>({bookId,sourceUrl:`https://janitorai.com/scripts/${bookId}`,source:'lorebook-page',status:'available',text});
const options=(overrides:Partial<PageKeywordOptions>={}):PageKeywordOptions=>({words:['Original Name'],descriptions:[description()],message:'',
 rank:async()=>[{key:'Aster Vale',aliases:['The Lantern'],section:'suggested'}],names:()=>[],select:triggerWords,...overrides});

test('missing, unavailable, empty and non-page descriptions do not rank or alter the original words',async()=>{
 for(const descriptions of [[],[{...description(),status:'unavailable'}],[description(' \n\t ')],[{...description(),source:'reference-book'} as any]]){
  const words=[' Original Name ','Élodie','Élodie'];let calls=0;
  const result=await supplementPageKeywords(options({words,descriptions,rank:async()=>{calls++;return [];},names:()=>{calls++;return [];},select:()=>{calls++;return [];}}));
  expect(result.words).toBe(words);expect(result.words).toEqual([' Original Name ','Élodie','Élodie']);expect(calls).toBe(0);
  expect(result.evidence.reason).toBe('no-descriptions');expect(result.evidence.counts.skipped).toBe(descriptions.length);
 }
});

test('page names and authored aliases append without recompacting or renaming any card term',async()=>{
 const words=['Aster','  Ｎｏｒａ  ','Original Name'];
 const result=await supplementPageKeywords(options({words,descriptions:[description('Aster Vale, known as The Lantern, meets Nora at Market Ward.')],
  rank:async()=>[{key:'Aster Vale',aliases:['The Lantern','Nora','Invented Alias'],section:'suggested'}],names:()=>['Market Ward','Invented Place']}));
 expect(result.words).toEqual([...words,'Aster Vale','The Lantern','Market Ward']);
 expect(words).toEqual(['Aster','  Ｎｏｒａ  ','Original Name']);expect(result.evidence.addedTerms).toBe(3);
 expect(result.evidence.sources[0].addedTerms).toEqual(['Aster Vale','The Lantern','Market Ward']);
 expect(result.evidence.counts).toMatchObject({provided:1,available:1,used:1,unused:0,full:1,skipped:0,failed:0});
});

test('the existing selector receives activated message and original terms, and risky or previously activated names stay excluded',async()=>{
 let attempted='';
 const result=await supplementPageKeywords(options({words:['Original Name'],message:'Aster Vale walks here.',
  rank:async()=>[{key:'Aster Vale',aliases:['The Lantern'],riskyKeys:['The Lantern'],section:'suggested'}],names:()=>['The Lantern','Market Ward'],
  select:(suggestions,names,message)=>{attempted=message;return triggerWords(suggestions,names,message);}}));
 expect(attempted).toContain('Aster Vale walks here.');expect(attempted).toContain('Original Name');
 expect(result.words).toEqual(['Original Name','Market Ward']);
});

test('grounding and normalized dedup reject fabricated terms, partial words and repeated aliases even from an unchecked selector',async()=>{
 const words=['Ｅ́lodie','O’Brien'];
 const result=await supplementPageKeywords(options({words,descriptions:[description('Élodie meets Mirabel and O\'Brien in 東京湾. A+B waits with Nora Vale.')],message:'MÍRA and Nora Vale arrived.',
  rank:async()=>[],select:()=>['Élodie',"O'Brien",'Mira','東京','A+B','Nora Vale','Invented Alias','Míra','A+B']}));
 expect(result.words).toEqual([...words,'A+B']);expect(result.evidence.addedTerms).toBe(1);
});

test('full baseline budgets skip all ranking while preserving even oversized legacy word lists',async()=>{
 for(const words of [Array.from({length:120},(_,i)=>`Held ${i}`),['x'.repeat(6000)],Array.from({length:121},(_,i)=>`Held ${i}`)]){
  let calls=0;const result=await supplementPageKeywords(options({words,rank:async()=>{calls++;return [];},names:()=>{calls++;return [];},select:()=>{calls++;return [];}}));
  expect(result.words).toBe(words);expect(result.evidence.reason).toBe('budget-full');expect(calls).toBe(0);
  expect(result.evidence.counts.skipped).toBe(1);expect(result.evidence.sources[0].reason).toBe('budget-full');
 }
});

test('grounding preserves wrapped multiword names but cannot combine separate paragraphs into one name',async()=>{
 const result=await supplementPageKeywords(options({descriptions:[description('North\n\nKeep\n\nAster\nVale watches the gate.')],
  rank:async()=>[{key:'North Keep',aliases:['Aster Vale']}],names:()=>['North Keep'],select:()=>['North Keep','Aster Vale']}));
 expect(result.words).toEqual(['Original Name','Aster Vale']);
});

test('new terms fit residual count and character budgets without displacing card words',async()=>{
 const words=Array.from({length:118},(_,i)=>`Held ${i}`),extra=Array.from({length:10},(_,i)=>`New Person ${i}`);
 const byCount=await supplementPageKeywords(options({words,descriptions:[description(extra.join(', '))],rank:async()=>extra.map(key=>({key,aliases:[]}))}));
 expect(byCount.words).toEqual([...words,...extra.slice(0,2)]);expect(byCount.words).toHaveLength(120);
 const long=['x'.repeat(5996)],bySize=await supplementPageKeywords(options({words:long,descriptions:[description('Long Name meets Ox.')],rank:async()=>[{key:'Long Name'},{key:'Ox'}]}));
 expect(bySize.words).toEqual([...long,'Ox']);expect(bySize.words.join(', ').length).toBe(6000);
});

test('page sources get balanced input budgets including chunk overlaps and preserve distant windows',async()=>{
 const descriptions=Array.from({length:6},(_,i)=>description(`Page${i}Start `+'ordinary prose '.repeat(6000)+` Page${i}End`,`book-${i}`));
 descriptions.push(description('Short Page Name.','short'));
 const seen:string[]=[],progress:[number,number][]=[];
 const result=await supplementPageKeywords(options({descriptions,rank:async text=>{seen.push(text);return [];},names:()=>[],beforeChunk:(i,total)=>progress.push([i,total])}));
 expect(seen.reduce((sum,text)=>sum+text.length,0)).toBeLessThanOrEqual(pageKeywordLimits.totalInputCharacters);
 expect(result.evidence.inputCharacters).toBe(seen.reduce((sum,text)=>sum+text.length,0));
 expect(seen.every(text=>text.length<=24000)).toBe(true);
 for(const source of result.evidence.sources)expect(source.inputCharacters).toBeLessThanOrEqual(pageKeywordLimits.perSourceInputCharacters);
 for(let i=0;i<6;i++){expect(seen.some(text=>text.includes(`Page${i}Start`))).toBe(true);expect(seen.some(text=>text.includes(`Page${i}End`))).toBe(true);}
 expect(result.evidence.sources.slice(0,6).every(source=>source.sampled)).toBe(true);
 expect(result.evidence.sources.at(-1)?.fullyScanned).toBe(true);expect(result.evidence.counts.full).toBe(1);
 expect(progress.map(row=>row[0])).toEqual(Array.from({length:seen.length},(_,i)=>i));expect(progress.every(row=>row[1]===seen.length)).toBe(true);
});

test('page ranking is independent of card words, references and arbitrary metadata',async()=>{
 const source:any=description();
 for(const field of ['worldInfo','references','entries','title','description'])Object.defineProperty(source,field,{get(){throw Error(`must not read ${field}`);}});
 const seen:string[]=[],input:any=options({words:['Card Only Name'],descriptions:[source],message:'Card Only Message',rank:async text=>{seen.push(text);return [{key:'Aster Vale',aliases:[]}];}});
 for(const field of ['worldInfo','references','books'])Object.defineProperty(input,field,{get(){throw Error(`must not read ${field}`);}});
 const result=await supplementPageKeywords(input);
 expect(seen).toEqual([source.text]);expect(seen.join('')).not.toContain('Card Only');expect(result.words).toEqual(['Card Only Name','Aster Vale']);
 expect(result.evidence.inputPolicy).toBe('card-first-page-descriptions-only');
 const provenance=result.evidence.sources[0];expect(provenance.bookId).toBe('book-a');expect(provenance.sourceUrl).toBe(source.sourceUrl);
 expect(provenance.sourceHash).toMatch(/^[0-9a-f]{64}$/);expect(provenance.inputHash).toMatch(/^[0-9a-f]{64}$/);
 expect(JSON.stringify(result.evidence)).not.toContain(source.text);
});

test('one large page remains under its own input cap and partial ranking failures are disclosed',async()=>{
 const text='Early Page Name. '+'ordinary prose '.repeat(6000)+'\n\nLate Page Name.';
 let call=0,inputCharacters=0;
 const result=await supplementPageKeywords(options({descriptions:[description(text)],rank:async chunk=>{
  inputCharacters+=chunk.length;if(call++===0)throw Error('first section failed');
  return chunk.includes('Late Page Name')?[{key:'Late Page Name',aliases:[]}]:[];
 }}));
 expect(inputCharacters).toBeLessThanOrEqual(pageKeywordLimits.perSourceInputCharacters);expect(call).toBeGreaterThan(1);
 expect(result.words).toEqual(['Original Name','Late Page Name']);
 expect(result.evidence.sources[0]).toMatchObject({state:'used',sampled:true,fullyScanned:false,failedSections:1});
 expect(result.evidence.failedSections).toBe(1);expect(result.evidence.counts.full).toBe(0);
});

test('one failed page preserves successful additions and reports failed sections separately',async()=>{
 const result=await supplementPageKeywords(options({descriptions:[description('Bad Page Name.','bad'),description('Good Page Name.','good')],rank:async text=>{if(text.startsWith('Bad'))throw Error('fixture');return [{key:'Good Page Name',aliases:[]}];}}));
 expect(result.words).toEqual(['Original Name','Good Page Name']);expect(result.evidence.counts).toMatchObject({used:1,failed:1,full:1});
 expect(result.evidence.failedSections).toBe(1);expect(result.evidence.sources[0].reason).toBe('scan-failed');
});

test('all failed rankings preserve original words and skip fallback names or selection',async()=>{
 const words=['Original Name'];let calls=0;
 const result=await supplementPageKeywords(options({words,rank:async()=>{throw Error('fixture');},names:()=>{calls++;return ['Aster Vale'];},select:()=>{calls++;return ['Aster Vale'];}}));
 expect(result.words).toBe(words);expect(result.evidence.reason).toBe('scan-failed');expect(result.evidence.counts.failed).toBe(1);expect(calls).toBe(0);
});

test('upstream truncation and unused sources stay visible without changing source objects',async()=>{
 const source={...description(),sourceCharacters:90000,truncated:true},before=structuredClone(source),words=['Original Name'];
 const result=await supplementPageKeywords(options({words,descriptions:[source],rank:async()=>[],names:()=>[],select:()=>[]}));
 expect(result.words).toBe(words);expect(source).toEqual(before);expect(result.evidence.sources[0]).toMatchObject({truncated:true,fullyScanned:false,state:'unused',sourceCharacters:90000});
 expect(result.evidence.counts).toMatchObject({unused:1,full:0});
});

test('cancellation from beforeChunk propagates instead of becoming a page scan failure',async()=>{
 await expect(supplementPageKeywords(options({beforeChunk:()=>{throw Error('Canceled');}}))).rejects.toThrow('Canceled');
});

test('explicit credit handles do not become page keywords and original provenance remains intact',async()=>{
 const examples=[
  'Lorebook credits: @Moonweaver wrote this book for me.',
  'This lorebook was written by @Moonweaver.',
  'We wrote the lorebook with help from @Moonweaver.',
  'I was too lazy to add most of the characters, so I let @Moonweaver do it for me :)',
 ];
 for(const text of examples){
  const source=description(text),before=structuredClone(source),ranked:string[]=[];
  const result=await supplementPageKeywords(options({descriptions:[source],rank:async input=>{ranked.push(input);return rankCardKeywords(input,80);},names:input=>recoveryNames({description:input},'')}));
  expect(result.words.join(', ')).not.toContain('Moonweaver');expect(result.evidence.excludedCreditHandles).toBe(1);
  expect(result.evidence.sources[0].excludedCreditHandles).toBe(1);expect(ranked.join('')).not.toContain('@Moonweaver');
  expect(result.evidence.sources[0].sourceHash).toBe(createHash('sha256').update(text).digest('hex'));
  expect(result.evidence.sources[0].inputHash).toBe(createHash('sha256').update(JSON.stringify(ranked)).digest('hex'));
  expect(source).toEqual(before);
 }
});

test('fictional handles and naming contexts remain eligible, including prose after a credit sentence',async()=>{
 for(const text of [
  'The netrunner goes by @NightFox.',
  'Name: @NightFox',
  'I added a character named @NightFox to this card.',
  'I added character @NightFox to this card.',
  'Credits: @Moonweaver. @NightFox guards the city.',
  'Credits: @Moonweaver. The spy goes by @NightFox.',
  'This lorebook was created by @Moonweaver for the character @NightFox.',
  'Credits: @Moonweaver; character @NightFox guards the city.',
  'Credits: @Moonweaver; profile name: @NightFox.',
  'Credits: @Moonweaver; NPC: @NightFox.',
 ]){
  const result=await supplementPageKeywords(options({descriptions:[description(text)],rank:rankCardKeywords,names:input=>recoveryNames({description:input},'')}));
  expect(result.words.join(', ')).toContain('NightFox');
  expect(result.words.join(', ')).not.toContain('Moonweaver');
  expect(result.evidence.excludedCreditHandles).toBe(text.includes('@Moonweaver')?1:0);
 }
});

test('a credited name mentioned independently as lore survives without changing existing card terms',async()=>{
 const words=[' Original Legacy ','Existing Alias'],text='Credits: @Moonweaver.\n\nMoonweaver is the keeper of the Violet Archive.';
 const result=await supplementPageKeywords(options({words,descriptions:[description(text)],rank:rankCardKeywords,names:input=>recoveryNames({description:input},'')}));
 expect(result.words.slice(0,words.length)).toEqual(words);expect(result.words).toContain('Moonweaver');
 expect(result.words).toContain('Violet Archive');expect(result.evidence.excludedCreditHandles).toBe(1);
});

test('residual character capacity is applied before selector quotas hide a short late candidate',async()=>{
 const left=Array.from({length:80},(_,i)=>`Aurelia Family ${i}`),right=Array.from({length:79},(_,i)=>`Veloria Family ${i}`);
 const text=left.join(', ')+'\n\n'+'ordinary prose '.repeat(5000)+'\n\n'+right.join(', ')+', Qix';
 const words=['x'.repeat(5995)];let calls=0;
 const result=await supplementPageKeywords(options({words,descriptions:[description(text)],names:()=>[],rank:async()=>++calls===1?left.map(key=>({key,aliases:[]})):[...right,'Qix'].map(key=>({key,aliases:[]}))}));
 expect(calls).toBeGreaterThan(1);expect(result.words).toEqual([...words,'Qix']);expect(result.words.join(', ').length).toBe(6000);
});

test('a short alias can still fit when its primary name is too long for the residual character budget',async()=>{
 const words=['x'.repeat(5995)],text='Lady Aureliana is also called Qix.';
 const result=await supplementPageKeywords(options({words,descriptions:[description(text)],rank:async()=>[{key:'Lady Aureliana',aliases:['Qix']}]}));
 expect(result.words).toEqual([...words,'Qix']);
});

test('a baseline lacking room for the separator and one character skips the page scan entirely',async()=>{
 for(const size of [5998,5999]){
  const words=['x'.repeat(size)];let calls=0;
  const result=await supplementPageKeywords(options({words,rank:async()=>{calls++;return [];},names:()=>{calls++;return [];},select:()=>{calls++;return [];}}));
  expect(result.words).toBe(words);expect(result.evidence.reason).toBe('budget-full');expect(calls).toBe(0);
 }
});
