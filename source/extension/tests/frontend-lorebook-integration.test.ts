import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {setup} from './frontend-fixture';
import {fixtureModal} from './modal-fixture';
import {createDownloadSafety} from '../shared/download-safety';

const pause=()=>new Promise(resolve=>setTimeout(resolve,10));
async function until(check:()=>boolean){const deadline=Date.now()+2500;while(!check()&&Date.now()<deadline)await pause();expect(check()).toBe(true);}
function click(parent:ParentNode,text:string){const button=[...parent.querySelectorAll<HTMLButtonElement>('button')].find(node=>node.textContent===text);expect(button).toBeTruthy();button!.click();}

test('connected lorebook uses a transient read, preserves its parent, retries only the child, and ignores a late response after Back',async()=>{
 const window=new Window({url:'http://localhost:7860'}),oldDocument=globalThis.document,oldFetch=globalThis.fetch;
 (globalThis as any).document=window.document;
 const root=document.createElement('div');document.body.append(root);
 const cardId='11111111-1111-1111-1111-111111111111',bookId='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
 const scriptId='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',source='const title = "<b>literal</b>";';
 const cardUrl='https://janitorai.com/characters/'+cardId,bookUrl='https://janitorai.com/scripts/'+bookId;
 const card={id:cardId,name:'Parent character',url:cardUrl,publicDefinition:true,tags:[]};
 const calls:{command:string;args:any}[]=[],jobs=new Map<string,any>();let activate=()=>{},bookAttempts=0,lateStarted=false,lateFinished=false,releaseLate=()=>{};
 const safety=createDownloadSafety(()=>null,()=>{});safety.configure(false);
 const raw=JSON.stringify({entries:[{keys:['Harbor'],content:'The authored harbor entry.'}]});
 globalThis.fetch=(async(_url:any,options:any)=>{
  const {command,args}=JSON.parse(options.body);calls.push({command,args});let data:any={};
  if(command==='safety')data=safety.view();
  if(command==='list')data={captures:[],active:[]};
  if(command==='start'){
   const id='read-'+jobs.size,attempt=args.operation==='janitor-lorebook-info'?++bookAttempts:0;
   jobs.set(id,{...args,attempt});data={id,status:'running',operation:args.operation};
  }
  if(command==='job'){
   const job=jobs.get(args.id);if(!job)throw Error('Unexpected fixture job');
   if(job.operation==='browse')data={status:'done',operation:job.operation,catalog:{...job,hasMore:false,cards:[card]}};
   else if(job.operation==='janitor-info')data={status:'done',operation:job.operation,info:{...card,descriptionHtml:'<h2>Original card description</h2><p>Keep the parent intact.</p>',greetings:['First greeting'],scripts:[{id:scriptId,title:'Weather clock',kind:'script',visibility:'public'}],lorebooks:[{id:bookId,title:'Harbor lore',url:bookUrl,description:'A connected authored book.',visibility:'public',kind:'lorebook'}]}};
   else if(job.operation==='janitor-script-info')data={status:'done',operation:job.operation,info:{source:'janitor',id:scriptId,kind:'script',title:'Weather clock',descriptionHtml:'<p>Authored script notes.</p>',rawSource:source,visibility:'public',codePublic:true,pageAvailable:true}};
   else if(job.operation==='janitor-lorebook-info'){
    if(job.attempt===4){lateStarted=true;await new Promise<void>(resolve=>{releaseLate=resolve;});lateFinished=true;}
    data=job.attempt===2?{status:'failed',operation:job.operation,error:'Fixture lorebook access failed.'}:{status:'done',operation:job.operation,info:{source:'janitor',id:bookId,title:'Harbor lore',url:bookUrl,descriptionHtml:'<p>'+(job.attempt===1?'The first authored book page.':job.attempt===3?'The retried authored book page.':'Late book content.')+'</p>',rawJson:raw,entryCount:1,visibility:'public',pageAvailable:true}};
   }else throw Error('Unexpected operation: '+job.operation);
  }
  return Response.json({data});
 }) as any;
 const cleanup=setup({ui:{showModal:()=>{const modal=fixtureModal();modal.root.className='fixture-modal';return modal;},registerDrawerTab:()=>({root,onActivate:(callback:any)=>{activate=callback;return()=>{};},destroy:()=>root.remove()})},dom:{addStyle:()=>()=>{}}} as any);
 try{
  await pause();activate();await until(()=>!!root.querySelector('.catalog-card button[aria-label^="Info for "]'));
  root.querySelector<HTMLButtonElement>('.catalog-card button[aria-label^="Info for "]')!.click();
  await until(()=>!!document.querySelector('.info-lorebook-card'));
  const modal=document.querySelector<HTMLElement>('.fixture-modal')!,parent=document.querySelector<HTMLElement>('.info-card-surface')!,parentTitle=parent.querySelector('.info-heading h2')!;
  click(parent,'Lorebooks & scripts');const book=parent.querySelector<HTMLButtonElement>('.info-lorebook-card')!,scroll=parent.querySelector<HTMLElement>('.info-scroll')!;
  scroll.scrollTop=73;book.click();
  await until(()=>!!modal.querySelector('.info-lorebook-view:not([hidden]) .lorebook-reader[aria-busy="false"]'));
  const child=modal.querySelector<HTMLElement>('.info-lorebook-view')!;
  expect(parent.hidden).toBe(true);expect(parent.inert).toBe(true);expect(child.textContent).toContain('The first authored book page.');
  expect(parent.querySelector('.info-heading h2')).toBe(parentTitle);expect(parentTitle.textContent).toBe('Parent character');expect(document.querySelectorAll('.fixture-modal')).toHaveLength(1);
  click(child,'Lorebook data');expect(child.querySelector('.lb-entry-prose')!.textContent).toBe('The authored harbor entry.');click(child,'Raw JSON');expect(child.querySelector('pre.lorebook-raw')!.textContent).toBe(raw);
  child.querySelector<HTMLButtonElement>('[aria-label="Back to card preview"]')!.click();
  expect(parent.hidden).toBe(false);expect(parent.inert).toBe(false);expect(scroll.scrollTop).toBe(73);expect(parent.querySelector('.info-lorebook-card')).toBe(book);expect(document.activeElement).toBe(book);
  expect(parent.querySelector('[role="tab"][aria-selected="true"]')!.textContent).toBe('Lorebooks & scripts');

  book.click();await until(()=>child.textContent!.includes('Fixture lorebook access failed.'));
  expect(parent.hidden).toBe(true);click(child,'Retry lorebook');
  await until(()=>child.textContent!.includes('The retried authored book page.'));
  child.querySelector<HTMLButtonElement>('[aria-label="Back to card preview"]')!.click();expect(parent.querySelector('.info-heading h2')).toBe(parentTitle);
  book.click();await until(()=>lateStarted);child.querySelector<HTMLButtonElement>('[aria-label="Back to card preview"]')!.click();
  releaseLate();await until(()=>lateFinished);await pause();
  expect(child.hidden).toBe(true);expect(parent.hidden).toBe(false);expect(parent.querySelector('.info-lorebook-card')).toBe(book);expect(parentTitle.textContent).toBe('Parent character');
  const script=parent.querySelector<HTMLButtonElement>('[aria-label="Open script: Weather clock"]')!;script.click();
  await until(()=>child.textContent!.includes('Authored script notes.'));
  click(child,'Script source');expect(child.querySelector('pre')!.textContent).toBe(source);expect(child.querySelector('pre b')).toBeNull();
  child.querySelector<HTMLButtonElement>('[aria-label="Back to card preview"]')!.click();expect(document.activeElement).toBe(script);
  const starts=calls.filter(call=>call.command==='start');
  expect(starts.filter(call=>call.args.operation==='janitor-info')).toHaveLength(1);
  expect(starts.filter(call=>call.args.operation==='janitor-lorebook-info').map(call=>call.args)).toEqual(Array.from({length:4},()=>({url:cardUrl,bookId,operation:'janitor-lorebook-info',transient:true,inlineInfo:true,readKey:expect.any(String)})));
  expect(starts.filter(call=>call.args.operation==='janitor-script-info').map(call=>call.args)).toEqual([{url:cardUrl,scriptId,operation:'janitor-script-info',transient:true,inlineInfo:true,readKey:expect.any(String)}]);
  expect(starts.every(call=>['browse','janitor-info','janitor-lorebook-info','janitor-script-info'].includes(call.args.operation))).toBe(true);
  expect(calls.some(call=>['import','preview','enqueue-download','start-lore-recovery','janitor-chat-greetings'].includes(call.command))).toBe(false);
 }finally{releaseLate();cleanup();globalThis.fetch=oldFetch;(globalThis as any).document=oldDocument;await window.happyDOM.close();}
});

