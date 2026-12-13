'use strict';
const {existsSync,lstatSync,mkdirSync,renameSync,readdirSync,rmdirSync} = require('node:fs');
const {resolve,relative,join,dirname,parse,isAbsolute} = require('node:path');
const {createHash} = require('node:crypto');

function assertDirectories(directory) {
  const absolute=resolve(directory),root=parse(absolute).root;
  let current=root;
  for(const part of relative(root,absolute).split(/[\\/]/).filter(Boolean)){
    current=join(current,part);
    const entry=lstatSync(current,{throwIfNoEntry:false});
    if(entry&&(!entry.isDirectory()||entry.isSymbolicLink()))throw Error('Cannot use a redirected Character Browser browser profile.');
  }
}
function resolveBrowserProfile(directory, runtimeRoot=process.env.CARD_PULLS_RUNTIME_ROOT) {
  if(!runtimeRoot)return directory;
  const root=resolve(runtimeRoot),original=resolve(directory),key=relative(root,original);
  if(!key||key==='..'||key.startsWith('..'+require('node:path').sep)||isAbsolute(key))throw Error('Browser profile is outside Character Browser storage.');
  // Hash the relative path so profiles survive moving the installation, while
  // keeping every account and source isolated. Firefox cannot start reliably
  // with the deeply nested fresh-account path on Windows.
  const destination=join(root,'profiles',createHash('sha256').update(key.replace(/\\/g,'/')).digest('hex').slice(0,24));
  assertDirectories(original);assertDirectories(destination);
  if(existsSync(original)){
    if(existsSync(destination)){
      if(readdirSync(original).length)throw Error('Two browser profiles exist for this account. Preserve both and resolve the storage conflict before retrying.');
      rmdirSync(original);return destination;
    }
    mkdirSync(dirname(destination),{recursive:true});
    renameSync(original,destination);
  }
  return destination;
}
module.exports={resolveBrowserProfile,assertDirectories};
