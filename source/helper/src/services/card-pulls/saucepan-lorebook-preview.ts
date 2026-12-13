import {text,uuid,type SourceReader} from './direct-card';
const record=(v:any):v is Record<string,any>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const count=(v:any)=>Number.isSafeInteger(v)&&v>=0?v:undefined;
/** Read only the attached list and source-authorized chapters; never chat or unlock. */
export function createSaucepanLorebookPreview(read:SourceReader,decode:(value:any)=>string){
 async function list(value:unknown){
  const id=uuid(value),data=await read.json('/api/v2/companions/'+id+'/lorebooks');
  if(!record(data)||!Array.isArray(data.lorebooks))throw Error('Saucepan did not return the attached lorebook list.');
  const seen=new Set<string>(),lorebooks=data.lorebooks.map((book:any)=>{
   if(!record(book))throw Error('Saucepan returned an unreadable lorebook listing.');
   const bookId=uuid(book.id);if(seen.has(bookId))return null;seen.add(bookId);
   return {id:bookId,title:text(book.name).trim()||'Untitled lorebook',description:text(book.short_description),kind:'lorebook',attachmentType:'linked',canOpen:true,visibility:book.access_level==='public'?'public':book.access_level==='private'?'private':'unknown'};
  }).filter(Boolean);
  if(lorebooks.length>256)throw Error('This companion has too many lorebooks to preview.');
  const reported=count(data.lorebook_count),missing=reported===undefined?0:Math.max(0,reported-lorebooks.length);
  return {lorebooks,notice:missing?`Saucepan reports ${missing} additional attached lorebook${missing===1?'':'s'} but has not made their details available to your account.`:''};
 }
 async function page(cardValue:unknown,bookValue:unknown){
  const cardId=uuid(cardValue),id=uuid(bookValue),listing=await list(cardId),ref=listing.lorebooks.find((b:any)=>b.id===id);
  if(!ref)throw Error('This lorebook is no longer available on this card. Reopen the card preview.');
  const meta=await read.json('/api/v2/lorebooks/'+id);
  if(!record(meta)||uuid(meta.id)!==id)throw Error('Saucepan returned a different lorebook.');
  const detail={source:'saucepan',id,kind:'lorebook',attachmentType:'linked',title:text(meta.name).trim()||ref.title,visibility:ref.visibility,pageAvailable:false,descriptionHtml:''};
  if(meta.can_read!=='open')return {...detail,notice:'Saucepan has not made this lorebook’s chapter text available to your account.'};
  const toc=await read.json('/api/v2/lorebooks/'+id+'/chapters');
  if(!record(toc)||!Array.isArray(toc.chapters)||toc.chapters.length>200)throw Error('Saucepan returned an unsupported or oversized chapter list.');
  if(count(meta.chapter_count)!==undefined&&meta.chapter_count!==toc.chapters.length)throw Error('Saucepan did not return every chapter. Reopen the lorebook to try again.');
  const indices=new Set<number>();
  for(const row of toc.chapters){if(!record(row)||count(row.index)===undefined||row.index>10000||indices.has(row.index))throw Error('Saucepan returned invalid chapter identifiers.');indices.add(row.index);}
  const entries:any[]=new Array(toc.chapters.length);let size=0,next=0,failed=false,failure:unknown;
  // Bound source traffic while overlapping independent chapter reads. Keep each
  // result in its original slot and drain in-flight reads before releasing a job.
  async function worker(){
   while(!failed){
    const slot=next++;if(slot>=toc.chapters.length)return;const row=toc.chapters[slot];
    try{
     const chapter=await read.json('/api/v2/lorebooks/'+id+'/chapters/'+row.index);
     if(failed)return;
     if(!record(chapter)||chapter.index!==row.index)throw Error('Saucepan returned a different chapter.');
     if(chapter.is_locked===true||chapter.text_fragments==null)throw Error('Saucepan did not make every chapter’s text available.');
     const content=decode(chapter.text_fragments),name=text(chapter.title).trim()||text(row.title).trim()||'Chapter '+(row.index+1);
     const entry={name,content,extensions:{saucepan:{chapter_index:row.index,...(count(row.level)!==undefined?{level:row.level}:{})}}};
     size+=new TextEncoder().encode(JSON.stringify(entry)).length;if(size>8*1024*1024)throw Error('This lorebook exceeds the preview size limit.');entries[slot]=entry;
    }catch(error){if(!failed){failed=true;failure=error;}return;}
   }
  }
  await Promise.all(Array.from({length:Math.min(3,toc.chapters.length)},()=>worker()));
  if(failed)throw failure;
  const rawJson=JSON.stringify({name:detail.title,entries,extensions:{saucepan:{id,format:'chapters'}}});
  return {...detail,rawJson,entryCount:entries.length,notice:'Saucepan chapters are shown as entries. The JSON view is assembled from those chapters.'};
 }
 return {list,page};
}
