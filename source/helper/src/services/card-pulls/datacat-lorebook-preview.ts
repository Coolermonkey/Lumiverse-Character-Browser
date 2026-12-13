const record=(v:any):v is Record<string,any>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const text=(v:any)=>typeof v==='string'?v.trim():'';
export function datacatBookId(value:unknown){
 if(value!=='embedded')throw Error('Choose the embedded Datacat lorebook.');
 return 'embedded';
}
/** Metadata is only a listing. Checking the export requires an explicit click. */
export function datacatAttachedBooks(meta:any,blocked=false){
 const book=meta?.character_book??meta?.embedded_lorebook;
 const lorebooks:any[]=[];
 if(record(book))lorebooks.push({id:'embedded',title:text(book.name)||'Embedded lorebook',description:text(book.description),kind:'lorebook',attachmentType:'embedded',canOpen:!blocked,visibility:'unknown'});
 const seen=new Set<string>();
 for(const item of Array.isArray(meta?.scripts)?meta.scripts:[]){
  if(item?.type!=='lorebook'||!text(item.id)||seen.has(item.id))continue;
  seen.add(item.id);if(lorebooks.length>=256)break;
  lorebooks.push({id:'source-'+item.id,title:text(item.name)||text(item.title)||'Source lorebook',description:'Listed by the original source. Datacat does not provide a separate reader for this attachment.',kind:'lorebook',attachmentType:'linked',canOpen:false,visibility:'unknown'});
 }
 return {lorebooks,lorebookExportCheck:!blocked&&!record(book),lorebookNotice:blocked?'Datacat downloads are disabled or unavailable for this card.':
  'Lorebook data is read from the card export when you open it. Download verification and pacing apply. Original-source attachments may not be included.'};
}
/** Expose only the embedded book, never the rest of the downloaded definition. */
export function datacatLorebookDetail(cardId:string,data:any){
 const book=data?.character_book;
 const base={source:'datacat',id:'embedded',kind:'lorebook',attachmentType:'embedded',title:text(book?.name)||text(data?.name)||'Card lorebook',url:'https://datacat.run/characters/recent/'+cardId,visibility:'unknown',pageAvailable:false,descriptionHtml:''};
 if(book==null)return {...base,notice:'This Datacat export does not include an embedded lorebook. Attachments listed on the original site may be absent from the export.'};
 if(!record(book))throw Error('Datacat returned unsupported lorebook data.');
 const rows=Array.isArray(book.entries)?book.entries:record(book.entries)?Object.values(book.entries):null;
 if(!rows||rows.length>10000||rows.some(row=>!record(row)||typeof(row.content??row.text)!=='string'))throw Error('Datacat returned unsupported or oversized lorebook entries.');
 const rawJson=JSON.stringify(book);
 if(new TextEncoder().encode(rawJson).length>8*1024*1024)throw Error('This lorebook exceeds the preview size limit.');
 return {...base,rawJson,entryCount:rows.length};
}
