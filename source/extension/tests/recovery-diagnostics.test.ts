import {expect,test} from 'bun:test';
import {createHash} from 'node:crypto';
import {createRecoveryDiagnostics,normalizeDiagnosticText,recoveryDiagnosticLimits,RECOVERY_DIAGNOSTIC_ANALYSIS_VERSION} from '../shared/recovery-diagnostics';

const body='The silver observatory stands above the river. Its eastern door opens only after sunset, when the brass bell sounds across the valley.';
const other='The northern archive stores maps of forgotten roads. Visitors leave their lanterns beside its blue stone gate before entering the chamber.';
const row=(content=body,extra:Record<string,unknown>={})=>({uid:'entry-1',content,key:['Silver observatory'],keysecondary:['sunset'],...extra});
function collector(entries:unknown=[row()],provenance:'current'|'cached'|'partial'|'unknown'='current'){
  return createRecoveryDiagnostics({runId:'run-1',sourceUrl:'https://example.test/characters/id?token=secret#fragment',engineVersion:'0.11.80',startedAt:123,references:[{bookId:'book-1',provenance,availability:'available',entries}]});
}
function turn(c:ReturnType<typeof collector>,text:string,inputText='Silver observatory sunset',extra:Record<string,unknown>={}){
  c.addTurn({phase:'bootstrap',inputText,loreRegions:[{kind:'context',text}],...extra});
  return c.snapshot();
}

test('full normalized body presence is confined to a single lore region',()=>{
  const c=collector([row('The “Silver” observatory—above the river—opens after sunset.')]);
  const r=turn(c,'THE "SILVER" OBSERVATORY-above\n the river-opens after sunset.');
  expect(r.turns[0].entries[0].status).toBe('full');
  expect(r.turns[0].entries[0].fullRegions).toEqual([0]);
  expect(r.references.denominatorKnown).toBe(true);
  expect(r.aggregate.union.full).toBe(1);
});

test('a complete body in submitted input never becomes lore evidence',()=>{
  const c=collector();const r=turn(c,'No matching lore here.',body);
  expect(r.turns[0].entries[0].status).toBe('absent');
  expect(r.turns[0].entries[0].keyEvidence.primary.hitCount).toBe(1);
  expect(r.turns[0].entries[0].keyEvidence.sourceEligibility).toBe('unknown');
});

test('disjoint regions and turns never stitch halves into a full body',()=>{
  const c=collector();const split=Math.floor(body.length/2);
  c.addTurn({phase:'bootstrap',inputText:'',loreRegions:[{kind:'context',text:body.slice(0,split)},{kind:'system-lore',text:body.slice(split)}]});
  c.addTurn({phase:'recovery',inputText:'',loreRegions:[{kind:'context',text:body.slice(split)}]});
  const r=c.snapshot();expect(r.aggregate.union.full).toBe(0);
  expect(r.aggregate.union.partialEvidence).toBe(1);
  expect(r.turns[0].entries[0].partialProbe.prefixFound).toBe(true);
  expect(r.turns[0].entries[0].partialProbe.suffixFound).toBe(true);
});

test('partial probes are bounded and report evidence rather than completeness',()=>{
  const long=body.repeat(12),c=collector([row(long)]);
  const r=turn(c,normalizeDiagnosticText(long).slice(0,96));
  const e=r.turns[0].entries[0];expect(e.status).toBe('partial-evidence');
  expect(e.partialProbe).toEqual({prefixChars:96,suffixChars:96,prefixFound:true,suffixFound:false});
  expect(r.comparison.partialEvidence).toContain('not completeness');
});

test('short bodies have no partial probes and empty or unsupported bodies cannot score',()=>{
  const c=collector([row('',{uid:'empty'}),row('A short note.',{uid:'short'}),{uid:'unsupported',content:{text:body}},row('This complete body has thirty-five letters.',{uid:'small'})]);
  const r=turn(c,body+' A short note. This complete body has thirty-five letters.');
  expect(r.turns[0].entries.map(e=>e.status)).toEqual(['unscoreable','unscoreable','unscoreable','full']);
  expect(r.turns[0].entries.every(e=>e.partialProbe.prefixChars===0)).toBe(true);
});

