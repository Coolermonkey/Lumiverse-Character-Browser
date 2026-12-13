import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {setup} from './frontend-fixture';
const wait=()=>new Promise(r=>setTimeout(r,15));
test('opening the Browse account dropdown reads saved accounts and checks all sites only on request',async()=>{
  const starts:any[]=[];let accounts=0;
  const app=await accountFixture((command,args)=>{if(command==='accounts')accounts++;if(command==='start'){starts.push(args);return{id:'check'};}return{};});
  try{
    const initialReads=accounts;app.openAccount('janitor');await wait();
    expect(accounts).toBeGreaterThan(initialReads);expect(starts).toHaveLength(0);
    const check=[...app.root.querySelectorAll<HTMLButtonElement>('#pulls-account-dropdown button')].find(button=>button.textContent==='Check all accounts');expect(check).toBeDefined();
    check!.click();await wait();expect(starts.map(row=>row.operation)).toEqual(['accounts-check']);
  }finally{await app.close();}
});
async function accountFixture(answer:(command:string,args:any)=>Promise<any>|any,showDatacat=false){
  const app=await fixture((command,args)=>command==='start'&&args.transient
    ?{id:'catalog',status:'done',catalog:{...args,cards:[],hasMore:false}}
    :answer(command,args),showDatacat);
  return {...app,openAccount(site:string){
    const tab=app.root.querySelector<HTMLButtonElement>('#pulls-tab-'+site)!;
    if(tab.getAttribute('aria-selected')!=='true')tab.click();
    app.window.document.querySelector<HTMLButtonElement>('.chub-warning-proceed')?.click();
    const badge=app.root.querySelector<HTMLButtonElement>('.source-account-status')!;
    if(badge.getAttribute('aria-expanded')!=='true')badge.click();
  }};
}
async function fixture(answer:(command:string,args:any)=>Promise<any>|any,showDatacat=false){
  const window=new Window(),oldDoc=globalThis.document,oldFetch=globalThis.fetch;(globalThis as any).document=window.document;
  const root=window.document.createElement('div');window.document.body.append(root);let activate=()=>{};
  globalThis.fetch=(async(_url:any,init:any)=>{const {command,args}=JSON.parse(init.body);return Response.json({data:await answer(command,args)});}) as any;
  const cleanup=setup({ui:{registerDrawerTab:()=>({root,onActivate:(fn:any)=>{activate=fn;return()=>{};},destroy:()=>root.remove()}),showModal:()=>{const modal=window.document.createElement('div');modal.className='fixture-modal';window.document.body.append(modal);let onDismiss=()=>{};return{root:modal,onDismiss:(fn:any)=>{onDismiss=fn;},dismiss:()=>{modal.remove();onDismiss();}};}},dom:{addStyle:()=>()=>{}}} as any,showDatacat);
  await wait();
  return{window,root,activate:()=>activate(),close:async()=>{cleanup();globalThis.fetch=oldFetch;(globalThis as any).document=oldDoc;await window.happyDOM.close();}};
}
for(const kind of ['login','logout'] as const)test(kind+' waits for the same-site card request, honors one tap, and releases controls on the action reply',async()=>{
  const commandName=kind==='login'?'start':'sign-out';
  const commands:string[]=[];
  let releaseCards!:()=>void,releaseAction!:()=>void,releaseStatus:(()=>void)|undefined;
  let state='signed_in',holdStatus=false,firstBrowse=true;
  const account=()=>({source:'janitor',state,checkedAt:0});
  const app=await fixture(async(command,args)=>{
    if(command==='accounts'){
      if(holdStatus)await new Promise<void>(resolve=>{releaseStatus=resolve;});
      return {accounts:[account()]};
    }
    if(command==='start'&&args.transient){
      if(firstBrowse){firstBrowse=false;await new Promise<void>(resolve=>{releaseCards=resolve;});}
      return {id:'catalog',status:'done',catalog:{...args,cards:[],hasMore:false}};
    }
    if(command===commandName){
      commands.push(command);await new Promise<void>(resolve=>{releaseAction=resolve;});
      if(kind==='login')return {id:'job',loginView:{id:'view',token:'fixture'}};
      state='signed_out';holdStatus=true;return account();
    }
    if(command==='job')return {operation:'janitor-login',status:'running'};
    return {};
  });
  try{
    app.activate();await wait();
    if(kind==='login')state='signed_out';
    const badge=app.root.querySelector<HTMLButtonElement>('.source-account-status')!;
    badge.click();await wait();const menu=app.root.querySelector<HTMLElement>('#pulls-account-dropdown')!;
    expect(menu.hidden).toBe(false);
    const login=menu.querySelector<HTMLButtonElement>('[data-source=janitor] .account-login')!;
    const button=kind==='login'?login:menu.querySelector<HTMLButtonElement>('[aria-label="Sign out of JanitorAI"]')!;
    button.click();expect(button.textContent).toBe(kind==='login'?'Sign-in queued…':'Sign-out queued…');expect(button.disabled).toBe(true);
    badge.click();badge.click();expect(button.disabled).toBe(false);
    expect(commands).toEqual([]);button.click();button.click();
    releaseCards();await wait();
    expect(commands).toEqual([commandName]);expect(button.textContent).toBe(kind==='login'?'Opening sign-in…':'Signing out…');
    expect(button.disabled).toBe(true);button.click();expect(commands).toHaveLength(1);
    releaseAction();await wait();
    if(kind==='login')expect(app.window.document.querySelector('.fixture-modal .login-view')).not.toBeNull();
    else{expect(releaseStatus).toBeFunction();expect(login.disabled).toBe(false);expect(badge.textContent).toBe('Signed out');}
  }finally{holdStatus=false;releaseCards?.();releaseAction?.();releaseStatus?.();await app.close();}
});
test('a pending account snapshot allows opening and reopening the dropdown without extra requests',async()=>{
  let reads=0,release!:()=>void;
  const app=await accountFixture(async command=>{
    if(command==='accounts'){reads++;await new Promise<void>(resolve=>{release=resolve;});return {accounts:[]};}
    return {};
  });
  try{
    const badge=app.root.querySelector<HTMLButtonElement>('.source-account-status')!;
    app.openAccount('janitor');expect(badge.getAttribute('aria-expanded')).toBe('true');
    badge.click();badge.click();expect(reads).toBe(1);
    release();await wait();expect(badge.getAttribute('aria-expanded')).toBe('true');
  }finally{release?.();await app.close();}
});
test('checking accounts gives queued feedback and starts on card completion without a second click',async()=>{
  let releaseCards!:()=>void,checks=0;
  const app=await fixture(async(command,args)=>{
    if(command==='start'&&args.transient){
      await new Promise<void>(resolve=>{releaseCards=resolve;});
      return {id:'catalog',status:'done',catalog:{...args,cards:[],hasMore:false}};
    }
    if(command==='start'){expect(args.operation).toBe('accounts-check');checks++;return {id:'check'};}
    if(command==='job')return {operation:'accounts-check',status:'running'};
    return {};
  });
  try{
    app.activate();await wait();app.root.querySelector<HTMLButtonElement>('.source-account-status')!.click();
    const check=app.root.querySelector<HTMLButtonElement>('#pulls-account-dropdown .results-header button')!;
    check.click();check.click();expect(check.textContent).toBe('Check queued…');expect(checks).toBe(0);
    releaseCards();await wait();expect(checks).toBe(1);expect(check.textContent).toBe('Checking accounts…');
  }finally{releaseCards?.();await app.close();}
});

