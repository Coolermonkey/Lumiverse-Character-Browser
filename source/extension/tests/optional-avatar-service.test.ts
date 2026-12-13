import {test,expect,mock,afterAll} from 'bun:test';
import {spawnSync} from 'node:child_process';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
if(process.env.PULLS_AVATAR_TEST!=='child'){
  test('optional avatar failures preserve cards without weakening download safety',()=>{
    const result=spawnSync(process.execPath,['test',import.meta.path],{encoding:'utf8',env:{...process.env,PULLS_AVATAR_TEST:'child'},timeout:15000});
    expect(result.status,result.stderr).toBe(0);
    expect(result.stderr+result.stdout).toContain('25 pass');
  },20000);
}else{
  globalThis.fetch=async()=>{throw Error('Network disabled for avatar tests');};
  process.env.CARD_PULLS_DATA_DIR=mkdtempSync(join(tmpdir(),'pulls-avatar-'));
  const id='11111111-1111-1111-1111-111111111111';
  let imageStatus=403,definitionStatus=200,retryAfter='',imageGate:Promise<void>|undefined,imageStarted=false;
  const requests:string[]=[];
  mock.module('../../helper/src/utils/safe-fetch',()=>({safeFetch:async(url:string)=>{
    requests.push(url);
    if(url.startsWith('https://avatars.chub.ai/')||url.startsWith('https://ella.janitorai.com/')||url.includes('/cdn/')||url.endsWith('/avatar')){
      imageStarted=true;await imageGate;
      return new Response(imageStatus===200?'image':'unavailable',{status:imageStatus,headers:{'Content-Type':'image/png',...(retryAfter?{'Retry-After':retryAfter}:{})}});
    }
    if(definitionStatus!==200)return new Response('denied',{status:definitionStatus});
    if(url==='https://datacat.run/api/client/v1/characters/'+id+'/card')return Response.json({spec:'chara_card_v2',data:{name:'Demo',description:'Complete character text',character_book:{entries:[{keys:['City'],content:'The city lore.'}]}}});
    if(url==='https://datacat.run/api/client/v1/characters/'+id)return Response.json({character:{id,name:'Demo',image:{status:'ready'},clientPaths:{card:'/characters/'+id+'/card',avatar:'/characters/'+id+'/avatar'}}});
    if(url.includes('api.chub.ai'))return Response.json({node:{name:'Demo',fullPath:'author/card',avatar_url:'https://avatars.chub.ai/avatar.png',definition:{name:'Demo',personality:'Complete character text',character_book:{entries:[{keys:['City'],content:'The city lore.'}]}}}});
    if(url.includes('/api/v2/companions/'))return Response.json({companion:{id,name:'Demo',image:{id},open_definition:true,lorebook_count:0,scenario_count:0,starting_scenarios_fragments:[]}});
    if(url.includes('/api/v1/companion/definition'))return Response.json({sections:[{title:'Companion Core',content:'Complete character text'}]});
    throw Error('Unexpected fixture request '+url);
  }}));
  mock.module('../../helper/src/services/card-pulls/source-access',()=>({SourceAccess:class{
    constructor(_dir:string,private deps:any){}
    async chubJson(url:string){const r=await this.deps.fetch(url);if(!r.ok)throw Error('Required definition denied');return r.json();}
    async json(_source:string,path:string){const r=await this.deps.fetch('https://saucepan.ai'+path);if(!r.ok)throw Error('Required definition denied');return r.json();}
    async close(){}
  }}));
  const {nativeSource,interruptCardPulls}=await import('../../helper/src/services/card-pulls/service');
  const {downloadSafety,runDownload,downloadFetch,downloadOptionalMediaFetch}=await import('../../helper/src/services/card-pulls/download-safety-runtime');
  const {readJson}=await import('../../helper/src/services/card-pulls/store');
  const {putSecret}=await import('../../helper/src/services/secrets.service');
  const {datacatClientKey}=await import('../../helper/src/services/card-pulls/datacat-api');
  const {downloadJanitorAvatar}=await import('../../helper/src/services/card-pulls/janitor-avatar');
  await putSecret('fixture',datacatClientKey,JSON.stringify({clientId:'fixture',installationId:id}));
  const safety=downloadSafety();safety.configure(false);
  afterAll(()=>interruptCardPulls());
  const call=(path:string,body:any={})=>nativeSource('fixture',path,body);
  const start=(source:string)=>call('/jobs',{operation:source+'-inspect',path:source==='chub'?'author/card':id});
  async function finished(job:any){
    const end=Date.now()+3000;
    while(Date.now()<end){const row=await call('/jobs/'+job.id);if(row.finishedAt)return row;await new Promise(r=>setTimeout(r,5));}
    throw Error('Job failed to settle');
  }
  for(const source of ['chub','saucepan','datacat'])for(const status of [200,401,403,404])test(source+': avatar '+status+' keeps complete persisted card',async()=>{
    imageStatus=status;definitionStatus=200;requests.length=0;
    const row=await finished(await start(source));
    expect(row.phase).toBe('downloaded');expect(row.error).toBeUndefined();
    const saved=readJson<any>('fixture','captures/'+row.captureId+'.json',null);
    expect(saved.character.description).toBe('Complete character text');
    if(source!=='saucepan')expect(saved.books[0].worldInfo.entries[0].content).toBe('The city lore.');
    if(status===200)expect(saved.character.avatarBase64).toStartWith('data:image/png;base64,');
    else{expect(saved.character.avatarBase64).toBeFalsy();expect(saved.notices.join(' ')).toMatch(/avatar|portrait/);}
    expect(safety.view().sites[source as 'chub'].reason).toBe('');
    expect(requests.filter(url=>url.includes('/avatar.png')||url.includes('/cdn/')||url.endsWith('/avatar'))).toHaveLength(1);
  });
  for(const source of ['chub','saucepan','datacat'])for(const status of [401,403])test(source+': required definition '+status+' still fails without saving',async()=>{
    definitionStatus=status;imageStatus=403;requests.length=0;
    const row=await finished(await start(source));
    expect(row.status).toBe('failed');expect(row.captureId).toBeUndefined();
    expect(safety.view().sites[source as 'chub'].reason).toBe(source==='datacat'&&status===401?'verification':'access');
    expect(requests.some(url=>url.includes('/avatar.png')||url.includes('/cdn/')||url.endsWith('/avatar'))).toBe(false);
    safety.resume(source);definitionStatus=200;
  });
  test('canceling during an optional image denial cannot save a card',async()=>{
    const gate=Promise.withResolvers<void>();imageGate=gate.promise;imageStarted=false;imageStatus=403;
    const job=await start('chub');
    try{
      const end=Date.now()+2000;while(!imageStarted&&Date.now()<end)await new Promise(r=>setTimeout(r,5));
      expect(imageStarted).toBe(true);await call('/cancel-extraction',{kind:'job',id:job.id});
    }finally{gate.resolve();imageGate=undefined;}
    const row=await finished(job);expect(row.status).toBe('canceled');expect(row.captureId).toBeUndefined();
    expect(safety.view().sites.chub.reason).toBe('');
  });
  test('optional and required requests sharing a download retain required denial',async()=>{
    definitionStatus=403;imageStatus=403;
    await expect(runDownload('chub',()=>false,async()=>{
      await Promise.all([downloadOptionalMediaFetch('https://avatars.chub.ai/avatar.png'),downloadFetch('https://api.chub.ai/required')]);
      return 'must not succeed';
    })).rejects.toThrow('restricted');
    expect(safety.view().sites.chub.reason).toBe('access');safety.resume('chub');definitionStatus=200;
  });
  test('Janitor optional public avatar denial preserves the completed download',async()=>{
    for(const status of [401,403,404]){
      imageStatus=status;
      const result=await runDownload('janitor',()=>false,async()=>{
        const portrait=await downloadJanitorAvatar('https://ella.janitorai.com/bot-avatars/fixture.png',downloadOptionalMediaFetch).catch(()=>null);
        return {description:'Complete character text',portrait};
      });
      expect(result).toEqual({description:'Complete character text',portrait:null});
      expect(safety.view().sites.janitor.reason).toBe('');
    }
  });
  for(const [source,status]of [['chub',429],['saucepan',503],['datacat',429]] as const)test(source+': avatar '+status+' preserves Retry-After cooldown',async()=>{
    imageStatus=status;retryAfter='120';const before=Date.now();
    const row=await finished(await start(source));
    expect(row.status).toBe('failed');expect(row.captureId).toBeUndefined();
    expect(safety.view().sites[source].reason).toBe('rate-limit');
    expect(safety.view().sites[source].cooldownUntil).toBeGreaterThanOrEqual(before+120000);
    expect(()=>safety.resume(source)).toThrow('cooldown');retryAfter='';
  });
  test('an optional 403 with Retry-After still preserves the requested wait',async()=>{
    imageStatus=403;retryAfter='120';const before=Date.now();
    await expect(runDownload('janitor',()=>false,async()=>{
      await downloadOptionalMediaFetch('https://avatars.chub.ai/avatar.png');
    })).rejects.toThrow('restricted');
    expect(safety.view().sites.janitor.reason).toBe('rate-limit');
    expect(safety.view().sites.janitor.cooldownUntil).toBeGreaterThanOrEqual(before+120000);retryAfter='';
  });
}
