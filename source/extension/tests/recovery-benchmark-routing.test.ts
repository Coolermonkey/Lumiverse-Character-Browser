import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {createController} from '../shared/controller';
import {hasRecoveryReferences,recoveryMode,requireLoreRecovery,mergeLoreBenchmark,mergeLoreRecovery} from '../shared/lore-retrieval';
import {createLoreRecoveryPanel} from '../src/lore-recovery-panel';

const book=(id='public:a',kind='public',content='An original entry used only for comparison.'):any=>({id,name:'Original',kind,worldInfo:{entries:{0:{content,key:['Original']}}}});
const capture=():any=>({id:'capture',source:'janitor-native',sourceUrl:'https://janitorai.com/characters/11111111-1111-1111-1111-111111111111',fingerprint:'before',ready:true,notices:['Original notice'],
 character:{name:'Chat name',description:'Card text'},books:[book()],scripts:[],loreRetrieval:{version:1,books:[{id:'a',title:'Original',state:'complete'}]},
 extractionDiagnostics:{runId:'normal-run',recoveryMode:'standard'},diagnosticRunIds:['normal-run'],keywordScan:{keywords:12},recoveryDiagnostics:[{contextChars:100}]});
const fresh=():any=>({...capture(),id:'fresh',character:{name:'Changed'},books:[book('new','raw','Recovered response text')],notices:['Test-only notice'],scripts:[{id:'changed'}],
 loreRetrieval:{version:1,books:[{id:'a',title:'Changed',state:'missing'}],attempted:true},extractionDiagnostics:{runId:'test-run',recoveryMode:'benchmark',outcome:'completed',benchmarkSummary:{union:{full:1,total:2,percentage:50}}},diagnosticRunIds:['test-run'],keywordScan:{keywords:8},recoveryDiagnostics:[{contextChars:200}]});

test('benchmark mode is explicit and rejects invalid request values',()=>{
 expect(recoveryMode(undefined)).toBe('standard');expect(recoveryMode('standard')).toBe('standard');expect(recoveryMode('benchmark')).toBe('benchmark');
 for(const value of [null,false,true,0,{},[],['benchmark'],'Benchmark','benchmark ','test'])expect(()=>recoveryMode(value)).toThrow('supported');
});
test('benchmark permits fully downloaded originals while standard recovery retains its missing-book requirement',()=>{
 const card=capture();expect(hasRecoveryReferences(card)).toBe(true);
 expect(()=>requireLoreRecovery(card,'before',null,'benchmark')).not.toThrow();
 expect(()=>requireLoreRecovery(card,'before',null)).toThrow('not available');
 for(const books of [[],[book('a','raw')],[book('a','public-partial')],[book('a','public',' ')]] ){
  expect(()=>requireLoreRecovery({...card,books},'before',null,'benchmark')).toThrow('original entries');
 }
});
test('benchmark keeps receipt, ready, source, retrieval-report and fingerprint protections',()=>{
 const card=capture();
 for(const [value,fingerprint,receipt] of [[card,'stale',null],[card,'before',{status:'failed'}],[{...card,ready:false},'before',null],[{...card,source:'chub'},'before',null],[{...card,loreRetrieval:undefined},'before',null]])expect(()=>requireLoreRecovery(value,fingerprint,receipt,'benchmark')).toThrow();
});
test('benchmark merge saves only new evidence and leaves normal capture content and state intact',()=>{
 const original=capture(),result=fresh(),originalBefore=structuredClone(original),freshBefore=structuredClone(result);
 original.reviewDraft={name:'My draft'};originalBefore.reviewDraft={name:'My draft'};
 const merged=mergeLoreBenchmark(original,result);
 for(const field of ['id','character','books','scripts','loreRetrieval','reviewDraft'])expect(merged[field]).toEqual(original[field]);
 expect(merged.recoveredAt).toBeUndefined();expect(merged.benchmarkedAt).toBeGreaterThan(0);
 expect(merged.extractionDiagnostics).toEqual(result.extractionDiagnostics);expect(merged.keywordScan).toEqual(result.keywordScan);expect(merged.recoveryDiagnostics).toEqual(result.recoveryDiagnostics);
 expect(merged.diagnosticRunIds).toEqual(['normal-run','test-run']);expect(merged.notices).toContain('Original notice');expect(merged.notices).not.toContain('Test-only notice');
 expect(merged.fingerprint).not.toBe(original.fingerprint);expect(original).toEqual(originalBefore);expect(result).toEqual(freshBefore);
 merged.extractionDiagnostics.benchmarkSummary.union.full=99;expect(result.extractionDiagnostics.benchmarkSummary.union.full).toBe(1);
 expect(mergeLoreBenchmark(mergeLoreBenchmark(original,result),result).diagnosticRunIds).toEqual(['normal-run','test-run']);
});
test('benchmark merge rejects mismatched cards or mislabeled reports, and clears stale scan evidence',()=>{
 expect(()=>mergeLoreBenchmark(capture(),{...fresh(),sourceUrl:'different'})).toThrow('different card');
 expect(()=>mergeLoreBenchmark(capture(),{...fresh(),extractionDiagnostics:{recoveryMode:'standard'}})).toThrow('isolated');
 const result=fresh();delete result.keywordScan;delete result.recoveryDiagnostics;result.extractionDiagnostics.outcome='recovery-failed';
 const merged=mergeLoreBenchmark(capture(),result);expect(merged.keywordScan).toBeUndefined();expect(merged.recoveryDiagnostics).toEqual([]);expect(merged.notices.some(n=>n.includes('incomplete'))).toBe(true);
});
test('benchmark failures retain the sanitized engine reason and fixed archive warning without merging normal test lore notices',()=>{
 const result=fresh();result.extractionDiagnostics.outcome='recovery-failed';
 const reason='Prompt recovery could not run. JanitorAI returned an unrecognized prompt layout.';
 const archive='This extraction’s diagnostic archive could not be saved. Its report is still included in the capture.';
 result.notices=[reason,archive,'Original book was omitted.','Recovered lore from a test response.'];
 const merged=mergeLoreBenchmark(capture(),result);
 expect(merged.notices).toContain(reason);expect(merged.notices).toContain(archive);expect(merged.notices).toContain('Original notice');
 expect(merged.notices).not.toContain('Original book was omitted.');expect(merged.notices).not.toContain('Recovered lore from a test response.');
 result.extractionDiagnostics.outcome='completed';
 const success=mergeLoreBenchmark(capture(),result);expect(success.notices).not.toContain(reason);expect(success.notices).toContain(archive);
});

