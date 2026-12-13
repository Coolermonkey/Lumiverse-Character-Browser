import {expect,test} from 'bun:test';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename,dirname,join,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';

test('native Chub favorites isolate users, allow preview reads, and exclude competing account writes',async()=>{
  const prefix='card-pulls-chub-favorite-routing-',dir=mkdtempSync(join(tmpdir(),prefix));
  const {env}=await import('../src/env');
  const originalRoot=env.dataDir;env.dataDir=dir;
  let release=()=>{},releaseRead=()=>{},releaseLogin=()=>{},pending:Promise<any>|undefined,pendingRead:Promise<any>|undefined;
  let restore=()=>{},settleJobs=async()=>{};
  try{
    const {SourceAccess}=await import('../src/services/card-pulls/source-access');
    const {nativeSource}=await import('../src/services/card-pulls/service');
    const originalChub=SourceAccess.prototype.chubFavorite,originalSaucepan=SourceAccess.prototype.saucepanFavorite,originalJson=SourceAccess.prototype.chubJson,originalLogin=SourceAccess.prototype.login;
    restore=()=>{SourceAccess.prototype.chubFavorite=originalChub;SourceAccess.prototype.saucepanFavorite=originalSaucepan;SourceAccess.prototype.chubJson=originalJson;SourceAccess.prototype.login=originalLogin;};
    const calls:{access:SourceAccess;id:unknown;liked:unknown}[]=[],saucepanCalls:{id:unknown;liked:unknown}[]=[];
    const gate=new Promise<void>(resolve=>{release=resolve;});
    let entered=()=>{};const started=new Promise<void>(resolve=>{entered=resolve;});
    SourceAccess.prototype.chubFavorite=async function(id,liked){
      calls.push({access:this,id,liked});
      if(calls.length===1){entered();await gate;}
      if(id==='creator/failure')throw Error('Fixture favorite failure');
      return {available:true,liked:typeof liked==='boolean'?liked:false,count:7};
    };
    SourceAccess.prototype.saucepanFavorite=async function(id,liked){
      saucepanCalls.push({id,liked});return {available:true,liked:typeof liked==='boolean'?liked:false,count:3};
    };
    const owner='favorite-owner-'+randomUUID(),other='favorite-other-'+randomUUID();
    const slug='creator/card.one-2';
    pending=nativeSource(owner,'/card-favorite',{source:'chub',id:'characters/'+slug,liked:true});
    await started;
    expect(calls).toHaveLength(1);expect(calls[0].id).toBe(slug);expect(calls[0].liked).toBe(true);

    await expect(nativeSource(owner,'/card-favorite',{source:'chub',id:slug,liked:false})).rejects.toThrow('site action');
    await expect(nativeSource(owner,'/jobs',{operation:'chub-login'})).rejects.toThrow('Another Character Browser action');
    await expect(nativeSource(owner,'/chub-link',{token:'fixture-not-used'})).rejects.toThrow('site action');
    await expect(nativeSource(owner,'/sign-out',{source:'chub'})).rejects.toThrow('site action');
    expect(calls).toHaveLength(1);

    expect(await nativeSource(other,'/card-favorite',{source:'chub',id:slug,liked:false})).toMatchObject({available:true,liked:false});
    expect(calls).toHaveLength(2);expect(calls[1].access).not.toBe(calls[0].access);
    expect(calls[1].id).toBe(slug);expect(calls[1].liked).toBe(false);
    const saucepanId='11111111-1111-1111-1111-111111111111';
    expect(await nativeSource(owner,'/card-favorite',{source:'saucepan',id:saucepanId,liked:true})).toMatchObject({liked:true});
    expect(saucepanCalls).toEqual([{id:saucepanId,liked:true}]);

    release();expect(await pending).toMatchObject({available:true,liked:true});
    expect(await nativeSource(owner,'/card-favorite',{source:'chub',id:slug})).toMatchObject({available:true,liked:false});
    expect(calls[2].access).toBe(calls[0].access);expect(calls[2].liked).toBeUndefined();
    await expect(nativeSource(owner,'/card-favorite',{source:'chub',id:'creator/failure',liked:true})).rejects.toThrow('Fixture favorite failure');
    expect(await nativeSource(owner,'/card-favorite',{source:'chub',id:slug,liked:false})).toMatchObject({available:true,liked:false});
    expect(calls).toHaveLength(5);

    const jobIds:string[]=[];
    const waitForJob=async(id:string)=>{
      for(let attempts=0;attempts<100;attempts++){
        const job=await nativeSource(owner,'/jobs/'+id);
        if(job.status!=='running')return job;
        await new Promise(resolve=>setTimeout(resolve,1));
      }
      throw Error('Fixture job did not finish');
    };
    settleJobs=async()=>{for(const id of jobIds)await waitForJob(id);};
    let readEntered=()=>{};const readStarted=new Promise<void>(resolve=>{readEntered=resolve;});
    const readGate=new Promise<void>(resolve=>{releaseRead=resolve;});
    SourceAccess.prototype.chubFavorite=async function(id,liked){
      expect(this).toBe(calls[0].access);expect(id).toBe(slug);
      if(liked===undefined){readEntered();await readGate;}
      return {available:true,liked:typeof liked==='boolean'?liked:false,count:7};
    };
    const detailUrls:string[]=[];
    SourceAccess.prototype.chubJson=async function(url){
      expect(this).toBe(calls[0].access);detailUrls.push(url);
      return {node:{id:12,fullPath:slug,name:'Fixture preview',definition:{personality:'Fixture description'}}};
    };
    pendingRead=nativeSource(owner,'/card-favorite',{source:'chub',id:slug});
    await readStarted;
    const info=await nativeSource(owner,'/jobs',{operation:'chub-info',path:slug,transient:true});jobIds.push(info.id);
    const completedInfo=await waitForJob(info.id);
    expect(completedInfo.status).toBe('done');expect(completedInfo.info.name).toBe('Fixture preview');
    expect(detailUrls).toEqual(['https://api.chub.ai/api/characters/'+slug+'?full=true']);
    // A second heart request is still excluded while the first read is held.
    await expect(nativeSource(owner,'/card-favorite',{source:'chub',id:slug,liked:true})).rejects.toThrow('site action');
    releaseRead();expect(await pendingRead).toMatchObject({available:true,liked:false});

    let loginEntered=()=>{};const loginStarted=new Promise<void>(resolve=>{loginEntered=resolve;});
    const loginGate=new Promise<void>(resolve=>{releaseLogin=resolve;});
    SourceAccess.prototype.login=async function(source){
      expect(source).toBe('chub');loginEntered();await loginGate;return {} as any;
    };
    const login=await nativeSource(owner,'/jobs',{operation:'chub-login'});jobIds.push(login.id);
    await loginStarted;
    await expect(nativeSource(owner,'/card-favorite',{source:'chub',id:slug,liked:true})).rejects.toThrow('site action');
    releaseLogin();expect((await waitForJob(login.id)).status).toBe('done');
    expect(await nativeSource(owner,'/card-favorite',{source:'chub',id:slug,liked:true})).toMatchObject({available:true,liked:true});
  }finally{
    release();releaseRead();releaseLogin();await pending?.catch(()=>{});await pendingRead?.catch(()=>{});await settleJobs().catch(()=>{});restore();env.dataDir=originalRoot;
    if(dirname(resolve(dir))!==resolve(tmpdir())||!basename(dir).startsWith(prefix))throw Error('Unexpected test cleanup directory');
    rmSync(dir,{recursive:true,force:true});
  }
});
