import {expect,test} from 'bun:test';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname,basename,resolve} from 'node:path';
import {requireVerifiedBrowserAsset,VERIFIED_BROWSER_BUILD as build} from '../src/browser-integrity';
const sha='2644bd14f1cc345c768f6a70b576bcc87eb3d0bf0df54856d6fe0bbc3027515f';
const asset=()=>({url:`https://github.com/daijro/camoufox/releases/download/v${build}/camoufox-${build}-win.x86_64.zip`,sha256:sha,version:{fullString:build}});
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
