import {test,expect} from 'bun:test';
import {prepareCrossPassageAssist,assistCrossPassageRecovery,validCrossPassageAssistPrompt,crossPassageAssistLimits} from '../shared/recovery-cross-passage-assist';
import {createRecoveryEvidenceMap,observeEvidence,addCrossPassageEvidence} from '../shared/recovery-evidence-map';
const sources=[{id:'card:one',kind:'greeting-1',text:'Alder leads the Cerulean Fleet.'},{id:'lore:one',kind:'observed-lore',text:'The Cerulean Fleet answers to the harborwarden at Dunmere.'}];
const base={phase:'initial' as const,sources,baseline:['Alder'],attemptedText:'Alder steps aboard.'};
function node(request:any,term='harborwarden'){return {term,kind:'role',anchor:'Alder',citations:request.passages.map((p:any)=>({passageId:p.id,quote:p.text})),relationship:'Alder leads the fleet, which answers to this local authority.'};}
const fixture=(fn:(request:any)=>any)=>async(request:any)=>({text:JSON.stringify({nodes:fn(request)}),model:'fixture-model',provider:'fixture-provider'});

test('short observed sources support a cross-source connection and independent map insertion',async()=>{
 const prepared=prepareCrossPassageAssist(base);expect(prepared.reason).toBe('ready');expect(validCrossPassageAssistPrompt(prepared.prompt)).toBe(true);expect(prepared.prompt!.passages).toHaveLength(2);
 const result=await assistCrossPassageRecovery(base,fixture(r=>[node(r)]));expect(result.nodes.map(n=>n.term)).toEqual(['harborwarden']);expect(result.evidence).toMatchObject({status:'assisted',accepted:1,added:0,crossPassageAccepted:1,crossSourceAccepted:1,model:'fixture-model'});
 const map=createRecoveryEvidenceMap();observeEvidence(map,{phase:'initial',sources});expect(addCrossPassageEvidence(map,result.nodes)).toEqual({accepted:1,rejected:0});
 expect(map.nodes.find(n=>n.term==='harborwarden')?.connections?.[0].citations).toHaveLength(2);
 const tampered=structuredClone(result.nodes);tampered[0].citations[0].sourceOffset++;expect(addCrossPassageEvidence(map,tampered)).toEqual({accepted:0,rejected:1});
});

test('wrong source, invented composite names and ungrounded anchors are rejected',async()=>{
 const result=await assistCrossPassageRecovery(base,fixture(r=>{
  const good=node(r);return [{...good,citations:[{passageId:r.passages[0].id,quote:r.passages[1].text}]},{...good,term:'Alder Dunmere'},{...good,anchor:'Hidden Name'},{...good,citations:[{passageId:'missing',quote:'harborwarden'}]}];
 }));expect(result.nodes).toEqual([]);expect(result.evidence.rejections).toMatchObject({'quote-not-in-passage':1,'term-not-in-quote':1,'anchor-not-in-citations':1,'invalid-source':1});
});

test('actual complete input rejects covered phrases but retains a written longer form',async()=>{
 const input={...base,sources:[{id:'s',kind:'observed-lore',text:'Alder serves the Crown and the Crown of Ash. A Mage is a generic class.'}],attemptedText:'Alder serves the Crown.',baseline:['Alder']};
 const result=await assistCrossPassageRecovery(input,fixture(r=>['Crown','Crown of Ash','Mage'].map(term=>({...node(r,term),kind:'group'}))));
 expect(result.nodes.map(n=>n.term)).toEqual(['Crown of Ash']);expect(result.evidence.rejections).toMatchObject({'already-attempted':1,'no-useful-entity':1});
});

test('whole-source coverage skips without a model call, but covered anchors never suppress a new lowercase phrase',async()=>{
 let calls=0;const generate=fixture(r=>{calls++;return [node(r)];});
 const skip=await assistCrossPassageRecovery({...base,attemptedText:sources.map(s=>s.text).join('\n')},generate);expect(skip.evidence.reason).toBe('no-untried-context');expect(calls).toBe(0);
 const next=await assistCrossPassageRecovery({...base,attemptedText:'Alder, Cerulean Fleet, Dunmere'},generate);expect(calls).toBe(1);expect(next.nodes.map(n=>n.term)).toEqual(['harborwarden']);
 const noCapacity=await assistCrossPassageRecovery({...base,phase:'follow-up',capacity:0},generate);expect(noCapacity.evidence.reason).toBe('no-capacity');expect(calls).toBe(1);
});