test('disabled and regex settings remain unverified and never imply source eligibility',()=>{
  const c=collector([row(body,{uid:'disabled',disable:true}),row(other,{uid:'regex',useRegex:true,key:['.*']})]);
  const r=turn(c,body+' '+other);
  expect(r.turns[0].entries[0].reason).toBe('disabled-reference');
  expect(r.turns[0].entries[1].status).toBe('full');
  expect(r.turns[0].entries[1].keyEvidence.reason).toBe('regex-key-settings-unverified');
  expect(r.turns[0].entries[1].keyEvidence.primary.checked).toBe(0);
  expect(r.references.books[0].entries.every(e=>e.sourceSettingsConfidence==='unverified')).toBe(true);
});

test('literal primary and secondary input hits have Unicode word boundaries and no key plaintext',()=>{
  const c=collector([row(body,{key:['Ash','[Door]','/secret/i'],keysecondary:['Gate']})]);
  const r=turn(c,'No lore','Ashen éAsh Ashβ [Door] GATE');
  const e=r.turns[0].entries[0].keyEvidence;
  expect(e.primary.hitCount).toBe(1);expect(e.primary.checked).toBe(2);expect(e.primary.complete).toBe(false);
  expect(e.secondary.hitCount).toBe(1);expect(e.secondaryTermsPresent).toBe(true);
  expect(JSON.stringify(r)).not.toContain('[Door]');
});

test('bootstrap final and union deduplicate entries while retaining gain',()=>{
  const c=collector([row(body),row(other,{uid:'entry-2'})]);
  turn(c,body);c.addTurn({phase:'recovery',inputText:'',loreRegions:[{kind:'system-lore',text:other}]});
  const r=c.snapshot();expect(r.aggregate.bootstrap.full).toBe(1);expect(r.aggregate.final.full).toBe(1);expect(r.aggregate.union.full).toBe(2);
  expect(r.aggregate.union.uniqueFullBodies).toBe(2);expect(r.aggregate.union.observedTurns).toBe(2);
});

test('shared identical reference bodies explicitly preserve ambiguous ownership',()=>{
  const c=collector([row(body),row(body,{uid:'entry-2'})]);const r=turn(c,body);
  expect(r.aggregate.union.full).toBe(2);expect(r.aggregate.union.uniqueFullBodies).toBe(1);expect(r.aggregate.union.sharedBodyFullEntries).toBe(2);
  expect(r.turns[0].entries.every(e=>e.bodyOwnership==='shared-reference-body')).toBe(true);
});

test('empty missing private partial and cached references have unknown denominators',()=>{
  const empty=createRecoveryDiagnostics({runId:'r',sourceUrl:'',engineVersion:'x',references:[]}).snapshot();
  expect(empty.references.denominatorKnown).toBe(false);expect(JSON.stringify(empty)).not.toContain('percent');
  for(const provenance of ['cached','partial','unknown'] as const)expect(collector([row()],provenance).snapshot().references.denominatorKnown).toBe(false);
  const hidden=createRecoveryDiagnostics({runId:'r',sourceUrl:'',engineVersion:'x',references:[{bookId:'p',provenance:'current',availability:'private'},{bookId:'m',provenance:'current',availability:'missing'}]}).snapshot();
  expect(hidden.references.denominatorKnown).toBe(false);expect(hidden.references.counts.unknownDenominatorBooks).toBe(2);expect(hidden.references.books.every(b=>b.entryCount===null)).toBe(true);
});

