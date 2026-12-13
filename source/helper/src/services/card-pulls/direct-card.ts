import {createHash,randomUUID} from 'node:crypto';
import type {Capture,Book} from './model';
export const text=(v:unknown)=>typeof v==='string'?v:'';
export function chubPath(value:unknown){
  const raw=text(value).replace(/^characters\//,'');
  if(!/^[\w.-]{1,150}\/[\w.-]{1,250}$/.test(raw)||raw.split('/').some(p=>p==='.'||p==='..'))throw Error('Invalid Chub character path.');
  return raw;
}
export function uuid(value:unknown){const id=text(value);if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id))throw Error('Invalid source card identifier.');return id.toLowerCase();}
export function publicImage(value:unknown,hosts:string[]){try{const u=new URL(text(value));return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&hosts.includes(u.hostname)?u.href:null;}catch{return null;}}
export function directCard(source:string,id:string,url:string,data:any,books:Book[]=[],notices:string[]=[]):Capture{
  if(!data||typeof data!=='object'||!text(data.name).trim()||!text(data.description).trim())throw Error('The source did not return a complete character definition. Nothing was saved.');
  for(const key of ['alternate_greetings','tags'])if(data[key]!=null&&(!Array.isArray(data[key])||data[key].some((v:any)=>typeof v!=='string')))throw Error('The source returned malformed '+key+'. Nothing was saved.');
  const character={name:data.name,description:text(data.description),personality:text(data.personality),scenario:text(data.scenario),firstMessage:text(data.first_mes),alternateGreetings:data.alternate_greetings||[],exampleMessages:text(data.mes_example),creatorNotes:text(data.creator_notes),creator:text(data.creator),systemPrompt:text(data.system_prompt),postHistoryInstructions:text(data.post_history_instructions),tags:data.tags||[],extensions:data.extensions&&typeof data.extensions==='object'&&!Array.isArray(data.extensions)?data.extensions:{}};
  return {id:randomUUID(),source,sourceId:id,sourceUrl:url,createdAt:Date.now(),character,books,notices,ready:true,canCapture:false,fingerprint:''};
}
export async function finishCard(card:Capture,avatar:string|null,readAvatar:(url:string)=>Promise<string|null>){
  if(avatar)try{card.character.avatarBase64=await readAvatar(avatar);if(!card.character.avatarBase64)throw Error();}catch{card.notices.push('The avatar could not be downloaded. The card text and available lore are still included.');}
  card.fingerprint=createHash('sha256').update(JSON.stringify(card)).digest('hex');return card;
}
export function embeddedBook(value:any,name:string):Book[]{
  if(value==null)return [];
  if(!value.entries||typeof value.entries!=='object')throw Error('The downloaded lorebook is malformed. Nothing was saved.');
  if(!Object.keys(value.entries).length)return [];
  return [{id:'embedded',name:text(value.name)||name+' lore',kind:'public',worldInfo:value}];
}
export type SourceReader={json:(path:string,method?:'GET'|'POST',body?:any)=>Promise<any>;avatar:(url:string)=>Promise<string|null>};
