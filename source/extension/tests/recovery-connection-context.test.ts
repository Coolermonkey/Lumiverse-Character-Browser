import {test,expect} from 'bun:test';
import {connectionContext,connectionContextLimits} from '../shared/recovery-connection-context';

const dense=(count:number)=>Array.from({length:count},(_,i)=>`Marker${i} has a friend. ${'scenery '.repeat(180)}`).join(' ');

test('overlapping context consumes only the literal source span while retaining relationship quotes',()=>{
 const source=dense(10),result=connectionContext([source]);
 expect(result.evidence.overlapCharactersSaved).toBeGreaterThan(2000);
 expect(result.evidence.characters).toBeLessThan(result.evidence.originalCharacters);
 expect(result.evidence.characters).toBe(result.evidence.coveredCharacters);
 expect(result.evidence.additionalWindows).toBe(0);
 for(const passage of result.passages)expect(source.includes(passage)).toBe(true);
 for(const name of ['Marker0','Marker2','Marker5','Marker9'])expect(result.passages.some(p=>p.includes(`${name} has a friend.`))).toBe(true);
});

test('the saved overlap budget extends coverage without evicting originally selected early windows',()=>{
 const source=dense(24),result=connectionContext([source]);
 expect(result.evidence.additionalWindows).toBeGreaterThan(0);
 expect(result.evidence.overlapCharactersSaved).toBeGreaterThan(0);
 expect(result.evidence.budgetLimited).toBe(true);
 expect(result.evidence.characters).toBeLessThanOrEqual(connectionContextLimits.characters);
 expect(result.passages.length).toBeLessThanOrEqual(connectionContextLimits.passages);
 for(const name of ['Marker0','Marker2','Marker5','Marker9','Marker13','Marker15'])expect(result.passages.some(p=>p.includes(`${name} has a friend.`))).toBe(true);
 for(const passage of result.passages)expect(source.includes(passage)).toBe(true);
});

test('merging after round-robin selection cannot monopolize the budget before a short source',()=>{
 const sources=[dense(100),'Tessa is a friend of the Lantern. She leads the Eastwatch company.'],result=connectionContext(sources);
 expect(result.passages).toContain(sources[1]);
 expect(result.evidence.characters).toBeLessThanOrEqual(connectionContextLimits.characters);
 for(const passage of result.passages)expect(sources.some(source=>source.includes(passage))).toBe(true);
});

test('disconnected spans and different source fields never become synthetic evidence',()=>{
 const gap='quiet scenery '.repeat(1000),a=`Aster has a friend called Vale. ${gap}Mira has a friend called Ash.`,b='Vale has a rival named Mira.';
 const result=connectionContext([a,b]);
 expect(result.passages.some(p=>p.includes('Aster has a friend called Vale.'))).toBe(true);
 expect(result.passages.some(p=>p.includes('Mira has a friend called Ash.'))).toBe(true);
 expect(result.passages).toContain(b);
 expect(result.passages.some(p=>p.includes('Aster')&&p.includes('Ash'))).toBe(false);
 for(const passage of result.passages)expect([a,b].some(source=>source.includes(passage))).toBe(true);
});

test('repeated identical sources and empty fields do not consume extra input',()=>{
 const source=dense(8),single=connectionContext([source]),duplicates=connectionContext(['',source,source,'  ']);
 expect(duplicates.passages).toEqual(single.passages);
 expect(duplicates.evidence.characters).toBe(single.evidence.characters);
 expect(connectionContext(['', 'Quiet clouds drift.']).passages).toEqual([]);
});