test('incomplete benchmark retains follow-up and account cleanup failures without replacing downloaded lore',()=>{
 const original=capture(),result=fresh();result.extractionDiagnostics.outcome='recovery-failed';
 const reasons=[
  'Lore follow-up could not finish. Earlier recovered lore was retained. Timed out waiting for a response.',
  'Temporary Janitor chat owned-chat could not be removed. Target page was closed.',
  'Temporary persona owned-persona could not be removed. Target page was closed.',
  'Janitor settings could not be restored. Target page was closed. Saved settings recovery will be retried before the next extraction.',
 ];
 result.notices=[...reasons,'Recovered test lore should remain isolated.','Follow-up tried 120 new activation terms. Earlier recovered lore was retained.'];
 const merged=mergeLoreBenchmark(original,result);
 for(const reason of reasons)expect(merged.notices).toContain(reason);
 expect(merged.notices).not.toContain(result.notices[4]);expect(merged.notices).not.toContain(result.notices[5]);
 expect(merged.books).toEqual(original.books);expect(merged.character).toEqual(original.character);
 result.extractionDiagnostics.outcome='completed';
 const success=mergeLoreBenchmark(original,result);
 for(const reason of reasons)expect(success.notices).not.toContain(reason);
});
test('a later ordinary recovery still merges returned books and supersedes the benchmark report',()=>{
 const original=mergeLoreBenchmark(capture(),fresh()),normal={...fresh(),extractionDiagnostics:{runId:'later-run',recoveryMode:'standard'},diagnosticRunIds:['later-run']};
 const merged=mergeLoreRecovery(original,normal);
 expect(merged.books).toHaveLength(2);expect(merged.extractionDiagnostics.recoveryMode).toBe('standard');expect(merged.diagnosticRunIds).toEqual(['normal-run','test-run','later-run']);
});
test('basic controller refuses every benchmark start before reading captures or doing native work',async()=>{
 const calls:any[]=[];const card=capture();
 const handle=createController({userStorage:{getJson:async(_p:any,o:any)=>o.fallback}} as any,async(_user,path,body)=>{calls.push([path,body]);return path.startsWith('/captures/')?card:{id:'test-job',status:'running',recoveryMode:body.recoveryMode};});
 for(const mode of ['benchmark','standard',undefined,null,true,'unknown',{}])await expect(handle('benchmark-user','start-lore-recovery',{id:card.id,fingerprint:card.fingerprint,recoveryMode:mode})).rejects.toMatchObject({code:'ADVANCED_EXTRACTION_UNAVAILABLE'});
 expect(calls).toHaveLength(0);
});

