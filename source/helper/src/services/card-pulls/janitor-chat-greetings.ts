import {allowCatalogRequest} from './catalog';
import {pageGreetingInfo} from './page-info';
import {readChatCarousel} from './janitor-chat-carousel';
import data from './vendor/character-data.js';
import {assertReadActive} from './read-work';

const chatEndpoint='https://janitorai.com/hampter/chats';
type ChatReceipt={requestId:string;cardId:string;chatId?:string};
export type GreetingReceipts={read:()=>ChatReceipt[];write:(rows:ChatReceipt[])=>void};

// A retry can re-read its own new chat, including after a helper restart.
// Reserve before the POST: a lost response must not silently create another chat.
async function getChatId(requestId:string,cardId:string,receipts:GreetingReceipts,create:()=>Promise<string>){
  const rows=receipts.read();
  const existing=rows.find(row=>row.requestId===requestId);
  if(existing){
    if(existing.cardId!==cardId)throw Error('This greeting request belongs to another card.');
    if(!existing.chatId)throw Error('JanitorAI may already have created this chat. Check your JanitorAI chat list before starting another from a new preview.');
    return existing.chatId;
  }
  const receipt:ChatReceipt={requestId,cardId};
  const recent=[...rows.slice(-63),receipt];
  receipts.write(recent);
  let id:string;
  try{id=await create();}catch(error){
    const status=/HTTP (\d{3})/.exec(String((error as Error).message))?.[1];
    if(status && ['400','401','403','404','429'].includes(status)){
      receipts.write(recent.slice(0,-1));
      throw Error('JanitorAI declined to start the chat (HTTP '+status+'). Check your site access and try again.');
    }
    throw Error('Chat creation could not be confirmed. Check your JanitorAI chat list before starting another from a new preview.');
  }
  if(!/^[a-zA-Z0-9_-]{1,128}$/.test(id))throw Error('JanitorAI returned an unrecognized chat ID. Check your JanitorAI chat list.');
  receipt.chatId=id;receipts.write(recent);
  return id;
}

export function chatOpeningSlots(snapshot:any,cardId:string,chatId:string,metadata:any):string[]{
  const chat=snapshot?.chat;
  if(!chat || String(chat.id)!==chatId || (chat.character_id!=null && String(chat.character_id).toLowerCase()!==cardId))
    throw Error('JanitorAI returned a different chat or character.');
  const rows=snapshot.chatMessages;
  if(!Array.isArray(rows) || rows.some(row=>row?.is_bot!==true || typeof row.message!=='string' ||
      (row.chat_id!=null && String(row.chat_id)!==chatId)))throw Error('This chat does not contain only opening greetings.');
  if(!rows.length)return [];
  const active=rows.filter(row=>row.is_main!==false);
  if(active.length!==1)throw Error('JanitorAI did not identify the selected opening greeting.');
  const primary:string=active[0].message;
  const fromChat=[primary,...rows.filter(row=>row!==active[0]).map(row=>row.message as string)];
  // Some new chats contain only the first bot message. The other authored
  // positions can be listed on the character embedded in the chat or the card.
  const card=[snapshot.character,chat.character].find(value=>value && String(value.id).toLowerCase()===cardId);
  const published:string[]=data.collectGreetings(metadata,primary);
  const embedded:string[]=data.collectGreetings(card,primary);
  const listed=embedded.length>=published.length?embedded:published;
  if(fromChat.length>=listed.length)return fromChat;
  const slots=listed.slice();
  slots[0]=primary;
  for(let i=1;i<slots.length;i++){
    // Prefer the full ordered list over aligning a partial set of swipes.
    if(embedded.length===slots.length && typeof embedded[i]==='string' && !slots[i])slots[i]=embedded[i];
    if(published.length===slots.length && typeof published[i]==='string' && !slots[i])slots[i]=published[i];
  }
  return slots;
}

export async function readChatGreetings(context:any,source:{id:string;url:string},requestId:string,receipts:GreetingReceipts,modules:any){
  let ownedChat='',permitCreation=false;
  await context.route('**/*',(route:any)=>{
    const req=route.request(),url=new URL(req.url()),method=req.method();
    if(method==='POST' && url.href===chatEndpoint && permitCreation){
      let body;try{body=req.postDataJSON();}catch{}
      if(body?.character_id===source.id && Object.keys(body).length===1){
        permitCreation=false;
        return route.continue();
      }
    }
    if(['janitorai.com','www.janitorai.com'].includes(url.hostname) && /^\/(?:hampter\/)?chats(?:\/|$)/.test(url.pathname) &&
       (!ownedChat || !['/hampter/chats/'+ownedChat,'/chats/'+ownedChat].includes(url.pathname)))return route.abort();
    return allowCatalogRequest(url.href,method,req.resourceType())?route.continue():route.abort();
  });
  const page=await context.newPage();
  assertReadActive();
  await page.goto(source.url,{waitUntil:'domcontentloaded',timeout:20000});
  await modules.capture.requireLogin({pages:()=>[page]});
  assertReadActive();
  ownedChat=await getChatId(requestId,source.id,receipts,async()=>{
    assertReadActive();
    permitCreation=true;
    try{return await modules.trigger.createChat(page,source.id);}
    finally{permitCreation=false;}
  });
  assertReadActive();
  const response=await modules.trigger.authedFetch(page,chatEndpoint+'/'+ownedChat);
  if(response.status!==200)throw Error('Could not read the new chat (HTTP '+response.status+'). Retry to read the same chat.');
  let snapshot;try{snapshot=JSON.parse(response.body);}catch{throw Error('JanitorAI returned unreadable greetings. Retry to read the same chat.');}
  let slots=chatOpeningSlots(snapshot,source.id,ownedChat,undefined);
  if(snapshot.chatMessages.length===1 && (slots.length<2 || slots.slice(1).some(text=>!text.trim()))){
    // The card can supply alternates even when it omits the opening.
    const meta=await modules.trigger.fetchCharacter(page,source.id).catch(()=>null);
    if(meta?.name && (meta.id==null || String(meta.id).toLowerCase()===source.id))
      slots=chatOpeningSlots(snapshot,source.id,ownedChat,meta);
  }
  let total=slots.length;
  if(snapshot.chatMessages.length<=1 || !slots[0]?.trim() || snapshot.chatMessages.length<slots.length){
    const visible=await readChatCarousel(page,ownedChat,slots[0]||'');
    if(visible.total){
      total=visible.total;
      // When counts disagree, the on-screen pager establishes the actual order.
      // Avoid placing metadata at unverified positions.
      if(slots.length!==total)slots=slots.slice(0,1);
      for(let i=0;i<visible.texts.length;i++){
        if(!slots[i]?.trim())slots[i]=visible.texts[i].replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
      }
    }
    if(!slots.length || (!slots[0].trim() && !visible.texts.length))
      throw Error('Could not read the first greeting from the new chat. Retry to read the same chat.');
  }
  return pageGreetingInfo(slots.map(text=>({text})),total);
}
