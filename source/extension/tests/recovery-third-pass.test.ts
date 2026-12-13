import {test,expect} from 'bun:test';
import {planRecoveryThirdPass,thirdPassLimits,type RecoveryThirdPassOptions} from '../shared/recovery-third-pass';
import {recoveryScanLimit} from '../shared/recovery-context';
const opts=(extra:Partial<RecoveryThirdPassOptions>={}):RecoveryThirdPassOptions=>({initialLore:'',returnedLore:'Connections\nMerin — teammate, kind\nAlwen — childhood friend, loyal',attemptedText:'',names:()=>[],...extra});

test('unchanged, empty and formatting-only returned lore cannot open a third pass',async()=>{
 for(const [initialLore,returnedLore] of [['',''],['Mira guards here.',' Mira  guards here. '],['Mira guards here.\n\nVale waits.','Mira guards here. Vale waits.']]){
  let calls=0;const result=await planRecoveryThirdPass(opts({initialLore,returnedLore,names:()=>{calls++;return [];}}));
  expect(result.reason).toBe('no-new-lore');expect(result.words).toEqual([]);expect(calls).toBe(0);
 }
});

test('newly returned relationship lists expose names without a model or hidden reference keys',async()=>{
 const result=await planRecoveryThirdPass(opts({initialLore:'Hunter is a player.',returnedLore:'Connections\nRhodes — teammate, competitive\nDeion — teammate, confident\nOldric — best friend, calm',attemptedText:'Hunter and Oldric'}));
 expect(result.words).toEqual(['Rhodes','Deion']);expect(result.reason).toBe('ready');expect(result.evidence.modelUsed).toBe(false);expect(result.evidence.alreadyAttempted).toBe(1);
 for(const row of result.witnesses){expect(result.sourceText.includes(row.quote)).toBe(true);expect(row.quote.includes(row.term)).toBe(true);}
});

test('relationship modifiers alone cannot trigger a request after the actual name was attempted',async()=>{
 const result=await planRecoveryThirdPass(opts({returnedLore:'Aster: Best friend, now keeps the same journal at home.\nMorrow Quay — Close friend.',attemptedText:'Aster, Morrow Quay',names:()=>['Aster','Best','Morrow Quay','Close']}));
 expect(result.reason).toBe('no-new-terms');expect(result.words).toEqual([]);
});

test('relationship adjectives, job acronyms and media labels are not names',async()=>{
 const result=await planRecoveryThirdPass(opts({returnedLore:'Raised by immigrant parents — Ethiopian mother, Brazilian father.\nEldest legitimate son of European royalty.\nFather is CEO/president of a hotel group.\nContent includes boyfriend POVs, ASMR, and ordinary media.\nRhodes — teammate, loyal. His father Alden visits.\nOccupation & Location: Leader of Gnome Club, usually around campus.',names:()=>['Ethiopian','Brazilian','European','CEO','POVs','ASMR','Rhodes','Alden','Leader of Gnome Club','Gnome Club']}));
 expect(result.words).toEqual(expect.arrayContaining(['Rhodes','Alden','Gnome Club']));
 for(const rejected of ['Ethiopian','Brazilian','European','CEO','POVs','ASMR','Leader of Gnome Club'])expect(result.words).not.toContain(rejected);
});

test('source-written numeric factions and family rosters remain eligible',async()=>{
 const result=await planRecoveryThirdPass(opts({returnedLore:'Our faction is allied with 212 Kings.\nAster, Merin and Orin are siblings.'}));
 expect(result.words).toEqual(expect.arrayContaining(['212 Kings','Aster','Merin','Orin']));
});

test('new paragraph text cannot revive names already observed before the second result',async()=>{
 const result=await planRecoveryThirdPass(opts({initialLore:'Merin has a long history here.',returnedLore:'Merin — teammate, kind\nAlwen — childhood friend, loyal',attemptedText:''}));
 expect(result.words).toEqual(['Alwen']);expect(result.evidence.alreadyObserved).toBe(1);
});

test('provided names need a specific person, group or place relationship',async()=>{
 const result=await planRecoveryThirdPass(opts({returnedLore:'Mira is a friend of Alwen. Mira joined the Silver Chorus. She visits Northwatch Keep. Elsewhere, Quiet Morning. Library.',names:()=>['Mira','Alwen','Silver Chorus','Northwatch Keep','Quiet Morning','Library']}));
 expect(result.words).toEqual(['Mira','Alwen','Silver Chorus','Northwatch Keep']);
 expect(result.words).not.toContain('Quiet Morning');expect(result.words).not.toContain('Library');
});

test('ordinary nouns, generic classes and creator scene lists cannot justify the third pass',async()=>{
 const result=await planRecoveryThirdPass(opts({returnedLore:'Available classes: Warrior, Mage, Cleric, Rogue.\nOccupation: Coach, Captain, Professor.\nSolo Intro, Lazy Girl, Impress the Sister, Fluff\nThese are scene tags, not people.\nCREATOR NOTES: The Offer That Changed Everything.\nThe library is a public room.',names:()=>['Warrior','Mage','Cleric','Rogue','Coach','Captain','Professor','Solo Intro','Sister','Fluff','The Offer That Changed Everything','library']}));
 expect(result.reason).toBe('no-new-terms');expect(result.words).toEqual([]);
});

