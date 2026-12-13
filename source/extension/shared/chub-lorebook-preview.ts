import {chubPath} from './direct-card';
const record=(v:any):v is Record<string,any>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const text=(v:any)=>typeof v==='string'?v.trim():'';
export function chubBookId(value:unknown):string{
 if(value==='embedded')return value;
 if(typeof value==='string'&&/^linked-[1-9]\d{0,15}$/.test(value)&&Number.isSafeInteger(Number(value.slice(7))))return value;
 throw Error('Choose a valid attached Chub lorebook.');
}
export function chubPreviewCard(data:any,path:string){
 const node=data?.node;
 if(!record(node)||!text(node.name))throw Error('Chub did not return this character page.');
 if(node.fullPath!=null&&chubPath(node.fullPath)!==path)throw Error('Chub returned a different character.');
 return node;
}
/** Both preview and extraction must bind a linked response to its attachment. */
export function chubLinkedBook(data:any,id:string,path?:string){
 chubBookId('linked-'+id);
 const item=data?.node;
 if(!record(item))throw Error('Chub did not supply this lorebook.');
 const actualPath=item.fullPath==null?undefined:chubPath(text(item.fullPath).replace(/^lorebooks\//,''));
 if((item.id!=null&&String(item.id)!==id)||(actualPath&&path&&actualPath!==path)||!(String(item.id)===id||actualPath&&actualPath===path))throw Error('Chub returned a different or unidentified lorebook.');
 if(!record(item.definition))throw Error('Chub did not make this lorebook’s data available to your account.');
 return {item,actualPath,definition:item.definition};
}
export function chubAttachedBooks(data:any){
 const node=data?.node,def=node?.definition,books:any[]=[];
 const embedded=def?.embedded_lorebook??def?.character_book;
 if(embedded!=null)books.push({id:'embedded',title:text(embedded.name)||'Embedded lorebook',kind:'lorebook',attachmentType:'embedded',canOpen:true,visibility:'unknown'});
 const ids=new Set<string>();
 for(const raw of Array.isArray(node?.related_lorebooks)?node.related_lorebooks:[]){
  const value=typeof raw==='number'&&Number.isSafeInteger(raw)?String(raw):typeof raw==='string'?raw:'';
  if(!/^[1-9]\d{0,15}$/.test(value)||!Number.isSafeInteger(Number(value))||ids.has(value))continue;
  ids.add(value);if(books.length>=101)break;
  const ref=data.nodes?.[value];
  books.push({id:'linked-'+value,title:text(ref?.name)||text(ref?.definition?.name)||'Linked lorebook '+value,kind:'lorebook',attachmentType:'linked',canOpen:true,visibility:'unknown'});
 }
 return books;
}
export async function chubLorebookPage(pathValue:unknown,bookValue:unknown,read:(url:string)=>Promise<any>){
 const path=chubPath(pathValue),id=chubBookId(bookValue);
 const data=await read('https://api.chub.ai/api/characters/'+path+'?full=true'),node=chubPreviewCard(data,path);
 const ref=chubAttachedBooks(data).find(book=>book.id===id);
 if(!ref)throw Error('This lorebook is no longer attached to this card. Reopen the card preview.');
 let book:any,title=ref.title,url='https://chub.ai/characters/'+path;
 if(id==='embedded')book=node.definition?.embedded_lorebook??node.definition?.character_book;
 else{
  const numeric=id.slice(7),linkedRef=data.nodes?.[numeric];
  const linkedPath=linkedRef?.fullPath?chubPath(text(linkedRef.fullPath).replace(/^lorebooks\//,'')):undefined;
  const linked=await read('https://api.chub.ai/api/lorebooks/'+(linkedPath||numeric)+'?full=true');
  const {item,actualPath,definition:def}=chubLinkedBook(linked,numeric,linkedPath);
  book=def.embedded_lorebook??def.character_book??(def.entries!=null?def:undefined);
  title=text(item.name)||text(book?.name)||title;
  if(actualPath||linkedPath)url='https://chub.ai/lorebooks/'+(actualPath||linkedPath);
 }
 if(!record(book))throw Error('Chub did not supply structured lorebook data.');
 const rows=Array.isArray(book.entries)?book.entries:record(book.entries)?Object.values(book.entries):null;
 if(!rows||rows.length>10000||rows.some(row=>!record(row)||typeof(row.content??row.text)!=='string'))throw Error('Chub returned unsupported or oversized lorebook entries.');
 let rawJson:string;try{rawJson=JSON.stringify(book);}catch{throw Error('Chub returned unreadable lorebook data.');}
 if(new TextEncoder().encode(rawJson).length>8*1024*1024)throw Error('This lorebook exceeds the preview size limit.');
 return {source:'chub',id,kind:'lorebook',attachmentType:ref.attachmentType,title,url,rawJson,entryCount:rows.length,visibility:'unknown',pageAvailable:false,descriptionHtml:''};
}
