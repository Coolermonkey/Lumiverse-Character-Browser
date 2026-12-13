import {fixtureModal} from './modal-fixture';
import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {setup} from './frontend-fixture';
import {sourceIds,type Source} from '../src/sources';
const wait=()=>new Promise(r=>setTimeout(r,10));
async function until(check:()=>boolean){const end=Date.now()+2500;while(!check()&&Date.now()<end)await wait();expect(check()).toBe(true);}
async function fixture(run:(f:any)=>Promise<void>){
 const w=new Window(),oldDoc=globalThis.document,oldFetch=globalThis.fetch;(globalThis as any).document=w.document;
 const root=document.createElement('div');document.body.append(root);
 const requests:any[]=[],jobs=new Map<string,any>();let activate=()=>{},saveRelease:(()=>void)|undefined,holdSave=false,holdRefresh=false;
 const accounts=sourceIds.map(source=>({source,state:source==='janitor'?'signed_in':'guest',username:source==='janitor'?'first':'',checkedAt:1}));
 const catalogs=(source:Source)=>requests.filter(o=>o.source===source&&o.operation.endsWith('browse'));
 globalThis.fetch=(async(_url:any,init:any)=>{
  const {command,args}=JSON.parse(init.body);let data:any={};
  if(command==='accounts')data={accounts:accounts.map(a=>({...a}))};
  if(command==='save-filters'&&holdSave)await new Promise<void>(r=>saveRelease=r);
  if(command==='start'){const id='job'+requests.length;requests.push(args);jobs.set(id,{...args,revision:catalogs(args.source).length});data={id};}
  if(command==='job'){
   const o=jobs.get(args.id);
   if(o.operation.endsWith('-login')){const source=o.operation.split('-')[0];Object.assign(accounts.find(a=>a.source===source)!,{state:'signed_in',username:'second'});data={operation:o.operation,status:'done',accounts:accounts.map(a=>({...a}))};}
   else data={operation:o.operation,status:holdRefresh&&o.refresh?'running':'done',catalog:{...o,hasMore:false,cards:[{id:'blocked',name:'Excluded '+o.revision,tags:['Angst'],nsfw:false},{id:'allowed',name:'Allowed '+o.revision,tags:['Fantasy'],nsfw:false}]}};
  }
  return Response.json({data});
 }) as any;
 const cleanup=setup({ui:{showModal:fixtureModal,registerDrawerTab:()=>({root,onActivate:(fn:any)=>{activate=fn;return()=>{}},destroy:()=>root.remove()})},dom:{addStyle:()=>()=>{}}} as any);
 const click=(selector:string)=>root.querySelector<HTMLButtonElement>(selector)!.click();
 try{await wait();activate();await until(()=>!!root.querySelector('.catalog-card'));await run({root,w,accounts,catalogs,activate,click,holdSave:()=>holdSave=true,releaseSave:()=>{holdSave=false;saveRelease?.();},holdRefresh:()=>holdRefresh=true,releaseRefresh:()=>holdRefresh=false});}
 finally{cleanup();globalThis.fetch=oldFetch;(globalThis as any).document=oldDoc;await w.happyDOM.close();}
}
for(const source of ['janitor','chub','saucepan'] as const)test(source+' login refreshes the catalog without remounting the extension',()=>fixture(async({click,catalogs,root,accounts,activate}:any)=>{
 click('#pulls-tab-'+source);document.querySelector<HTMLButtonElement>('.chub-warning-proceed')?.click();await until(()=>catalogs(source).length===1&&!!root.querySelector('#pulls-panel-'+source+' .catalog-card'));
 if(source==='janitor'){accounts[0].state='signed_out';activate();await until(()=>root.querySelector('[data-source=janitor]')?.getAttribute('data-state')==='signed_out');}
 click('.source-account-status');click('[data-source='+source+'] button');
 await until(()=>root.querySelector('[data-source='+source+']')?.getAttribute('data-state')==='signed_in');
 click('#pulls-tab-browse');await until(()=>catalogs(source).length===2);
 expect(catalogs(source).at(-1)).toMatchObject({page:1,refresh:true});
 await until(()=>root.querySelector('#pulls-panel-'+source+' .catalog')?.textContent?.includes('Allowed 2'));
}));
test('saved exclusions refresh the existing search once and apply before the save finishes',()=>fixture(async({root,w,click,catalogs,holdSave,releaseSave}:any)=>{
 const search=root.querySelector('#pulls-panel-janitor input[type=search]');search.value='forest';search.form.dispatchEvent(new w.Event('submit',{cancelable:true}));
 await until(()=>root.querySelector('#pulls-panel-janitor .catalog')?.textContent?.includes('Allowed 2'));
 holdSave();click('#pulls-tab-filters');
 const input=root.querySelector('.filter-add input');input.value='Angst';input.form.dispatchEvent(new w.Event('submit',{cancelable:true}));
 expect(root.querySelector('#pulls-panel-janitor .catalog').textContent).not.toContain('Excluded');
 expect(catalogs('janitor')).toHaveLength(2);releaseSave();await until(()=>root.querySelector('.filter-save-status').textContent==='Saved');
 click('#pulls-tab-browse');await until(()=>catalogs('janitor').length===3);
 expect(catalogs('janitor').at(-1)).toMatchObject({refresh:true,page:1,search:'forest'});
 await until(()=>root.querySelector('#pulls-panel-janitor .catalog')?.textContent?.includes('Allowed 3'));
 expect(root.querySelector('#pulls-panel-janitor .catalog').textContent).not.toContain('Excluded');
 click('#pulls-tab-filters');click('#pulls-tab-browse');await wait();expect(catalogs('janitor')).toHaveLength(3);
}));
test('account changes during a refresh queue a newer refresh instead of accepting the old response',()=>fixture(async({root,accounts,catalogs,activate,holdRefresh,releaseRefresh}:any)=>{
 holdRefresh();accounts[0].username='second';activate();await until(()=>catalogs('janitor').length===2);
 accounts[0].username='third';activate();await wait();releaseRefresh();activate();
 await until(()=>catalogs('janitor').length===3);await until(()=>root.querySelector('#pulls-panel-janitor .catalog')?.textContent?.includes('Allowed 3'));
 expect(catalogs('janitor').slice(1).every((o:any)=>o.refresh===true)).toBe(true);
 const count=catalogs('janitor').length;accounts[0].checkedAt++;activate();await wait();expect(catalogs('janitor')).toHaveLength(count);
}));

