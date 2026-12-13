import {credentialSources,credentialValue,credentialRecords,type CredentialSource,type CredentialValues,type CredentialRecords,type CredentialWrite} from '../../extension/src/credential-wire';

type Pending={request:CredentialWrite;resolve:()=>void;reject:(error:Error)=>void;timer:ReturnType<typeof setTimeout>};
const failedMessage='Lumiverse could not save the site credentials. Reconnect Character Browser and try again.';
export function createNativeCredentials(sessionId:string,legacy:CredentialValues,removeLegacy:()=>void,timeoutMs=30000){
 let records:CredentialRecords|undefined,stopped=false,sequence=0;
 const pending=new Map<CredentialSource,Pending>(),failed=new Set<CredentialSource>();
 function check(source?:CredentialSource){if(stopped||!records)throw Error('Native credential storage is not ready.');if(source&&failed.has(source))throw Error(failedMessage);}
 return {
  migration(){return {version:1,sessionId,values:{...legacy}};},
  activate(message:any){
   if(stopped||records||message?.sessionId!==sessionId||!credentialRecords(message.records))throw Error('Invalid credential initialization.');
   // Host has already persisted and read back the complete snapshot. If cleanup
   // is interrupted, host records win on the next startup, including sign-out.
   removeLegacy();records=structuredClone(message.records);
   for(const source of credentialSources)legacy[source]=null;
  },
  async get(source:CredentialSource){check(source);return records![source].value;},
  async put(source:CredentialSource,value:string|null){
   check(source);if(!credentialValue(value))throw Error('Invalid site credentials.');
   if(pending.has(source))throw Error('Site credentials are already being updated.');
   const request:CredentialWrite={sessionId,id:++sequence,source,revision:records![source].revision,value};
   await new Promise<void>((resolve,reject)=>{
    const timer=setTimeout(()=>{pending.delete(source);failed.add(source);reject(Error(failedMessage));},timeoutMs);
    pending.set(source,{request,resolve,reject,timer});
   });
  },
  writes(){return [...pending.values()].map(row=>({...row.request}));},
  acknowledge(message:any){
   check();const row=pending.get(message?.source);
   if(!row||message.sessionId!==sessionId||message.id!==row.request.id||(!message.error&&message.revision!==row.request.revision+1))throw Error('Invalid credential acknowledgement.');
   clearTimeout(row.timer);pending.delete(row.request.source);
   if(message.error){failed.add(row.request.source);row.reject(Error(failedMessage));}
   else{records![row.request.source]={revision:message.revision,value:row.request.value};row.resolve();}
  },
  get ready(){return !!records&&!stopped;},
  get pending(){return pending.size;},
  stop(){stopped=true;records=undefined;for(const source of credentialSources)legacy[source]=null;for(const row of pending.values()){clearTimeout(row.timer);row.reject(Error('Credential session is closed.'));}pending.clear();failed.clear();},
 };
}
