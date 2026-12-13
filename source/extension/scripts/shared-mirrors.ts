import {existsSync,mkdirSync,readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';

// Runtime adapters and historical saved-data compatibility intentionally differ.
export const mirrorExceptions:Record<string,string>={
  'download-safety-runtime.ts':'Native private-definition failures have a distinct download-safety policy.',
  'lore-cleanup.ts':'Extension imports retain historical version 8/9 cleanup plans.',
  'model.ts':'Extension-side saved lore retains historical tagger references.',
  'public-lore/policy.js':'Runtime-specific public-lore configuration.',
  'service.ts':'Native service has runtime-specific integration and persistence.',
  'store.ts':'Native and extension storage adapters differ.',
  'vendor/browser.js':'Native browser setup/profile integration differs.',
};

function sourceFiles(directory:string,prefix=''):string[]{
  return readdirSync(directory,{withFileTypes:true}).flatMap(entry=>{
    const relative=prefix+entry.name;
    if(entry.isDirectory())return relative==='lore-tagger'?[]:sourceFiles(join(directory,entry.name),relative+'/');
    return entry.isFile()&&/\.(ts|js)$/.test(entry.name)?[relative]:[];
  }).sort();
}

/** extension/shared owns common files. Sync never overwrites runtime exceptions. */
export function sharedMirrors(root:string,sync=false){
  const source=join(root,'extension/shared'),target=join(root,'helper/src/services/card-pulls');
  const drift:string[]=[];let checked=0;
  for(const name of sourceFiles(source)){
    if(Object.hasOwn(mirrorExceptions,name))continue;
    checked++;
    const original=readFileSync(join(source,name)),copy=join(target,name);
    if(existsSync(copy)&&original.equals(readFileSync(copy)))continue;
    drift.push(name);
    if(sync){mkdirSync(dirname(copy),{recursive:true});writeFileSync(copy,original);}
  }
  return {checked,drift};
}

export function checkSharedMirrors(root:string){
  const result=sharedMirrors(root);
  if(result.drift.length)throw Error('Shared source mirrors differ: '+result.drift.join(', ')+'. Edit extension/shared, then run bun run sync:shared from extension. Runtime exceptions are listed in scripts/shared-mirrors.ts.');
  return result;
}

if(import.meta.main){
  const root=resolve(import.meta.dir,'../..');
  console.log(JSON.stringify(process.argv.includes('--write')?sharedMirrors(root,true):checkSharedMirrors(root)));
}
