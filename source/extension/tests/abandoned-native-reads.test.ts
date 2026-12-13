import {test,expect} from 'bun:test';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';

test('native gallery and tag cancellation reaches active reads and remains scoped to user and client',()=>{
  const temporary=mkdtempSync(join(tmpdir(),'card-pulls-abandoned-'));
  const file=(name:string)=>pathToFileURL(resolve(import.meta.dir,'../../helper/src/services/card-pulls/'+name+'.ts')).href;
  const code=`
    import {mock,expect} from 'bun:test';
    const {currentReadWork}=await import(${JSON.stringify(file('read-work'))});
    const active=[];
    const hold=()=>new Promise((resolve,reject)=>{
      const signal=currentReadWork().signal;expect(signal).toBeInstanceOf(AbortSignal);
      const entry={signal,resolve};active.push(entry);
      signal.addEventListener('abort',()=>reject(signal.reason),{once:true});signal.throwIfAborted();
    });
    globalThis.fetch=async()=>{throw Error('Unexpected network');};
    mock.module(${JSON.stringify(file('source-access'))},()=>({SourceAccess:class{chubGalleryJson(){return hold();}async close(){}}}));
    mock.module(${JSON.stringify(file('saucepan'))},()=>({createSaucepanSource:()=>({gallery:()=>hold()}),saucepanRequest:()=>({})}));
    mock.module(${JSON.stringify(file('datacat-api'))},()=>({DatacatClient:class{read(){return hold();}}}));
    const {nativeSource,interruptCardPulls}=await import(${JSON.stringify(file('service'))});
    const wait=async(count)=>{for(let i=0;i<100&&active.length<count;i++)await new Promise(r=>setTimeout(r,2));expect(active.length).toBe(count);};
    const gallery=(user,client,key,source='chub')=>nativeSource(user,'/gallery',{source,id:7,includeNsfw:true,_client:client,readKey:key}).catch(e=>e.code);
    const first=gallery('owner','desktop','first');await wait(1);
    await nativeSource('other','/cancel-read',{_client:'desktop',readKey:'first'});
    await nativeSource('owner','/cancel-read',{_client:'phone',readKey:'first'});
    expect(active[0].signal.aborted).toBe(false);
    await nativeSource('owner','/cancel-read',{_client:'desktop',readKey:'first'});
    expect(await first).toBe('READ_CANCELED');expect(active[0].signal.aborted).toBe(true);
    const fresh=gallery('owner','desktop','replacement');await wait(2);
    active[1].resolve({nodes:[{url:'https://cdn.chub.ai/extra.png'}]});expect(Array.isArray(await fresh)).toBe(true);
    const sauce=gallery('owner','desktop','sauce','saucepan');await wait(3);
    await nativeSource('owner','/cancel-read',{_client:'desktop',readKey:'sauce'});expect(await sauce).toBe('READ_CANCELED');
    const tags=nativeSource('owner','/tag-options',{source:'datacat',query:'harbor',readKey:'tags',_client:'desktop'}).catch(e=>e.code);await wait(4);
    await nativeSource('owner','/cancel-read',{_client:'desktop',readKey:'tags'});expect(await tags).toBe('READ_CANCELED');
    const nextTags=nativeSource('owner','/tag-options',{source:'datacat',query:'harbor',readKey:'tags-new',_client:'desktop'});await wait(5);
    active[4].resolve({success:true,tags:[{id:1,name:'harbor'}]});expect((await nextTags).tags).toEqual([{value:'1',label:'harbor'}]);
    await nativeSource('owner','/cancel-read',{_client:'desktop',readKey:'before'});
    expect(await gallery('owner','desktop','before')).toBe('READ_CANCELED');expect(active.length).toBe(5);
    interruptCardPulls();
  `;
  try{
    const result=spawnSync(process.execPath,['--eval',code],{encoding:'utf8',env:{...process.env,CARD_PULLS_DATA_DIR:temporary},timeout:15000,maxBuffer:1024*1024});
    expect(result.error).toBeUndefined();expect(result.status,result.stderr).toBe(0);
  }finally{
    const target=resolve(temporary);if(!target.startsWith(resolve(tmpdir())+sep)||!target.includes('card-pulls-abandoned-'))throw Error('Unexpected temporary directory');
    rmSync(target,{recursive:true,force:true});
  }
});
