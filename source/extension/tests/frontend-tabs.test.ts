import {fixtureModal} from './modal-fixture';
import {test,expect,spyOn} from 'bun:test';
import {Window} from 'happy-dom';
import {setup} from './frontend-fixture';
const wait=()=>new Promise(r=>setTimeout(r,15));
test('source tabs isolate delayed results, retain filters, and never offer a Chub URL input',async()=>{
  const window=new Window(),oldDoc=globalThis.document,oldFetch=globalThis.fetch;(globalThis as any).document=window.document;
  const root=window.document.createElement('div');window.document.body.append(root);const requests:any[]=[],jobs=new Map();let activate=()=>{},done=false;
  globalThis.fetch=(async(_url:any,init:any)=>{
    const {command,args}=JSON.parse(init.body);let data:any={};
    if(command==='list')data={captures:[{id:'saved',name:'A saved card',source:'chub',status:'done'},{id:'ready',name:'Another card',source:'janitor',status:'ready'}]};
    if(command==='start'){const id='job'+requests.length;requests.push(args);jobs.set(id,args);data={id};}
    if(command==='job'){const o=jobs.get(args.id);data={operation:o.operation,status:done?'done':'running',catalog:done?{...o,cards:[{id:o.source,publicDefinition:true,name:o.source+' result',url:'https://chub.ai/characters/a/b'}],hasMore:false}:undefined};}
    return new Response(JSON.stringify({data}));
  }) as any;
  const cleanup=setup({ui:{showModal:fixtureModal,registerDrawerTab:()=>({root,onActivate:(fn:any)=>{activate=fn;return()=>{};},destroy:()=>root.remove()})},dom:{addStyle:()=>()=>{}}} as any);
  const tab=(name:string)=>[...root.querySelectorAll('[role=tab]')].find(b=>b.textContent===name)! as any;
  try{
    expect(root.querySelector('#pulls-tab-datacat,#pulls-panel-datacat,.account-card[data-source=datacat]')).toBeNull();
    const visible=['janitor','chub','saucepan'];
    expect([...root.querySelectorAll('.source-tabs [role=tab]')].map(b=>b.id)).toEqual(visible.map(s=>'pulls-tab-'+s));
    const picker=root.querySelector<HTMLSelectElement>('.site-select select')!;
    expect([...picker.options].map(o=>o.value)).toEqual(visible);
    const stale=window.document.createElement('option');stale.value='datacat';picker.append(stale);
    picker.value='datacat';picker.dispatchEvent(new window.Event('change'));
    expect(picker.value).toBe('janitor');stale.remove();
    expect(tab('JanitorAI').getAttribute('aria-selected')).toBe('true');
    expect(root.querySelector('#pulls-panel-filters')!.textContent).not.toContain('Datacat');
    expect([...root.querySelectorAll('.workspace-tabs [role=tab]')].map(b=>b.id)).toEqual(['browse','recent','filters'].map(s=>'pulls-tab-'+s));
    await wait();expect(requests).toHaveLength(0);activate();await wait();tab('Chub.ai').click();document.querySelector<HTMLButtonElement>('.chub-warning-proceed')?.click();await wait();expect(requests).toHaveLength(2);
    done=true;activate();await wait();await wait();activate();await wait();
    expect(requests.map(r=>r.operation)).toEqual(['browse','chub-browse']);
    const janitor=root.querySelector('#pulls-panel-janitor')!,chub=root.querySelector('#pulls-panel-chub')!;
    expect(janitor.querySelector('.catalog')!.textContent).toContain('janitor result');expect(chub.querySelector('.catalog')!.textContent).toContain('chub result');expect(chub.querySelector('input[type=url]')).toBeNull();
    const sort=chub.querySelector<HTMLSelectElement>('.sort-select')!;sort.value='newest';sort.dispatchEvent(new window.Event('change'));await wait();activate();await wait();const count=requests.length;
    tab('JanitorAI').click();tab('Chub.ai').click();await wait();expect(requests).toHaveLength(count);expect(sort.value).toBe('newest');expect(chub.querySelector('.results-header h3')!.textContent).toBe('Newest first');
    tab('History').click();await wait();expect(root.querySelector('.history-list')!.textContent).toContain('Chub.ai · Saved');
    expect(root.querySelector('.history-list')!.textContent).toContain('Another card');expect(root.querySelector('.new-list')).toBeNull();
    expect(root.querySelectorAll('.history-list .history-item')).toHaveLength(2);
    const search=root.querySelector('#pulls-panel-recent input')! as any;search.value='another';search.dispatchEvent(new window.Event('input'));expect(root.querySelectorAll('.history-item')).toHaveLength(1);
    tab('History').dispatchEvent(new window.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
    const filters=root.querySelector('#pulls-tab-filters')!;expect(filters.getAttribute('aria-selected')).toBe('true');
    filters.dispatchEvent(new window.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));expect(tab('Browse').getAttribute('aria-selected')).toBe('true');expect(tab('Chub.ai').getAttribute('aria-selected')).toBe('true');
  }finally{cleanup();globalThis.fetch=oldFetch;(globalThis as any).document=oldDoc;await window.happyDOM.close();}
});