test('overlapping covered fragments do not mark an untried complete alias as fully attempted',()=>{
 const p=prepareCrossPassageAssist({...base,sources:[{id:'s',kind:'observed-lore',text:'the crimson circle'}],attemptedText:'the crimson; elsewhere crimson circle',coverageCandidates:['the crimson','crimson circle']});
 expect(p.reason).toBe('ready');expect(p.prompt!.passages[0].fullyAttempted).toBe(false);expect(validCrossPassageAssistPrompt(p.prompt)).toBe(true);
});

test('a clipped citation cannot borrow a complete term or anchor from elsewhere',async()=>{
 for(const clipAnchor of [true,false]){
  const text=clipAnchor?'ZephyrAlder leads the Harbor Guild. Alder is elsewhere.':'SirAlder leads Harbor Guild. Elsewhere Alder trades fish.';
  const result=await assistCrossPassageRecovery({...base,sources:[{id:'s',kind:'observed-lore',text}],baseline:[],attemptedText:''},fixture(r=>[{term:clipAnchor?'Harbor Guild':'Alder',kind:'entity',anchor:clipAnchor?'Alder':'Harbor Guild',citations:[{passageId:r.passages[0].id,quote:clipAnchor?'Alder leads the Harbor Guild':'Alder leads Harbor Guild.'}],relationship:'This quoted actor leads the named guild.'}]));
  expect(result.nodes).toEqual([]);expect(result.evidence.rejections[clipAnchor?'anchor-not-in-citations':'term-not-in-quote']).toBe(1);
 }
});

test('context is bounded and every sampled passage remains a literal contiguous source slice',()=>{
 const lots=Array.from({length:16},(_,i)=>({id:'s'+i,kind:i%2?'greeting-1':'observed-lore',text:Array.from({length:900},(_,j)=>`Person${i} holds position ${j} in their village. `).join('')}));
 const result=prepareCrossPassageAssist({...base,sources:lots,attemptedText:''});expect(validCrossPassageAssistPrompt(result.prompt)).toBe(true);expect(result.evidence.contextCharacters).toBeLessThanOrEqual(56000);expect(result.evidence.sampled).toBe(true);expect(new Set(result.prompt!.passages.map(p=>p.sourceId)).size).toBe(lots.length);
 for(const p of result.prompt!.passages)expect(lots.find(s=>s.id===p.sourceId)!.text.slice(p.sourceOffset,p.sourceOffset+p.text.length)).toBe(p.text);
 expect(result.prompt!.passages.length).toBeLessThanOrEqual(crossPassageAssistLimits.passages);
});

test('empty/rejected responses retain model identity and no raw proposal prose enters diagnostic evidence',async()=>{
 const result=await assistCrossPassageRecovery({...base,attemptedText:'_harborwarden_'},fixture(r=>[node(r)]));expect(result.evidence).toMatchObject({model:'fixture-model',provider:'fixture-provider',accepted:0,reason:'no-valid-connections'});
 expect(JSON.stringify(result.evidence)).not.toContain('Alder leads the fleet');expect(JSON.stringify(result.evidence)).not.toContain('harborwarden');
 const missing=await assistCrossPassageRecovery(base,async()=>{throw Object.assign(Error('PRIVATE ERROR'),{code:'timeout'});});expect(missing.evidence.reason).toBe('timeout');expect(JSON.stringify(missing.evidence)).not.toContain('PRIVATE');
});

test('response cap accepts at most eight independent source-written proposals',async()=>{
 const names=Array.from({length:10},(_,i)=>'Guild'+i),text='Alder serves '+names.join(', ')+'.';
 const result=await assistCrossPassageRecovery({...base,sources:[{id:'s',kind:'observed-lore',text}]},fixture(r=>names.map(term=>({...node(r,term),kind:'group'}))));
 expect(result.nodes).toHaveLength(8);expect(result.evidence.rejections['addition-limit']).toBe(2);
});
