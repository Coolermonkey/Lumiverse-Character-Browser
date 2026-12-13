import {expect,test} from 'bun:test';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname,basename,resolve} from 'node:path';
import {browserRepository,requireVerifiedBrowserAsset as verify,VERIFIED_BROWSER_BUILD as build} from '../src/browser-integrity';
import nativeBrowser from '../src/services/card-pulls/vendor/browser.js';
import sharedBrowser from '../../extension/shared/vendor/browser.js';
const requireVerifiedBrowserAsset=(...args:[string,Parameters<typeof verify>[1],string,string])=>verify(...args,'daijro/camoufox');
const sha='2644bd14f1cc345c768f6a70b576bcc87eb3d0bf0df54856d6fe0bbc3027515f';
const asset=()=>({url:`https://github.com/daijro/camoufox/releases/download/v${build}/camoufox-${build}-win.x86_64.zip`,sha256:sha,version:{fullString:build}});
test('setup and both browser launch paths pin the same version',()=>{
 expect(nativeBrowser.CAMOUFOX_BUILD).toBe(build);
 expect(sharedBrowser.CAMOUFOX_BUILD).toBe(build);
});
const metadata={id:834082440,owner:{id:72637910},full_name:'daijro/camoucat'};
const lookup=(data:unknown,status=200)=>browserRepository((async(url:string,opts:RequestInit)=>{
 expect(url).toBe('https://api.github.com/repositories/834082440');
 expect(opts.redirect).toBe('error');
 return Response.json(data,{status});
}) as typeof fetch);
test('a repository rename preserves the exact reviewed asset and digest',async()=>{
 for(const full_name of ['daijro/camoufox','daijro/camoucat','daijro/another-name']){
  const repo=await lookup({...metadata,full_name});
  const next={...asset(),url:asset().url.replace('daijro/camoufox',full_name)};
  expect(verify(build,next,'win','x86_64',repo)).toBe(sha);
  for(const url of [next.url.replace(full_name,'daijro/unrelated'),next.url.replace('github.com','example.org'),next.url.replace('win.x86_64','lin.arm64'),next.url.replace('/v'+build,'/latest')]){
   expect(()=>verify(build,{...next,url},'win','x86_64',repo)).toThrow();
  }
  expect(()=>verify(build,{...next,sha256:'0'.repeat(64)},'win','x86_64',repo)).toThrow();
 }
});
test('wrong repository, changed ownership, unsafe paths and API failures stop installation',async()=>{
 for(const change of [{id:1},{owner:{id:2}},{owner:null},{full_name:'daijro/..'},{full_name:'daijro/x?y'},{full_name:'a/b/c'},{full_name:'daijro/%2e%2e'}]){
  await expect(lookup({...metadata,...change})).rejects.toThrow('could not be verified');
 }
 await expect(lookup(metadata,403)).rejects.toThrow('403');
});
test('approved browser requires the exact build, platform, repository and digest',()=>{
 expect(requireVerifiedBrowserAsset(build,asset(),'win','x86_64')).toBe(sha);
 for(const override of [{sha256:undefined},{sha256:''},{sha256:'a'.repeat(64)},{sha256:'sha256:'+sha},{url:asset().url.replace('daijro','unapproved')},{url:asset().url+'?download=1'},{version:{fullString:'other'}}])expect(()=>requireVerifiedBrowserAsset(build,{...asset(),...override},'win','x86_64')).toThrow();
 expect(()=>requireVerifiedBrowserAsset(build,asset(),'lin','x86_64')).toThrow();
 expect(()=>requireVerifiedBrowserAsset('new-build',asset(),'win','x86_64')).toThrow();
});
test('all six reviewed platform digests are accepted and unsupported architectures fail closed',()=>{
 const values={
  'lin.arm64':'60e25f6eb95e13d9ec655bc02913d51057e669cb31542e6ace9d2190ab5380af',
  'lin.x86_64':'3f2eb1d0451fa58e45e43e55f5e6181565069791ae60c0574f0ceb1f01341c33',
  'mac.arm64':'9038f86d666c9780b6fff199d488737b8596c01f24e3e517845a0ecfb0cf8add',
  'mac.x86_64':'1afd6caa1e82caa41a4f56d8519f673e36b0835700b1c9c904e78a84c5711f3a',
  'win.i686':'5c6b4e57764ff6caa568c6ce77a01c03c7ad5da560c3e22097def2c28235f09d',
  'win.x86_64':sha,
 };
 for(const [platform,digest]of Object.entries(values)){const [os,arch]=platform.split('.');expect(requireVerifiedBrowserAsset(build,{...asset(),url:asset().url.replace('win.x86_64',platform),sha256:digest},os,arch)).toBe(digest);}
 expect(()=>requireVerifiedBrowserAsset(build,asset(),'win','arm64')).toThrow();
});
test('the installed Camoufox library rejects corrupt bytes before extraction and accepts a matching fixture ZIP',()=>{
 const root=mkdtempSync(join(tmpdir(),'card-pulls-browser-integrity-'));
 try{
  const result=spawnSync(process.execPath,[resolve(import.meta.dir,'fixtures/browser-integrity.ts')],{encoding:'utf8',timeout:15000,env:{...process.env,INTEGRITY_FIXTURE_ROOT:root,LOCALAPPDATA:root,XDG_CACHE_HOME:root,HOME:root,USERPROFILE:root,TMPDIR:root,TEMP:root,TMP:root}});
  expect(result.error).toBeUndefined();expect(result.status,result.stderr).toBe(0);expect(result.stdout).toContain('integrity fixture passed');
 }finally{if(dirname(root)!==resolve(tmpdir())||!basename(root).startsWith('card-pulls-browser-integrity-'))throw Error('Unexpected fixture directory');rmSync(root,{recursive:true,force:true});}
});
