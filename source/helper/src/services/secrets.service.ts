import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { env } from '../env';
import {credentialSources,legacyCredentialKey,type CredentialSource,type CredentialValues} from '../../../extension/src/credential-wire';
const directory=join(env.dataDir,'vault');
function key(create=false){const file=join(directory,'key');if(!existsSync(file)){if(!create)throw Error('Helper vault key is missing. Restore its backup.');mkdirSync(directory,{recursive:true,mode:0o700});writeFileSync(file,randomBytes(32),{flag:'wx',mode:0o600});}const value=readFileSync(file);if(value.length!==32)throw Error('Helper vault key is unreadable. Restore its backup.');return value;}
function file(user:string){if(!/^[a-zA-Z0-9_-]{1,128}$/.test(user))throw Error('Invalid helper account');return join(directory,user+'.json');}
function read(user:string):Record<string,string>{const path=file(user);if(!existsSync(path))return {};const secret=key(),value=JSON.parse(readFileSync(path,'utf8')),decipher=createDecipheriv('aes-256-gcm',secret,Buffer.from(value.iv,'hex'));decipher.setAuthTag(Buffer.from(value.tag,'hex'));return JSON.parse(Buffer.concat([decipher.update(Buffer.from(value.data,'base64')),decipher.final()]).toString('utf8'));}
function write(user:string,values:Record<string,string>){const secret=key(true),iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',secret,iv);const data=Buffer.concat([cipher.update(JSON.stringify(values),'utf8'),cipher.final()]);const path=file(user),tmp=path+'.tmp';writeFileSync(tmp,JSON.stringify({iv:iv.toString('hex'),tag:cipher.getAuthTag().toString('hex'),data:data.toString('base64')}),{mode:0o600});renameSync(tmp,path);}
type CredentialStore={get:(source:CredentialSource)=>Promise<string|null>;put:(source:CredentialSource,value:string|null)=>Promise<void>};
let nativeStore:{user:string;store:CredentialStore}|undefined;
const managedSource=(name:string)=>credentialSources.find(source=>legacyCredentialKey(source)===name);
function managed(user:string,name:string){const source=managedSource(name);if(!source||!nativeStore)return null;if(nativeStore.user!==user)throw Error('Credential account does not match this native session.');return {source,store:nativeStore.store};}
export function bindNativeCredentials(user:string,store:CredentialStore){if(nativeStore)throw Error('Native credential storage is already bound.');nativeStore={user,store};}
export function legacyCredentials(user:string):CredentialValues{try{const values=read(user);return {chub:values[legacyCredentialKey('chub')]??null,saucepan:values[legacyCredentialKey('saucepan')]??null};}catch{throw Error('Previous Character Browser credentials could not be read. Restore the matching helper vault backup.');}}
export function removeLegacyCredentials(user:string,snapshot:CredentialValues){
 const values=read(user);let changed=false;
 for(const source of credentialSources){const name=legacyCredentialKey(source);if(Object.hasOwn(values,name)){if(values[name]!==snapshot[source])throw Error('Site credentials changed during migration. Reconnect Character Browser.');delete values[name];changed=true;}}
 if(changed){if(Object.keys(values).length)write(user,values);else unlinkSync(file(user));}
}
export async function getSecret(user:string,name:string){const native=managed(user,name);return native?native.store.get(native.source):read(user)[name]??null;}
export async function putSecret(user:string,name:string,value:string){const native=managed(user,name);if(native)return native.store.put(native.source,value);const values=read(user);values[name]=value;write(user,values);}
export async function deleteSecret(user:string,name:string){const native=managed(user,name);if(native)return native.store.put(native.source,null);const values=read(user);if(Object.hasOwn(values,name)){delete values[name];write(user,values);}}
export function listSecretKeys(user:string){return Object.keys(read(user));}