test('hallucinated names and glued/cross-paragraph fragments cannot become literal witnesses',async()=>{
 const result=await planRecoveryThirdPass(opts({returnedLore:'Mirabel is a friend. brickAlwen — teammate.\n\nNorth\n\nHarbor is home.',names:()=>['Mira','Alwen','North Harbor','NeverObservedName']}));
 expect(result.words).toEqual([]);expect(result.evidence.groundedCount).toBe(0);
});

test('all prior submitted messages are treated as attempted with Unicode word boundaries',async()=>{
 const result=await planRecoveryThirdPass(opts({returnedLore:'Mira — friend, patient\nÉlodie — teammate, calm\nNora — sister, kind',attemptedText:'First: Mirabel. Second: ÉLODIE. _Nora_.',names:()=>[]}));
 expect(result.words).toEqual(['Mira']);expect(result.evidence.alreadyAttempted).toBe(2);
});

test('literal casing and CRLF source quotes are retained',async()=>{
 const returnedLore='Connections\r\nÉlodie Vale — childhood friend\r\nCerys — teammate';
 const result=await planRecoveryThirdPass(opts({returnedLore,names:()=>['ÉLODIE VALE','Cerys']}));
 expect(result.words).toEqual(['Élodie Vale','Cerys']);
 for(const row of result.witnesses)expect(returnedLore.includes(row.quote)).toBe(true);
});

test('term and character limits defer overflow without rewriting names',async()=>{
 const names=Array.from({length:55},(_,i)=>'Person'+String.fromCharCode(65+Math.floor(i/26))+String.fromCharCode(97+i%26));
 const result=await planRecoveryThirdPass(opts({returnedLore:names.map(n=>`${n} — teammate, loyal`).join('\n')}));
 expect(result.words).toHaveLength(thirdPassLimits.terms);expect(result.evidence.deferred).toBe(15);expect(result.deferredWitnesses).toHaveLength(15);expect(result.words.join(', ').length).toBeLessThanOrEqual(2000);
 for(const row of result.deferredWitnesses){expect(result.sourceText.includes(row.quote)).toBe(true);expect(result.words).not.toContain(row.term);}
 const long=Array.from({length:30},(_,i)=>'A'+String.fromCharCode(97+i%26)+'a'.repeat(17)+' '+'B'+'b'.repeat(18)+' '+'C'+'c'.repeat(18)+' '+'D'+'d'.repeat(18)+' '+'E'+'e'.repeat(18));
 const bounded=await planRecoveryThirdPass(opts({returnedLore:long.map(n=>`${n} — teammate, loyal`).join('\n'),names:()=>long}));
 expect(bounded.words.join(', ').length).toBeLessThanOrEqual(2000);expect(bounded.evidence.deferred).toBeGreaterThan(0);
});

test('a failed name scan is disclosed and cannot accidentally request empty recovery',async()=>{
 const result=await planRecoveryThirdPass(opts({names:()=>{throw Error('failed');}}));
 expect(result.reason).toBe('scan-failed');expect(result.failedSections).toBe(1);expect(result.words).toEqual([]);
});

test('one failed section does not discard a successful later observed name',async()=>{
 let count=0;const result=await planRecoveryThirdPass(opts({returnedLore:'quiet scenery. '.repeat(2200)+'\n\nTailperson — teammate, loyal',names:()=>{if(count++===0)throw Error('first failed');return ['Tailperson'];}}));
 expect(result.reason).toBe('ready');expect(result.failedSections).toBe(1);expect(result.words).toContain('Tailperson');
});

test('beforeChunk cancellation propagates and is never changed into a scan failure',async()=>{
 await expect(planRecoveryThirdPass(opts({beforeChunk:()=>{throw Error('Canceled');}}))).rejects.toThrow('Canceled');
});

test('large returns disclose bounded sampling while keeping literal tail witnesses',async()=>{
 const result=await planRecoveryThirdPass(opts({returnedLore:'quiet scenery. '.repeat(80000)+'\n\nTailperson — teammate, loyal'}));
 expect(result.sampled).toBe(true);expect(result.scannedCharacters).toBeLessThanOrEqual(recoveryScanLimit);expect(result.words).toContain('Tailperson');
});

test('new relationship/group rules append after every native21 selection',async()=>{
 const native='Alwen — childhood friend, loyal\nMerin — teammate, calm';
 const extra="\nMilo: Alden's cousin, looks out for him.\nThe twin sons of one inner circle member, Theo and Andres.\nConnections: Nicolás Sanchez (soccer captain, arrogant rival).\nThe Wallflowers – Elite Girls’ Society\nA student-run Book Club meets weekly for readings.\nOn the women's Rugby Team";
 const before=await planRecoveryThirdPass(opts({returnedLore:native})),after=await planRecoveryThirdPass(opts({returnedLore:native+extra,attemptedText:'Wallflowers'}));
 expect(after.words.slice(0,before.words.length)).toEqual(before.words);
 expect(after.words).toEqual(expect.arrayContaining(['Milo','Theo','Andres','Nicolás Sanchez','The Wallflowers','Book Club',"women's Rugby Team"]));
 expect(after.evidence.groundedEntityAdded).toBeGreaterThan(0);expect(after.evidence.modelUsed).toBe(false);
 for(const witness of after.witnesses)expect((native+extra).includes(witness.quote)).toBe(true);
});