test('Chub frontend routes linked and embedded books through transient reads without extraction',async()=>{
 const win=new Window(),oldDoc=globalThis.document,oldFetch=globalThis.fetch;(globalThis as any).document=win.document;
 const root=document.createElement('div');document.body.append(root);let activate=()=>{};const calls:any[]=[],jobs=new Map<string,any>();
 const card={id:'author/captain',path:'author/captain',name:'Captain',url:'https://chub.ai/characters/author/captain',publicDefinition:true};
 const books=[{id:'embedded',title:'Harbor',kind:'lorebook',attachmentType:'embedded',canOpen:true},{id:'linked-7',title:'Coast',kind:'lorebook',attachmentType:'linked',canOpen:true}];
 const safety=createDownloadSafety(()=>null,()=>{});safety.configure(false);
 globalThis.fetch=(async(_url:any,options:any)=>{
  const {command,args}=JSON.parse(options.body);calls.push({command,args});let data:any={};
  if(command==='safety')data=safety.view();if(command==='list')data={captures:[],active:[]};
  if(command==='start'){const id='read-'+jobs.size;jobs.set(id,args);data={id,status:'running',operation:args.operation};}
  if(command==='job'){const job=jobs.get(args.id);
   if(job.operation==='browse'||job.operation==='chub-browse')data={status:'done',operation:job.operation,catalog:{...job,hasMore:false,cards:job.operation==='browse'?[]:[card]}};
   else if(job.operation==='chub-info')data={status:'done',operation:job.operation,info:{...card,definitionPublic:true,lorebooks:books}};
   else if(job.operation==='chub-lorebook-info')data={status:'done',operation:job.operation,info:{source:'chub',id:job.bookId,title:books.find(b=>b.id===job.bookId)!.title,kind:'lorebook',entryCount:1,rawJson:JSON.stringify({entries:[{content:'Data for '+job.bookId}]})}};
   else throw Error('Unexpected operation '+job.operation);
  }return Response.json({data});
 }) as any;
 const cleanup=setup({ui:{showModal:()=>{const modal=fixtureModal();modal.root.className='fixture-modal';return modal;},registerDrawerTab:()=>({root,onActivate:(fn:any)=>{activate=fn;return()=>{};},destroy:()=>root.remove()})},dom:{addStyle:()=>()=>{}}} as any);
 try{
  await pause();activate();await until(()=>!!root.querySelector('#pulls-tab-chub'));root.querySelector<HTMLButtonElement>('#pulls-tab-chub')!.click();document.querySelector<HTMLButtonElement>('.chub-warning-proceed')?.click();
  await until(()=>!!root.querySelector('#pulls-panel-chub .catalog-card button[aria-label^="Info for "]'));root.querySelector<HTMLButtonElement>('#pulls-panel-chub .catalog-card button[aria-label^="Info for "]')!.click();
  await until(()=>!!document.querySelector('.info-lorebook-card'));const surface=document.querySelector<HTMLElement>('.info-card-surface')!,child=document.querySelector<HTMLElement>('.info-lorebook-view')!;
  click(surface,'Lorebooks');
  for(let i=0;i<books.length;i++){surface.querySelectorAll<HTMLButtonElement>('.info-lorebook-card')[i].click();await until(()=>!!child.querySelector('.lb-entry-prose'));expect(child.textContent).toContain('Data for '+books[i].id);child.querySelector<HTMLButtonElement>('[aria-label="Back to card preview"]')!.click();}
  expect(calls.filter(c=>c.command==='start'&&c.args.operation==='chub-lorebook-info').map(c=>c.args)).toEqual(books.map(b=>({operation:'chub-lorebook-info',transient:true,inlineInfo:true,readKey:expect.any(String),path:card.path,bookId:b.id})));
  expect(calls.filter(c=>c.command==='start'&&c.args.operation==='chub-info')).toHaveLength(1);expect(calls.some(c=>['import','preview','enqueue-download'].includes(c.command))).toBe(false);
 }finally{cleanup();globalThis.fetch=oldFetch;(globalThis as any).document=oldDoc;await win.happyDOM.close();}
});

