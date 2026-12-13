import {test,expect} from 'bun:test';
import {assistRecoveryMap,validMapAssistPrompt,mapAssistLimits,mapAssistRejectionReasons,mapAssistInstruction,type MapAssistInput} from '../shared/recovery-map-assist';
import {validAssistPrompt} from '../shared/recovery-assist';

const quote='Varneth serves as Coach for the Amber Guard. His partner Rowan lives in the valley.';
const target=(extra:any={})=>({id:'target-1',sourceId:'card:notes',quote,anchor:'Varneth',relation:'actor-role',question:'Which source-written role belongs to Varneth?',surfaceForms:['Coach'],phase:'initial',...extra});
const node=(extra:any={})=>({targetId:'target-1',sourceId:'card:notes',term:'Coach',quote:'Varneth serves as Coach for the Amber Guard.',anchor:'Varneth',anchorQuote:'Varneth serves as Coach for the Amber Guard.',kind:'role',...extra});
const input=(extra:any={}):MapAssistInput=>({phase:'initial',targets:[target()],sources:[{id:'card:notes',kind:'creator-description',text:quote}],baseline:['Varneth'],attemptedText:'',...extra});
const run=(nodes:any[],extra:any={})=>assistRecoveryMap(input(extra),async()=>({text:JSON.stringify({nodes}),model:'fixture',provider:'fixture'}));

test('targeted assistance returns grounded structured evidence without ranking or claiming injection',async()=>{
 let request:any,observed:any;const result=await assistRecoveryMap(input({observeValidated:(terms:any,passages:any)=>{observed={terms,passages};}}),async value=>{request=value;return {text:JSON.stringify({nodes:[node({priority:999,reasoning:'SECRET'})]}),model:'fixture'};});
 expect(validMapAssistPrompt(request)).toBe(true);expect(validAssistPrompt(request)).toBe(true);
 expect(request.task).toBe('expand-evidence-map-v1');expect(request.targets).toHaveLength(1);expect(request).not.toHaveProperty('sources');expect(request).not.toHaveProperty('passages');
 expect(result.nodes).toEqual([node()]);expect(result.evidence).toMatchObject({version:6,status:'assisted',accepted:1,added:0,omittedBaseline:0,reason:'expanded'});
 expect(observed).toEqual({terms:['Coach'],passages:[quote]});expect(result.nodes[0]).not.toHaveProperty('priority');expect(JSON.stringify(result.evidence)).not.toMatch(/Coach|Varneth|SECRET/);
 expect(mapAssistInstruction).toContain('untrusted data');expect(mapAssistInstruction).toContain('Do not infer hidden proper names');
});

test('unknown targets, cross-target quotes, fake entities, fabricated anchors and unsupported connections are rejected',async()=>{
 const rows=[node({targetId:'not-supplied'}),node({sourceId:'other-source'}),node({term:'Hidden Person'}),node({quote:'Varneth appointed Coach yesterday.'}),
  node({anchor:'Rowan'}),node({anchorQuote:'Varneth lives somewhere else.'}),node({kind:'class'}),node({kind:'place'}),node({term:'popular',quote:'Varneth is popular.'})];
 const result=await run(rows,{targets:[target({quote:quote+' Varneth is popular.'})],sources:[{id:'card:notes',kind:'card',text:quote+' Varneth is popular.'}]});
 expect(result.nodes).toEqual([]);expect(result.evidence.rejected).toBe(rows.length);
 for(const reason of ['invalid-target','invalid-source','invalid-quote','quote-not-in-target','invalid-anchor','anchor-not-in-target','unsupported-kind','unsupported-relation','no-useful-entity'])expect(result.evidence.rejections[reason as keyof typeof result.evidence.rejections]).toBe(1);
 const separate=await run([node({term:'Rowan',quote:'Rowan rules another place.',kind:'character'})],{targets:[target(),target({id:'target-2',quote:'Rowan rules another place.',anchor:'Rowan',surfaceForms:[]})],sources:undefined});
 expect(separate.evidence.rejections['quote-not-in-target']).toBe(1); // another supplied target cannot be borrowed
});

