import {createDownloadSafety} from '../shared/download-safety';
const safety=createDownloadSafety(()=>null,()=>{});safety.configure(false);
import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {setup} from './frontend-fixture';
const wait=()=>new Promise(r=>setTimeout(r,25));
test('with Datacat enabled each source tab routes Info and Extract to its own handler, with separate access actions',async()=>{
  const window=new Window(),oldDoc=globalThis.document,oldFetch=globalThis.fetch;(globalThis as any).document=window.document;
  const root=document.createElement('div');document.body.append(root);let activate=()=>{},job:any={};const operations:string[]=[];
  let revision=0;
  globalThis.fetch=(async(_url:any,init:any)=>{const {command,args}=JSON.parse(init.body);let data:any={};
    if(command==='safety')data=safety.view();
    if(command==='enqueue-download')data={queue:{revision:++revision,waiting:[{...args,key:args.source+'/'+args.target.toLowerCase()}]}};
    if(command==='list')data={captures:[]};
    if(command==='start'){job=args;operations.push(args.operation);data={id:'job-'+operations.length,queue:{revision:++revision,waiting:[]}};}
    if(command==='job'){
      if(job.operation==='browse'||job.operation.endsWith('-browse'))data={operation:job.operation,status:'done',catalog:{...job,cards:[{id:'fixture',publicDefinition:true,path:'11111111-1111-1111-1111-111111111111',name:'Fixture',url:'https://janitorai.com/characters/11111111-1111-1111-1111-111111111111'}]}};
      else if(job.operation.endsWith('-info'))data={operation:job.operation,status:'done',info:{name:'Fixture',url:'https://example.com/card',descriptionHtml:'<p>Info page</p>',definitionPublic:job.operation!=='janitor-info'}};
      else data={operation:job.operation,status:'failed',error:'Stopped before any real extraction in fixture'};
    }
    expect(command).not.toBe('import');return Response.json({data});}) as any;
  const cleanup=setup({ui:{registerDrawerTab:()=>({root,onActivate:(fn:any)=>{activate=fn;return()=>{};},destroy:()=>root.remove()}),showModal:()=>{const root=document.createElement('div');root.className='fixture-modal';document.body.append(root);let done=()=>{};return{root,onDismiss:(fn:any)=>{done=fn;},dismiss:()=>{root.remove();done();}};}},dom:{addStyle:()=>()=>{}}} as any,true);
  try{
    await wait();activate();await wait();
    for(const source of ['janitor','chub','saucepan','datacat']){
      root.querySelector<HTMLButtonElement>('#pulls-tab-'+source)!.click();document.querySelector<HTMLButtonElement>('.chub-warning-proceed')?.click();await wait();await wait();
      const panel=root.querySelector('#pulls-panel-'+source)!;
      const labels:Record<string,string[]>={janitor:['Trending','Popular','Following'],chub:['Trending','Popular','Newest first','Following'],saucepan:['Trending','Popular','Newest first','Following'],datacat:['Newest first','Highly rated','Chat count']};
      expect([...panel.querySelectorAll('.sort-select option')].map(o=>o.textContent)).toEqual(labels[source]);
      [...panel.querySelectorAll<HTMLButtonElement>('.catalog-card button')].find(b=>b.getAttribute('aria-label')?.startsWith('Info for '))!.click();await wait();await wait();
      expect(operations.at(-1)).toBe(source+'-info');
      const popup=document.querySelector('.fixture-modal')!;const extract=[...popup.querySelectorAll<HTMLButtonElement>('button')].find(b=>b.textContent===(source==='janitor'?'Extract':'Download'))!;expect(extract.disabled).toBe(false);
      if(source==='saucepan')expect(popup.textContent).not.toContain('Sign in on PC');if(source==='datacat')expect(popup.textContent).toContain('Verify downloads');
      extract.click();await wait();await wait();expect(operations.at(-1)).toBe(source==='janitor'?'inspect':source+'-inspect');
    }
    expect(operations.filter(o=>o==='inspect')).toHaveLength(1);expect(root.querySelectorAll('input[type=url]')).toHaveLength(0);
  }finally{cleanup();globalThis.fetch=oldFetch;(globalThis as any).document=oldDoc;await window.happyDOM.close();}
});