test('Saucepan frontend routes linked and embedded books through transient reads without extraction',async()=>{
 const win=new Window(),oldDoc=globalThis.document,oldFetch=globalThis.fetch;(globalThis as any).document=win.document;
 const root=document.createElement('div');document.body.append(root);let activate=()=>{};const calls:any[]=[],jobs=new Map<string,any>();
 const card={id:'11111111-1111-4111-8111-111111111111',path:'11111111-1111-4111-8111-111111111111',name:'Captain',url:'https://saucepan.ai/companion/11111111-1111-4111-8111-111111111111',publicDefinition:true};
 const books=[{id:'22222222-2222-4222-8222-222222222222',title:'Harbor',kind:'lorebook',attachmentType:'22222222-2222-4222-8222-222222222222',canOpen:true},{id:'33333333-3333-4333-8333-333333333333',title:'Coast',kind:'lorebook',attachmentType:'linked',canOpen:true}];
 const safety=createDownloadSafety(()=>null,()=>{});safety.configure(false);
 globalThis.fetch=(async(_url:any,options:any)=>{
  const {command,args}=JSON.parse(options.body);calls.push({command,args});let data:any={};
  if(command==='safety')data=safety.view();if(command==='list')data={captures:[],active:[]};
  if(command==='start'){const id='read-'+jobs.size;jobs.set(id,args);data={id,status:'running',operation:args.operation};}
  if(command==='job'){const job=jobs.get(args.id);
   if(job.operation==='browse'||job.operation==='saucepan-browse')data={status:'done',operation:job.operation,catalog:{...job,hasMore:false,cards:job.operation==='browse'?[]:[card]}};
   else if(job.operation==='saucepan-info')data={status:'done',operation:job.operation,info:{...card,definitionPublic:true,lorebooks:books}};
   else if(job.operation==='saucepan-lorebook-info')data={status:'done',operation:job.operation,info:{source:'saucepan',id:job.bookId,title:books.find(b=>b.id===job.bookId)!.title,kind:'lorebook',entryCount:1,rawJson:JSON.stringify({entries:[{content:'Data for '+job.bookId}]})}};
   else throw Error('Unexpected operation '+job.operation);
  }return Response.json({data});
 }) as any;
 const cleanup=setup({ui:{showModal:()=>{const modal=fixtureModal();modal.root.className='fixture-modal';return modal;},registerDrawerTab:()=>({root,onActivate:(fn:any)=>{activate=fn;return()=>{};},destroy:()=>root.remove()})},dom:{addStyle:()=>()=>{}}} as any);
 try{
  await pause();activate();await until(()=>!!root.querySelector('#pulls-tab-saucepan'));root.querySelector<HTMLButtonElement>('#pulls-tab-saucepan')!.click();document.querySelector<HTMLButtonElement>('.saucepan-warning-proceed')?.click();
  await until(()=>!!root.querySelector('#pulls-panel-saucepan .catalog-card button[aria-label^="Info for "]'));root.querySelector<HTMLButtonElement>('#pulls-panel-saucepan .catalog-card button[aria-label^="Info for "]')!.click();
  await until(()=>!!document.querySelector('.info-lorebook-card'));const surface=document.querySelector<HTMLElement>('.info-card-surface')!,child=document.querySelector<HTMLElement>('.info-lorebook-view')!;
  click(surface,'Lorebooks');
  for(let i=0;i<books.length;i++){surface.querySelectorAll<HTMLButtonElement>('.info-lorebook-card')[i].click();await until(()=>!!child.querySelector('.lb-entry-prose'));expect(child.textContent).toContain('Data for '+books[i].id);child.querySelector<HTMLButtonElement>('[aria-label="Back to card preview"]')!.click();}
  expect(calls.filter(c=>c.command==='start'&&c.args.operation==='saucepan-lorebook-info').map(c=>c.args)).toEqual(books.map(b=>({operation:'saucepan-lorebook-info',transient:true,inlineInfo:true,readKey:expect.any(String),path:card.path,bookId:b.id})));
  expect(calls.filter(c=>c.command==='start'&&c.args.operation==='saucepan-info')).toHaveLength(1);expect(calls.some(c=>['import','preview','enqueue-download'].includes(c.command))).toBe(false);
 }finally{cleanup();globalThis.fetch=oldFetch;(globalThis as any).document=oldDoc;await win.happyDOM.close();}
});

