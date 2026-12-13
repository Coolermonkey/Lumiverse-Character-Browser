import {test,expect,afterEach} from 'bun:test';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,existsSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {nativeStorage} from '../../helper/src/native-storage';
import {createBrowserSetup} from '../../helper/src/native-browser';
import {createExtension} from '../src/helper-backend';
import {createNativePanel} from '../src/native-panel';
import {Window} from 'happy-dom';
const roots:string[]=[];
function root(){const path=mkdtempSync(join(tmpdir(),'card-pulls-first-run-'));roots.push(path);return path;}
afterEach(()=>{for(const path of roots.splice(0))rmSync(path,{recursive:true,force:true});});
const fresh={expectedAccount:null,legacyInstallation:null};
function migration(path:string){mkdirSync(join(path,'data'));writeFileSync(join(path,'bootstrap.json'),JSON.stringify({schema:1,bindings:{alice:{account:'old-account',installation:'old-install'}}}));writeFileSync(join(path,'data/migration-complete.json'),'{}');}
test('fresh startup is deterministic and isolates accounts and vault roots without migration files',()=>{
 const path=root(),alice=nativeStorage(path,'alice',fresh),bob=nativeStorage(path,'bob',fresh);
 expect(alice.mode).toBe('fresh');expect(alice).toEqual(nativeStorage(path,'alice',fresh));expect(alice.dataRoot).not.toBe(bob.dataRoot);expect(alice.account).not.toBe(bob.account);
 expect(existsSync(join(path,'bootstrap.json'))).toBe(false);
 expect(nativeStorage(path,'alice',{...fresh,legacyInstallation:'extension-install'})).toEqual(alice);
});
test('existing migration keeps its account and data location unchanged',()=>{
 const path=root();migration(path);const before=readFileSync(join(path,'bootstrap.json'),'utf8');
 expect(nativeStorage(path,'alice',{expectedAccount:'old-account',legacyInstallation:'old-install'})).toEqual({mode:'migrated',account:'old-account',dataRoot:join(path,'data')});
 expect(readFileSync(join(path,'bootstrap.json'),'utf8')).toBe(before);
 expect(nativeStorage(path,'bob',fresh).mode).toBe('fresh');
});
test('mismatched legacy identity never falls back to a fresh account',()=>{
 const path=root();migration(path);
 for(const payload of [fresh,{expectedAccount:'old-account',legacyInstallation:'wrong'},{expectedAccount:'wrong',legacyInstallation:'old-install'}])expect(()=>nativeStorage(path,'alice',payload)).toThrow('migration');
 expect(()=>nativeStorage(path,'bob',{expectedAccount:'old-account'})).toThrow('migration');
});
test('missing migration marker, orphaned data and corrupt bindings are not reset',()=>{
 const path=root();migration(path);rmSync(join(path,'data/migration-complete.json'));
 expect(()=>nativeStorage(path,'alice',{expectedAccount:'old-account',legacyInstallation:'old-install'})).toThrow('incomplete');
 writeFileSync(join(path,'data/keep.json'),'keep');rmSync(join(path,'bootstrap.json'));
 expect(()=>nativeStorage(path,'alice',fresh)).toThrow('Restore bootstrap.json');expect(readFileSync(join(path,'data/keep.json'),'utf8')).toBe('keep');
 writeFileSync(join(path,'bootstrap.json'),'{');expect(()=>nativeStorage(path,'bob',fresh)).toThrow();
});
test('unsafe user IDs and a configured unmigrated helper are rejected',()=>{
 const path=root();for(const user of ['','../alice','a/b','a\\b'])expect(()=>nativeStorage(path,user,fresh)).toThrow('Invalid');
 expect(()=>nativeStorage(path,'alice',{expectedAccount:'legacy'})).toThrow('migration');
});
test('browser status does not download and an existing executable skips installation',async()=>{
 let installs=0;const setup=createBrowserSetup('', '',{installed:async()=>true,install:async()=>{installs++;},lock:()=>{throw Error('Unexpected lock');}});
 expect((await setup.status()).browserReady).toBe(true);await setup.start();await setup.stop();expect(installs).toBe(0);
});
test('browser setup returns progress immediately, coalesces clicks and waits on stop',async()=>{
 let ready=false,installs=0,releases=0,finish!:()=>void;
 const done=new Promise<void>(r=>finish=r);
 const setup=createBrowserSetup('', '',{installed:async()=>ready,install:async()=>{installs++;await done;ready=true;},lock:()=>()=>{releases++;}});
 expect((await setup.status()).browserReady).toBe(false);expect(installs).toBe(0);
 await Promise.all([setup.start(),setup.start()]);expect((await setup.status()).browserSetup.status).toBe('installing');
 finish();await setup.stop();expect(installs).toBe(1);expect(releases).toBe(1);expect((await setup.status()).browserReady).toBe(true);
});
test('browser setup failure releases lock and permits retry',async()=>{
 let ready=false,attempts=0,releases=0;
 const setup=createBrowserSetup('', '',{installed:async()=>ready,install:async()=>{if(++attempts===1)throw Error('Download unavailable');ready=true;},lock:()=>()=>{releases++;}});
 await setup.start();while(setup.busy())await Promise.resolve();
 expect((await setup.status()).browserSetup).toEqual({status:'failed',error:'Download unavailable'});
 await setup.start();while(setup.busy())await Promise.resolve();expect((await setup.status()).browserReady).toBe(true);expect(releases).toBe(2);
});
test('browser setup is accepted through the authenticated frontend message path',async()=>{
 let receive:any;const calls:any[]=[];let reply!:(value:any)=>void;
 const response=new Promise<any>(resolve=>reply=resolve);
 const app=createExtension({onFrontendMessage:(handler:any)=>{receive=handler;return()=>{};},sendToFrontend:(value:any)=>reply(value)},
  {source:async(...args:any[])=>{calls.push(args);return {browserSetup:{status:'installing'}};},status:async()=>({}),users:()=>[],dispose:async()=>{}});
 try{receive({channel:'card-pulls-v1',requestId:'setup',command:'helper-setup-browser',args:{}},'alice','frontend-session');expect((await response).data.browserSetup.status).toBe('installing');expect(calls).toEqual([['alice','/native-browser-setup']]);}finally{await app.dispose();}
});
test('extractor diagnostics do not install a browser',async()=>{
 const w=new Window(),root=w.document.createElement('div'),previous=globalThis.document;(globalThis as any).document=w.document;
 const commands:string[]=[];
 try{const panel=createNativePanel(root as any,async command=>{commands.push(command);return {connected:true,version:'test',browserReady:false};},()=>{});
 await panel.refresh();expect(root.textContent).toContain('Ready · test');expect(commands.every(c=>c==='helper-status')).toBe(true);
 expect(root.textContent).not.toContain('automatically');
 }finally{(globalThis as any).document=previous;await w.happyDOM.close();}
});
test('cancellation holds the lock until cleanup completes and permits a clean retry',async()=>{
 let finish!:()=>void,ready=false,released=0,attempts=0;
 const setup=createBrowserSetup('', '',{installed:async()=>ready,lock:()=>()=>{released++;},install:async(signal,report)=>{
  attempts++;report({phase:'downloading',downloaded:25,total:100});
  if(attempts===1)await new Promise<void>(resolve=>{signal.addEventListener('abort',()=>{finish=resolve;});});else ready=true;
 }});
 await setup.start();await Bun.sleep(0);expect((await setup.status()).browserSetup).toMatchObject({status:'installing',downloaded:25,total:100});
 const canceled=setup.cancel();expect(setup.busy()).toBe(true);expect(released).toBe(0);expect((await setup.status()).browserSetup.status).toBe('canceling');
 finish();await canceled;expect(released).toBe(1);expect(setup.busy()).toBe(false);expect((await setup.status()).browserSetup.status).toBe('idle');
 await setup.start();while(setup.busy())await Promise.resolve();expect((await setup.status()).browserReady).toBe(true);expect(released).toBe(2);
 await setup.stop();
});
