import {test,expect} from 'bun:test';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename,dirname,join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

test('native account mutation excludes other clients and invalidates catalog pages',()=>{
  const prefix='card-pulls-source-accounts-',directory=mkdtempSync(join(tmpdir(),prefix));
  const file=(name:string)=>pathToFileURL(resolve(import.meta.dir,'../src/services/card-pulls/'+name+'.ts')).href;
  const code=`
    import {expect} from 'bun:test';
    globalThis.fetch=async()=>{throw Error('Network forbidden');};
    const {SourceAccess}=await import(${JSON.stringify(file('source-access'))});
    const {nativeSource,interruptCardPulls}=await import(${JSON.stringify(file('service'))});
    let releaseRead=()=>{},readStarted=()=>{},releaseLink=()=>{},linkStarted=()=>{},holdRead=false,holdLink=false,version=1,catalogReads=0;
    let readGate=Promise.resolve(),linkGate=Promise.resolve();
    SourceAccess.prototype.chubJson=async function(url){
      if(holdRead){readStarted();await readGate;}
      if(url.includes('/search?')){catalogReads++;return {data:{nodes:[{name:'Revision '+version,fullPath:'maker/card'}],count:1}};}
      return {node:{name:'Fixture',fullPath:'maker/card',definition:{personality:'Definition'}}};
    };
    SourceAccess.prototype.linkChub=async function(token){
      if(holdLink){linkStarted();await linkGate;}
      version++;const status={source:'chub',state:'signed_in',username:'Fixture',checkedAt:Date.now()};
      this.deps.accountChanged(status);return status;
    };
    const poll=async(user,id)=>{for(let n=0;n<100;n++){const job=await nativeSource(user,'/jobs/'+id);if(job.status!=='running'){expect(job.status).toBe('done');return job;}await new Promise(r=>setTimeout(r,1));}throw Error('Unfinished fixture job');};
    const browse=async()=>{const job=await nativeSource('owner','/jobs',{operation:'chub-browse',transient:true});return (await poll('owner',job.id)).catalog;};
    expect((await browse()).cards[0].name).toBe('Revision 1');await browse();expect(catalogReads).toBe(1);
    await nativeSource('owner','/chub-link',{token:'fixture'});
    expect((await browse()).cards[0].name).toBe('Revision 2');expect(catalogReads).toBe(2);
    holdRead=true;readGate=new Promise(r=>{releaseRead=r;});let started=new Promise(r=>{readStarted=r;});
    const info=await nativeSource('owner','/jobs',{operation:'chub-info',path:'maker/card',transient:true});await started;
    await expect(nativeSource('owner','/chub-link',{token:'fixture'})).rejects.toThrow('site action');
    await nativeSource('another-user','/chub-link',{token:'fixture'});
    releaseRead();holdRead=false;await poll('owner',info.id);
    holdLink=true;linkGate=new Promise(r=>{releaseLink=r;});started=new Promise(r=>{linkStarted=r;});
    const link=nativeSource('owner','/chub-link',{token:'fixture'});await started;
    for(const operation of ['chub-info','chub-browse','chub-inspect'])await expect(nativeSource('owner','/jobs',{operation,path:'maker/card',transient:true})).rejects.toThrow(operation==='chub-inspect'?'Another Character Browser action':'The site account is changing');
    await expect(nativeSource('owner','/sign-out',{source:'chub'})).rejects.toThrow('site action');
    holdLink=false;releaseLink();await link;await browse();interruptCardPulls();
    process.stdout.write('account isolation passed');
  `;
  try{
    const result=spawnSync(process.execPath,['--eval',code],{encoding:'utf8',env:{...process.env,CARD_PULLS_DATA_DIR:directory},timeout:15000,maxBuffer:1024*1024});
    expect(result.error).toBeUndefined();expect(result.status,result.stderr).toBe(0);expect(result.stdout).toBe('account isolation passed');
  }finally{
    if(dirname(resolve(directory))!==resolve(tmpdir())||!basename(directory).startsWith(prefix))throw Error('Unexpected fixture directory');
    rmSync(directory,{recursive:true,force:true});
  }
});
