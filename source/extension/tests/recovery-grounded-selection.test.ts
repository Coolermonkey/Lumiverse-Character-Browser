import {test,expect} from 'bun:test';
import {appendGroundedLoreLeads} from '../shared/recovery-grounded-selection';
import {createRecoveryEvidenceMap,planEvidence,observeEvidence,recordEvidenceAttempt} from '../shared/recovery-evidence-map';
import {planEvidenceRecovery} from '../shared/recovery-planner';

const text="Mira: Alder's cousin, a trusted visitor to the port.\n\nThe Lanterns – Independent Dockworkers' Society\n\nA student-run Book Club meets weekly for readings.";
const source={id:'seen',kind:'observed-lore',text};
const plan=(words:string[]=[])=>({...planEvidence(createRecoveryEvidenceMap(),{phase:'initial',baseline:words}),sources:[source]});

test('grounded names and groups append after the unchanged original words, with literal trace witnesses',()=>{
 const original=plan(['Protected Name','Trusted Place']),result=appendGroundedLoreLeads(original,'initial','');
 expect(result.words.slice(0,original.words.length)).toEqual(original.words);
 expect(result.words).toContain('Mira');expect(result.words).toContain('The Lanterns');expect(result.words).toContain('Book Club');
 expect(original.words).toEqual(['Protected Name','Trusted Place']);expect(original.selectedNodes).toHaveLength(0);
 for(const node of result.selectedNodes){const mention=node.mentions[0];expect(text.slice(mention.offset,mention.offset+node.term.length)).toBe(node.term);expect(text).toContain(mention.quote);expect(mention.quote).toContain(node.term);}
 expect(result.remaining).toEqual(original.remaining);
 expect(JSON.stringify(result.evidence.groundedLeads)).not.toMatch(/Mira|Alder|Lanterns|Book Club/);
});

test('saturated word, character and addition budgets never replace a prior clue or populate the legacy queue',()=>{
 const full=plan(Array.from({length:120},(_,i)=>'Protected'+i)),before=JSON.stringify(full);
 expect(appendGroundedLoreLeads(full,'initial','').words).toEqual(full.words);expect(JSON.stringify(full)).toBe(before);
 const characters=plan(Array.from({length:60},(_,i)=>('P'+i).padEnd(98,'x')));expect(characters.words.join(', ').length).toBe(5998);expect(appendGroundedLoreLeads(characters,'initial','').words).toEqual(characters.words);
 const quota=plan(['Existing']);quota.evidence.added=24;const result=appendGroundedLoreLeads(quota,'initial','');expect(result.words).toEqual(['Existing']);expect(result.remaining).toEqual(quota.remaining);expect(result.evidence.groundedLeads!.deferred).toBeGreaterThan(0);
});

test('a short attempted group does not cover its longer authored name, while full attempted clues are skipped',()=>{
 const result=appendGroundedLoreLeads(plan(['Other Name']),'follow-up','Lanterns, Mira, Book Club');
 expect(result.words).toContain('The Lanterns');expect(result.words).not.toContain('Mira');expect(result.words).not.toContain('Book Club');
 const covered=appendGroundedLoreLeads(plan(['The Lanterns','Mira','Book Club']),'follow-up','');expect(covered.words).toEqual(['The Lanterns','Mira','Book Club']);
});

test('existing native selections retain priority over new grounded leads in the real planner',async()=>{
 const baseline=Array.from({length:118},(_,i)=>'Protected'+i),candidates=[{term:'Harbor Guild',kind:'group' as const,priority:4},{term:'Birch Guild',kind:'group' as const,priority:4}],sources=[source,{id:'harbor',kind:'observed-lore',text:'Harbor Guild guards the northern ferries.'},{id:'birch',kind:'observed-lore',text:'Birch Guild guards the southern ferries.'}];
 const reference=createRecoveryEvidenceMap();observeEvidence(reference,{phase:'initial',sources,candidates});const old=planEvidence(reference,{phase:'initial',baseline,attemptedText:'',excludeModel:true});
 const result=await planEvidenceRecovery({map:createRecoveryEvidenceMap(),phase:'initial',sources,candidates,baseline,attemptedText:''});
 expect(old.words).toHaveLength(120);expect(result.words).toEqual(old.words);expect(result.words).toHaveLength(120);
});

test('overflow is reconsidered from cumulative source on follow-up without entering the native carry queue',async()=>{
 const map=createRecoveryEvidenceMap(),baseline=Array.from({length:120},(_,i)=>'Protected'+i);
 const first=await planEvidenceRecovery({map,phase:'initial',sources:[source],baseline,attemptedText:''});expect(first.words).toEqual(baseline);
 recordEvidenceAttempt(map,{index:1,words:first.words,input:first.words.join(', ')});
 const next=await planEvidenceRecovery({map,phase:'follow-up',sources:[],baseline:['Later Protected'],attemptedText:first.words.join(', ')});
 expect(next.words[0]).toBe('Later Protected');expect(next.words).toContain('The Lanterns');expect(next.words).toContain('Book Club');expect(next.words).toContain('Mira');
});

test('the model receives the complete protected plan and cannot replace new grounded names',async()=>{
 const extra={id:'model-lead',kind:'observed-lore',text:'Captain Alder leads the fleet and answers to the harborwarden.'};
 const result=await planEvidenceRecovery({map:createRecoveryEvidenceMap(),phase:'initial',sources:[source,extra],baseline:['Protected Name'],attemptedText:'',generate:async request=>{
  expect(request.task).toBe('connect-observed-passages-v1');if(request.task!=='connect-observed-passages-v1')throw Error('Unexpected task');
  expect(request.protectedTerms).toContain('Protected Name');expect(request.protectedTerms).toContain('Mira');expect(request.protectedTerms).toContain('Book Club');
  const passage=request.passages.find(p=>p.sourceId==='model-lead')!;
  return {text:JSON.stringify({nodes:[{term:'harborwarden',kind:'role',anchor:'Alder',citations:[{passageId:passage.id,quote:passage.text}],relationship:'Alder answers to this named local authority.'}]})};
 }});
 expect(result.words).toContain('Mira');expect(result.words).toContain('harborwarden');expect(result.evidence.groundedLeads!.added).toBeGreaterThan(0);expect(result.assistEvidence).toMatchObject({added:1,omittedBaseline:0});
});

test('arbitrary reference metadata is never used to add a clue',()=>{
 const original=plan(['Protected']);const injected={...original,referenceBooks:[{key:'Hidden Person',content:'Hidden Person: Mira\'s sister.'}]} as any;
 const result=appendGroundedLoreLeads(injected,'initial','');expect(result.words).not.toContain('Hidden Person');
});
