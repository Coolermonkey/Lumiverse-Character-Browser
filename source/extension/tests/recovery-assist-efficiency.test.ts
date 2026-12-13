import {test,expect} from 'bun:test';
import {assistCoverage,assistRecoveryKeywords,assistInstruction,validAssistPrompt} from '../shared/recovery-assist';
const source='Mira Vale is a friend of ash. The Silver Ravens guard the valley.';
const input={phase:'initial' as const,sources:[source],baseline:['Silver Ravens'],attemptedText:'Mira Vale visits the Silver Ravens.',coverageCandidates:['Mira','Mira Vale','Silver Ravens','ash','Hidden Key','<bad>','MIRA VALE']};
test('coverage hints contain only visible phrases already in the activation input, longest names first',async()=>{
 const result=await assistRecoveryKeywords(input,async request=>{
  expect(request.coveredClues).toEqual(['Mira Vale']);expect(validAssistPrompt(request)).toBe(true);
  expect(request.passages).toEqual([source]);expect(request.candidates).toEqual(input.baseline);
  return {text:'{"candidates":[]}'};
 });
 expect(result.words).toEqual(input.baseline);expect(result.evidence.coveredClues.terms).toBe(1);
 expect(JSON.stringify(result.evidence)).not.toContain('Mira');expect(result.evidence.proposalTarget).toBe(8);
 expect(assistInstruction).toContain('Return at most 8');
});
test('coverage is bounded, cannot exclude untried clues, and older prompt shapes still work',()=>{
 const names=Array.from({length:250},(_,i)=>'Name'+i),text=names.join(', ');
 const result=assistCoverage({...input,attemptedText:text,baseline:[],coverageCandidates:names},[text]);
 expect(result.words.length).toBe(160);expect(result.evidence.truncated).toBe(true);expect(result.evidence.characters).toBeLessThanOrEqual(6000);
 expect(assistCoverage({...input,coverageCandidates:['ash']},[source]).words).toEqual([]);
 const prompt={phase:'initial',passages:[source],candidates:[]};expect(validAssistPrompt(prompt)).toBe(true);
 for(const coveredClues of [null,names,['<bad>'],Array(100).fill('x'.repeat(100))])expect(validAssistPrompt({...prompt,coveredClues})).toBe(false);
});
test('reported success and timeout metrics survive without provider blobs or reasoning text',async()=>{
 const telemetry:any={requestedReasoningSource:'inherit',generationElapsedMs:1234,usage:{promptTokens:100,reasoningTokens:12,provider_raw:'secret'},reasoning:'private',error:'secret'};
 const result=await assistRecoveryKeywords(input,async()=>({text:'{"candidates":[]}',telemetry}));
 expect(result.evidence.telemetry).toEqual({requestedReasoningSource:'inherit',generationElapsedMs:1234,usage:{promptTokens:100,reasoningTokens:12}});
 const failed=await assistRecoveryKeywords(input,async()=>{throw Object.assign(Error('secret'),{code:'timeout',telemetry});});
 expect(failed.words).toEqual(input.baseline);expect(failed.evidence.telemetry).toEqual(result.evidence.telemetry);
 expect(JSON.stringify(failed.evidence)).not.toMatch(/secret|private/);
});
test('slight overgeneration keeps valid evidence instead of discarding the whole answer',async()=>{
 const terms=Array.from({length:9},(_,i)=>'Ash'+i),text='Mira is a friend of '+terms.join(', ')+'.';
 const candidates=terms.map(term=>({term,quote:term,category:'character',settingSpecific:true,evidence:5,trigger:4,importance:4,connection:{kind:'person-reference',anchor:'Mira',quote:'Mira is a friend',explanation:'Mira is identified as a friend of this person.'}}));
 const result=await assistRecoveryKeywords({...input,sources:[text],attemptedText:'',coverageCandidates:[]},async()=>({text:JSON.stringify({candidates})}));
 expect(result.words).toEqual([...input.baseline,...terms]);expect(result.evidence.overTargetCandidates).toBe(1);
});