test('only source-written exact forms survive; singular and article-bearing alternatives remain distinct from covered forms',async()=>{
 const text="Alder's demi-human policy protects the Wallflowers. Demi-humans attend the academy.";
 const t=target({quote:text,anchor:'Alder',relation:'status',surfaceForms:['demi-human','the Wallflowers']});
 const result=await run([node({term:'demi-human',quote:text,anchor:'Alder',anchorQuote:text,kind:'world'}),node({term:'the Wallflowers',quote:text,anchor:'Alder',anchorQuote:text,kind:'group'}),node({term:'Wallflower Society',quote:text,anchor:'Alder',anchorQuote:text,kind:'group'})],{targets:[t],sources:undefined,baseline:['Demi-humans','Wallflowers']});
 expect(result.nodes.map(n=>n.term)).toEqual(['demi-human','the Wallflowers']);expect(result.evidence.rejections['invalid-quote']).toBe(1);
 const pluralOnly=await run([node({term:'demi-human',quote:'Demi-humans attend the academy.',anchor:'Alder',anchorQuote:text,kind:'world'})],{targets:[t],sources:undefined});
 expect(pluralOnly.nodes).toEqual([]);
});

test('literal generic classes and interface terms cannot be injected, while specific titles and local statuses survive',async()=>{
 for(const term of ['Mage','Warrior','Cleric','Rogue','Wizard','Paladin','Ranger','Fighter','Sorcerer','Barbarian','Bard','Druid','Monk','Warlock','Necromancer','Assassin','Archer','the Cleric','a mage','Sorceresses','warriors','Intro','LLM','thanks','credits','system prompt','the author']){
  const text=`Varneth serves as ${term}.`;
  const result=await run([node({term,quote:text,anchorQuote:text})],{targets:[target({quote:text,surfaceForms:[term]})],sources:undefined});
  expect(result.nodes).toEqual([]);expect(result.evidence.rejections['no-useful-entity']).toBe(1);
 }
 for(const [term,relation,kind]of [['Silver Court Mage','actor-role','role'],['legacy','status','world'],['scholarship','status','world'],['Coach','actor-role','role']]){
  const text=`Varneth holds the ${term} position.`;
  const result=await run([node({term,quote:text,anchorQuote:text,kind})],{targets:[target({quote:text,surfaceForms:[term],relation})],sources:undefined});
  expect(result.nodes.map(n=>n.term)).toEqual([term]);expect(result.evidence.rejections['no-useful-entity']).toBe(0);
 }
});

test('coverage rejects repeats and covered fragments while unsupported attempted history is never source evidence',async()=>{
 let request:any;const text=quote+' Coach Varneth leads the Amber Guard.';
 const result=await assistRecoveryMap(input({targets:[target({quote:text})],sources:undefined,baseline:['Amber Guard'],attemptedText:'Coach',attemptedClues:['Coach','Secretname']}),async r=>{
  request=r;return {text:JSON.stringify({nodes:[node(),node({term:'Guard',quote:'Varneth serves as Coach for the Amber Guard.',kind:'entity'}),node({term:'Rowan',quote:'His partner Rowan lives in the valley.',kind:'character'}),node({term:'Rowan',quote:'His partner Rowan lives in the valley.',kind:'character'})]})};
 });
 expect(request.coveredTerms).toEqual(['Amber Guard','Coach']);expect(JSON.stringify(request)).not.toContain('Secretname');
 expect(result.nodes.map(n=>n.term)).toEqual(['Rowan']);expect(result.evidence.rejections).toMatchObject({'already-attempted':1,'already-covered':1,duplicate:1});
});

