import {relative,resolve} from 'node:path';
import type {Writable} from 'node:stream';
import {CamoufoxFetcher,RepoConfig,taggedVersions,webdl,selectedLaunchPath} from 'camoufox/dist/pkgman.js';
import {findInstalledVersion} from 'camoufox/dist/multiversion.js';
import {requireVerifiedBrowserAsset} from './browser-integrity';
const report=(value:unknown)=>process.stdout.write('CARD_PULLS_SETUP '+JSON.stringify(value)+'\n');
try{
 const build=process.argv[2];if(!/^\d+\.\d+\.[\w.-]+$/.test(build||''))throw Error('Invalid browser version.');
 report({phase:'preparing'});
 const repo=RepoConfig.getDefault(),version=(await taggedVersions(repo,'v'+build)).find(v=>v.version.fullString===build);
 if(!version)throw Error('The required browser build is unavailable for this platform.');
 // Camoufox verifies this digest before extraction, but ordinarily permits a
 // missing digest. Require the reviewed value here so that path cannot skip it.
 version.sha256=requireVerifiedBrowserAsset(build,version,repo.getOsName(),repo.getArch());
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
