import {test,expect} from 'bun:test';
import {createRecoveryDiagnostics,type RecoveryReferenceBook} from '../shared/recovery-diagnostics';
import {summarizeRecoveryBenchmark} from '../shared/recovery-benchmark-summary';

const first='Aster Quay is a sheltered harbor beyond the northern coastal road.';
const second='The Wren Council governs the bridge districts and maintains their archives.';
const third='The silver observatory overlooks the frozen valley and its abandoned settlements. '.repeat(3);
const current=(bookId='book',entries:unknown={0:{content:first,key:['Aster']},1:{content:second,key:['Wren']},2:{content:third,key:['observatory']}}):RecoveryReferenceBook=>({bookId,provenance:'current',availability:'available',entries});
function fixture(refs:RecoveryReferenceBook[]=[current()]){
 const collector=createRecoveryDiagnostics({runId:'test',sourceUrl:'https://example.com/card',engineVersion:'test',references:refs});
 const add=(phase:'bootstrap'|'recovery',text:string,extra:Record<string,unknown>={})=>collector.addTurn({phase,inputText:'Aster, Wren, observatory',activationTextPresent:true,loreRegions:[{kind:'context',text}],...extra});
 const report=(outcome='completed')=>({...collector.snapshot(),recoveryMode:'benchmark',outcome});
 return {add,report};
}

test('benchmark summary keeps probe, final and union body coverage separate',()=>{
 const f=fixture();f.add('bootstrap',first);f.add('recovery',second+'\n'+third.slice(0,96));
 const summary=summarizeRecoveryBenchmark(f.report())!;
 expect(summary.bootstrap).toMatchObject({full:1,total:3,percentage:33.33,observedTurns:1});
 expect(summary.final).toMatchObject({full:1,total:3,percentage:33.33,partialEvidence:1});
 expect(summary.union).toMatchObject({full:2,total:3,percentage:66.67,partialEvidence:1,uniqueFullBodies:2});
 expect(summary.books[0].union).toEqual(summary.union);
 expect(summary.scoredBooks).toBe(1);
});

test('benchmark includes the optional third recovery response without losing earlier bodies',()=>{
 const f=fixture();f.add('bootstrap',first);f.add('recovery',second);f.add('recovery',first);f.add('recovery',third);
 const report=f.report(),summary=summarizeRecoveryBenchmark({...report,submissionAttempts:[{phase:'bootstrap',responseCaptured:true},...Array.from({length:3},()=>({phase:'recovery',responseCaptured:true}))]})!;
 expect(summary.bootstrap).toMatchObject({full:1,observedTurns:1});expect(summary.final).toMatchObject({full:1,observedTurns:1,percentage:33.33});
 expect(summary.union).toMatchObject({full:3,total:3,observedTurns:4,percentage:100});expect(summary.warnings).not.toContain('captured-turn-details-missing');
});

test('current known subset scores while cached, partial and unavailable originals stay excluded',()=>{
 const f=fixture([current(),{...current('cached'),provenance:'cached'},{...current('partial'),provenance:'partial'},{bookId:'missing',provenance:'unknown',availability:'missing'}]);
 f.add('recovery',first+'\n'+second+'\n'+third);
 const report=f.report();expect(report.references.denominatorKnown).toBe(false);
 const summary=summarizeRecoveryBenchmark(report)!;
 expect(summary.scoredBooks).toBe(1);expect(summary.excludedBooks).toBe(3);
 expect(summary.union).toMatchObject({full:3,total:3,percentage:100});
 expect(summary.books.filter(book=>!book.eligible).map(book=>book.exclusionReason)).toEqual(['original-not-current','original-not-current','original-unavailable']);
 expect(summary.warnings).toContain('only-current-comparable-books-scored');
});

test('disabled and short bodies never enter the comparable denominator',()=>{
 const f=fixture([current('book',{0:{content:first},1:{content:second,disable:true},2:{content:'tiny'}})]);
 f.add('recovery',first+'\n'+second+'\ntiny');const summary=summarizeRecoveryBenchmark(f.report())!;
 expect(summary.books[0]).toMatchObject({originalEntries:3,scoreableEntries:1,excludedEntries:2});
 expect(summary.union).toMatchObject({full:1,total:1,percentage:100});
});

test('shared bodies count reference matches while reporting unique body count separately',()=>{
 const f=fixture([current('one',{0:{content:first}}),current('two',{0:{content:first}})]);f.add('recovery',first);
 const summary=summarizeRecoveryBenchmark(f.report())!;
 expect(summary.union).toMatchObject({full:2,total:2,percentage:100,uniqueFullBodies:1,sharedBodyFullEntries:2});
 expect(summary.warnings).toContain('shared-bodies-do-not-prove-unique-entry-activation');
});

test('direct copies with no response and zero scoreable originals never become 0 or 100 percent',()=>{
 const f=fixture();const summary=summarizeRecoveryBenchmark(f.report())!;
 expect(summary.union).toMatchObject({full:0,total:3,percentage:null,observedTurns:0});
 expect(summary.warnings).toContain('no-recovery-response');
 const empty=fixture([current('empty',{})]);empty.add('recovery',first);
 expect(summarizeRecoveryBenchmark(empty.report())!.union.percentage).toBeNull();
 expect(summarizeRecoveryBenchmark(empty.report())!.books[0].exclusionReason).toBe('no-scoreable-original-entries');
});