test('a queued account check takes priority over another browse request',async()=>{
 let release!:()=>void,browses=0,checks=0;
 const app=await fixture(async(command,args)=>{
  if(command==='start'&&args.transient){browses++;if(browses===1)await new Promise<void>(r=>release=r);return{id:'catalog',status:'done',catalog:{...args,cards:[],hasMore:false}};}
  if(command==='start'){checks++;return{id:'check'};}
  if(command==='job')return{operation:'accounts-check',status:'running'};
  return{};
 });
 try{
  app.activate();await wait();
  app.root.querySelector<HTMLInputElement>('#pulls-panel-janitor form input')!.value='new search';
  app.root.querySelector<HTMLFormElement>('#pulls-panel-janitor form')!.dispatchEvent(new app.root.ownerDocument.defaultView!.Event('submit',{cancelable:true}));
  app.root.querySelector<HTMLButtonElement>('.source-account-status')!.click();
  app.root.querySelector<HTMLButtonElement>('#pulls-account-dropdown .results-header button')!.click();
  release();await wait();await wait();expect(checks).toBe(1);expect(browses).toBe(1);
 }finally{release?.();await app.close();}
});
test('a restored foreground job lets the user select, cancel and retry mobile sign-in while history is unavailable',async()=>{
  const starts:string[]=[],acks:string[]=[];
  let finished=false;
  const app=await accountFixture((command,args)=>{
    if(command==='state')return {jobId:'old'};
    if(command==='list')throw Error('History unavailable');
    if(command==='job'&&args.id==='old')return {operation:'accounts-check',status:finished?'done':'running',accounts:[]};
    if(command==='job')return {operation:'chub-login',status:'running'};
    if(command==='ack-job'){acks.push(args.id);return {};}
    if(command==='start'){starts.push(args.operation);return {id:'new',loginView:{id:'view',token:'fixture'}};}
    return {};
  });
  try{
    const login=(site:string)=>{app.openAccount(site);return app.root.querySelector<HTMLButtonElement>('.account-card[data-source="'+site+'"] > button')!;};
    expect(login('saucepan').disabled).toBe(false);
    login('saucepan').click();await wait();
    expect(app.root.textContent).toContain('Saucepan sign-in will open after the account check');
    const cancel=[...app.root.querySelectorAll<HTMLButtonElement>('button')].find(b=>b.textContent==='Cancel request')!;
    cancel.click();expect(cancel.parentElement!.hidden).toBe(true);
    login('janitor').click();login('chub').click();await wait();expect(starts).toEqual([]);
    finished=true;app.activate();await wait();
    expect(acks).toContain('old');expect(starts).toEqual(['chub-login']);
    expect(app.window.document.querySelector('.fixture-modal .login-view')).not.toBeNull();
  }finally{await app.close();}
});
for(const site of ['janitor','chub','saucepan','datacat'])test(site+' mobile sign-in can reopen immediately after cancellation, including a failed first cancel',async()=>{
  const operation=site+'-login';
  let starts=0,cancels=0,terminal=false;
  let releaseAck!:()=>void,failFirstCancel!:()=>void;
  const app=await accountFixture(async(command,args)=>{
    if(command==='start'){expect(args.operation).toBe(operation);starts++;return {id:'job'+starts,loginView:{id:'view'+starts,token:'fixture'}};}
    if(command==='login-cancel'){
      cancels++;
      if(cancels===1){await new Promise<void>(r=>{failFirstCancel=r;});throw Error('Connection interrupted');}
      if(cancels===2){expect(args.id).toBe('view1');terminal=true;}
      return {canceled:true};
    }
    if(command==='job')return {operation,status:terminal&&args.id==='job1'?'canceled':'running'};
    if(command==='accounts')return {accounts:[{source:site,state:'signed_out',checkedAt:1}]};
    if(command==='ack-job'){expect(args.id).toBe('job1');await new Promise<void>(r=>{releaseAck=r;});return {};}
    if(command==='list')return {captures:[]};
    return {};
  },site==='datacat');
  const modal=()=>app.window.document.querySelector('.fixture-modal');
  try{
    app.openAccount(site);
    const login=app.root.querySelector<HTMLButtonElement>('.account-card[data-source="'+site+'"] > button')!;
    expect(login.textContent).toBe('Sign in');
    if(site==='chub')expect(login.getAttribute('aria-label')).toBe('Sign in to Chub.ai');
    login.click();await wait();
    modal()!.querySelector<HTMLButtonElement>('[aria-label="Cancel sign-in"]')!.click();await wait();
    expect(modal()).toBeNull();
    failFirstCancel();await wait();
    const retry=app.root.querySelector<HTMLButtonElement>('[role="alert"] button')!;
    expect(retry.disabled).toBe(false);
    retry.click();retry.click();await wait();
    expect(cancels).toBe(2);expect(releaseAck).toBeFunction();
    expect(login.textContent).toBe('Sign in');
    expect(app.root.querySelector('.source-account-status')!.textContent).toBe('Signed out');
    login.click();await wait();expect(starts).toBe(1);expect(modal()).toBeNull();
    releaseAck();await wait();expect(starts).toBe(2);expect(modal()).not.toBeNull();
    expect(cancels).toBe(2);
  }finally{releaseAck?.();await app.close();}
});
test('sign-in opens immediately and cancellation retires a late session without showing a frame',async()=>{
  let resolveStart!:(value:any)=>void,cancels=0,frames=0;
  const app=await accountFixture(command=>{
    if(command==='accounts')return {accounts:[{source:'janitor',state:'signed_out'}]};
    if(command==='start')return new Promise(resolve=>resolveStart=resolve);
    if(command==='login-frame')frames++;
    if(command==='login-cancel')cancels++;
    if(command==='job')return {operation:'janitor-login',status:cancels?'canceled':'running'};
    if(command==='list')return {captures:[]};
    return {};
  });
  try{
    app.activate();await wait();app.openAccount('janitor');
    app.root.querySelector<HTMLButtonElement>('[data-source=janitor] .account-login')!.click();
    const modal=app.window.document.querySelector('.fixture-modal .login-view')!;
    expect(modal.querySelector('.login-wait')?.textContent).toContain('Opening JanitorAI');
    expect(modal.querySelector('img')!.hasAttribute('src')).toBe(false);
    modal.querySelector<HTMLButtonElement>('[aria-label="Cancel sign-in"]')!.click();
    await wait();resolveStart({id:'slow',loginView:{id:'late',token:'fixture'}});await wait();
    expect(cancels).toBe(1);expect(frames).toBe(0);
    expect(app.window.document.querySelector('.login-view')).toBeNull();
  }finally{await app.close();}
});
test('returning from Google in the only JanitorAI tab opens a fresh email form after cancellation',async()=>{
  let starts=0,canceled=false,acknowledged=false;
  const app=await accountFixture((command,args)=>{
    if(command==='accounts')return {accounts:[{source:'janitor',state:'signed_out'}]};
    if(command==='start'){expect(args.operation).toBe('janitor-login');if(starts)expect(acknowledged).toBe(true);starts++;return {id:'job'+starts,loginView:{id:'view'+starts,token:'fixture'}};}
    if(command==='login-frame')return {pageId:'only',tabs:[{id:'only',host:args.id==='view1'?'accounts.google.com':'janitorai.com'}]};
    if(command==='login-cancel'){if(args.id==='view1')canceled=true;return {};}
    if(command==='job')return {operation:'janitor-login',status:canceled&&args.id==='job1'?'canceled':'running'};
    if(command==='ack-job'){acknowledged=true;return {};}
    if(command==='list')return {captures:[]};return {};
  });
  try{
    app.openAccount('janitor');
    app.root.querySelector<HTMLButtonElement>('[data-source="janitor"] button')!.click();await wait();
    app.window.document.querySelector<HTMLButtonElement>('.google-help button')!.click();await wait();
    expect(starts).toBe(2);
    expect(app.window.document.querySelector('.login-host')?.textContent).toBe('janitorai.com');
  }finally{await app.close();}
});
test('the latest requested preview wins when earlier responses arrive late',async()=>{
  const resolve=new Map<string,(value:any)=>void>();
  const app=await fixture((command,args)=>{
    if(command==='list')return{captures:[{id:'a',name:'Card A'},{id:'b',name:'Card B'}]};
    if(command==='preview')return new Promise(r=>resolve.set(args.id,r));return{};
  });
  try{
    app.root.querySelector<HTMLButtonElement>('#pulls-tab-recent')!.click();await wait();
    const reviews=Array.from(app.root.querySelectorAll<HTMLButtonElement>('.history-item button')).filter(b=>b.textContent==='Review');reviews[0].click();reviews[1].click();await wait();
    const card=(id:string)=>({id,ready:true,fingerprint:id,character:{name:'Card '+id.toUpperCase()},books:[]});
    resolve.get('b')!(card('b'));await wait();resolve.get('a')!(card('a'));await wait();
    expect(app.window.document.querySelector('.fixture-modal h2')!.textContent).toBe('Card B');expect(app.window.document.querySelectorAll('.fixture-modal')).toHaveLength(1);
  }finally{await app.close();}
});
test('Needs review history includes incomplete saves while Failed downloads only includes extraction failures',async()=>{
  const statuses=['done','canceled','download-failed','ready','running','partial','interrupted','failed','review'];
  const app=await fixture(command=>command==='list'?{captures:statuses.map(status=>({id:status,name:status,status}))}:{});
  try{
    app.root.querySelector<HTMLButtonElement>('#pulls-tab-recent')!.click();await wait();
    const filters=app.root.querySelector<HTMLFieldSetElement>('.history-filters')!;
    const checks=[...filters.querySelectorAll<HTMLInputElement>('input[type=checkbox]')];
    const select=(label:string)=>{
      for(const check of checks)check.checked=check.parentElement!.textContent===label;
      filters.dispatchEvent(new app.window.Event('change',{bubbles:true}) as any);
      return [...app.root.querySelectorAll('.history-item h3')].map(el=>el.textContent);
    };
    expect(select('Needs review')).toEqual(['ready','running','partial','interrupted','failed','review']);
    expect(select('Failed downloads')).toEqual(['download-failed']);
  }finally{await app.close();}
});
test('reconnecting to a nondefault feed still loads the visible default browser',async()=>{
  let oldRunning=true;const starts:any[]=[];
  const app=await fixture((command,args)=>{
    if(command==='state')return{jobId:'previous'};if(command==='list')return{captures:[]};
    if(command==='start'){starts.push(args);return{id:'fresh'};}
    if(command==='job'){if(args.id==='previous'&&oldRunning)return{operation:'browse',status:'running'};return{operation:'browse',status:'done',catalog:{feed:'trending',period:args.id==='previous'?'week':'24h',page:1,search:'',cards:[{id:'visible',publicDefinition:true,name:'Visible card'}]}};}return{};
  });
  try{app.activate();await wait();oldRunning=false;app.window.document.dispatchEvent(new app.window.Event('visibilitychange'));await wait();await wait();expect(starts).toHaveLength(1);expect(starts[0].period).toBe('24h');expect(app.root.querySelector('#pulls-panel-janitor .catalog')!.textContent).toContain('Visible card');}
  finally{await app.close();}
});

