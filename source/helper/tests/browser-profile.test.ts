import {test,expect} from 'bun:test';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,existsSync,rmSync} from 'node:fs';
import {join,basename} from 'node:path';
import {tmpdir} from 'node:os';
import profiles from '../src/services/card-pulls/vendor/browser-profile.js';
import {clearSiteStorage} from '../src/services/card-pulls/sign-out';
test('compact profiles preserve sessions, isolate owners, relocate and reject conflicts',()=>{
 const root=mkdtempSync(join(tmpdir(),'pulls-profile-')),original=join(root,'fresh-users','a'.repeat(64),'data','users','a'.repeat(64),'card-pulls','browser-camoufox');
 try{mkdirSync(original,{recursive:true});writeFileSync(join(original,'cookies.sqlite'),'session');
 const target=profiles.resolveBrowserProfile(original,root);
 expect(target.length).toBeLessThan(190);expect(existsSync(original)).toBe(false);expect(readFileSync(join(target,'cookies.sqlite'),'utf8')).toBe('session');
 expect(profiles.resolveBrowserProfile(original,root)).toBe(target);
 mkdirSync(original,{recursive:true});expect(profiles.resolveBrowserProfile(original,root)).toBe(target);
 expect(profiles.resolveBrowserProfile(original.replace(/a{64}/g,'b'.repeat(64)),root)).not.toBe(target);
 expect(basename(profiles.resolveBrowserProfile(original.replace(root,root+'-moved'),root+'-moved'))).toBe(basename(target));
 mkdirSync(original,{recursive:true});writeFileSync(join(original,'cookies.sqlite'),'other');expect(()=>profiles.resolveBrowserProfile(original,root)).toThrow('Two browser profiles');
 expect(readFileSync(join(target,'cookies.sqlite'),'utf8')).toBe('session');expect(()=>profiles.resolveBrowserProfile(join(root,'..','outside'),root)).toThrow('outside');
 }finally{rmSync(root,{recursive:true,force:true});}
});
test('sign out clears the compact site profile but preserves identity and other sites',()=>{
 const root=mkdtempSync(join(tmpdir(),'pulls-signout-')),old=process.env.CARD_PULLS_RUNTIME_ROOT;process.env.CARD_PULLS_RUNTIME_ROOT=root;
 try{const data=join(root,'data'),profile=(site:string)=>profiles.resolveBrowserProfile(join(data,'users','alice','card-pulls',...(site==='janitor'?['browser-camoufox']:['source-access',site+'-camoufox'])));
 for(const site of ['janitor','saucepan']){mkdirSync(profile(site),{recursive:true});writeFileSync(join(profile(site),'cookies.sqlite'),'session');writeFileSync(join(profile(site),'card-pulls-identity.json'),'identity');}
 clearSiteStorage(data,'alice','janitor');expect(existsSync(join(profile('janitor'),'cookies.sqlite'))).toBe(false);expect(existsSync(join(profile('janitor'),'card-pulls-identity.json'))).toBe(true);expect(existsSync(join(profile('saucepan'),'cookies.sqlite'))).toBe(true);
 }finally{if(old===undefined)delete process.env.CARD_PULLS_RUNTIME_ROOT;else process.env.CARD_PULLS_RUNTIME_ROOT=old;rmSync(root,{recursive:true,force:true});}
});
