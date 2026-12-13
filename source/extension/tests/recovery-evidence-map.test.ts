import {test,expect} from 'bun:test';
import {createRecoveryEvidenceMap,observeEvidence,planEvidence,recordEvidenceAttempt,addModelEvidence,evidenceMapLimits} from '../shared/recovery-evidence-map';
import {validMapAssistPrompt} from '../shared/recovery-map-assist';
const source=(text:string,id='source')=>({id,kind:'greeting-1',text});

test('contextual actors, local places and statuses are grounded without card-specific rules',()=>{
 const map=createRecoveryEvidenceMap(),text='Coach arranged the expedition. Merin studies in the library and fears losing her scholarship.';
 observeEvidence(map,{phase:'initial',sources:[source(text)],candidates:[{term:'Merin'}]});
 const plan=planEvidence(map,{phase:'initial',baseline:['Merin']});
 expect(plan.words).toEqual(expect.arrayContaining(['Merin','Coach','library','scholarship']));
 for(const node of plan.selectedNodes)expect(node.mentions.some(m=>text.includes(m.quote)&&m.quote.includes(node.term))).toBe(true);
 expect(plan.targets.some(t=>t.anchor==='Merin'&&t.relation==='location')).toBe(true);
 expect(validMapAssistPrompt({task:'expand-evidence-map-v1',phase:'initial',targets:plan.targets,coveredTerms:plan.words})).toBe(true);
});

test('profession lists, transport coaches, boilerplate and literal scanner fragments are not promoted',()=>{
 const texts=['Available classes: Warrior, Mage, Cleric, Rogue. Occupations: teacher, baker, coach.','They rode a coach bus through the valley.','A library is a room in a building.','JOIN THE MISFIT TAVERN DISCORD. CREATOR NOTES. An A-Rank Mage. He does not control of gravity allows him.','brickAlley Wall Pin matMidnight Gym Lock-In pinnedHer Den','Solo Intro, Lazy Girl, Impress the Sister, Fluff.'];
 const map=createRecoveryEvidenceMap();
 observeEvidence(map,{phase:'initial',sources:texts.map((text,i)=>source(text,String(i))),candidates:['Warrior','Mage','Cleric','Rogue','coach','teacher','JOIN THE MISFIT TAVERN DISCORD','CREATOR NOTES','An A-Rank Mage','He does not','of gravity allows him','Alley Wall Pin','Midnight Gym Lock-In','Her Den','Fluff'].map(term=>({term}))});
 expect(planEvidence(map,{phase:'initial',baseline:[]}).words).toEqual([]);
});

test('multiword intro and explicit scene-tag lists do not become relational entities',()=>{
 const map=createRecoveryEvidenceMap();
 observeEvidence(map,{phase:'initial',sources:[source('Opening 2: A Family Dinner\nSolo Intro, Lazy Girl, Impress the Sister, Fluff\nThese are the scene tags, not people.')],candidates:['Solo Intro','Fluff','Sister'].map(term=>({term}))});
 expect(planEvidence(map,{phase:'initial',baseline:[]}).words).toEqual([]);
 const actual=createRecoveryEvidenceMap();observeEvidence(actual,{phase:'initial',sources:[source('Mira is the sister of Alwen.')],candidates:[{term:'Mira'},{term:'Alwen'}]});
 expect(planEvidence(actual,{phase:'initial',baseline:[]}).words).toEqual(expect.arrayContaining(['Mira','Alwen']));
});

test('observed singular/plural and articles survive without generating absent forms',()=>{
 const map=createRecoveryEvidenceMap();
 observeEvidence(map,{phase:'initial',sources:[source('Demi-humans are humans with animal traits and form fifteen percent of the population. A demi-human has equal rights. The Lanterns protect the valley. Lanterns meet here.')],candidates:[{term:'Demi-humans'},{term:'Lanterns'}]});
 const plan=planEvidence(map,{phase:'initial',baseline:['Demi-humans','Lanterns']});
 expect(plan.words).toContain('demi-human');expect(plan.words).toContain('The Lanterns');expect(plan.words).not.toContain('Lantern');
 recordEvidenceAttempt(map,{words:plan.words,input:plan.words.join(', '),index:1});
 expect(planEvidence(map,{phase:'follow-up',baseline:[]}).words).toEqual([]);
});

test('population variants can use activation coverage but creator/UI variants are not amplified',()=>{
 const map=createRecoveryEvidenceMap();
 observeEvidence(map,{phase:'initial',sources:[source('Demi-humans are humans with animal traits and form a minority population. A demi-human lives here. Intro. the LLM. thanks. Fluff. THE NICE REVIEWS. The Offer That Changed Everything.')],candidates:['Demi-humans','INTROS','LLM','THANKS','Fluffs','NICE REVIEWS','Offer That Changed Everything'].map(term=>({term}))});
 const plan=planEvidence(map,{phase:'initial',baseline:[],attemptedText:'Demi-humans, INTROS, LLM, THANKS, Fluffs, NICE REVIEWS, Offer That Changed Everything'});
 expect(plan.words).toContain('demi-human');expect(plan.words.filter(w=>w!=='demi-human')).toEqual([]);
});

