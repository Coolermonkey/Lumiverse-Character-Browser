import {test,expect} from 'bun:test';
import {mkdtempSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRecoveryClueTrace,saveRecoveryClueTrace,clueTraceLimits} from '../shared/recovery-clue-trace';
import {createRecoveryClueTrace as createHelperTrace} from '../../helper/src/services/card-pulls/recovery-clue-trace';
import {recoveryKeywordContext} from '../shared/recovery-context';
import {assistRecoveryKeywords} from '../shared/recovery-assist';
import {planRecoveryFollowUp} from '../shared/recovery-follow-up';

test('trace separates witnessed discovery, selection, deferral, coverage and successful submission',()=>{
 const t=createRecoveryClueTrace('fixture','test'),text='Mira Varneth Old Harbor Omitted. PRIVATE-SOURCE-PASSAGE';
 t.observe('initial','algorithm',['Mira','Varneth','Old Harbor','Harbor','Omitted','Unseen'],[{kind:'greeting-2',text}]);
 t.decide('initial',['Old Harbor'],['Varneth'],'Mira');
 t.submission('initial',1,'Mira, Old Harbor','attempted');t.submission('initial',1,'Mira, Old Harbor','response-confirmed');t.submission('initial',1,'Mira, Old Harbor','send-completed');
 const r=t.snapshot(),byName=Object.fromEntries(r.records.map(row=>[row.term,row]));
 expect(byName.Mira.decision).toBe('already-present');expect(byName.Varneth.decision).toBe('deferred');expect(byName['Old Harbor'].decision).toBe('selected');expect(byName.Harbor.decision).toBe('covered');expect(byName.Omitted.decision).toBe('not-selected');
 expect(byName.Varneth.submissions).toEqual([]);expect(byName['Old Harbor'].submissions).toEqual([{index:1,status:'response-confirmed'}]);
 expect(byName.Mira.sources[0]).toMatchObject({kind:'greeting-2',offset:0});expect(r.unwitnessedObservations).toBe(1);
 expect(JSON.stringify(r)).not.toContain('PRIVATE-SOURCE-PASSAGE');expect(JSON.stringify(r)).not.toContain('Unseen');
});

test('trace does not claim confirmed input after failure or an unverified response',()=>{
 const t=createRecoveryClueTrace('fixture','test');t.observe('follow-up','deferred-first-pass',['Varneth'],[{kind:'first-pass-witness',text:'Varneth'}]);
 t.decide('follow-up',['Varneth'],[],'');t.submission('follow-up',2,'Varneth','attempted');t.submission('follow-up',2,'Varneth','failed');
 expect(t.snapshot().records[0].submissions).toEqual([{index:2,status:'failed'}]);
 t.submission('follow-up',3,'Varneth','response-unverified');expect(t.snapshot().records[0].submissions[1].status).toBe('response-unverified');
});

for(const [label,create]of [['shared',createRecoveryClueTrace],['helper',createHelperTrace]] as const)test(`${label} trace separates third-pass submissions and preserves earlier deferral reasons`,()=>{
 const trace=create('three-pass','test'),source=[{kind:'newly-recovered-lore',text:'Varneth guards Aster Quay. PRIVATE-SOURCE'}];
 for(const phase of ['initial','follow-up','third-pass'] as const){trace.observe(phase,'algorithm',['Varneth','Aster Quay'],source);trace.decide(phase,['Varneth'],['Aster Quay'],'');}
 trace.submission('third-pass',3,'Varneth','attempted');trace.submission('third-pass',3,'Varneth','response-confirmed');
 const report=trace.snapshot();expect(report.records).toHaveLength(6);
 const third=report.records.filter(row=>row.phase==='third-pass');expect(third.find(row=>row.term==='Varneth')?.submissions).toEqual([{index:3,status:'response-confirmed'}]);
 expect(report.records.filter(row=>row.phase!=='third-pass').every(row=>row.submissions.length===0)).toBe(true);
 expect(report.records.filter(row=>row.term==='Aster Quay').map(row=>row.reason)).toEqual(['queued-for-second-pass','two-pass-limit','three-pass-limit']);
 expect(JSON.stringify(report)).not.toContain('PRIVATE-SOURCE');
});

