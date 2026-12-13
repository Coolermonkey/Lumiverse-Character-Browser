import {credentialSources,credentialSource,credentialValue,credentialKey,encodeCredential,decodeCredential,type CredentialRecords,type CredentialWrite} from './credential-wire';
type Enclave={get:(key:string,user:string)=>Promise<string|null>;put:(key:string,value:string,user:string)=>Promise<void>};
const unavailable=()=>Error('Lumiverse could not save the site credentials. Reconnect Character Browser and try again.');

export function createCredentialHost(enclave:Enclave,user:string,sessionId:string,active:()=>boolean){
 let records:CredentialRecords|undefined,stopped=false,lastId=0;
 const failed=new Set<string>();
 function check(){if(stopped||!active())throw Error('Credential session is closed.');}
 async function read(key:string){try{return await enclave.get(key,user);}catch{throw Error('Lumiverse could not read the saved site credentials. Reconnect Character Browser and try again.');}}
 async function persist(source:'chub'|'saucepan',record:{revision:number;value:string|null}){
  check();const key=credentialKey(source),text=encodeCredential(record);
  try{await enclave.put(key,text,user);}catch{throw unavailable();}check();
  if(await read(key)!==text)throw unavailable();check();
 }
 return {
  async initialize(migration:any):Promise<CredentialRecords>{
   check();
   if(records||migration?.version!==1||migration?.sessionId!==sessionId||!migration.values||Object.keys(migration.values).length!==2||!credentialSources.every(s=>credentialValue(migration.values[s])))throw Error('Incompatible native credential storage. Rebuild Character Browser together.');
   const values={} as CredentialRecords;
   for(const source of credentialSources){
    check();const current=await read(credentialKey(source));check();
    // A durable null is a tombstone: an old vault must never undo sign-out.
    const record=current===null?{revision:0,value:migration.values[source]}:decodeCredential(current);
    if(current===null)await persist(source,record);
    values[source]=record;
   }
   records=values;return structuredClone(values);
  },
  async write(request:CredentialWrite){
   check();
   if(!records||!request||Object.keys(request).some(k=>!['sessionId','id','source','revision','value'].includes(k))||request.sessionId!==sessionId||!Number.isSafeInteger(request.id)||request.id<=lastId||!credentialSource(request.source)||!credentialValue(request.value)||request.revision!==records[request.source].revision||failed.has(request.source))throw Error('Invalid native credential write.');
   lastId=request.id;
   const next={revision:request.revision+1,value:request.value};
   try{await persist(request.source,next);records[request.source]=next;return {sessionId,id:request.id,source:request.source,revision:next.revision};}
   catch{failed.add(request.source);return {sessionId,id:request.id,source:request.source,error:unavailable().message};}
  },
  stop(){stopped=true;records=undefined;failed.clear();},
 };
}