test('fair literal source windows preserve tails and reserve capacity for newly returned lore',()=>{
 const map=createRecoveryEvidenceMap(),large=Array.from({length:4},(_,i)=>source(`Opening${i}. `+'quiet scenery '.repeat(20000)+` Tailmark${i} is a friend of Merin.`,'large'+i));
 observeEvidence(map,{phase:'initial',sources:[...large,source('Coach arranged the trip.','greeting')]});
 const first=planEvidence(map,{phase:'initial',baseline:[]});
 expect(first.evidence.sourceCharacters).toBeLessThanOrEqual(120000);expect(first.words).toContain('Coach');
 for(let i=0;i<4;i++)expect(first.sources.some(s=>s.text.includes(`Tailmark${i}`))).toBe(true);
 for(const s of first.sources)expect([...large,source('Coach arranged the trip.','greeting')].some(original=>original.text.includes(s.text))).toBe(true);
 observeEvidence(map,{phase:'follow-up',sources:[source('Merin has a friend among the fenfolk.','returned')],candidates:[{term:'Merin'}]});
 expect(planEvidence(map,{phase:'follow-up',baseline:[]}).targets.some(t=>t.sourceId==='returned')).toBe(true);
});

test('an attempted anchor does not erase unresolved old targets after an empty or unavailable model call',()=>{
 const map=createRecoveryEvidenceMap();observeEvidence(map,{phase:'initial',sources:[source('Merin has a friend among the fenfolk.','old')],candidates:[{term:'Merin'}]});
 const first=planEvidence(map,{phase:'initial',baseline:['Merin']});expect(first.targets.length).toBeGreaterThan(0);
 recordEvidenceAttempt(map,{words:first.words,input:first.words.join(', '),index:1});
 observeEvidence(map,{phase:'follow-up',sources:[source('The marshborn trade with the reed council.','new')]});
 const next=planEvidence(map,{phase:'follow-up',baseline:[]});expect(next.targets.some(t=>t.sourceId==='old')).toBe(true);expect(next.targets.some(t=>t.sourceId==='new')).toBe(true);
});

test('initial source count cannot consume slots reserved for the second phase',()=>{
 const map=createRecoveryEvidenceMap();
 observeEvidence(map,{phase:'initial',sources:Array.from({length:100},(_,i)=>source('Quiet scenery.',String(i)))});
 expect(map.sources.length).toBe(48);expect(map.omittedSources).toBe(52);
 observeEvidence(map,{phase:'follow-up',sources:[source('Coach arranged the trip.','new')]});
 expect(planEvidence(map,{phase:'follow-up',baseline:[]}).words).toContain('Coach');expect(map.sources.length).toBe(49);
});

test('a cumulative map carries untried evidence and keeps a new frontier within two planned phases',()=>{
 const map=createRecoveryEvidenceMap(),names=Array.from({length:40},(_,i)=>'Aster'+i);
 observeEvidence(map,{phase:'initial',sources:[source(names.map(n=>`${n} is a friend of Lumen.`).join(' '))],candidates:names.map(term=>({term}))});
 const baseline=Array.from({length:120},(_,i)=>'Protected'+i),first=planEvidence(map,{phase:'initial',baseline});
 expect(first.words).toEqual(baseline);expect(first.remaining).toHaveLength(40);expect(first.evidence.omittedBaseline).toBe(0);
 recordEvidenceAttempt(map,{words:first.words,input:first.words.join(', '),index:1});
 observeEvidence(map,{phase:'follow-up',sources:[source('Vessa is a rival of Merin.','new')],candidates:[{term:'Vessa'},{term:'Merin'}]});
 const second=planEvidence(map,{phase:'follow-up',baseline:[]});
 expect(second.words).toContain('Vessa');expect(second.words).toContain('Merin');expect(second.words.some(w=>names.includes(w))).toBe(true);
 expect(second.evidence.carried).toBe(40);expect(second.evidence.added).toBeLessThanOrEqual(24);expect(second.remaining.length).toBeGreaterThan(0);
});

