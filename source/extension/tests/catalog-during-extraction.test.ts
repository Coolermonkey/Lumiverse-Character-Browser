import {expect,test} from 'bun:test';
import {NativeExtractor} from '../shared/basic-engine';
import {CatalogSession} from '../shared/catalog-session';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

function signal(){ let open!:()=>void;const promise=new Promise<void>(resolve=>{open=resolve;});return {open,promise}; }

test('Janitor reads a second card in its own catalog tab while extraction is underway',async()=>{
  const started=signal(),finish=signal(),visits:string[][]=[[],[]];let closed=false,routeInstalled=false;
  const first='https://janitorai.com/characters/11111111-1111-1111-1111-111111111111';
  const second=first.replaceAll('1','2');
  const makePage=(index:number)=>({
    goto:async(url:string)=>{visits[index].push(url);return {status:()=>200};},
    route:async()=>{routeInstalled=true;},close:async()=>{closed=true;},
  });
  const a=makePage(0),b=makePage(1),context={pages:()=>[a],newPage:async()=>b};
  let launches=0;
  const engine=new NativeExtractor(mkdtempSync(join(tmpdir(),'catalog-overlap-')),{
    capture:{BrowserManager:class {async withBrowser(run:any){launches++;return run(context);}},requireLogin:async(ctx:any)=>{expect(ctx.pages()[0]).toBe(ctx===context?a:b);}},
    profiles:{setRecoveryPath:()=>{}},data:{collectGreetings:()=>[]},
    trigger:{fetchCharacter:async(page:any)=>{if(page===a){started.open();await finish.promise;throw Error('Fixture ends extraction');}return {name:'Second card',description:'Catalog data'};}},
  });
  const extraction=engine.extract(first,()=>{}).catch(error=>error.message);
  try {
    await started.promise;
    expect((await engine.info(second,()=>{})).name).toBe('Second card');
    expect(visits).toEqual([[first],[second]]);expect(launches).toBe(1);expect(routeInstalled&&closed).toBe(true);
  } finally {finish.open();await extraction;}
});

test('finishing extraction can close the browser mid-read and resumes that read once',async()=>{
  const session=new CatalogSession<object>(),ready=signal(),finish=signal(),reading=signal(),closed=signal();
  const extraction=session.extract(async window=>{window.publish({});ready.open();await finish.promise;window.close();closed.open();return 'A';});
  await ready.promise;
  let retries=0;
  const info=session.read(async()=>{retries++;return 'B';},async()=>{reading.open();await closed.promise;throw Error('Page closed');});
  await reading.promise;finish.open();
  expect(await extraction).toBe('A');expect(await info).toBe('B');expect(retries).toBe(1);
});