test('trace is bounded and rejects unsupported literals without altering caller data',()=>{
 const t=createRecoveryClueTrace('fixture','test'),terms=Array.from({length:clueTraceLimits.records+10},(_,i)=>'Qelvar'+i),source=terms.join(' ');
 t.observe('initial','algorithm',terms,[{kind:'card-definition',text:source}]);t.observe('initial','algorithm',['<script>','https://bad'],[{kind:'card-definition',text:'<script> https://bad'}]);
 const r=t.snapshot();expect(r.records).toHaveLength(clueTraceLimits.records);expect(r.omittedObservations).toBe(10);expect(r.unsupportedObservations).toBe(2);
 r.records[0].term='Changed';expect(t.snapshot().records[0].term).toBe('Qelvar0');expect(terms[0]).toBe('Qelvar0');
});

test('local archive is immutable, path-safe and returns only aggregate metadata',()=>{
 const directory=mkdtempSync(join(tmpdir(),'card-pulls-clue-trace-')),t=createRecoveryClueTrace('safe-id','test');t.observe('initial','algorithm',['Varneth'],[{kind:'creator-description',text:'Varneth guards the gate.'}]);
 const summary=saveRecoveryClueTrace(directory,t.snapshot());expect(JSON.stringify(summary)).not.toContain('Varneth');expect(summary.status).toBe('saved');
 expect(JSON.parse(readFileSync(join(directory,'extraction-clue-traces','safe-id.json'),'utf8')).records[0].term).toBe('Varneth');
 expect(()=>saveRecoveryClueTrace(directory,t.snapshot())).toThrow('already recorded');expect(()=>saveRecoveryClueTrace(directory,{...t.snapshot(),runId:'../unsafe'})).toThrow('Invalid');
});

test('source provenance labels greetings while benchmark references stay out',()=>{
 const c=recoveryKeywordContext({personality:'Definition',description:'Creator text',first_message:'Mira waits.',alternate_greetings:['Varneth arrives.']},[{title:'HiddenReference'}],[{name:'HiddenReference',worldInfo:{entries:{0:{content:'HiddenReference'}}}}],{lore:'Observed realm'},'benchmark');
 expect(c.sourceFields.some(s=>s.kind.startsWith('greeting-')&&s.text==='Varneth arrives.')).toBe(true);
 expect(c.sourceFields.some(s=>s.kind==='creator-description')).toBe(true);expect(JSON.stringify(c)).not.toContain('HiddenReference');
});

test('throwing observers cannot change model or follow-up selection',async()=>{
 const input={phase:'initial' as const,sources:['Varneth guards the gate.'],baseline:[],attemptedText:''};
 const generate=async()=>({text:JSON.stringify({candidates:[{term:'Varneth',quote:'Varneth guards the gate.',category:'place',connection:{kind:'setting-link',anchor:'gate',quote:'Varneth guards the gate.',explanation:'Varneth is associated with the gate.'},evidence:5,trigger:5,importance:5,settingSpecific:true}]})});
 const a=await assistRecoveryKeywords(input,generate),b=await assistRecoveryKeywords({...input,observeValidated:()=>{throw Error('trace');}},generate);expect(b.words).toEqual(a.words);expect(b.deferred).toEqual(a.deferred);
 const plan={initialLore:'',returnedLore:'Varneth guards the gate.',attemptedText:'',rank:async()=>[{key:'Varneth'}],names:()=>[],select:()=>['Varneth']};
 expect(await planRecoveryFollowUp({...plan,observeCandidates:()=>{throw Error('trace');}})).toEqual(await planRecoveryFollowUp(plan));
});