test('static omission warnings make absent bodies unscoreable but benign removal does not',()=>{
  for(const warning of ['diagnostic-known-text-limit','context-input-unverified','unmatched-scaffolding','diagnostic-message-limit','unsupported-message-content','malformed-context','nested-context','context-echoes-submitted-input']){
    const r=turn(collector(),'No lore','',{warnings:[warning]});expect(r.turns[0].coverageIncomplete).toBe(true);expect(r.turns[0].entries[0].status).toBe('unscoreable');
  }
  const benign=turn(collector(),'No lore','',{warnings:['known-card-text-removed']});expect(benign.turns[0].entries[0].status).toBe('absent');
  const full=turn(collector(),body,'',{unsupportedContent:true});expect(full.turns[0].entries[0].status).toBe('full');
});

test('unknown warning text is never persisted and makes coverage uncertain',()=>{
  const r=turn(collector(),'','',{warnings:['secret full prompt text']});
  expect(r.turns[0].warnings).toEqual(['unrecognized-diagnostic-warning']);expect(JSON.stringify(r)).not.toContain('secret full prompt text');expect(r.turns[0].coverageIncomplete).toBe(true);
});

test('reference hashes are stable across object key order and change for authored settings',()=>{
  const a=collector([{uid:'e',content:body,key:['Silver'],probability:60,selectiveLogic:1}]).snapshot();
  const b=collector([{selectiveLogic:1,probability:60,key:['Silver'],content:body,uid:'e'}]).snapshot();
  const d=collector([{uid:'e',content:body,key:['Silver'],probability:90,selectiveLogic:1}]).snapshot();
  expect(a.references.books[0].sha256).toBe(b.references.books[0].sha256);
  expect(a.references.books[0].entries[0].sourceSha256).not.toBe(d.references.books[0].entries[0].sourceSha256);
  expect(a.references.books[0].sha256).not.toBe(d.references.books[0].sha256);
  expect(a.analysisVersion).toBe(RECOVERY_DIAGNOSTIC_ANALYSIS_VERSION);expect(a.schemaVersion).toBe(1);
});

test('report retains hashes lengths and safe URL without prompt body key or secrets',()=>{
  const c=collector();const r=turn(c,body,'uniquely secret chat',{candidateSourceHash:'a'.repeat(64),activationTextPresent:true});const json=JSON.stringify(r);
  expect(r.turns[0].input.sha256).toBe(createHash('sha256').update('uniquely secret chat').digest('hex'));
  expect(r.turns[0].regions[0].chars).toBe(body.length);expect(r.turns[0].candidateSourceHash).toBe('a'.repeat(64));
  expect(r.sourceUrl).toBe('https://example.test/characters/id');
  for(const secret of [body,'Silver observatory','sunset','uniquely secret chat','token=secret'])expect(json).not.toContain(secret);
  r.turns[0].entries.length=0;expect(c.snapshot().turns[0].entries.length).toBe(1);
});

test('large unsupported or cyclic source rows have explicit incomplete hashes',()=>{
  const cycle:any=row();cycle.extra=cycle;
  const c=collector([cycle,row(other,{uid:'large',notes:'x'.repeat(recoveryDiagnosticLimits.sourceRowChars+1)})]);const r=c.snapshot();
  expect(r.references.truncated).toBe(true);expect(r.references.denominatorKnown).toBe(false);expect(r.references.books[0].sha256).toBeNull();
  expect(r.references.books[0].entries.map(e=>e.sourceHashReason)).toEqual(['unsupported-source-row','source-character-limit']);
  expect(r.references.books[0].entries.every(e=>e.sourceSha256===null)).toBe(true);
});

test('region and body limits are explicit and never turn truncated text into a full match',()=>{
  const huge='x'.repeat(recoveryDiagnosticLimits.bodyChars+1);const c=collector([row(huge)]);
  let r=turn(c,huge);expect(r.turns[0].entries[0].status).toBe('unscoreable');expect(r.references.books[0].entries[0].reason).toBe('reference-character-limit');
  const d=collector();d.addTurn({phase:'recovery',inputText:'',loreRegions:Array.from({length:129},(_,i)=>({kind:'context',text:i===128?body:''}))});r=d.snapshot();
  expect(r.turns[0].omittedRegions).toBe(1);expect(r.turns[0].entries[0].status).toBe('unscoreable');expect(r.aggregate.union.full).toBe(0);
});

