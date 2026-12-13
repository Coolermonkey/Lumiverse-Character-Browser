export type AccountSource='janitor'|'chub'|'saucepan'|'datacat';
export type AccountState='signed_in'|'signed_out'|'expired'|'guest'|'unknown'|'error'|'verification_required';
export type AccountStatus={source:AccountSource;state:AccountState;username?:string;checkedAt:number;message?:string;confirmedSession?:true};
export const accountSources:AccountSource[]=['janitor','chub','saucepan','datacat'];
export function accountStatus(source:AccountSource,state:AccountState,username?:unknown,message?:string):AccountStatus{
  const name=typeof username==='string'?username.replace(/[\x00-\x1f\x7f]/g,'').trim().slice(0,100):'';
  return {source,state,...(state==='signed_in'&&name?{username:name}:{}),checkedAt:Date.now(),...(message?{message}:{} )};
}
export function hasConfirmedJanitorSession(status?:AccountStatus){
  return status?.source==='janitor'&&(status.state==='signed_in'||status.confirmedSession===true);
}
export function savedAccountStatus(source:AccountSource,status?:AccountStatus):AccountStatus{
  // Earlier Janitor versions stored identical expiry records for guests and former users.
  if(!status||(source==='janitor'&&status.state==='expired'&&!hasConfirmedJanitorSession(status)))return accountStatus(source,'signed_out');
  return status;
}
export function usernameFrom(value:any):string|undefined{
  for(const item of [value,value?.user,value?.profile,value?.data,value?.data?.user,value?.data?.profile])
    for(const key of ['username','user_name','handle'])if(typeof item?.[key]==='string'&&item[key].trim()&&item[key]!=='default_user')return item[key];
}
export function profileStatus(source:AccountSource,status:number,data:any,hadSession=true):AccountStatus{
  if(status===401)return accountStatus(source,hadSession?'expired':'signed_out');
  if(status===403)return accountStatus(source,'verification_required');
  if(status!==200||!data||typeof data!=='object')return accountStatus(source,'error');
  if(source==='datacat'){
    if(data.success&&data.valid&&data.user)return accountStatus(source,'signed_in',usernameFrom(data.user));
    if(data.reason==='anonymous')return accountStatus(source,'guest');
    if(data.valid===false||data.success===false)return accountStatus(source,hadSession?'expired':'signed_out');
    return accountStatus(source,'error');
  }
  if(source==='chub'&&!usernameFrom(data))return accountStatus(source,'error');
  if(data.error||data.success===false)return accountStatus(source,'error');
  if(!usernameFrom(data)&&![data,data.user,data.profile,data.data].some(item=>typeof item?.id==='string'&&item.id.length>0||typeof item?.id==='number'&&item.id>0))return accountStatus(source,'error');
  return accountStatus(source,'signed_in',usernameFrom(data));
}
