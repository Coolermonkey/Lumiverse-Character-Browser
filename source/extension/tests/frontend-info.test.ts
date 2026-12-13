import {createDownloadSafety} from '../shared/download-safety';
const safety=createDownloadSafety(()=>null,()=>{});safety.configure(false);
import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {setup} from './frontend-fixture';
const wait=()=>new Promise(r=>setTimeout(r,20));

test('grid and detail preserve per-site FIFO and reviews while Datacat verification leaves Chub running',async()=>{
  const w=new Window({url:'http://localhost:7860'}),oldDoc=globalThis.document,oldFetch=globalThis.fetch;
  (globalThis as any).document=w.document;
  const root=document.createElement('div');document.body.append(root);
  const jobs=new Map<string,any>(),starts:string[]=[],previews:string[]=[];
  let queueRevision=0;
  const waiting:any[]=[];
  const active:Record<string,string>={},downloads:Record<string,any>={};let overlap=false;
  const wake=async()=>{document.dispatchEvent(new w.Event('visibilitychange') as any);await wait();await wait();};
  const names=['One','Two','Three','Four','Five'];
  const cards=names.map((name,i)=>({id:name,path:'maker/'+name,name,url:'https://chub.ai/characters/maker/'+name,publicDefinition:true}));
  const cat={id:'11111111-1111-1111-1111-111111111111',name:'Verify me',path:'11111111-1111-1111-1111-111111111111'};
  const ctx:any={dom:{addStyle:()=>()=>{}},ui:{
    registerDrawerTab:()=>({root,onActivate:()=>()=>{},destroy:()=>root.remove()}),
    showModal:()=>{const box=document.createElement('div');document.body.append(box);let closed=()=>{};
      return {root:box,onDismiss:(fn:any)=>{closed=fn;},dismiss:()=>{box.remove();closed();}};}
  }};
  globalThis.fetch=(async(_url:any,init:any)=>{
    const {command,args}=JSON.parse(init.body);let data:any={};
    if(command==='safety')data=safety.view();
    else if(command==='state')data={downloads,queue:{revision:queueRevision,waiting}};
    else if(command==='enqueue-download'){
      waiting.push({...args,key:args.source+'/'+args.target.toLowerCase()});
      data={queue:{revision:++queueRevision,waiting}};
    }else if(command==='start'){
      const id='job-'+jobs.size,operation=args.operation;
      const job:any={operation,status:'done'};
      if(operation.endsWith('browse'))job.catalog={...args,hasMore:false,cards:operation==='datacat-browse'?[cat]:cards};
      else if(operation.endsWith('info'))job.info={name:'Two',tags:[],greetings:[],url:cards[1].url};
      else{const source=operation.split('-')[0];if(active[source])overlap=true;active[source]=id;starts.push(args.path||args.url);job.status='running';downloads[source]={id,source,name:args.cardName,key:source+'/'+args.path};}
      if(args.queueTicket)waiting.splice(waiting.findIndex(item=>item.ticket===args.queueTicket),1);
      jobs.set(id,job);data={id,queue:{revision:++queueRevision,waiting}};
    }else if(command==='job')data=jobs.get(args.id);
    else if(command==='ack-job'){for(const source of Object.keys(active))if(active[source]===args.id){delete active[source];delete downloads[source];}}
    else if(command==='cancel-extraction'&&args.kind==='job')jobs.get(args.id).status='canceled';
    else if(command==='list'){data={captures:[...jobs.values()].filter(job=>job.captureId).map(job=>({id:job.captureId,name:job.captureId,status:'ready',source:'chub'}))};}
    else if(command==='preview'){previews.push(args.id);data={id:args.id,ready:true,character:{name:args.id},books:[],notices:[]};}
    else if(command==='datacat-client')data={configured:true,official:true,linked:true};
    else if(command==='import')throw Error('Unexpected save');
    return Response.json({data});
  }) as any;
  const cleanup=setup(ctx,true);
  const tile=(index:number,source='chub')=>root.querySelectorAll<HTMLElement>('#pulls-panel-'+source+' .catalog-card')[index];
  const click=(parent:ParentNode,label:string)=>Array.from(parent.querySelectorAll('button')).find(b=>(label==='Info'?b.getAttribute('aria-label')?.startsWith('Info for '):(b.textContent===label||label==='Extract'&&b.textContent==='Download')))!.click();
  const finish=async(result:any,source='chub')=>{Object.assign(jobs.get(active[source]),result);await wake();};
  try{
    await wait();root.querySelector<HTMLButtonElement>('#pulls-tab-chub')!.click();document.querySelector<HTMLButtonElement>('.chub-warning-proceed')?.click();await wake();
    click(tile(0),'Extract');await wait();click(tile(0),'Extract');
    click(tile(1),'Info');await wake();click(document.querySelector('.info-popup')!,'Extract');
    await wait();click(tile(1),'Extract');click(tile(2),'Extract');await wait();
    expect(starts).toEqual(['maker/One']);expect(root.textContent).toContain('2 queued');
    await finish({status:'done',captureId:'one'});expect(starts.at(-1)).toBe('maker/Two');
    await finish({status:'done',captureId:'two'});expect(previews).toEqual([]);
    expect(document.querySelector('.review-popup')).toBeNull();
    root.querySelector<HTMLButtonElement>('#pulls-tab-recent')!.click();await wait();
    expect(Array.from(root.querySelectorAll('.history-list .history-item h3')).map(el=>el.textContent)).toEqual(['one','two']);
    click(root.querySelector('.history-list .history-item')!,'Review');await wait();expect(previews).toEqual(['one']);
    expect(document.querySelector('.review-popup h2')!.textContent).toBe('one');
    click(document.querySelector('.review-popup')!,'Close');await wait();expect(previews).toEqual(['one']);expect(document.querySelector('.review-popup')).toBeNull();
    root.querySelector<HTMLButtonElement>('#pulls-tab-datacat')!.click();await wake();
    click(tile(0,'datacat'),'Extract');await wait();click(tile(3),'Extract');await wait();
    await finish({status:'failed',error:'Fixture failure'});expect(starts.at(-1)).toBe('maker/Four');
    expect(root.textContent).toContain('Three — Fixture failure');
    await finish({status:'failed',error:'Verify',verificationRequired:true,retryPath:cat.path},'datacat');
    expect(starts).toHaveLength(5);expect(document.body.textContent).toContain('Datacat needs a security check');
    click(tile(4),'Extract');await wake();expect(starts).toHaveLength(5);
    const verify=Array.from(document.querySelectorAll('p')).find(p=>p.textContent!.includes('Datacat needs a security check'))!;
    click(verify.parentElement!,'Close');await wait();expect(starts.at(-1)).toBe('maker/Four');
    await finish({status:'done',captureId:'four'});expect(starts.at(-1)).toBe('maker/Five');
    expect(overlap).toBe(false);
  }finally{cleanup();globalThis.fetch=oldFetch;(globalThis as any).document=oldDoc;await w.happyDOM.close();}
});
test('Info opens inside Lumiverse, does not extract/save, and Extract remains an explicit popup action',async()=>{
  const window=new Window(),oldDoc=globalThis.document,oldFetch=globalThis.fetch;(globalThis as any).document=window.document;
  const root=document.createElement('div');document.body.append(root);let activate=()=>{},job:any={},finishInfo=true,revision=0;const calls:any[]=[];
  globalThis.fetch=(async(_url:any,init:any)=>{const {command,args}=JSON.parse(init.body);calls.push({command,args});let data:any={};
    if(command==='safety')data=safety.view();
    if(command==='enqueue-download')data={queue:{revision:++revision,waiting:[{...args,key:args.source+'/'+args.target.toLowerCase()}]}};
    if(command==='list')data={captures:[]};
    if(command==='start'){job=args;data={id:'job-'+calls.length,queue:{revision:++revision,waiting:[]}};}
    if(command==='job')data=job.operation==='browse'?{operation:'browse',status:'done',catalog:{...job,hasMore:false,cards:[{id:'fixture',publicDefinition:true,name:'Fixture card',url:'https://janitorai.com/characters/11111111-1111-1111-1111-111111111111'}]}}:job.operation==='janitor-info'?{operation:job.operation,status:finishInfo?'done':'running',info:finishInfo?{name:'Fixture card',url:'https://janitorai.com/characters/11111111-1111-1111-1111-111111111111',descriptionHtml:'<h2>Full page description</h2><p>Read this before extraction.</p>',greetings:['<p>First</p>'],tags:[]}:undefined}:{operation:'inspect',status:'running'};
    return Response.json({data});}) as any;
  const cleanup=setup({ui:{registerDrawerTab:()=>({root,onActivate:(fn:any)=>{activate=fn;return()=>{};},destroy:()=>root.remove()}),showModal:()=>{const modal=document.createElement('div');modal.className='fixture-modal';document.body.append(modal);let dismissed=()=>{};return{root:modal,onDismiss:(fn:any)=>{dismissed=fn;},dismiss:()=>{modal.remove();dismissed();}};}},dom:{addStyle:()=>()=>{}}} as any);
  try{
    await wait();activate();await wait();await wait();const info=[...root.querySelectorAll('.catalog-card button')].find(b=>b.getAttribute('aria-label')?.startsWith('Info for '))!;
    info.click();await wait();await wait();expect(document.querySelector('.fixture-modal')!.textContent).toContain('Full page description');expect(calls.filter(c=>c.command==='start').map(c=>c.args.operation)).toEqual(['browse','janitor-info']);expect(calls.some(c=>c.command==='import'||c.command==='preview')).toBe(false);
    [...document.querySelectorAll('.fixture-modal button')].find(b=>b.textContent==='Close')!.click();finishInfo=false;info.click();await wait();[...document.querySelectorAll('.fixture-modal button')].find(b=>b.textContent==='Close')!.click();finishInfo=true;activate();await wait();expect(document.querySelector('.fixture-modal')).toBeNull();
    info.click();await wait();await wait();[...document.querySelectorAll('.fixture-modal button')].find(b=>b.textContent==='Extract')!.click();await wait();expect(calls.filter(c=>c.command==='start').at(-1).args.operation).toBe('inspect');expect(document.querySelector('.fixture-modal')).toBeNull();
  }finally{cleanup();globalThis.fetch=oldFetch;(globalThis as any).document=oldDoc;await window.happyDOM.close();}
});

