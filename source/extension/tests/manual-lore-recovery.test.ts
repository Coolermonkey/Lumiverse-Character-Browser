import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {loreRetrieval,missingLore,requireLoreRecovery,mergeLoreRecovery} from '../shared/lore-retrieval';
import {createLoreRecoveryPanel} from '../src/lore-recovery-panel';
import {createCardReview} from '../src/card-review';
import {cleanupModel} from '../shared/lore-cleanup';
import {createController} from '../shared/controller';

const book=(id:string,kind='public',text=id):any=>({id,name:id,kind,worldInfo:{entries:{0:{content:text,key:[]}}}});
const card=(states=['complete','missing']):any=>({id:'capture',source:'janitor-native',sourceUrl:'https://example.test/card',fingerprint:'original',ready:true,notices:[],character:{name:'Original',description:'Keep this',firstMessage:'Hello',alternateGreetings:[]},books:[book('a')],loreRetrieval:{version:1,books:states.map((state,i)=>({id:String.fromCharCode(97+i),title:'Book '+i,state}))}});

test('retrieval report counts source outcomes, not recovered output groups',()=>{
 const report=loreRetrieval(['downloaded','partial','skipped','unavailable'].map((state,i)=>({id:i,title:'Book',state})));
 expect(report.books.map(b=>b.state)).toEqual(['complete','partial','missing','missing']);
 expect(missingLore({...card(),loreRetrieval:report})).toHaveLength(3);
});
test('recovery rejects complete, stale, saved, unsupported and legacy captures',()=>{
 const source=card();expect(()=>requireLoreRecovery(source,'original',null)).not.toThrow();
 for(const [capture,fingerprint,receipt]of [[card(['complete']),'original',null],[source,'stale',null],[source,'original',{status:'failed'}],[{...source,source:'saucepan'},'original',null],[{...source,loreRetrieval:undefined},'original',null]])expect(()=>requireLoreRecovery(capture,fingerprint,receipt)).toThrow();
});
test('recovery preserves original character, complete books and exact raw text; retries deduplicate',()=>{
 const original=card(),fresh={...card(),character:{name:'Changed'},books:[book('a','public','Changed'),book('raw','raw','Recovered text')],notices:['Recovered'],loreRetrieval:card(['missing','partial']).loreRetrieval};
 const merged=mergeLoreRecovery(original,fresh);
 expect(merged.character).toEqual(original.character);expect(merged.books[0]).toEqual(original.books[0]);
 expect(merged.books[1].worldInfo.entries[0].content).toBe('Recovered text');expect(merged.fingerprint).not.toBe(original.fingerprint);
 expect(merged.loreRetrieval.books.map((b:any)=>b.state)).toEqual(['complete','partial']);
 const retried=mergeLoreRecovery(merged,fresh);expect(retried.books).toEqual(merged.books);expect(original.books).toHaveLength(1);
 const failed=mergeLoreRecovery(merged,{...card(),books:[]});expect(failed.loreRetrieval.books[1].state).toBe('partial');expect(failed.books).toEqual(merged.books);
});
test('verified downloads can complete recovery without losing previous source text',()=>{
 const source=card(),fresh={...card(['complete','complete']),books:[book('a'),book('b')]};
 const result=mergeLoreRecovery(source,fresh);expect(missingLore(result)).toEqual([]);expect(result.books.map(b=>b.id)).toEqual(['a','b']);
 expect(()=>mergeLoreRecovery(source,{...fresh,sourceUrl:'different'})).toThrow('different card');
});
test('retries append new intact entries to an unverified public copy',()=>{
 const source={...card(['partial']),books:[book('a','public-partial','First')]},fresh={...card(['partial']),books:[book('a','public-partial','Second')]};
 const merged=mergeLoreRecovery(source,fresh);expect(Object.values<any>(merged.books[0].worldInfo.entries).map(row=>row.content)).toEqual(['First','Second']);
 expect(mergeLoreRecovery(merged,fresh).books).toEqual(merged.books);
});
test('basic controller refuses manual recovery for complete and missing books without reading them',async()=>{
 for(const allowed of [true,false]){
  const source=card(allowed?['missing']:['complete']),calls:any[]=[];
  const handle=createController({userStorage:{getJson:async(_p:any,o:any)=>o.fallback}} as any,async(_user,path,body)=>{calls.push([path,body]);return path.startsWith('/captures/')?source:{id:'job',status:'running'};});
  await expect(handle('alice','start-lore-recovery',{id:'capture',fingerprint:'original'})).rejects.toMatchObject({code:'ADVANCED_EXTRACTION_UNAVAILABLE'});
  expect(calls).toHaveLength(0);
  await expect(handle('alice','start',{operation:'janitor-recover',captureId:'capture'})).rejects.toThrow('Unsupported');
 }
});

