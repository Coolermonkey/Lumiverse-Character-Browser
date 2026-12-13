import {test,expect} from 'bun:test';
import {planEvidenceRecovery} from '../shared/recovery-planner';
import {createRecoveryEvidenceMap,recordEvidenceAttempt} from '../shared/recovery-evidence-map';

const text='Captain Alder leads the fleet and answers to the harborwarden.';
const source={id:'card:notes',kind:'creator-description',text};
function response(request:any){
 const passage=request.passages.find((passage:any)=>passage.text.includes('harborwarden'));
 expect(passage).toBeDefined();
 return {text:JSON.stringify({nodes:[{term:'harborwarden',kind:'role',anchor:'Alder',citations:[{passageId:passage.id,quote:passage.text}],relationship:'Alder answers to this locally specified authority.'}]}),model:'fixture'};
}

test('planner keeps protected clues and counts only selected grounded model additions',async()=>{
 const map=createRecoveryEvidenceMap(),requests:any[]=[];
 const result=await planEvidenceRecovery({map,phase:'initial',sources:[source],candidates:[{term:'Alder',kind:'character',priority:5}],baseline:['Alder'],attemptedText:'',generate:async request=>{requests.push(request);return response(request);}});
 expect(requests).toHaveLength(1);expect(result.words[0]).toBe('Alder');expect(result.words).toContain('harborwarden');
 expect(result.assistEvidence).toMatchObject({status:'assisted',accepted:1,added:1,deferred:0,omittedBaseline:0});
 expect(map.nodes.find(n=>n.term==='harborwarden')?.origins).toContain('model');
});

test('model evidence survives a full initial budget and can be selected from the cumulative map on pass two',async()=>{
 const map=createRecoveryEvidenceMap(),baseline=Array.from({length:120},(_,i)=>'Protected'+i);
 const first=await planEvidenceRecovery({map,phase:'initial',sources:[source],baseline,attemptedText:'',generate:async request=>response(request)});
 expect(first.words).toEqual(baseline);expect(first.assistEvidence).toMatchObject({accepted:1,added:0,deferred:1,omittedBaseline:0});
 recordEvidenceAttempt(map,{words:first.words,input:first.words.join(', '),index:1});
 const second=await planEvidenceRecovery({map,phase:'follow-up',sources:[],baseline:[],attemptedText:first.words.join(', ')});
 expect(second.words).toContain('harborwarden');expect(second.words).not.toContain('Protected0');expect(second.evidence.carried).toBeGreaterThan(0);
 expect(map.attempts).toHaveLength(1);
});

test('a later model call can resolve an earlier untried relationship without future or reference evidence',async()=>{
 const map=createRecoveryEvidenceMap(),baseline=Array.from({length:120},(_,i)=>'Protected'+i);
 const first=await planEvidenceRecovery({map,phase:'initial',sources:[source],baseline,attemptedText:''});
 recordEvidenceAttempt(map,{words:first.words,input:first.words.join(', '),index:1});
 let request:any;const second=await planEvidenceRecovery({map,phase:'follow-up',sources:[],baseline:[],attemptedText:first.words.join(', '),attemptedClues:first.words,generate:async value=>{request=value;return response(value);}});
 expect(request.phase).toBe('follow-up');expect(request.passages.some((t:any)=>t.text.includes('harborwarden'))).toBe(true);expect(second.words).toContain('harborwarden');
 expect(second.assistEvidence).toMatchObject({accepted:1,added:1});
 expect(JSON.stringify(request)).not.toMatch(/ReferenceOnly|FINAL_ONLY/);
});

test('prior model-only carry cannot displace saturated deterministic names or enter the legacy carry queue',async()=>{
 const baseline=Array.from({length:120},(_,i)=>'Protected'+i),map=createRecoveryEvidenceMap();
 const first=await planEvidenceRecovery({map,phase:'initial',sources:[source],baseline,attemptedText:'',generate:async request=>response(request)});
 expect(first.assistEvidence.deferred).toBe(1);expect(first.remaining.some(c=>c.term==='harborwarden')).toBe(false);
 recordEvidenceAttempt(map,{words:first.words,input:first.words.join(', '),index:1});
 const names='Ash Birch Cedar Dogwood Elm Fir Ginkgo Hazel Ironwood Juniper Kauri Larch Maple Nutmeg Oak Pine Quince Rowan Spruce Tamarind Umber Vine Willow Xenia Yew Zelkova'.split(' ');
 const sources=names.map((name,i)=>({id:'new:'+i,kind:'newly-recovered-lore',text:`${name} Guild guards the northern ferries.`}));
 const candidates=names.map(name=>({term:name+' Guild',kind:'group' as const,priority:4}));
 const full=Array.from({length:100},(_,i)=>'FollowProtected'+i),fresh=createRecoveryEvidenceMap();
 const plainFirst=await planEvidenceRecovery({map:fresh,phase:'initial',sources:[source],baseline,attemptedText:''});
 expect(plainFirst.words).toEqual(first.words);
 recordEvidenceAttempt(fresh,{words:plainFirst.words,input:plainFirst.words.join(', '),index:1});
 const expected=await planEvidenceRecovery({map:fresh,phase:'follow-up',sources,candidates,baseline:full,attemptedText:first.words.join(', ')});
 const actual=await planEvidenceRecovery({map,phase:'follow-up',sources,candidates,baseline:full,attemptedText:first.words.join(', ')});
 expect(expected.words).toHaveLength(120);expect(actual.words).toHaveLength(120);
 expect(actual.words).toEqual(expected.words);expect(actual.words).not.toContain('harborwarden');
 expect(actual.remaining.some(c=>c.term==='harborwarden')).toBe(false);
});

