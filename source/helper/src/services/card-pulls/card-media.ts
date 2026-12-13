import {CardMedia,extraGallery,imageKey} from './media-types';

function embeddedImage(value:unknown,base:string,covers:ReadonlySet<string>,markdown:boolean){
  if(typeof value!=='string'||!value)return false;
  const text=value.slice(0,200_000);
  if(!/<img[\s/>]/i.test(text)&&!(markdown&&text.includes('![')))return false;
  const html=markdown?Bun.markdown.html(text):text;
  let found=false;
  new HTMLRewriter().on('img[src]',{element(image){
    if(found)return;
    const src=image.getAttribute('src');
    if(!src?.trim())return;
    // HTMLRewriter returns the serialized attribute, including escaped query separators.
    const url=imageKey(src.replace(/&(?:amp|#0*38|#x0*26);/gi,'&'),base);
    if(url&&!covers.has(url))found=true;
  }}).transform(html);
  return found;
}

export function datacatPageArtwork(value:unknown,base:string,covers:unknown[]){
  return embeddedImage(value,base,new Set(covers.map(v=>imageKey(v,base)).filter(Boolean)),true)?CardMedia.Page:CardMedia.None;
}

export function chubExpressions(extensions:any){
  const mapping=extensions?.chub?.expressions?.expressions;
  return !!mapping&&typeof mapping==='object'&&!Array.isArray(mapping)&&Object.values(mapping).some(url=>typeof url==='string'&&url.startsWith('https://')&&!!imageKey(url));
}

export function infoMedia(info:any,alternateCovers:unknown[]=info.mediaCoverKeys??[]){
  const cover=new Set([info.avatar,...alternateCovers].map(v=>imageKey(v,info.url)));
  const hasImage=(v:unknown)=>embeddedImage(v,info.url,cover,false);
  const chat=info.hasChatImages===true||hasImage(info.scenarioHtml)||hasImage(info.definitionHtml)||
    (Array.isArray(info.greetingItems)&&info.greetingItems.some((g:any)=>!g?.locked&&hasImage(g?.html)))||
    (Array.isArray(info.greetings)&&info.greetings.some(hasImage));
  const gallery=info.hasGallery===true||extraGallery(info.gallery,info.avatar);
  return (gallery?CardMedia.Gallery:0)|(chat?CardMedia.Chat:0);
}

export function captureMedia(capture:any){
  const c=capture.character;
  // Older direct-source captures stored unfiltered gallery hints.
  const gallery=!['datacat','chub','saucepan'].includes(capture.source)&&capture.hasGallery===true?CardMedia.Gallery:CardMedia.None;
  if(capture.source==='datacat'&&!Array.isArray(capture.mediaCoverKeys))return CardMedia.None;
  if(!c)return gallery;
  const cover=new Set([imageKey(capture.mediaCoverUrl),...(capture.mediaCoverKeys??[])]);
  const hasImage=(text:unknown)=>embeddedImage(text,capture.sourceUrl,cover,true);
  if(chubExpressions(c.extensions)||[c.firstMessage,c.exampleMessages,c.scenario,c.description,c.personality,c.systemPrompt,c.postHistoryInstructions].some(hasImage)||
     (Array.isArray(c.alternateGreetings)&&c.alternateGreetings.some(hasImage)))return gallery|CardMedia.Chat;
  for(const book of Array.isArray(capture.books)?capture.books:[]){
    const rows=book?.worldInfo?.entries;
    if(rows&&typeof rows==='object'&&Object.values(rows).some((r:any)=>hasImage(r?.content)))return gallery|CardMedia.Chat;
  }
  return gallery;
}

// Only card identifiers, image types and the observation time are retained.
type Observation=[key:string,media:number,at:number];
const maxCards=1000,month=30*24*3600_000;
export function createMediaIndex(read:(user:string)=>unknown,write:(user:string,rows:Observation[])=>void,now=Date.now){
  const users=new Map<string,Map<string,Observation>>();
  function load(user:string){
    let index=users.get(user);
    if(!index){
      index=new Map();
      try{
        const saved=read(user);
        if(Array.isArray(saved))for(const row of saved.slice(-maxCards)){
          if(Array.isArray(row)&&typeof row[0]==='string'&&Number.isInteger(row[1])&&row[1]>0&&row[1]<=3&&Number.isFinite(row[2])&&row[2]>now()-month)
            index.set(row[0],[row[0],row[1],row[2]]);
        }
      }catch{/* Bad or unavailable cache data must not block browsing. */}
      users.set(user,index);
      if(users.size>8)users.delete(users.keys().next().value!);
    }
    return index;
  }
  function get(user:string,key:string){
    const row=load(user).get(key);
    return row&&row[2]>now()-month?row[1]:CardMedia.None;
  }
  function remember(user:string,key:string,media:number){
    const known=get(user,key);
    if(!media)return known;
    const index=load(user),combined=media|known,at=now();
    if(combined===known&&index.get(key)![2]>at-86400_000)return known;
    index.delete(key);index.set(key,[key,combined,at]);
    if(index.size>maxCards)index.delete(index.keys().next().value!);
    try{write(user,[...index.values()]);}catch{/* Keep the in-memory result if the optional cache cannot be written. */}
    return combined;
  }
  return {get,remember};
}