async function ui(card:any,run:(root:HTMLElement,panel:any,calls:any[],busy:boolean[])=>Promise<void>|void,reply:(command:string,args:any)=>any=()=>({id:'job',status:'running',recoveryMode:'benchmark'})){
 const window=new Window(),previous=globalThis.document;(globalThis as any).document=window.document;
 const root=document.createElement('div'),calls:any[]=[],busy:boolean[]=[];
 const panel=createLoreRecoveryPanel(root,card,async(command,args)=>{calls.push([command,args]);return reply(command,args);},{before:()=>calls.push(['draft']),busy:value=>busy.push(value),complete:()=>calls.push(['complete'])});
 try{await run(root,panel,calls,busy);}finally{panel.dispose();globalThis.document=previous;await window.happyDOM.close();}
}
const tick=()=>new Promise(resolve=>setTimeout(resolve,5));
const testButton=(root:HTMLElement)=>root.querySelector<HTMLButtonElement>('[data-action="test-recovery"]')!;
test('fully downloaded cards expose a separate per-run test action with an explicit mode',()=>ui(capture(),async(root,_panel,calls,busy)=>{
 expect(root.querySelector('button')!.hidden).toBe(true);expect(testButton(root).hidden).toBe(false);expect(root.textContent).toContain('reserved for comparison');
 testButton(root).click();testButton(root).click();await tick();
 expect(calls.filter(row=>row[0]==='start-lore-recovery')).toEqual([['start-lore-recovery',{id:'capture',fingerprint:'before',recoveryMode:'benchmark'}]]);
 expect(busy).toContain(true);expect(root.querySelector('strong')!.textContent).toBe('Recovery test running');expect(root.querySelector('button')!.textContent).toBe('Cancel test');expect(root.querySelector('button')!.hidden).toBe(false);
}));
test('test action hides for missing references or saved cards and locks during saving',async()=>{
 for(const card of [{...capture(),books:[book('raw','raw')]},{...capture(),books:[book('partial','public-partial')]},{...capture(),receipt:{status:'done'}}])await ui(card,root=>expect(testButton(root).hidden).toBe(true));
 await ui(capture(),(root,panel)=>{panel.lock(true);expect(testButton(root).disabled).toBe(true);panel.lock(false);expect(testButton(root).disabled).toBe(false);});
});
test('a reopened benchmark keeps cancellation available even with no missing books',()=>ui({...capture(),loreRecoveryJob:{id:'job',status:'running',recoveryMode:'benchmark'}},async(root,_panel,calls,busy)=>{
 await tick();expect(root.querySelector('button')!.hidden).toBe(false);expect(testButton(root).hidden).toBe(true);root.querySelector('button')!.click();await tick();
 expect(calls.some(row=>row[0]==='cancel-lore-recovery'&&row[1].id==='job')).toBe(true);expect(calls.some(row=>row[0]==='start-lore-recovery')).toBe(false);expect(busy.at(-1)).toBe(true);
},command=>({id:'job',status:'running',recoveryMode:'benchmark',cancelRequested:command==='cancel-lore-recovery'})));
test('benchmark result reports comparable entries and does not present unknown coverage as zero percent',async()=>{
 await ui({...capture(),extractionDiagnostics:fresh().extractionDiagnostics},root=>{
  const result=root.querySelector<HTMLElement>('[data-role="recovery-test-result"]')!;expect(result.hidden).toBe(false);expect(result.textContent).toContain('1 of 2 comparable entries returned across all captured responses (50.0%)');expect(result.textContent).toContain('unsupported original entries');
 });
 await ui({...capture(),extractionDiagnostics:{recoveryMode:'benchmark',benchmarkSummary:{union:{full:0,total:0,percentage:null}}}},root=>{
  const result=root.querySelector<HTMLElement>('[data-role="recovery-test-result"]')!;expect(result.textContent).toContain('could not be scored');expect(result.textContent).not.toContain('0.0%');
 });
});
test('legacy benchmark union score covers captured responses and discloses identical original bodies',()=>ui({...capture(),extractionDiagnostics:{...fresh().extractionDiagnostics,turns:[{phase:'bootstrap'},{phase:'recovery'}],benchmarkSummary:{union:{full:2,total:3,percentage:66.666,sharedBodyFullEntries:2}}}},root=>{
 const result=root.querySelector<HTMLElement>('[data-role="recovery-test-result"]')!;
 expect(result.textContent).toContain('2 of 3 comparable entries returned across all captured responses (66.7%)');expect(result.textContent).toContain('does not prove separate activations');
 expect(root.querySelector<HTMLElement>('[data-role="recovery-third-pass"]')!.hidden).toBe(true);
}));