test('already attempted entities remain anchors for newly observed unresolved relationships',()=>{
 const map=createRecoveryEvidenceMap();
 observeEvidence(map,{phase:'initial',sources:[source('Merin waits here.')],candidates:[{term:'Merin'}]});
 recordEvidenceAttempt(map,{words:['Merin'],input:'Merin',index:1});
 observeEvidence(map,{phase:'follow-up',sources:[source('Merin has a friend among the fenfolk.','new')],candidates:[{term:'Merin'}]});
 const plan=planEvidence(map,{phase:'follow-up',baseline:[]});
 expect(plan.words).not.toContain('Merin');
 const target=plan.targets.find(t=>t.anchor==='Merin'&&t.relation==='relationship')!;expect(target).toBeDefined();
 const added=addModelEvidence(map,[{targetId:target.id,sourceId:target.sourceId,term:'fenfolk',quote:target.quote,anchor:target.anchor,kind:'group'}]);
 expect(added).toEqual({accepted:1,rejected:0});
 const final=planEvidence(map,{phase:'follow-up',baseline:[]});expect(final.words).toContain('fenfolk');expect(final.selectedNodes.find(n=>n.term==='fenfolk')!.origins).toContain('model');
});

test('lowercase groups can produce precise targets without a proper-name seed',()=>{
 const map=createRecoveryEvidenceMap(),text='The marshborn trade with the reed council.';
 observeEvidence(map,{phase:'initial',sources:[source(text)]});
 const plan=planEvidence(map,{phase:'initial',baseline:[]});
 expect(plan.words).toEqual(expect.arrayContaining(['The marshborn','the reed council']));
 expect(plan.targets.some(t=>t.anchor==='The marshborn'&&t.relation==='affiliation')).toBe(true);
 expect(map.edges.some(e=>e.from==='The marshborn'&&e.to==='the reed council')).toBe(true);
});

test('model nodes cannot cross source gaps or introduce a hidden entity',()=>{
 const map=createRecoveryEvidenceMap();observeEvidence(map,{phase:'initial',sources:[source('Merin has a friend among the fenfolk.','one'),source('A hidden queen reigns.','two')],candidates:[{term:'Merin'},{term:'NeverObservedName'}]});
 const plan=planEvidence(map,{phase:'initial',baseline:['Merin']}),target=plan.targets.find(t=>t.anchor==='Merin')!;
 const row={targetId:target.id,sourceId:target.sourceId,term:'fenfolk',quote:target.quote,anchor:target.anchor,kind:'group' as const};
 expect(addModelEvidence(map,[{...row,term:'NeverObservedName'},{...row,sourceId:'two'},{...row,term:'hidden queen',quote:'A hidden queen reigns.'},{...row,quote:'Merin has a friend among the hidden queen.'}])).toEqual({accepted:0,rejected:4});
 expect(JSON.stringify(map)).not.toContain('NeverObservedName');
 expect(createRecoveryEvidenceMap().sources).toEqual([]);
});

test('word, character, source and quote bounds hold while fitting baseline words remain unchanged',()=>{
 const map=createRecoveryEvidenceMap(),baseline=Array.from({length:49},(_,i)=>String(i).padStart(2,'0')+'X'.repeat(118));
 observeEvidence(map,{phase:'initial',sources:[source('Coach arranged the trip. Merin studies in the library and fears losing her scholarship.')],candidates:[{term:'Merin'}]});
 const plan=planEvidence(map,{phase:'initial',baseline});expect(plan.words.slice(0,49)).toEqual(baseline);expect(plan.words.join(', ').length).toBeLessThanOrEqual(6000);expect(plan.words.length).toBeLessThanOrEqual(120);expect(plan.evidence.omittedBaseline).toBe(0);
 observeEvidence(map,{phase:'follow-up',sources:Array.from({length:5},(_,i)=>source(('scene '+i+' ').repeat(10000),'large'+i))});
 const bounded=planEvidence(map,{phase:'follow-up',baseline:[]});expect(bounded.evidence.sourceCharacters).toBeLessThanOrEqual(evidenceMapLimits.totalSourceCharacters);expect(bounded.evidence.sampled).toBe(true);
 for(const target of bounded.targets){expect(target.quote.length).toBeLessThanOrEqual(440);expect(bounded.sources.find(s=>s.id===target.sourceId)!.text.includes(target.quote)).toBe(true);}
});

test('targets retain literal casing and a changed source ID cannot overwrite earlier provenance',()=>{
 const map=createRecoveryEvidenceMap();observeEvidence(map,{phase:'initial',sources:[source('Merin is a friend of Vale.')],candidates:[{term:'Merin'},{term:'Vale'}]});
 observeEvidence(map,{phase:'follow-up',sources:[source('merin is a friend of the fenfolk.')],candidates:[{term:'Merin'}]});
 const plan=planEvidence(map,{phase:'follow-up',baseline:[]});expect(plan.sources).toHaveLength(2);expect(plan.sources[0].text).toBe('Merin is a friend of Vale.');
 for(const t of plan.targets)for(const form of t.surfaceForms)expect(t.quote.includes(form)).toBe(true);
 expect(validMapAssistPrompt({task:'expand-evidence-map-v1',phase:'follow-up',targets:plan.targets,coveredTerms:[]})).toBe(true);
});