test('Datacat frontend retries a paced lorebook read without saving or losing the preview',async()=>{
 const win=new Window(),oldDoc=globalThis.document,oldFetch=globalThis.fetch;(globalThis as any).document=win.document;
 const root=document.createElement('div');document.body.append(root);let activate=()=>{};const calls:any[]=[],jobs=new Map<string,any>();
 const card={id:'11111111-1111-4111-8111-111111111111',path:'11111111-1111-4111-8111-111111111111',name:'Captain',url:'https://datacat.run/characters/recent/11111111-1111-4111-8111-111111111111',publicDefinition:true};
 const books=[{id:'embedded',title:'Harbor',kind:'lorebook',attachmentType:'embedded',canOpen:true}];
 const safety=createDownloadSafety(()=>null,()=>{});safety.configure(false);let paced=true;
 globalThis.fetch=(async(_url:any,options:any)=>{
  const {command,args}=JSON.parse(options.body);calls.push({command,args});let data:any={};
  if(command==='safety')data=safety.view();if(command==='list')data={captures:[],active:[]};
  if(command==='start'&&args.operation==='datacat-lorebook-info'&&paced){paced=false;safety.pause(true);const snapshot=safety.view();safety.pause(false);return Response.json({data:{safetyWait:true,safety:snapshot}});}
  if(command==='start'){const id='read-'+jobs.size;jobs.set(id,args);data={id,status:'running',operation:args.operation};}
  if(command==='job'){const job=jobs.get(args.id);
   if(job.operation==='browse'||job.operation==='datacat-browse')data={status:'done',operation:job.operation,catalog:{...job,hasMore:false,cards:job.operation==='browse'?[]:[card]}};
   else if(job.operation==='datacat-info')data={status:'done',operation:job.operation,info:{...card,definitionPublic:true,lorebooks:books}};
   else if(job.operation==='datacat-lorebook-info')data={status:'done',operation:job.operation,info:{source:'datacat',id:job.bookId,title:books.find(b=>b.id===job.bookId)!.title,kind:'lorebook',entryCount:1,rawJson:JSON.stringify({entries:[{content:'Data for '+job.bookId}]})}};
   else throw Error('Unexpected operation '+job.operation);
  }return Response.json({data});
 }) as any;
 const cleanup=setup({ui:{showModal:()=>{const modal=fixtureModal();modal.root.className='fixture-modal';return modal;},registerDrawerTab:()=>({root,onActivate:(fn:any)=>{activate=fn;return()=>{};},destroy:()=>root.remove()})},dom:{addStyle:()=>()=>{}}} as any,true);
 try{
  await pause();activate();await until(()=>!!root.querySelector('#pulls-tab-datacat'));root.querySelector<HTMLButtonElement>('#pulls-tab-datacat')!.click();
  await until(()=>!!root.querySelector('#pulls-panel-datacat .catalog-card button[aria-label^="Info for "]'));root.querySelector<HTMLButtonElement>('#pulls-panel-datacat .catalog-card button[aria-label^="Info for "]')!.click();
  await until(()=>!!document.querySelector('.info-lorebook-card'));const surface=document.querySelector<HTMLElement>('.info-card-surface')!,child=document.querySelector<HTMLElement>('.info-lorebook-view')!;
  click(surface,'Lorebooks');
  surface.querySelector<HTMLButtonElement>('.info-lorebook-card')!.click();await until(()=>!![...child.querySelectorAll('button')].find(b=>b.textContent==='Retry lorebook'));expect(child.textContent).toContain('Retry this lorebook');child.querySelector<HTMLButtonElement>('[aria-label="Back to card preview"]')!.click();
  for(let i=0;i<books.length;i++){surface.querySelectorAll<HTMLButtonElement>('.info-lorebook-card')[i].click();await until(()=>!!child.querySelector('.lb-entry-prose'));expect(child.textContent).toContain('Data for '+books[i].id);child.querySelector<HTMLButtonElement>('[aria-label="Back to card preview"]')!.click();}
  expect(calls.filter(c=>c.command==='start'&&c.args.operation==='datacat-lorebook-info').slice(1).map(c=>c.args)).toEqual(books.map(b=>({operation:'datacat-lorebook-info',transient:true,inlineInfo:true,readKey:expect.any(String),path:card.path,bookId:b.id})));
  expect(calls.filter(c=>c.command==='start'&&c.args.operation==='datacat-info')).toHaveLength(1);expect(calls.some(c=>['import','preview','enqueue-download'].includes(c.command))).toBe(false);
 }finally{cleanup();globalThis.fetch=oldFetch;(globalThis as any).document=oldDoc;await win.happyDOM.close();}
});
