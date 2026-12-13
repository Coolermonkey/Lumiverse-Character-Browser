import {test,expect} from 'bun:test';
import {NativeExtractor} from '../shared/basic-engine';
import characterData from '../shared/vendor/character-data.js';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const wait=(ms=5)=>new Promise(r=>setTimeout(r,ms));
const html='<script>window.mbxM.push(JSON.parse('+JSON.stringify(JSON.stringify({catalog:{pageSize:34,pageableTotalCharacters:0,characters:[]}}))+'))</script>';
function fixture(idleMs=60000){
  const events:string[]=[],urls:string[]=[];let managers=0,loginChecks=0,status=200,holdClose=false,releaseClose=()=>{};
  class BrowserManager{
    starting=null;readonly id=++managers;readonly page={url:()=>urls.at(-1)||'about:blank',goto:async(url:string)=>{urls.push(url);return {status:()=>status};},content:async()=>html,waitForTimeout:async()=>{}};
    readonly ctx={pages:()=>[this.page]};
    constructor(readonly opts:any){events.push(`create:${this.id}:${!!opts.skipInitialNavigation}`);}
    async withBrowser(fn:any,opts:any){events.push(`use:${this.id}:${opts.mode}`);try{return await fn(this.ctx);}finally{if(!opts.keepOpen)await this.dispose();}}
    async dispose(){events.push(`close:${this.id}`);if(holdClose)await new Promise<void>(resolve=>{releaseClose=()=>{holdClose=false;resolve();};});}
  }
  const engine=new NativeExtractor(mkdtempSync(join(tmpdir(),'card-session-')),{capture:{BrowserManager,requireLogin:async()=>{loginChecks++;},openLogin:async()=>({loggedIn:true})},profiles:{setRecoveryPath:()=>{}},trigger:{authedFetch:async()=>({status:200,body:JSON.stringify({username:'Fixture'})}),fetchCharacter:async()=>{throw Error('Fixture stops before source changes.');}}} as any,idleMs);
  return {engine,events,urls,get managers(){return managers;},get loginChecks(){return loginChecks;},setStatus:(value:number)=>{status=value;},hold:()=>{holdClose=true;},release:()=>releaseClose()};
}
test('feed switches reuse one checked context and navigate directly to the chosen feed',async()=>{
  const f=fixture();try{
    await f.engine.browse({},()=>{});await f.engine.browse({feed:'popular'},()=>{});
    expect(f.managers).toBe(1);expect(f.loginChecks).toBe(1);expect(f.events[0]).toBe('create:1:true');
    expect(f.urls).toHaveLength(2);expect(new URL(f.urls[0]).searchParams.get('segment')).toBe('trending24');expect(new URL(f.urls[1]).searchParams.get('segment')).toBe('popular');
    expect(f.events).not.toContain('close:1');
  }finally{await f.engine.closeBrowse();}expect(f.events).toContain('close:1');
});
test('idle catalog sessions close and the next request rechecks sign-in',async()=>{
  const f=fixture(15);try{
    await f.engine.browse({},()=>{});await wait(35);expect(f.events).toContain('close:1');
    await f.engine.browse({},()=>{});expect(f.managers).toBe(2);expect(f.loginChecks).toBe(2);
  }finally{await f.engine.closeBrowse();}
});
test('new catalog work waits for the old context to release its profile',async()=>{
  const f=fixture();try{
    await f.engine.browse({},()=>{});f.hold();const closing=f.engine.closeBrowse();await wait();
    const next=f.engine.browse({feed:'popular'},()=>{});await wait();expect(f.managers).toBe(1);
    f.release();await closing;await next;expect(f.managers).toBe(2);
  }finally{f.release();await f.engine.closeBrowse();}
});
test('catalog failures close the context and sign-in closes a healthy context before opening its own',async()=>{
  const f=fixture();try{
    f.setStatus(429);await expect(f.engine.browse({},()=>{})).rejects.toThrow('limiting requests');expect(f.events).toContain('close:1');
    f.setStatus(200);await f.engine.browse({},()=>{});expect(await f.engine.login()).toMatchObject({state:'signed_in',username:'Fixture'});
    expect(f.events.indexOf('close:2')).toBeLessThan(f.events.indexOf('use:3:visible'));
    expect(f.events).toContain('close:3');
  }finally{await f.engine.closeBrowse();}
});
test('extraction releases the browsing profile before opening its capture browser',async()=>{
  const f=fixture();try{
    await f.engine.browse({},()=>{});
    await expect(f.engine.extract('https://janitorai.com/characters/11111111-1111-1111-1111-111111111111',()=>{})).rejects.toThrow('Fixture stops before source changes');
    expect(f.events.indexOf('close:1')).toBeLessThan(f.events.indexOf('use:2:background'));expect(f.events).toContain('close:2');
  }finally{await f.engine.closeBrowse();}
});

test('Info reuses the read-only browser and never starts private extraction',async()=>{
  const events:string[]=[];
  const page={goto:async()=>({status:()=>200})};
  const context={pages:()=>[page]};
  class BrowserManager{
    async withBrowser(read:any){events.push('browser');return read(context);}
    async dispose(){events.push('close');}
  }
  const engine=new NativeExtractor(mkdtempSync(join(tmpdir(),'card-info-')),{capture:{BrowserManager,requireLogin:async()=>events.push('login-check')},profiles:{setRecoveryPath:()=>{}},trigger:{authedFetch:async()=>({status:200,body:JSON.stringify({username:'Fixture'})}),fetchCharacter:async()=>{events.push('metadata');return {name:'Info fixture',description:'**Public** description',showdefinition:false};}},data:{collectGreetings:()=>['First','Second']}} as any);
  try{
    const info=await engine.info('https://janitorai.com/characters/11111111-1111-1111-1111-111111111111',()=>{});
    expect(info.descriptionHtml).toContain('<strong>Public</strong>');expect(info.greetingItems.filter(g=>g.html).map(g=>g.html)).toHaveLength(2);
    expect(info.scenarioHtml).toBe('');expect(events).toEqual(['browser','login-check','metadata']);
    await engine.info(info.url,()=>{});expect(events.filter(e=>e==='login-check')).toHaveLength(1);
  }finally{await engine.closeBrowse();}
});

test('Info fills a missing opening from the same page and retains source order if the page is unavailable',async()=>{
  const id='11111111-1111-1111-1111-111111111111', url='https://janitorai.com/characters/'+id;
  let unavailable=false,reads=0;
  const page={
    goto:async()=>({status:()=>200}),
    evaluate:async(_read:Function,requestedId:string)=>{
      expect(requestedId).toBe(id);reads++;
      if(unavailable)throw Error('Page navigated');
      return [{first_messages:['Opening','Second','Third','']}];
    },
  };
  class BrowserManager{
    async withBrowser(read:any){return read({pages:()=>[page]});}
    async dispose(){}
  }
  const engine=new NativeExtractor(mkdtempSync(join(tmpdir(),'card-info-')),{
    capture:{BrowserManager,requireLogin:async()=>{}},
    trigger:{fetchCharacter:async()=>({name:'Fixture',first_messages:[null,'Second','Third','']})},data:characterData,
  });
  try{
    for(const available of [true,false]){
      unavailable=!available;
      const info=await engine.info(url,()=>{});
      expect(info.greetingCount).toBe(4);
      expect(info.greetingItems.map(item=>item.html.trim())).toEqual([available?'<p>Opening</p>':'','<p>Second</p>','<p>Third</p>','']);
    }
    expect(reads).toBe(2);
  }finally{await engine.closeBrowse();}
});
