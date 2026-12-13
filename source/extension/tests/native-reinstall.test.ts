import {test,expect,afterEach} from 'bun:test';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,existsSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {nativeStorage} from '../../helper/src/native-storage';
import {createNativeClient} from '../src/native-client';

const roots:string[]=[];
function root(){const path=mkdtempSync(join(tmpdir(),'card-pulls-reinstall-'));roots.push(path);return path;}
afterEach(()=>{for(const path of roots.splice(0))rmSync(path,{recursive:true,force:true});});
const fresh={expectedAccount:null,legacyInstallation:null};
async function reinstallStatus(path:string,install:any,exists:boolean|undefined,user='alice'){
 const settings=Object.freeze({account:'old-account',endpoint:'http://localhost:43127'});
 const secrets=new Map<string,string>(),sessionId='reinstall';
 const client=createNativeClient({
  host:{capabilities:{'native-runners-v1':1}},permissions:{has:()=>true},uuid:{v4:()=>sessionId},
  userStorage:{getJson:async(key:string)=>key==='helper-v1/helper.json'?settings:null},
  storage:{getJson:async()=>install,stat:exists===undefined?undefined:async(key:string)=>({exists:key!=='installation.json'||exists})},
  enclave:{get:async(key:string)=>secrets.get(key)??null,put:async(key:string,value:string)=>secrets.set(key,value)},
  nativeRunners:{start:async()=>({sessionId,stop:async()=>{},call:async(message:any)=>{
   if(message.type==='initialize'){
    const profile=nativeStorage(path,user,message);
    expect(profile).toEqual(nativeStorage(path,user,fresh));
    mkdirSync(profile.dataRoot,{recursive:true});
    return {data:{credentialMigration:{version:1,sessionId,values:{chub:null,saucepan:null}}}};
   }
   return message.type==='begin'?{data:{data:{mode:'native'}}}:{data:{}};
  }})},
 });
 try{return await client.status(user);}finally{await client.dispose();}
}
test('a retained helper record after uninstall starts and reopens the same isolated native profile',async()=>{
 const path=root(),profile=nativeStorage(path,'alice',fresh);
 expect(await reinstallStatus(path,null,false)).toMatchObject({connected:true,mode:'native'});
 const marker=join(profile.dataRoot,'keep.txt');writeFileSync(marker,'keep');
 expect((await reinstallStatus(path,null,false)).connected).toBe(true);
 expect(readFileSync(marker,'utf8')).toBe('keep');
 expect(existsSync(join(path,'data'))).toBe(false);
});
test('repeated reinstalls isolate users even with identical retained helper records',async()=>{
 for(let cycle=0;cycle<2;cycle++){
  const path=root();
  mkdirSync(join(path,'logs'));
  for(const user of ['alice','bob']){
   expect((await reinstallStatus(path,null,false,user)).connected).toBe(true);
   const marker=join(nativeStorage(path,user,fresh).dataRoot,'owner.txt');
   expect(existsSync(marker)).toBe(false);
   writeFileSync(marker,user);
  }
  expect(readFileSync(join(nativeStorage(path,'alice',fresh).dataRoot,'owner.txt'),'utf8')).toBe('alice');
 }
});
test('a present, unreadable or unverifiable installation still requires migration',async()=>{
 const path=root();
 for(const install of [{id:'old-install'},{},null])expect((await reinstallStatus(path,install,true)).error).toContain('migration');
 expect((await reinstallStatus(path,null,undefined)).error).toContain('migration');
 expect(existsSync(join(path,'fresh-users'))).toBe(false);
});
test('a reinstall cannot bypass a binding, an orphaned data directory or invalid identity',()=>{
 const path=root(),payload={expectedAccount:'old-account',legacyInstallation:null,installationMissing:true};
 expect(()=>nativeStorage(path,'alice',{...payload,expectedAccount:'../invalid'})).toThrow();
 expect(()=>nativeStorage(path,'alice',{...payload,legacyInstallation:'old-install'})).toThrow('migration');
 mkdirSync(join(path,'data'));
 writeFileSync(join(path,'bootstrap.json'),JSON.stringify({schema:1,bindings:{alice:{account:'old-account',installation:'old-install'}}}));
 writeFileSync(join(path,'data/migration-complete.json'),'{}');
 for(const user of ['alice','bob'])expect(()=>nativeStorage(path,user,payload)).toThrow('migration');
 rmSync(join(path,'bootstrap.json'));
 expect(()=>nativeStorage(path,'alice',payload)).toThrow('Restore bootstrap.json');
});
