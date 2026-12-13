import {test,expect} from 'bun:test';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';

test('basic service preserves saved model settings and never leases assistance work',()=>{
 const temporary=mkdtempSync(join(tmpdir(),'card-pulls-assist-disabled-'));
 const moduleUrl=(p:string)=>pathToFileURL(resolve(import.meta.dir,p)).href;
 const code=`
  let networkCalls=0;globalThis.fetch=async()=>{networkCalls++;throw Error('No network allowed');};
  const {nativeSource,interruptCardPulls,nativeRuntimeState}=await import(${JSON.stringify(moduleUrl('../../helper/src/services/card-pulls/service.ts'))});
  const {readJson,writeJson}=await import(${JSON.stringify(moduleUrl('../../helper/src/services/card-pulls/store.ts'))});
  const saved={mode:'both',connectionId:'historical-connection',model:'historical-model',provider:'historical-provider'};writeJson('owner','recovery-assist.json',saved);
  const rejected=[];
  for(const path of ['/assist-settings','/assist-save','/assist-result']){
   try{await nativeSource('owner',path,{mode:'off',connectionId:'replacement',id:'stale-response',text:'untrusted result'});rejected.push('accepted');}catch(error){rejected.push(error.code);}
  }
  const ownerPoll=await nativeSource('owner','/assist-poll'),otherPoll=await nativeSource('other','/assist-poll');
  const ownerSettings=readJson('owner','recovery-assist.json',null),otherSettings=readJson('other','recovery-assist.json',null),active=nativeRuntimeState('owner').active;interruptCardPulls();
  process.stdout.write(JSON.stringify({saved,rejected,ownerPoll,otherPoll,ownerSettings,otherSettings,active,networkCalls}));
 `;
 try{
  const result=spawnSync(process.execPath,['--eval',code],{env:{...process.env,CARD_PULLS_DATA_DIR:temporary},encoding:'utf8',timeout:15000});
  expect(result.status,result.stderr).toBe(0);const value=JSON.parse(result.stdout);
  expect(value.rejected).toEqual(Array(3).fill('ADVANCED_EXTRACTION_UNAVAILABLE'));expect(value.ownerPoll).toBeNull();expect(value.otherPoll).toBeNull();expect(value.ownerSettings).toEqual(value.saved);expect(value.otherSettings).toBeNull();expect(value.active).toBe(0);expect(value.networkCalls).toBe(0);
 }finally{
  const target=resolve(temporary);if(!target.startsWith(resolve(tmpdir())+sep)||!target.includes('card-pulls-assist-disabled-'))throw Error('Unexpected test directory');rmSync(target,{recursive:true,force:true});
 }
});