test('unsupported input and regions remain safe and cannot supply key evidence',()=>{
  const c=collector();c.addTurn({phase:'definition',inputText:{text:'Silver observatory'},loreRegions:[{kind:'context',text:{text:body}}]});const r=c.snapshot();
  expect(r.turns[0].input.sha256).toBeNull();expect(r.turns[0].unsupportedRegions).toBe(1);expect(r.turns[0].entries[0].status).toBe('unscoreable');expect(r.turns[0].entries[0].keyEvidence.primary.complete).toBe(false);
});

test('duplicate identifiers never double count and conflicts become unscoreable',()=>{
  const c=collector([row(body),row(body),row(other)]);const r=turn(c,body+' '+other);
  expect(r.references.counts.examinedEntries).toBe(1);expect(r.references.counts.duplicateEntries).toBe(2);expect(r.turns[0].entries[0].reason).toBe('conflicting-reference-id');
});

test('turn limit and diagnostic failures are contained and reported',()=>{
  const c=collector();for(let i=0;i<10;i++)turn(c,body);
  expect(c.snapshot().omittedTurns).toBe(2);expect(c.snapshot().turns.length).toBe(8);
  const d=collector();expect(()=>d.addTurn(null as any)).not.toThrow();expect(d.snapshot().diagnosticFailures).toBe(1);
  const broken=createRecoveryDiagnostics({runId:'r',sourceUrl:'',engineVersion:'x',references:[{bookId:'b',provenance:'current',availability:'available',get entries(){throw new Error('secret');}}]});
  expect(broken.snapshot().diagnosticFailures).toBe(1);expect(JSON.stringify(broken.snapshot())).not.toContain('secret');expect(broken.snapshot().references.denominatorKnown).toBe(false);
});

test('578 references across all eight turns preserve every detail',()=>{
  const c=collector(Array.from({length:578},(_,i)=>row(body+' Record '+i+'.',{uid:'entry-'+i})));
  for(let i=0;i<8;i++)c.addTurn({phase:i?'recovery':'bootstrap',inputText:'Silver observatory sunset',loreRegions:[{kind:'context',text:body+' Record 0.'}]});
  const r=c.snapshot();expect(r.details.truncated).toBe(false);expect(r.references.books[0].entries.length).toBe(578);
  expect(r.turns.every(t=>t.entries.length===578)).toBe(true);expect(Buffer.byteLength(JSON.stringify(r))).toBeLessThanOrEqual(recoveryDiagnosticLimits.reportBytes);
});

test('maximum reference and turn counts stay under the serialized report limit',()=>{
  const c=collector(Array.from({length:recoveryDiagnosticLimits.entries},(_,i)=>row(body+' Record '+i+'.',{uid:'entry-'+i})));
  for(let i=0;i<recoveryDiagnosticLimits.turns;i++)c.addTurn({phase:i?'recovery':'bootstrap',inputText:'Silver observatory sunset',loreRegions:[{kind:'context',text:body+' Record 0.'}]});
  const r=c.snapshot();expect(r.details.truncated).toBe(true);expect(r.details.omittedTurnEntries+r.details.omittedReferenceEntries).toBeGreaterThan(0);
  expect(r.references.counts.examinedEntries).toBe(recoveryDiagnosticLimits.entries);expect(r.aggregate.union.full).toBe(1);
  expect(r.aggregate.union.observedTurns).toBe(recoveryDiagnosticLimits.turns);expect(r.warnings).toContain('diagnostic-detail-limit');
  expect(Buffer.byteLength(JSON.stringify(r))).toBeLessThanOrEqual(recoveryDiagnosticLimits.reportBytes);
},15000);
