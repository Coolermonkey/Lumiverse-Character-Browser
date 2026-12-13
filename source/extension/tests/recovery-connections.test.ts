import {test,expect} from 'bun:test';
import {assistRecoveryKeywords,assistInstruction} from '../shared/recovery-assist';
import {connectionContext,connectionContextLimits} from '../shared/recovery-connection-context';

const source='Mira: She used to date ash, but avoids him now. The Silver Ravens are a mercenary company guarding the pass.';
const candidate=(extra:any={})=>({term:'ash',quote:'She used to date ash, but avoids him now.',category:'character',settingSpecific:true,evidence:5,trigger:4,importance:4,
 connection:{kind:'person-reference',anchor:'Mira',quote:'Mira: She used to date ash, but avoids him now.',explanation:'The relationship and personal pronoun identify ash as a person connected to Mira.'},...extra});
const input=(extra:any={})=>({phase:'initial' as const,sources:[source],baseline:['Silver Ravens'],attemptedText:'',...extra});
const run=(rows:any[],extra:any={})=>assistRecoveryKeywords(input(extra),async()=>({text:JSON.stringify({candidates:rows})}));

test('source-linked lowercase people and descriptive group aliases extend the protected baseline',async()=>{
 const alias=candidate({term:'mercenary company',quote:'The Silver Ravens are a mercenary company guarding the pass.',category:'faction',connection:{kind:'group-description',anchor:'Silver Ravens',quote:'The Silver Ravens are a mercenary company guarding the pass.',explanation:'This phrase describes the explicitly named Silver Ravens.'}});
 const result=await run([candidate(),alias]);
 expect(result.words).toEqual(['Silver Ravens','ash','mercenary company']);expect(result.evidence).toMatchObject({version:5,policy:'resolve-source-connections',added:2,omittedBaseline:0});
 expect((result.evidence as any).scores.map((s:any)=>s.connectionKind)).toEqual(['person-reference','group-description']);
 expect(JSON.stringify(result.evidence)).not.toMatch(/Mira|avoids|mercenary company/);
});

test('connection evidence cannot be missing, invented, a self-link, a pronoun or history-only',async()=>{
 const good=candidate(),result=await run([
  candidate({connection:undefined}),
  candidate({connection:{...good.connection,kind:'guess'}}),
  candidate({connection:{...good.connection,anchor:'ash'}}),
  candidate({connection:{...good.connection,anchor:'him'}}),
  candidate({connection:{...good.connection,anchor:'Secret',quote:'Secret is the parent.'}}),
  candidate({connection:{...good.connection,explanation:'x'}}),
 ],{attemptedClues:['Secret'],attemptedText:'Secret'});
 expect(result.words).toEqual(['Silver Ravens']);expect(result.evidence.rejections).toMatchObject({'invalid-connection':3,'invalid-anchor':2,'anchor-not-in-source':1});
});

test('invented names, class categories and incompatible connection kinds are rejected',async()=>{
 const result=await run([candidate({term:'Ash Thorn'}),candidate({category:'class'}),candidate({category:'place'}),candidate({settingSpecific:false})]);
 expect(result.words).toEqual(['Silver Ravens']);expect(result.evidence.rejected).toBe(4);
});

test('failed reasoning, no connections and obsolete keyword-only responses retain exact selections',async()=>{
 for(const answer of [{candidates:[]},{candidates:[{...candidate(),connection:undefined}]}])expect((await assistRecoveryKeywords(input(),async()=>({text:JSON.stringify(answer)}))).words).toEqual(['Silver Ravens']);
 const failure=await assistRecoveryKeywords(input(),async()=>{throw Object.assign(Error('provider details'),{code:'timeout'});});expect(failure.words).toEqual(['Silver Ravens']);expect(failure.evidence.reason).toBe('timeout');
});

test('irrelevant prose and a full second-pass budget avoid unnecessary model requests',async()=>{
 let calls=0;const generate=async()=>{calls++;return {text:'{"candidates":[]}'};};
 const irrelevant=await assistRecoveryKeywords(input({sources:['The sky is blue. Rain falls softly.']}),generate);
 expect(irrelevant.evidence.reason).toBe('no-connection-context');
 const full=await assistRecoveryKeywords(input({phase:'follow-up',baseline:Array.from({length:120},(_,i)=>'Kept'+i)}),generate);
 expect(full.evidence.reason).toBe('budget-full');expect(calls).toBe(0);
});

test('focused windows keep nearby prose, preserve literal evidence and expose selection limits',()=>{
 const a='ordinary scenery '.repeat(10000)+'Mira has a friend named ash. '+('ordinary scenery '.repeat(10000));
 const b='Selene is known as the Lantern. She commands the Eastwatch company.';
 const selected=connectionContext([a,b]);expect(selected.passages.some(p=>p.includes('friend named ash'))).toBe(true);expect(selected.passages).toContain(b);
 for(const passage of selected.passages)expect([a,b].some(s=>s.includes(passage))).toBe(true);
 expect(selected.passages.reduce((n,p)=>n+p.length,0)).toBeLessThanOrEqual(connectionContextLimits.characters);
 const huge=connectionContext(Array.from({length:100},(_,i)=>`${i} Mira has a friend. ${'prose '.repeat(500)}`));
 expect(huge.evidence.budgetLimited).toBe(true);expect(huge.passages.length).toBeLessThanOrEqual(connectionContextLimits.passages);
});

test('quotes cannot join disconnected context windows and only permitted request fields leave the process',async()=>{
 let request:any;await assistRecoveryKeywords({...input(),observeValidated:()=>{},localSecret:'not transported'} as any,async r=>{request=r;return {text:'{"candidates":[]}'};});
 expect(request.task).toBe('resolve-connections-v1');expect(Object.keys(request).sort()).toEqual(['attemptedClues','candidates','coveredClues','passages','phase','task']);
 const result=await assistRecoveryKeywords(input({sources:['Mira is a friend.','ash is a friend.']}),async()=>({text:JSON.stringify({candidates:[candidate({quote:'Mira is a friend. ash is a friend.'})]})}));
 expect(result.evidence.rejections['quote-not-in-source']).toBe(1);
 expect(assistInstruction).toContain('not a reasoning transcript');expect(assistInstruction).toContain('No tools or outside knowledge');
});