test('failed background recovery keeps the manager accessible, then manual reconnect restores the queue',async()=>{
  let offline=false,probes=0;const writes:string[]=[];
  const app=await fixture(async(command,args)=>{
    if(command==='state'){
      if(args.reconnect)probes++;
      if(offline)throw Error('Connection interrupted');
      return {queue:{revision:1,waiting:[{ticket:'saved',source:'chub',name:'Saved ticket',target:'a/b'}]}};
    }
    if(command==='list')return {captures:[]};
    if(command==='safety')return {paused:true};
    if(command==='start'||command==='enqueue-download'||command==='import')writes.push(command);
    return {};
  });
  try{
    offline=true;app.window.dispatchEvent(new app.window.Event('offline'));await wait();
    const toggle=app.root.querySelector<HTMLButtonElement>('.manager-toggle')!;
    const reconnect=app.root.querySelector<HTMLButtonElement>('.manager-reconnect')!;
    expect(toggle.textContent).toContain('Reconnecting');expect(reconnect.hidden).toBe(true);
    toggle.click();expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(app.root.querySelector('.manager-body')?.textContent).toContain('Saved ticket');
    const deadline=Date.now()+5200;while(reconnect.hidden&&Date.now()<deadline)await wait();
    expect(probes).toBe(3);expect(reconnect.hidden).toBe(false);expect(toggle.textContent).toContain('Offline');
    offline=false;reconnect.click();await wait();
    expect(probes).toBe(4);expect(reconnect.hidden).toBe(true);expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(app.root.querySelector('.manager-bar.interrupted')).toBeNull();
    expect(app.root.querySelectorAll('.manager-item')).toHaveLength(1);expect(writes).toEqual([]);
  }finally{await app.close();}
},7000);
test('an expired browse job clears the busy panel so reopening can retry',async()=>{
  let gone=false;const starts:any[]=[];
  const app=await fixture((command,args)=>{
    if(command==='list')return{captures:[]};if(command==='start'){starts.push(args);return{id:'expired'};}
    if(command==='job'){if(gone)throw Error('This job is no longer available.');return{operation:'browse',status:'running'};}return{};
  });
  try{app.activate();await wait();gone=true;app.activate();await wait();expect(app.root.querySelector('#pulls-panel-janitor .catalog')!.getAttribute('aria-busy')).toBe('false');gone=false;app.activate();await wait();expect(starts).toHaveLength(2);}
  finally{await app.close();}
});


test('closing the menu or switching sites forgets an unsubmitted Chub token',async()=>{
 const requests:string[]=[];
 const app=await accountFixture(command=>{requests.push(command);return {};});
 try{
  app.openAccount('chub');
  const details=app.root.querySelector<HTMLDetailsElement>('.account-card[data-source="chub"] details')!;
  const field=details.querySelector('input')!;
  details.open=true;field.focus();field.value='placeholder';field.blur();
  expect(field.value).toBe('placeholder');
  app.root.querySelector<HTMLButtonElement>('.source-account-status')!.click();
  expect(field.value).toBe('');expect(details.open).toBe(false);
  app.openAccount('chub');details.open=true;field.value='second';
  app.openAccount('janitor');app.openAccount('chub');
  expect(field.value).toBe('');expect(details.open).toBe(false);
  expect(requests.filter(name=>name.includes('token'))).toHaveLength(0);
 }finally{await app.close();}
});
