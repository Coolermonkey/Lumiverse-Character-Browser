import {relative,resolve} from 'node:path';
import type {Writable} from 'node:stream';
import {CamoufoxFetcher,RepoConfig,taggedVersions,webdl,selectedLaunchPath} from 'camoufox/dist/pkgman.js';
import {findInstalledVersion} from 'camoufox/dist/multiversion.js';
import {browserRepository,requireVerifiedBrowserAsset,VERIFIED_BROWSER_BUILD} from './browser-integrity';
const report=(value:unknown)=>process.stdout.write('CARD_PULLS_SETUP '+JSON.stringify(value)+'\n');
try{
 const build=process.argv[2];if(build!==VERIFIED_BROWSER_BUILD)throw Error('This browser version is not approved. Update Character Browser.');
 report({phase:'preparing'});
 const repository=await browserRepository();
 // Keep the library's original installation namespace so existing profiles and
 // the launcher's 'official' lookup survive changes to the upstream slug.
 const repo=RepoConfig.getDefault();
 const lookup=new RepoConfig({...repo,repos:[repository]});
 const version=(await taggedVersions(lookup,'v'+build)).find(v=>v.version.fullString===build);
 if(!version)throw Error('The approved browser build is unavailable for this platform. Check for a Character Browser update.');
 // Camoufox verifies this digest before extraction, but ordinarily permits a
 // missing digest. Require the reviewed value here so that path cannot skip it.
 version.sha256=requireVerifiedBrowserAsset(build,version,repo.getOsName(),repo.getArch(),repository);
 class ProgressFetcher extends CamoufoxFetcher{
  static async downloadFile(file:Writable,url:string){
   let last=0;report({phase:'downloading',downloaded:0,total:version!.assetSize||0});
   await webdl(url,undefined,false,file,{progressCallback(downloaded,total){const now=Date.now();if(now-last<200&&downloaded!==total)return;last=now;report({phase:'downloading',downloaded,total:total||version!.assetSize||0});}});
   report({phase:'installing'});
  }
 }
 await new ProgressFetcher(repo,version).install();
 selectedLaunchPath(build);
 const installed=findInstalledVersion(build);if(!installed)throw Error('The browser could not be verified.');
 report({complete:relative(resolve(process.env.TMPDIR!,'..'),installed)});
}catch(error:any){report({error:String(error?.message||'Browser setup failed.').slice(0,400)});process.exitCode=1;}
