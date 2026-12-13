import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {setup} from './frontend-fixture';
const wait=()=>new Promise(r=>setTimeout(r,10));
test('closing an idle Character Browser drawer slows state polling and reopening refreshes immediately',async()=>{
 const w=new Window(),oldDoc=globalThis.document,oldFetch=globalThis.fetch;(globalThis as any).document=w.document;
 const root=document.createElement('div');document.body.append(root);let activate=()=>{},stateReads=0;
 globalThis.fetch=(async(_url:any,init:any)=>{
  const {command,args}=JSON.parse(init.body);let data:any={};
  if(command==='state'){stateReads++;data={filters:{includeNsfw:true}};}
  if(command==='list')data={captures:[]};
  if(command==='start')data={id:'feed',status:'done',catalog:{...args,cards:[],hasMore:false}};
  return Response.json({data});
 }) as any;
 const cleanup=setup({ui:{registerDrawerTab:()=>({root,onActivate:(fn:any)=>{activate=fn;return()=>{};},destroy(){}})},dom:{addStyle:()=>()=>{}}});
 try{
  activate();await wait();root.hidden=true;
  await new Promise(resolve=>setTimeout(resolve,1700));const afterClosing=stateReads;
  await new Promise(resolve=>setTimeout(resolve,1700));expect(stateReads).toBe(afterClosing);
  root.hidden=false;activate();await wait();expect(stateReads).toBeGreaterThan(afterClosing);
 }finally{cleanup();globalThis.fetch=oldFetch;(globalThis as any).document=oldDoc;await w.happyDOM.close();}
},10000);
test('fresh Janitor setup does not queue a browse ahead of sign-in and loads after successful login',async()=>{
 const w=new Window(),oldDoc=globalThis.document,oldFetch=globalThis.fetch;(globalThis as any).document=w.document;
 const root=document.createElement('div');document.body.append(root);let activate=()=>{},signedIn=false;const starts:string[]=[];
 globalThis.fetch=(async(_url:any,init:any)=>{const {command,args}=JSON.parse(init.body);let data:any={};
  if(command==='accounts')data={accounts:[{source:'janitor',state:signedIn?'signed_in':'unknown'}]};
  if(command==='list')data={captures:[]};
  if(command==='start'){starts.push(args.operation);data=args.operation==='janitor-login'?{id:'login',status:'running'}:{id:'cards',status:'done',catalog:{...args,cards:[{id:'a',name:'Ready',tags:[]}],hasMore:false}};}
  if(command==='job'&&args.id==='login'){signedIn=true;data={operation:'janitor-login',status:'done',accounts:[{source:'janitor',state:'signed_in'}]};}
  return Response.json({data});
 }) as any;
 const cleanup=setup({ui:{registerDrawerTab:()=>({root,onActivate:(fn:any)=>{activate=fn;return()=>{};},destroy(){}})},dom:{addStyle:()=>()=>{}}});
 try{activate();await wait();expect(starts).toEqual([]);expect(root.querySelector<HTMLElement>('.catalog-skeletons')!.hidden).toBe(true);
  const login=[...root.querySelectorAll<HTMLButtonElement>('.browse-setup button')].find(b=>b.textContent==='Sign in to JanitorAI')!;
  expect(login.hidden).toBe(false);login.click();const end=Date.now()+1500;while(!root.querySelector('.catalog-card')&&Date.now()<end)await wait();
  expect(starts).toEqual(['janitor-login','browse']);expect(root.querySelector('.catalog-card h3')?.textContent).toBe('Ready');
 }finally{cleanup();globalThis.fetch=oldFetch;(globalThis as any).document=oldDoc;await w.happyDOM.close();}
});
test('Chub shows ready titles while a Janitor status check and download state are still pending',async()=>{
  const win=new Window(),oldDoc=globalThis.document,oldFetch=globalThis.fetch;
  (globalThis as any).document=win.document;
  const root=document.createElement('div');document.body.append(root);
  const janitor=Promise.withResolvers<void>(),maintenance=Promise.withResolvers<void>();
  let activate=()=>{},stateReads=0,janitorReads=0,chubReads=0,chubStarts=0;
  globalThis.fetch=(async(_:any,init:any)=>{
    const {command,args}=JSON.parse(init.body);let data:any={};
    if(command==='state'){
      if(++stateReads>1)await maintenance.promise;
      data={filters:{includeNsfw:true}};
    }
    if(command==='list')data={captures:[]};
    if(command==='start'){
      if(args.operation==='chub-browse')chubStarts++;
      data={id:args.operation,status:'running'};
    }
    if(command==='job'&&args.id==='browse'){janitorReads++;await janitor.promise;data={status:'done'};}
    if(command==='job'&&args.id==='chub-browse'){
      data=++chubReads===1?{status:'running'}:{status:'done',catalog:{feed:'trending',nsfw:true,page:1,cards:[{id:'a/b',name:'Ready Chub title',tags:[]}]}};
    }
    return Response.json({data});
  }) as any;
  const cleanup=setup({ui:{registerDrawerTab:()=>({root,onActivate:(fn:any)=>{activate=fn;return()=>{};},destroy(){}})},dom:{addStyle:()=>()=>{}}});
  try{
    await wait();activate();await wait();
    root.querySelector<HTMLButtonElement>('#pulls-tab-chub')!.click();
    const title=()=>root.querySelector('#pulls-panel-chub .catalog-card h3')?.textContent;
    const deadline=Date.now()+1500;while(!title()&&Date.now()<deadline)await wait();
    expect(title()).toBe('Ready Chub title');
    expect(janitorReads).toBe(1);expect(stateReads).toBeGreaterThan(1);
    expect(chubStarts).toBe(1);expect(chubReads).toBe(2);
  }finally{cleanup();janitor.resolve();maintenance.resolve();await wait();globalThis.fetch=oldFetch;(globalThis as any).document=oldDoc;await win.happyDOM.close();}
});
test('completed browse starts paint directly and discard a superseded search',async()=>{
  const win=new Window(),previousDoc=globalThis.document,previousFetch=globalThis.fetch;
  (globalThis as any).document=win.document;
  const root=document.createElement('div');document.body.append(root);
  const first=Promise.withResolvers<void>();let activate=()=>{},jobs=0;const searches:string[]=[];
  globalThis.fetch=(async(_url:any,init:any)=>{
    const {command,args}=JSON.parse(init.body);let data:any={};
    if(command==='list')data={captures:[]};
    if(command==='start'){
      expect(args.inlineCatalog).toBe(true);searches.push(args.search);
      if(searches.length===1)await first.promise;
      data={id:'job'+searches.length,status:'done',catalog:{...args,hasMore:false,cards:[{id:'id',name:args.search||'Old feed',nsfw:false,tags:[]}]}};
    }
    if(command==='job')jobs++;
    return Response.json({data});
  }) as any;
  const cleanup=setup({ui:{registerDrawerTab:()=>({root,onActivate:(fn:any)=>{activate=fn;return()=>{};},destroy:()=>{}})},dom:{addStyle:()=>()=>{}}} as any);
  try{
    activate();await wait();expect(searches).toEqual(['']);
    const search=root.querySelector<HTMLInputElement>('#pulls-panel-janitor input[type=search]')!;
    search.value='new feed';search.form!.dispatchEvent(new win.Event('submit',{cancelable:true}) as any);
    first.resolve();await wait();
    expect(searches).toEqual(['','new feed']);expect(jobs).toBe(0);
    expect([...root.querySelectorAll('.catalog-card h3')].map(n=>n.textContent)).toEqual(['new feed']);
  }finally{first.resolve();cleanup();globalThis.fetch=previousFetch;(globalThis as any).document=previousDoc;await win.happyDOM.close();}
});
test('first cards use saved filters and render while history and download safety are pending',async()=>{
 const win=new Window(),previousDoc=globalThis.document,previousFetch=globalThis.fetch;
 (globalThis as any).document=win.document;
 const root=document.createElement('div');document.body.append(root);
 const state=Promise.withResolvers<void>(),history=Promise.withResolvers<void>(),safety=Promise.withResolvers<void>();
 let activate=()=>{},options:any;const commands:string[]=[],starts:string[]=[];
 globalThis.fetch=(async(_url:any,init:any)=>{
  const {command,args}=JSON.parse(init.body);commands.push(command);let data:any={};
  if(command==='state'){await state.promise;data={filters:{includeNsfw:true,excludedTags:['excluded']},queue:{revision:1,waiting:[{ticket:'waiting',source:'chub',name:'Queued',target:'author/card',key:'chub:author/card'}]}};}
  if(command==='list'){await history.promise;data={captures:[]};}
  if(command==='safety'){await safety.promise;data={paused:true};}
  if(command==='start'){starts.push(args.operation);options=args;data={id:'browse'};}
  if(command==='job')data={status:'done',catalog:{...options,hasMore:false,cards:[
   {id:'show',name:'Allowed',tags:[],nsfw:true},{id:'hide',name:'Filtered',tags:['excluded'],nsfw:false}
  ]}};
  return Response.json({data});
 }) as any;
 const cleanup=setup({ui:{registerDrawerTab:()=>({root,onActivate:(fn:any)=>{activate=fn;return()=>{};},destroy:()=>{}})},dom:{addStyle:()=>()=>{}}} as any);
 try{
  activate();await wait();expect(starts).toEqual([]);
  state.resolve();const end=Date.now()+1000;
  while(!root.querySelector('.catalog-card')&&Date.now()<end)await wait();
  expect(commands).toContain('list');expect(commands).toContain('safety');expect(options.nsfw).toBe(true);
  expect(commands).toContain('accounts');
  expect([...root.querySelectorAll('.catalog-card h3')].map(n=>n.textContent)).toEqual(['Allowed']);
  history.resolve();await wait();expect(starts).toEqual(['browse']);
 }finally{state.resolve();history.resolve();safety.resolve();await wait();cleanup();globalThis.fetch=previousFetch;(globalThis as any).document=previousDoc;await win.happyDOM.close();}
});
test('when startup fails the feed offers a retry that restores preferences before searching',async()=>{
  const win=new Window(),previousDoc=globalThis.document,previousFetch=globalThis.fetch;
  (globalThis as any).document=win.document;
  const root=document.createElement('div');document.body.append(root);
  let paired=false,starts=0,stateReads=0,activate=()=>{};
  globalThis.fetch=(async(_url:any,init:any)=>{
    const {command,args}=JSON.parse(init.body);let data:any={};
    if(command==='state'){
      stateReads++;
      if(!paired)return Response.json({error:'Connect the Character Browser helper in Settings → Helper.',code:'HELPER_UNPAIRED'});
      data={filters:{includeNsfw:true,excludedTags:['excluded']}};
    }
    if(command==='accounts')data={accounts:[{source:'janitor',state:'signed_in'}]};
    if(command==='list')data={captures:[]};
    if(command==='start'){
      starts++;expect(args.nsfw).toBe(true);
      data={id:'browse',status:'done',catalog:{...args,hasMore:false,cards:[{id:'a',name:'Ready',tags:[]},{id:'b',name:'Hidden',tags:['excluded']}]}};
    }
    return Response.json({data});
  }) as any;
  const cleanup=setup({ui:{registerDrawerTab:()=>({root,onActivate:(fn:any)=>{activate=fn;return()=>{};},destroy(){}})},dom:{addStyle:()=>()=>{}}});
  try{
    activate();await wait();
    const panel=root.querySelector<HTMLElement>('#pulls-panel-janitor')!;
    const retry=[...panel.querySelectorAll('button')].find(button=>button.textContent==='Retry JanitorAI')!;
    expect(panel.querySelector<HTMLElement>('.catalog-skeletons')!.hidden).toBe(true);
    expect(retry.hidden).toBe(false);expect(starts).toBe(0);
    expect(retry.classList.contains('browse-startup-retry')).toBe(true);
    expect(panel.classList.contains('setup-blocked')).toBe(true);
    const beforeRetry=stateReads;
    paired=true;retry.click();await wait();
    expect(stateReads).toBeGreaterThan(beforeRetry);
    expect([...panel.querySelectorAll('.catalog-card h3')].map(n=>n.textContent)).toEqual(['Ready']);
    expect(retry.hidden).toBe(true);expect(starts).toBe(1);
    expect(panel.classList.contains('startup-failed')).toBe(false);
    expect(root.querySelector('[aria-label="Signed in · JanitorAI account options"]')).not.toBeNull();
  }finally{cleanup();await wait();globalThis.fetch=previousFetch;(globalThis as any).document=previousDoc;await win.happyDOM.close();}
});
test('a lost first state reply is recovered automatically and a late reply cannot replace the feed',async()=>{
  const win=new Window(),previousDoc=globalThis.document,previousFetch=globalThis.fetch;
  (globalThis as any).document=win.document;
  const root=document.createElement('div');document.body.append(root);
  const first=Promise.withResolvers<void>();
  let activate=()=>{},stateReads=0,probes=0;const starts:string[]=[];
  globalThis.fetch=(async(_url:any,init:any)=>{
    const {command,args}=JSON.parse(init.body);let data:any={};
    if(command==='state'){
      const initial=++stateReads===1;
      if(initial)await first.promise;
      if(args.reconnect)probes++;
      data={filters:{includeNsfw:!initial}};
    }
    if(command==='accounts')data={accounts:[{source:'janitor',state:'signed_in'}]};
    if(command==='list')data={captures:[]};
    if(command==='start'){
      starts.push(args.operation);
      data={id:'read',status:'done',catalog:{...args,hasMore:false,cards:[{id:'ok',name:'Recovered',tags:[]}]}};
    }
    return Response.json({data});
  }) as any;
  const cleanup=setup({ui:{registerDrawerTab:()=>({root,onActivate:(fn:any)=>{activate=fn;return()=>{};},destroy(){}})},dom:{addStyle:()=>()=>{}}});
  try{
    activate();
    const deadline=Date.now()+7500;
    while(!root.querySelector('.catalog-card h3')&&Date.now()<deadline)await Bun.sleep(40);
    first.resolve();await wait();
    expect(root.querySelector('.catalog-card h3')?.textContent).toBe('Recovered');
    expect(root.querySelector('[aria-label="Signed in · JanitorAI account options"]')).not.toBeNull();
    expect(probes).toBe(1);expect(starts).toEqual(['browse']);
  }finally{cleanup();first.resolve();await wait();globalThis.fetch=previousFetch;(globalThis as any).document=previousDoc;await win.happyDOM.close();}
},9000);
test('opening Browse autoloads once, rapid feed changes show the latest choice, and paging preserves it',async()=>{
  const window=new Window({url:'http://localhost:7860'}),previousDoc=globalThis.document,previousFetch=globalThis.fetch;
  (globalThis as any).document=window.document;
  const root=window.document.createElement('div');window.document.body.append(root);
  const requests:any[]=[];const jobs=new Map<string,any>();let activate=()=>{},allowFinish=false;
  globalThis.fetch=(async(_url:any,options:any)=>{
    const {command,args}=JSON.parse(options.body);let data:any={};
    if(command==='state')data={};if(command==='list')data={captures:[]};
    if(command==='start'){const id='job-'+requests.length;requests.push(args);jobs.set(id,args);data={id,status:'running'};}
    if(command==='job'){const opts=jobs.get(args.id);data={operation:'browse',status:allowFinish?'done':'running',catalog:allowFinish?{...opts,hasMore:opts.page===1,cards:[{id:opts.feed+opts.period+opts.page,publicDefinition:true,name:`${opts.feed} ${opts.period} ${opts.page}`,url:'https://janitorai.com/characters/11111111-1111-1111-1111-111111111111'}]}:undefined};}
    return new Response(JSON.stringify({data}));
  }) as any;
  const ctx:any={ui:{registerDrawerTab:()=>({root,onActivate:(fn:any)=>{activate=fn;return()=>{};},destroy:()=>root.remove()})},dom:{addStyle:()=>()=>{}}};
  const cleanup=setup(ctx);
  const click=(label:string)=>[...root.querySelectorAll('#pulls-panel-janitor button')].find(b=>b.textContent===label)!.click();
  const chooseSort=(value:string)=>{const select=root.querySelector<HTMLSelectElement>('#pulls-panel-janitor .sort-select')!;select.value=value;select.dispatchEvent(new window.Event('change'));};
  try{
    await wait();expect(requests).toHaveLength(0);
    activate();await wait();
    expect(requests).toHaveLength(1);expect(requests[0]).toMatchObject({feed:'trending',period:'24h',search:'',page:1});
    activate();await wait();expect(requests).toHaveLength(1);
    chooseSort('popular');chooseSort('trending');click('Weekly');await wait();expect(requests).toHaveLength(2);
    allowFinish=true;activate();await wait();await wait();activate();await wait();
    expect(requests).toHaveLength(2);expect(requests[1]).toMatchObject({feed:'trending',period:'week',page:1});
    expect(root.querySelector('#pulls-panel-janitor .catalog')!.textContent).toContain('trending week 1');expect(root.querySelector('#pulls-panel-janitor .catalog')!.textContent).not.toContain('24h');
    click('Load more cards');await wait();activate();await wait();
    expect(requests[2]).toMatchObject({feed:'trending',period:'week',search:'',page:2});expect(root.querySelectorAll('.catalog-card')).toHaveLength(2);
    chooseSort('popular');await wait();activate();await wait();expect(root.querySelectorAll('.catalog-card')).toHaveLength(1);expect(root.querySelector('#pulls-panel-janitor .catalog')!.textContent).toContain('popular 24h 1');
    allowFinish=false;click('Load more cards');await wait();click('×');await wait();allowFinish=true;activate();await wait();await wait();activate();await wait();
    expect(requests.at(-1).page).toBe(1);expect(root.querySelectorAll('.catalog-card')).toHaveLength(1);expect(root.querySelector('#pulls-panel-janitor .catalog')!.textContent).not.toContain('popular 24h 2');
    const count=requests.length;activate();await wait();expect(requests).toHaveLength(count);
    allowFinish=false;chooseSort('trending');await wait();
    expect(root.querySelector('.refresh-catalog')).toBeNull();
    root.querySelector<HTMLInputElement>('#pulls-panel-janitor form input')!.value='forest';
    root.querySelector<HTMLFormElement>('#pulls-panel-janitor form')!.dispatchEvent(new window.Event('submit',{cancelable:true}));
    allowFinish=true;activate();await wait();await wait();activate();await wait();
    expect(requests).toHaveLength(count+2);expect(requests.at(-1)).toMatchObject({feed:'trending',page:1,search:'forest'});
  }finally{cleanup();globalThis.fetch=previousFetch;(globalThis as any).document=previousDoc;await window.happyDOM.close();}
});

