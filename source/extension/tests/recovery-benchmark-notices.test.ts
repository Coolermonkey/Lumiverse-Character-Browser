import {test,expect} from 'bun:test';
import {mergeLoreBenchmark} from '../shared/lore-retrieval';
import {normalizeRecoveryTestNotices} from '../shared/recovery-test-notices';

const completed='Recovery test completed. Original lorebooks were reserved for comparison; results are in the extraction diagnostics.';
const incomplete='Recovery test was incomplete. Its available evidence is in the extraction diagnostics.';
const ordinary='113 keywords from the combined card details were offered to the lorebooks.';
const restore='Janitor settings could not be restored. Target page was closed. Saved settings recovery will be retried before the next extraction.';
const failure='Lore follow-up could not finish. Earlier recovered lore was retained. Timed out waiting for a response.';
const archive='This extraction’s diagnostic archive could not be saved. Its report is still included in the capture.';
const report=(outcome:string,runId='new-run')=>({recoveryMode:'benchmark',outcome,runId});

test('test status follows the latest terminal outcome in either direction',()=>{
 for(const previous of [completed,incomplete])for(const outcome of ['completed','failed','recovery-failed']){
  const status=outcome==='completed'?completed:incomplete;
  expect(normalizeRecoveryTestNotices([ordinary,previous,restore],report(outcome))).toEqual([ordinary,restore,status]);
 }
});

test('repeated or contradictory generated statuses normalize to one current status without changing other notice order',()=>{
 const notices=[completed,ordinary,incomplete,restore,completed,incomplete,ordinary];
 const before=structuredClone(notices),diagnostics=report('completed');
 const normalized=normalizeRecoveryTestNotices(notices,diagnostics);
 expect(normalized).toEqual([ordinary,restore,ordinary,completed]);
 expect(normalizeRecoveryTestNotices(normalized,diagnostics)).toEqual(normalized);
 expect(normalizeRecoveryTestNotices([],diagnostics)).toEqual([completed]);
 expect(notices).toEqual(before);
});

test('normal extraction notices and status lookalikes are never removed',()=>{
 const keep=[ordinary,restore,failure,archive,'Recovery test completed.',
  'Creator note: '+completed,incomplete+' Check the previous attempt.',completed+' ',
  'recovery test was incomplete. Its available evidence is in the extraction diagnostics.'];
 expect(normalizeRecoveryTestNotices([...keep,incomplete],report('completed'))).toEqual([...keep,completed]);
});

test('unknown, nonterminal and nonbenchmark reports leave saved notices untouched',()=>{
 const notices=Object.freeze([ordinary,completed,incomplete]) as unknown as string[];
 for(const diagnostics of [undefined,null,{},report('running'),report('cancelled'),report(''),
  {recoveryMode:'benchmark'}, {outcome:'completed'}, {recoveryMode:'standard',outcome:'completed'},
  {recoveryMode:'standard',outcome:'failed'}, {recoveryMode:'Benchmark',outcome:'completed'}]){
  expect(normalizeRecoveryTestNotices(notices,diagnostics)).toBe(notices);
 }
});

function capture():any{
 return {id:'original',source:'janitor-native',sourceUrl:'https://janitorai.com/characters/test-card',fingerprint:'before',ready:true,
  character:{name:'Original chat name',description:'Original definition'},
  books:[{id:'public:a',name:'Original book',kind:'public',worldInfo:{entries:{0:{content:'Original lore',key:['Original']}}}}],
  scripts:[{id:'script-a',title:'Original script'}],loreRetrieval:{version:1,books:[{id:'a',title:'Original book',state:'complete'}]},
  reviewDraft:{groups:[{id:'manual-group',name:'Reviewed name',keys:['Chosen alias'],enabled:true,reviewed:true}]},
  notices:[ordinary,incomplete,restore],extractionDiagnostics:report('recovery-failed','old-run'),diagnosticRunIds:['normal-run','old-run'],
  keywordScan:{keywords:113},recoveryDiagnostics:[{contextChars:100}]};
}
function fresh(outcome='completed'):any{
 return {...capture(),id:'fresh',character:{name:'Changed'},books:[],scripts:[],reviewDraft:{groups:[]},notices:[failure,archive,'Test-only lore notice'],
  extractionDiagnostics:report(outcome),diagnosticRunIds:['new-run'],keywordScan:{keywords:28},recoveryDiagnostics:[{contextChars:200}]};
}

test('successful retry replaces an incomplete status while preserving extraction data, manual edits and diagnostic history',()=>{
 const original=capture(),result=fresh(),beforeOriginal=structuredClone(original),beforeResult=structuredClone(result);
 const merged=mergeLoreBenchmark(original,result);
 expect(merged.notices).toEqual([ordinary,restore,archive,completed]);
 for(const field of ['id','character','books','scripts','loreRetrieval','reviewDraft'])expect(merged[field]).toEqual(original[field]);
 expect(merged.diagnosticRunIds).toEqual(['normal-run','old-run','new-run']);
 expect(merged.extractionDiagnostics).toEqual(result.extractionDiagnostics);expect(merged.keywordScan).toEqual(result.keywordScan);
 expect(merged.recoveryDiagnostics).toEqual(result.recoveryDiagnostics);expect(merged.fingerprint).not.toBe(original.fingerprint);
 expect(original).toEqual(beforeOriginal);expect(result).toEqual(beforeResult);
 merged.keywordScan.keywords=999;merged.recoveryDiagnostics[0].contextChars=999;merged.extractionDiagnostics.outcome='failed';
 expect(result).toEqual(beforeResult);
});

test('failed retry replaces a completed status and retains permitted failure and restoration details',()=>{
 for(const outcome of ['failed','recovery-failed']){
  const original=capture();original.notices=[ordinary,completed,restore];
  const result=fresh(outcome),merged=mergeLoreBenchmark(original,result);
  expect(merged.notices).toEqual([ordinary,restore,failure,archive,incomplete]);
  expect(merged.books).toEqual(original.books);expect(merged.reviewDraft).toEqual(original.reviewDraft);
  expect(merged.extractionDiagnostics.outcome).toBe(outcome);
 }
});

test('repeated merges remove conflicting old statuses without duplicating current status or run history',()=>{
 const original=capture();original.notices=[ordinary,completed,incomplete,completed,restore];
 const result=fresh(),first=mergeLoreBenchmark(original,result),second=mergeLoreBenchmark(first,result);
 expect(second.notices).toEqual([ordinary,restore,archive,completed]);
 expect(second.diagnosticRunIds).toEqual(['normal-run','old-run','new-run']);
 expect(second.books).toEqual(original.books);expect(second.reviewDraft).toEqual(original.reviewDraft);
});
