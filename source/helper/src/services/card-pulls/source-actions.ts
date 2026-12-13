import type {AccountSource} from './accounts';

export const sourceJobKinds=['browse','info','inspect'] as const;

// Janitor shares one browser owner; direct providers are isolated per user.
export function sourceActionKey(user:string,source:AccountSource){
  return source==='janitor'?'janitor':user+':'+source;
}

// An account mutation must exclude reads from every client, not just the UI
// that initiated the change. Favorite writes already hold account-change.
export function accountChangeSlots(user:string,source:AccountSource){
  const prefix=sourceActionKey(user,source);
  return [...sourceJobKinds,'scan','account-change','account-transition'].map(kind=>prefix+':'+kind);
}

export function catalogCachePrefix(user:string,source:AccountSource){
  const origins={janitor:'https://janitorai.com',chub:'https://api.chub.ai',saucepan:'https://saucepan.ai',datacat:'https://datacat.run'};
  return user+':'+origins[source]+'/';
}