test('third-pass results show algorithm-only counts separately from first-two-pass assistance',()=>ui({...capture(),extractionDiagnostics:{...fresh().extractionDiagnostics,
 turns:[{phase:'bootstrap'},{phase:'recovery'},{phase:'recovery'},{phase:'recovery'}],
 thirdPass:{version:1,pass:3,status:'captured',attempted:true,keywordScan:{keywords:4,planner:{policy:'newly-observed-names-only'}},addedBlocks:2},
 clueTrace:{status:'saved',records:12,confirmed:8},benchmarkSummary:{union:{full:3,total:3,percentage:100}},
 keywordScan:{llmAssist:{status:'assisted',model:'Fixture',policy:'expand-evidence-map-v1',added:1}},
}},root=>{
 const third=root.querySelector<HTMLElement>('[data-role="recovery-third-pass"]')!;expect(third.hidden).toBe(false);expect(third.textContent).toBe('Third pass: algorithm only; tried 4 newly observed names. Retained 2 additional lore blocks.');
 expect(root.querySelector('[data-role="recovery-assist-result"]')!.textContent).toContain('First pass: Fixture');expect(root.querySelector('[data-role="recovery-assist-result"]')!.textContent).not.toContain('Third');
 expect(root.querySelector('[data-role="recovery-test-result"]')!.textContent).toContain('3 of 3 comparable entries returned across all captured responses');
 expect(root.querySelector('[data-role="recovery-clue-trace"]')!.textContent).toContain('all recorded recovery passes');
}));

test('third-pass skip and failure reasons are readable without claiming an extra model call or recovery gain',async()=>{
 for(const [reason,text]of [['no-new-lore','the second pass returned no new lore'],['no-new-terms','no untried names were found in the new lore'],['no-second-pass','the second pass was not needed'],['previous-pass-incomplete','the second pass did not complete']]){
  await ui({...capture(),extractionDiagnostics:{...fresh().extractionDiagnostics,thirdPass:{status:'skipped',reason,attempted:false}}},root=>{
   const result=root.querySelector('[data-role="recovery-third-pass"]')!.textContent;expect(result).toContain(`skipped because ${text}`);expect(result).toContain('No additional model call.');expect(result).not.toContain('Retained');
  });
 }
 for(const status of ['failed','interrupted'])await ui({...capture(),extractionDiagnostics:{...fresh().extractionDiagnostics,thirdPass:{status,attempted:true,keywordScan:{keywords:4}}}},root=>{
  const result=root.querySelector('[data-role="recovery-third-pass"]')!.textContent;expect(result).toContain(`Third pass: ${status}.`);expect(result).toContain('Earlier recovered lore was kept.');expect(result).not.toContain('Retained');
 });
});

test('cross-passage review distinguishes model clue selection from recovered entry coverage',()=>ui({...capture(),extractionDiagnostics:{...fresh().extractionDiagnostics,
 keywordScan:{llmAssist:{status:'assisted',model:'Fixture',policy:'connect-observed-passages-v1',returnedCandidates:4,accepted:2,added:1,deferred:1,rejections:{'already-attempted':2}}},
 followUp:{keywordScan:{llmAssist:{status:'fallback',reason:'no-valid-candidates',policy:'connect-observed-passages-v1',returnedCandidates:3,accepted:0,added:0,rejections:{'already-attempted':3}}}},
}},root=>{
 const result=root.querySelector('[data-role="recovery-assist-result"]')!.textContent;
 expect(result).toContain('First pass: Fixture proposed cross-passage clues.');expect(result).toContain('4 proposed; 2 source-validated; 1 selected for submission');
 expect(result).toContain('clue counts, not recovered entries');expect(result).toContain('Second pass: source-grounded plan retained');expect(result).toContain('3 already tried');
 expect(result).not.toContain('1 additional');expect(root.querySelector<HTMLElement>('[data-role="recovery-third-pass"]')!.hidden).toBe(true);
}));