test('failed final submission preserves probe measurement but never presents it as final success',()=>{
 const f=fixture();f.add('bootstrap',first);const summary=summarizeRecoveryBenchmark(f.report('failed'))!;
 expect(summary.bootstrap).toMatchObject({full:1,total:3,percentage:33.33});
 expect(summary.final).toMatchObject({full:0,observedTurns:0,percentage:null});
 expect(summary.union).toMatchObject({full:1,percentage:null});
 expect(summary.warnings).toContain('recovery-attempt-incomplete');
});

test('incomplete observations retain confirmed counts but suppress percentages',()=>{
 const f=fixture();f.add('recovery',first,{unsupportedContent:true});const summary=summarizeRecoveryBenchmark(f.report())!;
 expect(summary.union.full).toBe(1);expect(summary.union.percentage).toBeNull();
 const g=fixture();g.add('recovery',first,{activationTextPresent:false});
 expect(summarizeRecoveryBenchmark(g.report())!.union.percentage).toBeNull();
});

test('missing entry detail cannot turn omissions into absence or inflate coverage',()=>{
 const f=fixture();f.add('recovery',first);const report=f.report();
 report.turns[0].entries.pop();report.turns[0].omittedEntryDetails=1;
 const summary=summarizeRecoveryBenchmark(report)!;
 expect(summary.union).toMatchObject({full:1,total:3,unscoreable:1,percentage:null});
 const truncated=f.report();truncated.references.books[0].entries.pop();truncated.references.books[0].omittedEntryDetails=1;
 const excluded=summarizeRecoveryBenchmark(truncated)!;
 expect(excluded.scoredBooks).toBe(0);expect(excluded.books[0].exclusionReason).toBe('incomplete-reference-details');
});

test('normal recovery and malformed reports cannot produce a benchmark percentage',()=>{
 const f=fixture();f.add('recovery',first);
 expect(summarizeRecoveryBenchmark({...f.report(),recoveryMode:'standard'})).toBeNull();
 expect(summarizeRecoveryBenchmark(null)).toBeNull();
 expect(summarizeRecoveryBenchmark({recoveryMode:'benchmark'})).toMatchObject({union:{percentage:null},warnings:['unsupported-diagnostic-report']});
 const report=f.report();report.diagnosticFailures=1;
 expect(summarizeRecoveryBenchmark(report)!.union.percentage).toBeNull();
});

test('no body or key plaintext is introduced into the score summary',()=>{
 const f=fixture();f.add('recovery',first);const text=JSON.stringify(summarizeRecoveryBenchmark(f.report()));
 expect(text).not.toContain(first);expect(text).not.toContain('Aster');expect(text).not.toContain('observatory');
});

test('completed outcome without a final recovery observation cannot score the whole run',()=>{
 const f=fixture();f.add('bootstrap',first);
 const summary=summarizeRecoveryBenchmark(f.report())!;
 expect(summary.bootstrap.percentage).toBe(33.33);
 expect(summary.final.percentage).toBeNull();expect(summary.union.percentage).toBeNull();
 expect(summary.warnings).toContain('no-recovery-response');
});

test('root analysis warnings suppress percentages even when collector reports no failures',()=>{
 const f=fixture();f.add('bootstrap',first);f.add('recovery',first+'\n'+second);
 const report={...f.report(),diagnosticWarnings:['turn-analysis-failed']};
 expect(report.diagnosticFailures).toBe(0);
 const summary=summarizeRecoveryBenchmark(report)!;
 expect(summary.union.full).toBe(2);
 for(const phase of ['bootstrap','final','union'] as const)expect(summary[phase].percentage).toBeNull();
 expect(summary.warnings).toContain('diagnostic-analysis-incomplete');
});

test('successful submission ledger must match every captured diagnostic phase in order',()=>{
 const f=fixture();f.add('bootstrap',first);
 const attempts=[{phase:'bootstrap',responseCaptured:true},{phase:'recovery',responseCaptured:true}];
 const missing=summarizeRecoveryBenchmark({...f.report(),submissionAttempts:attempts})!;
 expect(missing.bootstrap.percentage).toBeNull();expect(missing.union.percentage).toBeNull();
 expect(missing.warnings).toContain('captured-turn-details-missing');
 f.add('recovery',second);
 const matched=summarizeRecoveryBenchmark({...f.report(),submissionAttempts:attempts})!;
 expect(matched.union.percentage).toBe(66.67);
 const reversed=summarizeRecoveryBenchmark({...f.report(),submissionAttempts:[...attempts].reverse()})!;
 expect(reversed.union.percentage).toBeNull();
 const skippedBootstrap=summarizeRecoveryBenchmark({...f.report(),submissionAttempts:[attempts[1]]})!;
 expect(skippedBootstrap.union.percentage).toBeNull();
});

test('duplicate evidence rows cannot overwrite a missing body into a scored success',()=>{
 const f=fixture();f.add('recovery',first);const report=f.report();
 report.turns[0].entries.push({...report.turns[0].entries[1],status:'full'});
 const summary=summarizeRecoveryBenchmark(report)!;
 expect(summary.union).toMatchObject({full:1,unscoreable:1,percentage:null});
 expect(summary.warnings).toContain('diagnostic-analysis-incomplete');
});