test('a model promotion cannot alter the rank or kind of a shared deterministic node',async()=>{
 const map=createRecoveryEvidenceMap(),full=Array.from({length:120},(_,i)=>'Protected'+i);
 await planEvidenceRecovery({map,phase:'initial',sources:[source],candidates:[{term:'harborwarden',kind:'other'}],baseline:full,attemptedText:'',generate:async request=>response(request)});
 expect(map.nodes.find(n=>n.term==='harborwarden')?.nativeState).toMatchObject({kind:'other',autoSelect:false});
 const later=await planEvidenceRecovery({map,phase:'follow-up',sources:[],baseline:full,attemptedText:''});
 expect(later.words).toEqual(full);expect(later.remaining.some(c=>c.term==='harborwarden')).toBe(false);
});

test('a model-first spelling cannot replace the later native literal or suppress native discovery',async()=>{
 const full=Array.from({length:120},(_,i)=>'Protected'+i),firstSource={id:'old',kind:'creator-description',text:'Alder writes about ZEPHYR in his notebook.'};
 const maps=[createRecoveryEvidenceMap(),createRecoveryEvidenceMap()];
 for(let i=0;i<maps.length;i++){
  const first=await planEvidenceRecovery({map:maps[i],phase:'initial',sources:[firstSource],baseline:full,attemptedText:'Alder, Mira',...(i?{generate:async(request:any)=>({text:JSON.stringify({nodes:[{term:'ZEPHYR',kind:'character',anchor:'Alder',citations:[{passageId:request.passages[0].id,quote:firstSource.text}],relationship:'Alder writes about this named person in his notebook.'}]})})}:{})});
  expect(first.words).toEqual(full);recordEvidenceAttempt(maps[i],{words:first.words,input:'Alder, Mira\n'+first.words.join(', '),index:1});
 }
 expect(maps[1].nodes.find(n=>n.term==='ZEPHYR')?.nativeState).toBeUndefined();
 const results=[];for(const map of maps)results.push(await planEvidenceRecovery({map,phase:'follow-up',sources:[{id:'new',kind:'newly-recovered-lore',text:'Zephyr is a friend of Mira.'}],candidates:[{term:'Zephyr',kind:'entity',priority:1}],baseline:[],attemptedText:'Alder, Mira\n'+full.join(', ')}));
 expect(results[0].words).toEqual(['Zephyr']);expect(results[1].words).toEqual(results[0].words);
 expect(maps[1].nodes.find(n=>n.term==='ZEPHYR')?.nativeState).toMatchObject({term:'Zephyr',kind:'entity',autoSelect:true});
});

test('model failure leaves the same deterministic plan and preserves reference isolation',async()=>{
 const plans=[];
 for(const reference of ['ReferenceOnlyAlpha','ReferenceOnlyOmega']){
  const map=createRecoveryEvidenceMap();
  plans.push(await planEvidenceRecovery({map,phase:'initial',sources:[source],baseline:['Alder'],attemptedText:'',referenceBooks:[{key:reference,content:reference}],generate:async request=>{expect(JSON.stringify(request)).not.toContain(reference);throw Object.assign(Error('PRIVATE provider body'),{code:'timeout'});}} as any));
 }
 const plain=await planEvidenceRecovery({map:createRecoveryEvidenceMap(),phase:'initial',sources:[source],baseline:['Alder'],attemptedText:''});
 expect(plans[0].words).toEqual(plain.words);expect(plans[1].words).toEqual(plain.words);
 expect(plans[0].assistEvidence).toMatchObject({status:'fallback',reason:'timeout',added:0,omittedBaseline:0});expect(JSON.stringify(plans[0].assistEvidence)).not.toContain('PRIVATE');
});

test('unexpected map failure keeps the protected baseline and hides exception details',async()=>{
 const map=createRecoveryEvidenceMap();
 await planEvidenceRecovery({map,phase:'initial',sources:[source],baseline:['Alder'],attemptedText:''});
 const broken={id:'broken',kind:'observed-lore',get text(){throw Error('PRIVATE internal source detail');}};
 const result=await planEvidenceRecovery({map,phase:'follow-up',sources:[broken],baseline:['Protected Name','Other Name'],attemptedText:''});
 expect(result.words).toEqual(['Protected Name','Other Name']);expect(result.evidence).toMatchObject({status:'fallback',reason:'planner-failed'});
 expect(map.sources).toEqual([]);expect(map.nodes).toEqual([]);expect(map.targets).toEqual([]);expect(JSON.stringify(result)).not.toContain('PRIVATE');
});
