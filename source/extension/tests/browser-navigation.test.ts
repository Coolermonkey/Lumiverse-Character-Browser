import {test,expect} from 'bun:test';
import {NativeExtractor} from '../shared/basic-engine';
import {mkdtempSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
const html='<script>window.mbxM.push(JSON.parse('+JSON.stringify(JSON.stringify({catalog:{pageSize:34,pageableTotalCharacters:0,characters:[]}}))+'))</script>';
test('an interrupted Firefox feed navigation retries once in a fresh tab and preserves session',async()=>{
 let closed=0,fresh=0,gotos=0;
 const old={goto:async()=>{gotos++;throw Error('goto: NS_BINDING_ABORTED');},close:async()=>{closed++;}};
 const page={goto:async()=>{gotos++;return {status:()=>200};},content:async()=>html};
 const ctx={pages:()=>[old],newPage:async()=>{fresh++;return page;}};
 const modules:any={capture:{BrowserManager:class{async withBrowser(fn:any){return fn(ctx);}async dispose(){}},requireLogin:async()=>{}}};
 const engine=new NativeExtractor(mkdtempSync(join(tmpdir(),'card-nav-')),modules);
 try {expect((await engine.browse({},()=>{})).cards).toEqual([]);expect({closed,fresh,gotos}).toEqual({closed:1,fresh:1,gotos:2});}
 finally {await engine.closeBrowse();}
});
test('unrelated browser failures are not retried and repeated aborts cannot loop',async()=>{
 for(const message of ['network failed','NS_BINDING_ABORTED']){
  let attempts=0,fresh=0;const page={goto:async()=>{attempts++;throw Error(message);},close:async()=>{}};
  const ctx={pages:()=>[page],newPage:async()=>{fresh++;return page;}};
  const engine=new NativeExtractor(mkdtempSync(join(tmpdir(),'card-nav-fail-')),{capture:{BrowserManager:class{async withBrowser(fn:any){return fn(ctx);}async dispose(){}}}} as any);
  try {await expect(engine.browse({},()=>{})).rejects.toThrow(message);expect(attempts).toBe(message==='NS_BINDING_ABORTED'?2:1);expect(fresh).toBe(message==='NS_BINDING_ABORTED'?1:0);}
  finally {await engine.closeBrowse();}
 }
});
