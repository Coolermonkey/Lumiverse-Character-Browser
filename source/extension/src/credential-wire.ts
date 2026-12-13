// Internal backend/native protocol only. Never expose these records as UI data.
export const credentialSources=['chub','saucepan'] as const;
export type CredentialSource=typeof credentialSources[number];
export type CredentialRecord={revision:number;value:string|null};
export type CredentialRecords=Record<CredentialSource,CredentialRecord>;
export type CredentialValues=Record<CredentialSource,string|null>;
export type CredentialWrite={sessionId:string;id:number;source:CredentialSource;revision:number;value:string|null};
export const credentialKey=(source:CredentialSource)=>'card-pulls-'+source+'-session-v1';
export const legacyCredentialKey=(source:CredentialSource)=>'card_pulls_'+source+'_session';
export function credentialSource(value:unknown):value is CredentialSource{return credentialSources.includes(value as CredentialSource);}
export function credentialValue(value:unknown):value is string|null{
 if(value===null)return true;
 if(typeof value!=='string'||value.length>16000)return false;
 try{const parsed=JSON.parse(value);return !!parsed&&typeof parsed==='object'&&!Array.isArray(parsed)&&typeof parsed.token==='string'&&parsed.token.length>0&&parsed.token.length<=8192;}catch{return false;}
}
export function credentialRecord(value:any):value is CredentialRecord{return !!value&&typeof value==='object'&&Object.keys(value).every(k=>k==='revision'||k==='value')&&Number.isSafeInteger(value.revision)&&value.revision>=0&&credentialValue(value.value);}
export function credentialRecords(value:any):value is CredentialRecords{return !!value&&typeof value==='object'&&Object.keys(value).length===credentialSources.length&&credentialSources.every(source=>credentialRecord(value[source]));}
// Lumiverse enclave values are ASCII text, capped at 64 KiB.
export function encodeCredential(record:CredentialRecord){
 if(!credentialRecord(record))throw Error('Invalid stored site credentials.');
 const text=JSON.stringify({version:1,...record}).replace(/[^\x20-\x7e]/g,char=>'\\u'+char.charCodeAt(0).toString(16).padStart(4,'0'));
 if(text.length>65536)throw Error('Site credentials are too large to save.');
 return text;
}
export function decodeCredential(text:string):CredentialRecord{
 try{const {version,...record}=JSON.parse(text);if(version===1&&credentialRecord(record))return record;}catch{}
 throw Error('Stored Character Browser credentials are unreadable. Restore the matching Lumiverse identity or replace the saved credential.');
}
