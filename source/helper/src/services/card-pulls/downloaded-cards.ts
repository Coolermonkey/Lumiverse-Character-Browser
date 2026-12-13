// Pure, site-scoped identities shared by archive summaries and browse tiles.
// Titles and capture-file IDs are never used to match a downloaded card.
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
function identity(source:string,value:unknown):string|null{
  if(typeof value!=='string'||!value)return null;
  let id=value;
  if(/^https?:/i.test(value)){
    let url:URL;try{url=new URL(value);}catch{return null;}
    if(url.protocol!=='https:'||url.username||url.password||url.port)return null;
    const host=url.hostname.replace(/^www\./,'');
    const match=source==='janitor'&&host==='janitorai.com'?url.pathname.match(/^\/characters\/([^/]+)\/?$/):
      source==='chub'&&['chub.ai','characterhub.org'].includes(host)?url.pathname.match(/^\/characters\/(.+?)\/?$/):
      source==='saucepan'&&host==='saucepan.ai'?url.pathname.match(/^\/companion\/([^/]+)\/?$/):
      source==='datacat'&&host==='datacat.run'?url.pathname.match(/^\/characters\/(?:recent\/)?([^/]+)\/?$/):null;
    if(!match)return null;id=match[1];
    if(source==='janitor')id=id.split('_')[0];
  }
  if(source==='chub'){
    id=id.replace(/^characters\//,'');
    if(!/^[\w.-]{1,150}\/[\w.-]{1,250}$/.test(id)||id.split('/').some(part=>part==='.'||part==='..'))return null;
    return source+':'+id.toLowerCase();
  }
  return ['janitor','saucepan','datacat'].includes(source)&&uuid.test(id)?source+':'+id.toLowerCase():null;
}
export function downloadedCardKey(source:string,card:any):string|null{
  if(!card||typeof card!=='object')return null;
  for(const value of [card.sourceId,card.chubPath,card.path,card.sourceUrl,card.url,card.id]){
    const key=identity(source,value);if(key)return key;
  }
  return null;
}
export function downloadedCardKeys(rows:any[]):string[]{
  return [...new Set(rows.filter(row=>!row.corrupt&&!['canceled','download-failed','unreadable'].includes(row.status)&&typeof row.downloadKey==='string').map(row=>row.downloadKey as string))];
}