test('extraction history combines independent status toggles, rolling dates, search and pagination',async()=>{
  const window=new Window(),previousDocument=globalThis.document,previousFetch=globalThis.fetch;
  (globalThis as any).document=window.document;
  const root=window.document.createElement('div');window.document.body.append(root);
  const now=Date.UTC(2026,10,30,14,30),day=86_400_000;
  const clock=spyOn(Date,'now').mockReturnValue(now);
  const card=(name:string,status:string,ts:number)=>({id:name,name,status,ts,source:'chub'});
  const captures=[
    card('Ready','ready',now),card('Saving','running',now),
    card('Recent save','done',now),card('Recent cancellation','canceled',now-1),
    card('Day boundary','done',now-day),card('Beyond one day','canceled',now-day-1),
    card('Download error','download-failed',now-2*day),card('Week boundary','done',now-7*day),
    card('Beyond one week','canceled',now-7*day-1),card('Missing date','done',0),
  ];
  let listCalls=0;
  let holdNextRefresh=false,releaseRefresh:(()=>void)|undefined;
  const deleted:string[]=[];
  globalThis.fetch=(async(_url:any,init:any)=>{
    const {command,args}=JSON.parse(init.body);
    // Hiding a history row changes extension storage, not the native capture
    // revision. Conditional reads therefore still report unchanged afterward.
    if(command==='list'){
      listCalls++;
      const data=args.version==='captures-v1'&&!args.force?{version:'captures-v1',unchanged:true}:{version:'captures-v1',captures:captures.filter(row=>!deleted.includes(row.id))};
      if(args.force&&holdNextRefresh){holdNextRefresh=false;return new Promise<Response>(resolve=>{releaseRefresh=()=>resolve(Response.json({data}));});}
      return Response.json({data});
    }
    if(command==='delete-history')deleted.push(args.id);
    return Response.json({data:{}});
  }) as any;
  const cleanup=setup({dom:{addStyle:()=>()=>{}},ui:{
    registerDrawerTab:()=>({root,onActivate:()=>()=>{},destroy:()=>root.remove()}),
  }} as any);
  const names=(list:string)=>Array.from(root.querySelectorAll('.'+list+' .history-item h3'),el=>el.textContent);
  try{
    await wait();root.querySelector<HTMLButtonElement>('#pulls-tab-recent')!.click();await wait();
    const filters=root.querySelector('.history-filters')!;
    const [completed,canceled,failed,pending]=filters.querySelectorAll<HTMLInputElement>('input[type=checkbox]');
    const period=filters.querySelector<HTMLSelectElement>('select')!;
    const range=(value:string)=>{period.value=value;period.dispatchEvent(new window.Event('change',{bubbles:true}));};
    const search=root.querySelector<HTMLInputElement>('#pulls-panel-recent input[type=search]')!;
    const find=(text:string)=>{search.value=text;search.dispatchEvent(new window.Event('input'));};

    expect(completed.checked&&canceled.checked).toBe(true);expect(period.value).toBe('0');
    expect(names('history-list')).toEqual(captures.map(row=>row.name));pending.click();
    range('1');expect(names('history-list')).toEqual(['Recent save','Recent cancellation','Day boundary']);
    completed.click();expect(names('history-list')).toEqual(['Recent cancellation']);
    canceled.click();expect(root.querySelector('.history-list')!.textContent).toBe('No downloads match. Try a different search or clear the filters.');
    expect(root.querySelector('.new-list')).toBeNull();
    range('7');expect(names('history-list')).toEqual(['Download error']);
    expect(failed.checked).toBe(true);failed.click();expect(names('history-list')).toEqual([]);failed.click();
    completed.click();expect(names('history-list')).toEqual(['Recent save','Day boundary','Download error','Week boundary']);
    canceled.click();expect(names('history-list')).toContain('Beyond one day');
    find('boundary');expect(names('history-list')).toEqual(['Day boundary','Week boundary']);
    find('');expect(listCalls).toBeGreaterThanOrEqual(1);

    for(let i=0;i<55;i++)captures.push(card('Old '+i,'done',now-10*day-i));
    const refresh=root.querySelector<HTMLButtonElement>('#pulls-panel-recent .results-header button')!;
    refresh.click();await wait();expect(period.value).toBe('7');expect(names('history-list')).not.toContain('Beyond one week');
    range('0');expect(names('history-list')).toHaveLength(50);
    root.querySelector<HTMLButtonElement>('.history-list > button')!.click();
    expect(names('history-list')).toContain('Old 54');
    range('1');range('0');expect(names('history-list')).toHaveLength(50);
    completed.click();expect(names('history-list')).toEqual(['Recent cancellation','Beyond one day','Download error','Beyond one week']);
    expect(root.querySelector('.new-list')).toBeNull();
    expect(root.querySelector('.new-list [aria-label^="Delete "]')).toBeNull();
    root.querySelector<HTMLButtonElement>('[aria-label="Remove Download error from history"]')!.click();await wait();
    expect(deleted).toEqual(['Download error']);expect(names('history-list')).not.toContain('Download error');
    refresh.click();await wait();expect(names('history-list')).not.toContain('Download error');
    // A second list read can supersede the forced refresh while it is pending.
    // It must not reuse the old token and leave the deleted row on screen.
    holdNextRefresh=true;
    root.querySelector<HTMLButtonElement>('[aria-label="Remove Recent cancellation from history"]')!.click();await wait();
    expect(releaseRefresh).toBeDefined();
    root.querySelector<HTMLButtonElement>('#pulls-tab-browse')!.click();
    root.querySelector<HTMLButtonElement>('#pulls-tab-recent')!.click();await wait();
    expect(names('history-list')).not.toContain('Recent cancellation');
    releaseRefresh!();await wait();expect(names('history-list')).not.toContain('Recent cancellation');
    expect(completed.checked).toBe(false);expect(period.value).toBe('0');
  }finally{
    releaseRefresh?.();cleanup();clock.mockRestore();globalThis.fetch=previousFetch;(globalThis as any).document=previousDocument;await window.happyDOM.close();
  }
});