test('returning to a suspended page retries the interrupted search and ignores its late result',async()=>{
  const win=new Window(),oldDoc=globalThis.document,oldFetch=globalThis.fetch;
  (globalThis as any).document=win.document;
  const root=document.createElement('div');document.body.append(root);
  const lost=Promise.withResolvers<void>();let searches=0,probes=0,activate=()=>{};
  globalThis.fetch=(async(_url:any,init:any)=>{
    const {command,args}=JSON.parse(init.body);let data:any={};
    if(command==='state'&&args.reconnect)probes++;
    if(command==='list')data={captures:[]};
    if(command==='start'){
      const call=++searches;if(call===2)await lost.promise;
      expect(args.transient).toBe(true);
      data={status:'done',catalog:{...args,hasMore:false,cards:[{id:'result',name:(call===2?'Late ':'Restored ')+args.search,nsfw:false,tags:[]}]}};
    }
    return Response.json({data});
  }) as any;
  const cleanup=setup({ui:{registerDrawerTab:()=>({root,onActivate:(fn:any)=>{activate=fn;return()=>{};},destroy(){}})},dom:{addStyle:()=>()=>{}}} as any);
  try{
    activate();await wait();
    const search=root.querySelector<HTMLInputElement>('#pulls-panel-janitor input[type=search]')!;
    search.value='sample';search.form!.dispatchEvent(new win.Event('submit',{cancelable:true}) as any);await wait();
    expect(searches).toBe(2);
    for(const value of ['hidden','visible']){
      Object.defineProperty(document,'visibilityState',{value,configurable:true});
      document.dispatchEvent(new win.Event('visibilitychange') as any);
    }
    win.dispatchEvent(new win.Event('online'));await wait();
    expect(probes).toBe(1);expect(searches).toBe(3);expect(root.querySelector('.catalog-card h3')?.textContent).toBe('Restored sample');
    lost.resolve();await wait();expect(root.querySelector('.catalog-card h3')?.textContent).toBe('Restored sample');
  }finally{lost.resolve();cleanup();globalThis.fetch=oldFetch;(globalThis as any).document=oldDoc;await win.happyDOM.close();}
});
test('new browse jobs refresh the visible grid promptly without waiting for the idle poll',async()=>{
  const window=new Window({url:'http://localhost:7860'}),previousDoc=globalThis.document,previousFetch=globalThis.fetch;
  (globalThis as any).document=window.document;
  const root=window.document.createElement('div');window.document.body.append(root);let polls=0,activate=()=>{};
  globalThis.fetch=(async(_url:any,options:any)=>{
    const {command,args}=JSON.parse(options.body);let data:any={};
    if(command==='state')data={};if(command==='list')data={captures:[]};
    if(command==='start')data={id:'quick-feed',status:'running'};
    if(command==='job'){const done=++polls>1;data={id:args.id,operation:'browse',status:done?'done':'running',catalog:done?{feed:'trending',period:'24h',search:'',page:1,hasMore:false,cards:[{id:'quick-card',publicDefinition:true,name:'Ready card',url:'https://janitorai.com/characters/11111111-1111-1111-1111-111111111111'}]}:undefined};}
    return new Response(JSON.stringify({data}));
  }) as any;
  const cleanup=setup({ui:{registerDrawerTab:()=>({root,onActivate:(fn:any)=>{activate=fn;return()=>{};},destroy:()=>root.remove()})},dom:{addStyle:()=>()=>{}}} as any);
  try{
    await wait();activate();
    const deadline=Date.now()+1000;while(!root.querySelector('.catalog-card')&&Date.now()<deadline)await wait();
    expect(root.querySelector('.catalog-card')?.textContent).toContain('Ready card');expect(polls).toBeGreaterThanOrEqual(2);
  }finally{cleanup();globalThis.fetch=previousFetch;(globalThis as any).document=previousDoc;await window.happyDOM.close();}
});