test('Janitor grid and detail deduplicate queued clicks and automatically start the next card',async()=>{
  const window=new Window({url:'http://localhost:7860'});
  const oldDoc=globalThis.document,oldFetch=globalThis.fetch;
  (globalThis as any).document=window.document;
  const root=document.createElement('div');
  document.body.append(root);
  const cards=['11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222'].map((id,index)=>({
    id,name:'Fixture '+(index+1),url:'https://janitorai.com/characters/'+id,publicDefinition:true,
  }));
  const jobs=new Map<string,any>();
  const starts:{operation:string;url:string}[]=[];
  let active='',activate=()=>{},revision=0;const waiting:any[]=[];
  globalThis.fetch=(async(_url:any,init:any)=>{
    const {command,args}=JSON.parse(init.body);
    let data:any={};
    if(command==='safety')data=safety.view();
    else if(command==='enqueue-download'){waiting.push({...args,key:args.source+'/'+args.target.toLowerCase()});data={queue:{revision:++revision,waiting}};}
    else if(command==='start'){
      const id='job-'+jobs.size,operation=args.operation;
      const job:any={operation,status:'done'};
      if(operation==='browse')job.catalog={...args,cards,hasMore:false};
      else if(operation==='janitor-info')job.info={...cards[1],definitionPublic:true,tags:[],greetings:[]};
      else{
        starts.push({operation,url:args.url});
        active=id;
        job.status='running';
      }
      jobs.set(id,job);
      if(args.queueTicket)waiting.shift();data={id,queue:{revision:++revision,waiting}};
    }else if(command==='job')data=jobs.get(args.id);
    else if(command==='accounts')data={accounts:[{source:'janitor',state:'signed_in'}]};
    else if(command==='list')data={captures:[]};
    return Response.json({data});
  }) as any;
  const cleanup=setup({dom:{addStyle:()=>()=>{}},ui:{
    registerDrawerTab:()=>({root,onActivate:(fn:()=>void)=>{activate=fn;return()=>{};},destroy:()=>root.remove()}),
    showModal:()=>{
      const box=document.createElement('div');document.body.append(box);
      let closed=()=>{};
      return {root:box,onDismiss:(fn:()=>void)=>{closed=fn;},dismiss:()=>{box.remove();closed();}};
    },
  }} as any);
  const button=(parent:ParentNode,label:string)=>Array.from(parent.querySelectorAll('button')).find(b=>(label==='Info'?b.getAttribute('aria-label')?.startsWith('Info for '):(b.textContent===label||label==='Extract'&&b.textContent==='Download')))!;
  const wake=async()=>{document.dispatchEvent(new window.Event('visibilitychange') as any);await wait();await wait();};

  const first={operation:'inspect',url:cards[0].url},second={operation:'inspect',url:cards[1].url};
  try{
    await wait();activate();await wake();
    const [tileA,tileB]=root.querySelectorAll('#pulls-panel-janitor .catalog-card');
    button(tileA,'Extract').click();await wait();
    expect(starts).toEqual([first]);

    button(tileB,'Extract').click();await wait();
    root.querySelector<HTMLButtonElement>('.manager-toggle')!.click();
    expect(root.querySelector('.manager-queue-summary')!.textContent).toContain('1 queued');
    button(tileB,'Info').click();await wake();
    const popup=document.querySelector('.info-popup')!;
    button(popup,'Extract').click();await wait();
    expect(document.querySelector('.info-popup')).toBeNull();expect(waiting).toHaveLength(1);
    expect(starts).toEqual([first]);

    Object.assign(jobs.get(active),{status:'done',captureId:'fixture-one'});
    await wake();
    expect(root.querySelector('.manager-queue-summary')!.textContent).toContain('1 active');
    expect(starts).toEqual([first,second]);
    expect(document.querySelector('.info-popup')).toBeNull();
  }finally{
    cleanup();globalThis.fetch=oldFetch;(globalThis as any).document=oldDoc;await window.happyDOM.close();
  }
});