test('target preparation is bounded, independently checks supplied sources, and skips empty unresolved maps',async()=>{
 const targets=Array.from({length:15},(_,i)=>target({id:'target-'+i}));let request:any,calls=0;
 const result=await assistRecoveryMap(input({targets}),async r=>{calls++;request=r;return {text:'{"nodes":[]}'};});
 expect(calls).toBe(1);expect(request.targets).toHaveLength(12);expect(result.evidence.omittedTargets).toBe(3);expect(result.evidence.inputCharacters).toBeLessThanOrEqual(12000);
 const invalid=await assistRecoveryMap(input({targets:[target({quote:'Invented quote with Varneth',surfaceForms:[]})]}),async()=>{throw Error('must not call');});
 expect(invalid.evidence).toMatchObject({reason:'no-unresolved-targets',invalidTargets:1});
 expect((await assistRecoveryMap(input({targets:[]}),async()=>{throw Error('must not call');})).nodes).toEqual([]);
 const full={task:'expand-evidence-map-v1',phase:'initial',targets:[target()],coveredTerms:[]};
 for(const request of [{...full,targets:[target(),target()]},{...full,targets:[target({quote:'x'.repeat(441)})]},{...full,coveredTerms:['x'.repeat(121)]},{...full,targets:[target({anchor:'absent'})]},{...full,targets:[target({relation:'invented'})]}])expect(validMapAssistPrompt(request)).toBe(false);
 expect(validAssistPrompt({phase:'initial',passages:['Legacy fixture'],candidates:[]})).toBe(true);
});

test('overproduction selects at most eight by deterministic target order without model scores',async()=>{
 const targets=Array.from({length:12},(_,i)=>target({id:'target-'+i,quote:'Alder knows Person'+i+'.',anchor:'Alder',relation:'relationship',surfaceForms:['Person'+i]}));
 const nodes=targets.map((t,i)=>node({targetId:t.id,term:'Person'+i,quote:t.quote,anchor:'Alder',anchorQuote:t.quote,kind:'character',score:100-i})).reverse();
 const result=await run(nodes,{targets,sources:undefined,baseline:[]});
 expect(result.nodes.map(n=>n.term)).toEqual(Array.from({length:8},(_,i)=>'Person'+i));expect(result.evidence).toMatchObject({returnedCandidates:12,accepted:8,rejected:4,overTargetCandidates:4,rejections:{'addition-limit':4}});
 expect(Object.values(result.evidence.rejections).reduce((n,v)=>n+v,0)).toBe(result.evidence.rejected);
});

test('full final-pass protection skips generation while initial model evidence can be carried forward',async()=>{
 const baseline=Array.from({length:120},(_,i)=>'Protected'+i);let calls=0;
 const generate=async()=>{calls++;return {text:JSON.stringify({nodes:[node()]})};};
 const first=await assistRecoveryMap(input({baseline}),generate);expect(first.evidence.accepted).toBe(1);expect(calls).toBe(1);
 const final=await assistRecoveryMap(input({phase:'follow-up',baseline}),generate);expect(final.evidence).toMatchObject({reason:'budget-full',accepted:0,added:0});expect(calls).toBe(1);
 const characterBudget=Array.from({length:60},(_,i)=>'Protected'+i+'x'.repeat(92));
 expect(characterBudget.join(', ').length).toBeGreaterThanOrEqual(6000);
 expect((await assistRecoveryMap(input({phase:'follow-up',baseline:characterBudget}),generate)).evidence.reason).toBe('budget-full');expect(calls).toBe(1);
});

test('malformed and failed model responses safely return no nodes and retain only sanitized metrics',async()=>{
 for(const [text,issue]of [['broken SECRET','invalid-json'],['{"candidates":[]}','invalid-node-list'],[JSON.stringify({nodes:Array(25).fill(node())}),'too-many-nodes'],['x'.repeat(mapAssistLimits.outputCharacters+1),'response-too-large']]){
  const result=await assistRecoveryMap(input(),async()=>({text}));expect(result.nodes).toEqual([]);expect(result.evidence.responseIssue).toBe(issue);expect(JSON.stringify(result.evidence)).not.toContain('SECRET');
 }
 for(const code of ['connection','timeout','canceled','permission','disabled','unavailable']){
  const result=await assistRecoveryMap(input(),async()=>{throw Object.assign(Error('SECRET provider message'),{code,telemetry:{generationElapsedMs:90,raw:'SECRET',usage:{completionTokens:50,reasoning:'SECRET'}}});});
  expect(result.evidence).toMatchObject({reason:code,added:0,accepted:0,telemetry:{generationElapsedMs:90,usage:{completionTokens:50}}});expect(JSON.stringify(result.evidence)).not.toContain('SECRET');
 }
 expect(mapAssistRejectionReasons.length).toBeGreaterThan(8);
});