async function ui(source:any,run:(root:HTMLElement,panel:any,busy:boolean[],calls:any[],finish:()=>number)=>Promise<void>|void,respond:(command:string,args:any)=>any=()=>({id:'job',status:'running'})){
 const w=new Window(),old=globalThis.document;(globalThis as any).document=w.document;
 const root=document.createElement('div'),busy:boolean[]=[],calls:any[]=[];let complete=0;
 const panel=createLoreRecoveryPanel(root,source,async(command,args)=>{calls.push([command,args]);return respond(command,args);},{before:()=>calls.push(['draft']),busy:v=>busy.push(v),complete:()=>complete++});
 try{await run(root,panel,busy,calls,()=>complete);}finally{panel.dispose();globalThis.document=old;await w.happyDOM.close();}
}
const tick=()=>new Promise(resolve=>setTimeout(resolve,5));
test('complete reports hide recovery; missing reports name the missing book',async()=>{
 await ui(card(['complete']),root=>{expect(root.querySelector('button')!.hidden).toBe(true);});
 await ui(card(),root=>{expect(root.textContent).toContain('1 of 2 retrieved');expect(root.textContent).toContain('Book 1');expect(root.querySelector('button')!.hidden).toBe(false);});
 await ui({...card(),receipt:{status:'done'}},root=>expect(root.querySelector('button')!.hidden).toBe(true));
 await ui({...card(),loreRetrieval:undefined},root=>expect(root.children.length).toBe(0));
});
test('manual start snapshots edits once, locks saving, polls completion and refreshes',()=>ui(card(),async(root,_panel,busy,calls,finish)=>{
 const button=root.querySelector('button')!;button.click();button.click();await tick();
 expect(calls.map(c=>c[0])).toEqual(['draft','start-lore-recovery','job']);expect(busy).toContain(true);expect(finish()).toBe(1);
 expect(calls[1][1]).toEqual({id:'capture',fingerprint:'original'});
},command=>({id:'job',status:command==='job'?'done':'running'})));
test('start failures unlock and present a retry instead of a running label',()=>ui(card(),async(root,_panel,busy)=>{
 root.querySelector('button')!.click();await tick();expect(root.textContent).toContain('Source busy');expect(root.querySelector('strong')!.textContent).not.toContain('running');expect(busy.at(-1)).toBe(false);expect(root.querySelector('button')!.disabled).toBe(false);
},()=>{throw Error('Source busy');}));
test('polling failures keep saves locked until helper status is known',()=>ui({...card(),loreRecoveryJob:{id:'job',status:'running'}},async(root,_panel,busy)=>{
 await tick();expect(busy.at(-1)).toBe(true);expect(root.textContent).toContain('Checking recovery status again');
},()=>{throw Error('Temporarily offline');}));
test('helper restart reloads the saved capture instead of leaving review locked',()=>ui({...card(),loreRecoveryJob:{id:'job',status:'running'}},async(_root,_panel,busy,_calls,finish)=>{
 await tick();expect(busy.at(-1)).toBe(false);expect(finish()).toBe(1);
},()=>{throw Object.assign(Error('Job no longer available'),{code:'DOWNLOAD_JOB_MISSING'});}));
test('cancel targets only the recovery job; no capture discard',()=>ui({...card(),loreRecoveryJob:{id:'job',status:'running'}},async(root,_panel,busy,calls)=>{
 await tick();root.querySelector('button')!.click();await tick();expect(calls.map(c=>c[0])).toContain('cancel-lore-recovery');expect(calls.map(c=>c[0])).not.toContain('cancel-extraction');expect(busy.at(-1)).toBe(true);expect(root.querySelector('button')!.disabled).toBe(true);
},command=>({id:'job',status:'running',cancelRequested:command==='cancel-lore-recovery'})));
test('recovered text is labeled completeness unknown and can be retried',()=>ui({...card(['complete','partial']),loreRetrieval:{...card(['complete','partial']).loreRetrieval,attempted:true}},root=>{
 expect(root.textContent).toContain('completeness');expect(root.textContent).not.toContain('partial');expect(root.querySelector('button')!.textContent).toBe('Retry recovery');
}));
test('recovery action locks while saving',()=>ui(card(),(root,panel)=>{panel.lock(true);expect(root.querySelector('button')!.disabled).toBe(true);panel.lock(false);expect(root.querySelector('button')!.disabled).toBe(false);}));
test('cleanup drafts survive appended recovery without dropping new passages or choices',async()=>{
 const original={...card(),books:[book('a'),book('raw','raw','Name(Arden)\nAge(30)\nA cartographer.')]},plan=cleanupModel(original).plan;
 plan.groups[0].name='My edit';plan.groups[0].keys=['Atlas'];
 const next={...original,books:[...original.books,book('raw-new','raw','Name(Beacon)\nAge(40)\nA lighthouse keeper.')],reviewDraft:{plan,selected:[],bookIds:original.books.map(b=>b.id)}};
 const w=new Window(),old=globalThis.document;(globalThis as any).document=w.document;const root=document.createElement('div');
 const view=createCardReview(root,next);
 try{expect(view.cleanupPlan()!.groups[0]).toMatchObject({name:'My edit',keys:['Atlas']});expect(view.cleanupPlan()!.groups).toHaveLength(2);expect(view.selected.has(plan.groups[0].id)).toBe(false);expect(view.selected.size).toBe(1);}
 finally{view.dispose();globalThis.document=old;await w.happyDOM.close();}
});
