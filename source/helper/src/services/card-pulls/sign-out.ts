import {lstatSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {accountSources,type AccountSource} from './accounts';
import {safeId} from './store';
import profiles from './vendor/browser-profile.js';

// Camoufox keeps cookies, local storage, IndexedDB and restored tabs separately.
// Leave the profile identity and the user's Character Browser library in place.
export function clearSiteStorage(dataDir:string,user:string,source:AccountSource){
  if(!accountSources.includes(source))throw Error('Unknown Character Browser site.');
  const profile=source==='janitor'?['browser-camoufox']:['source-access',source+'-camoufox'];
  clearProfile(dataDir,user,profile);
  if(source==='chub')clearProfile(dataDir,user,['source-access','chub-gallery-camoufox']);
}
function clearProfile(dataDir:string,user:string,profile:string[]){
  const directory=profiles.resolveBrowserProfile(join(dataDir,'users',safeId(user),'card-pulls',...profile));
  profiles.assertDirectories(directory);
  const stores=['storage','sessionstore-backups','sessionstore.jsonlz4','sessionstore.js','sessionstore.bak'];
  for(const db of ['cookies.sqlite','webappsstore.sqlite','storage.sqlite']){
    for(const suffix of ['','-wal','-shm','-journal'])stores.push(db+suffix);
  }
  for(const name of stores){
    const path=join(directory,name),entry=lstatSync(path,{throwIfNoEntry:false});
    if(entry)rmSync(path,{recursive:entry.isDirectory()&&!entry.isSymbolicLink(),force:true});
  }
}
