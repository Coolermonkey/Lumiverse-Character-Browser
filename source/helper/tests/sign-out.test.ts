import {test,expect} from 'bun:test';
import {mkdtempSync,mkdirSync,writeFileSync,existsSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('sign-out removes only the selected site session and persists a guest or signed-out status',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'card-pulls-sign-out-'));
  const {env}=await import('../src/env');
  const original=env.dataDir;
  // Load the vault and native service against the isolated data root.
  env.dataDir=dir;
  try{
    const {nativeSource}=await import('../src/services/card-pulls/service');
    const {getSecret,putSecret}=await import('../src/services/secrets.service');
    const {accountSources}=await import('../src/services/card-pulls/accounts');
    const {datacatClientKey}=await import('../src/services/card-pulls/datacat-api');
    const {readJson}=await import('../src/services/card-pulls/store');
    for(const site of accountSources){
      const user='fixture-'+site;
      const profile=(s:string)=>join(dir,'users',user,'card-pulls',...(s==='janitor'?['browser-camoufox']:['source-access',s+'-camoufox']));
      for(const s of accountSources){
        mkdirSync(join(profile(s),'storage','default'),{recursive:true});
        for(const file of ['cookies.sqlite-wal','storage/default/login','card-pulls-identity.json'])
          writeFileSync(join(profile(s),file),'fixture');
        if(s!=='janitor')await putSecret(user,'card_pulls_'+s+'_session','fixture');
      }
      const clientState={clientId:'approved-fixture',installationId:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
        token:'expired-fixture-token',tokenExpiresAt:Date.now()-1000,accountState:'logged_in',
        lease:'fixture-lease',leaseExpiresAt:Date.now()+60000,
        pending:{id:'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',flow:'account',device:'fixture-device-code',expires:Date.now()+60000}};
      const galleryProfile=profile('chub-gallery');
      mkdirSync(galleryProfile,{recursive:true});
      writeFileSync(join(galleryProfile,'cookies.sqlite'),'fixture');
      writeFileSync(join(galleryProfile,'card-pulls-identity.json'),'fixture');
      // Exercise the active Client API state. An expired token avoids any
      // outbound revocation request; API tests cover a live-token disconnect.
      await putSecret(user,datacatClientKey,JSON.stringify(clientState));
      const oldState=site==='datacat'?'guest':'signed_out';
      for(let i=0;i<2;i++)expect(await nativeSource(user,'/sign-out',{source:site})).toMatchObject({source:site,state:oldState});
      for(const s of accountSources){
        expect(existsSync(join(profile(s),'cookies.sqlite-wal'))).toBe(s!==site);
        expect(existsSync(join(profile(s),'storage/default/login'))).toBe(s!==site);
        expect(existsSync(join(profile(s),'card-pulls-identity.json'))).toBe(true);
        if(s!=='janitor')expect(await getSecret(user,'card_pulls_'+s+'_session')).toBe(site===s?null:'fixture');
      }
      expect(JSON.parse((await getSecret(user,datacatClientKey))!)).toEqual(site==='datacat'
        ?{clientId:clientState.clientId,installationId:clientState.installationId}:clientState);
      expect(existsSync(join(galleryProfile,'cookies.sqlite'))).toBe(site!=='chub');
      expect(existsSync(join(galleryProfile,'card-pulls-identity.json'))).toBe(true);
      expect(readJson<any>(user,'accounts.json',{})[site].state).toBe(oldState);
    }
    await expect(nativeSource('fixture','/sign-out',{source:'../elsewhere'})).rejects.toThrow('Choose a site');
  }finally{env.dataDir=original;rmSync(dir,{recursive:true,force:true});}
});
