import {existsSync,readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';

// Resolve ownership before creating anything. Legacy data is never adopted by
// a new account, and a missing/corrupt migration cannot silently become a reset.
export function nativeStorage(root:string,userId:string,payload:{expectedAccount?:unknown;legacyInstallation?:unknown;installationMissing?:boolean}){
 if(typeof userId!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(userId))throw Error('Invalid Lumiverse account.');
 const file=join(root,'bootstrap.json'),legacyData=join(root,'data');
 const hasBootstrap=existsSync(file);
 if(hasBootstrap){
  const config=JSON.parse(readFileSync(file,'utf8'));
  if(config?.schema!==1||!config.bindings||typeof config.bindings!=='object'||Array.isArray(config.bindings))throw Error('Native runtime setup is incomplete.');
  const binding=Object.hasOwn(config.bindings,userId)?config.bindings[userId]:undefined;
  if(binding!==undefined){
   if(!binding||payload.installationMissing||binding.account!==payload.expectedAccount||binding.installation!==payload.legacyInstallation)throw Error('Native data migration is not configured for this Lumiverse account. Your existing helper data has not been changed.');
   if(typeof binding.account!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(binding.account))throw Error('Invalid migrated account.');
   if(!existsSync(join(legacyData,'migration-complete.json')))throw Error('Native data migration is incomplete.');
   return {account:binding.account,dataRoot:legacyData,mode:'migrated' as const};
  }
 }else if(existsSync(legacyData)&&readdirSync(legacyData).length){
  throw Error('Existing native data has no migration binding. Restore bootstrap.json before starting; your data has not been changed.');
 }
 // Without an installation, bootstrap or migrated data, a leftover helper
 // reference is unrelated to this install. Never use it to select a profile.
 const reinstall=!hasBootstrap&&payload.installationMissing===true&&payload.legacyInstallation===null&&
  typeof payload.expectedAccount==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(payload.expectedAccount);
 if(payload.expectedAccount!=null&&!reinstall)throw Error('Existing helper account needs migration before native Character Browser can start. Your helper data has not been changed.');
 const account='fresh-'+createHash('sha256').update(userId).digest('hex');
 return {account,dataRoot:join(root,'fresh-users',account,'data'),mode:'fresh' as const};
}
