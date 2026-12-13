import {test,expect} from 'bun:test';
import {appendGroundedRelationshipLeads,appendGroundedLoreLeads} from '../shared/recovery-grounded-selection';
import {createRecoveryEvidenceMap,planEvidence,recordEvidenceAttempt} from '../shared/recovery-evidence-map';
import {planEvidenceRecovery} from '../shared/recovery-planner';

const source={id:'relations',kind:'newly-recovered-lore',text:'Social Circle\nMira: Dislikes him for abandoning the crew.\nAlder: Trusts her with the ferry schedules.'};
const plan=(words:string[]=[])=>({...planEvidence(createRecoveryEvidenceMap(),{phase:'follow-up',baseline:words}),sources:[source]});

test('explicit relationship names append after all existing native and model words with literal witnesses',()=>{
 const original=plan(['Existing Native','Verified Model']),snapshot=structuredClone(original),result=appendGroundedRelationshipLeads(original,'follow-up','');
 expect(result.words.slice(0,original.words.length)).toEqual(original.words);expect(result.words).toContain('Mira');expect(result.words).toContain('Alder');expect(original).toEqual(snapshot);
 for(const node of result.selectedNodes){const mention=node.mentions[0];expect(source.text.slice(mention.offset,mention.offset+node.term.length)).toBe(node.term);expect(source.text).toContain(mention.quote);expect(mention.relation).toBe('relationship');}
 expect(JSON.stringify(result.evidence.relationshipLeads)).not.toMatch(/Mira|Alder|ferry|crew/);
});

test('relationship rescue cannot replace existing words or exceed original shared addition budgets',()=>{
 const full=plan(Array.from({length:120},(_,i)=>'Protected'+i)),characters=plan(Array.from({length:60},(_,i)=>('P'+i).padEnd(98,'x'))),quota=plan(['Existing']);quota.evidence.added=24;
 const exhausted=appendGroundedLoreLeads(plan(['Existing']),'follow-up','');exhausted.evidence.groundedLeads!.added=8;
 for(const prior of [full,characters,quota,exhausted]){const result=appendGroundedRelationshipLeads(prior,'follow-up','');expect(result.words).toEqual(prior.words);expect(result.remaining).toEqual(prior.remaining);expect(result.evidence.relationshipLeads!.deferred).toBeGreaterThan(0);}
});

test('attempted and selected names stay deduplicated and reference metadata is not evidence',()=>{
 expect(appendGroundedRelationshipLeads(plan(['Mira']),'follow-up','Alder').words).toEqual(['Mira']);
 const hidden={...plan(['Protected']),sources:[{...source,kind:'reference-key-cache'}]};
 expect(appendGroundedRelationshipLeads(hidden,'follow-up','').words).toEqual(['Protected']);
 expect(appendGroundedRelationshipLeads({...plan(['Protected']),sources:[{...source,text:'Likes: Chocolate. Dislikes: Rain.'}]},'follow-up','').words).toEqual(['Protected']);
});

test('follow-up delta paragraphs cannot fabricate a relationship section while raw source spacing is retained',()=>{
 const text='Social Circle\n\nMira: Dislikes him for abandoning the crew.';
 const fragmented={...plan(['Protected']),sources:[{...source,text}]};
 const rejected=appendGroundedRelationshipLeads(fragmented,'follow-up','');
 expect(rejected.words).toEqual(['Protected']);expect(rejected.evidence.relationshipLeads!.invalid).toBe(1);
 const contiguous={...fragmented,sources:[{...source,kind:'card-definition',text}]};
 expect(appendGroundedRelationshipLeads(contiguous,'follow-up','').words).toEqual(['Protected','Mira']);
 expect(appendGroundedRelationshipLeads(fragmented,'follow-up','',text).words).toEqual(['Protected','Mira']);
 const original='Social Circle\n\nAppearance: Tall and broad.\n\nMira: Dislikes him for abandoning the crew.';
 expect(appendGroundedRelationshipLeads(fragmented,'follow-up','',original).words).toEqual(['Protected']);
});

test('planner uses the full response only as continuity proof and never scans its unselected content',async()=>{
 const text='Social Circle\nKnown locally for keeping to himself.\n\nMira: Dislikes him for abandoning the crew.';
 const original=text+'\n\nConnections\nSecret Name: Distrusts her.';
 const result=await planEvidenceRecovery({map:createRecoveryEvidenceMap(),phase:'follow-up',sources:[{...source,text}],baseline:['Protected'],attemptedText:'',observedLore:original});
 expect(result.words).toContain('Mira');expect(result.words).not.toContain('Secret Name');expect(result.sources.some(s=>s.text.includes('Secret Name'))).toBe(false);
});

test('fresh model selections retain priority and are not reprompted with new rescue terms',async()=>{
 const extra={id:'model-lead',kind:'observed-lore',text:'Captain Rowan leads the fleet and answers to the harborwarden.'};let calls=0;
 const result=await planEvidenceRecovery({map:createRecoveryEvidenceMap(),phase:'follow-up',sources:[source,extra],baseline:['Protected Name'],attemptedText:'',generate:async request=>{
  calls++;expect(request.task).toBe('connect-observed-passages-v1');if(request.task!=='connect-observed-passages-v1')throw Error('Unexpected task');
  expect(request.protectedTerms).not.toContain('Mira');const passage=request.passages.find(p=>p.sourceId==='model-lead')!;
  return {text:JSON.stringify({nodes:[{term:'harborwarden',kind:'role',anchor:'Rowan',citations:[{passageId:passage.id,quote:passage.text}],relationship:'Rowan answers to this local authority.'}]})};
 }});
 expect(calls).toBe(1);expect(result.words).toContain('harborwarden');expect(result.words).toContain('Mira');expect(result.words.indexOf('harborwarden')).toBeLessThan(result.words.indexOf('Mira'));expect(result.assistEvidence).toMatchObject({added:1,omittedBaseline:0});expect(result.evidence.relationshipLeads!.added).toBeGreaterThan(0);
});

test('unselected relationships are rescanned from cumulative observed text without crowding carry queues',async()=>{
 const map=createRecoveryEvidenceMap(),baseline=Array.from({length:120},(_,i)=>'Protected'+i);
 const first=await planEvidenceRecovery({map,phase:'initial',sources:[source],baseline,attemptedText:''});expect(first.words).toEqual(baseline);expect(first.remaining.some(r=>r.term==='Mira')).toBe(false);
 recordEvidenceAttempt(map,{index:1,words:first.words,input:first.words.join(', ')});
 const second=await planEvidenceRecovery({map,phase:'follow-up',sources:[],baseline:['Later Protected'],attemptedText:first.words.join(', ')});
 expect(second.words[0]).toBe('Later Protected');expect(second.words).toContain('Mira');expect(second.words).toContain('Alder');
});