test('new leads cannot displace saturated native21 words or duplicate old overflow',async()=>{
 const names=Array.from({length:45},(_,i)=>'Person'+String.fromCharCode(65+Math.floor(i/26))+String.fromCharCode(97+i%26));
 const native=names.map(name=>name+' — teammate, loyal').join('\n'),before=await planRecoveryThirdPass(opts({returnedLore:native}));
 const after=await planRecoveryThirdPass(opts({returnedLore:native+"\nMilo: Alden's cousin."}));
 expect(after.words).toEqual(before.words);expect(after.words).toHaveLength(40);
 expect(after.deferredWitnesses.slice(0,before.deferredWitnesses.length).map(w=>w.term)).toEqual(before.deferredWitnesses.map(w=>w.term));expect(after.deferredWitnesses.at(-1)?.term).toBe('Milo');expect(after.evidence.groundedEntityAdded).toBe(0);
});

test('new leads remain subject to old observed and actual-input exclusions',async()=>{
 const result=await planRecoveryThirdPass(opts({initialLore:'Milo already appears here.',returnedLore:"Milo: Alden's cousin.\nConnections: Nicolás Sanchez (soccer captain, rival).\nThe Wallflowers – Elite Girls’ Society",attemptedText:'Nicolás Sanchez, The Wallflowers'}));
 expect(result.words).toEqual([]);expect(result.reason).toBe('no-new-terms');
});

test('later fresh people precede fresh group descriptors without moving the native prefix',async()=>{
 const groups=Array.from({length:45},(_,i)=>'The Coterie'+String.fromCharCode(65+Math.floor(i/26))+String.fromCharCode(97+i%26)+' – local society').join('\n');
 const result=await planRecoveryThirdPass(opts({returnedLore:"Alwen — childhood friend, loyal\n\n"+groups+'\n\n'+'quiet scenery. '.repeat(2100)+"\n\nMilo: Alden's cousin."}));
 expect(result.words.slice(0,2)).toEqual(['Alwen','Milo']);expect(result.words).toHaveLength(40);expect(result.evidence.groundedCount).toBeGreaterThanOrEqual(result.words.length);
 expect(result.evidence.nativeSelected).toBe(1);expect(result.evidence.groundedEntityGrounded).toBe(46);
});

test('behavioral relationship labels append after the complete native22 plan',async()=>{
 const native="Alwen — teammate, loyal\nMilo: Alden's cousin.\nThe Reed Circle – local society",extra='\n\nSocial Circle\nKnown around the local harbor.\n\nNolan: Dislikes him just cause.\nMira: Has known her since childhood.';
 const before=await planRecoveryThirdPass(opts({returnedLore:native})),after=await planRecoveryThirdPass(opts({returnedLore:native+extra}));
 expect(after.words).toEqual([...before.words,'Nolan','Mira']);expect(after.evidence.relationshipAdded).toBe(2);
 for(const witness of after.witnesses)expect((native+extra).includes(witness.quote)).toBe(true);
});

test('behavioral labels preserve all existing capacity and overflow decisions',async()=>{
 const native=Array.from({length:45},(_,i)=>'Person'+String.fromCharCode(65+Math.floor(i/26))+String.fromCharCode(97+i%26)+' — teammate, loyal').join('\n')+"\nMilo: Alden's cousin.";
 const before=await planRecoveryThirdPass(opts({returnedLore:native})),after=await planRecoveryThirdPass(opts({returnedLore:native+'\n\nRelationships\nNolan: Dislikes him.'}));
 expect(after.words).toEqual(before.words);expect(after.deferredWitnesses.slice(0,before.deferredWitnesses.length)).toEqual(before.deferredWitnesses);expect(after.deferredWitnesses.at(-1)?.term).toBe('Nolan');expect(after.evidence.relationshipAdded).toBe(0);expect(after.evidence.relationshipDeferred).toBe(1);
});

test('behavioral labels use only new unattempted lore and cannot borrow a removed boundary',async()=>{
 const returnedLore='Relationships\nNolan: Dislikes him.\nMira: Has known her since childhood.';
 const result=await planRecoveryThirdPass(opts({initialLore:'Nolan previously appeared.',returnedLore,attemptedText:'Mira'}));expect(result.words).toEqual([]);
 const broken=await planRecoveryThirdPass(opts({initialLore:'Appearance',returnedLore:'Relationships\n\nAppearance\n\nNolan: Dislikes him.'}));
 expect(broken.words).toEqual([]);expect(broken.evidence.relationshipGrounded).toBe(0);
});
