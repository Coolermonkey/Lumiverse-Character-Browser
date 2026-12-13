import {createHash} from 'node:crypto';
import {assertDownload,observeDownloadResponse} from './download-context';

export type LorebookPageDescription={bookId:string;title?:string;sourceUrl:string;source:'lorebook-page';
 status:string;text:string;sourceCharacters?:number;truncated?:boolean;httpStatus?:number;reason?:string;phase?:string;errorName?:string};
type FetchPage=(id:string,options:{timeoutMs:number;maxBytes:number})=>Promise<LorebookPageDescription>;
const phases=new Set(['request','body','decode','evaluate','parse']);
const reasons=new Set(['timeout','response-too-large','body-unreadable','aborted','request-failed','body-read-failed','decode-failed','parse-failed','runtime-failed','unknown-failure','invalid-book-id','invalid-options','invalid-response','http-error','page-store-missing','page-store-invalid','page-store-rejected','page-store-ambiguous','description-empty','description-sampled-empty']);
const errorNames=new Set(['Error','TypeError','ReferenceError','SyntaxError','RangeError','AbortError','TimeoutError','NetworkError','SecurityError','InvalidStateError','NotSupportedError','UnknownError']);
function failureDetails(result:LorebookPageDescription){
 return {...(phases.has(result.phase||'')?{phase:result.phase}:{}),...(reasons.has(result.reason||'')?{reason:result.reason}:{}),
  ...(errorNames.has(result.errorName||'')?{errorName:result.errorName}:{})};
}

/** One optional read per attached book. A single extraction shares a short
 * request budget; unavailable descriptions never turn into lore entries. */
export function createLorebookPageReader(fetchPage:FetchPage|undefined,progress:(s:string)=>void,now=Date.now){
 const cache=new Map<string,Promise<LorebookPageDescription>>(),pages:LorebookPageDescription[]=[];let spent=0,requests=0;
 const read=(id:string,title=''):Promise<LorebookPageDescription>=>{
  if(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id))id=id.toLowerCase();
  if(cache.has(id))return cache.get(id)!;
  const base:LorebookPageDescription={bookId:id,title,source:'lorebook-page',sourceUrl:`https://janitorai.com/scripts/${encodeURIComponent(id)}`,status:'skipped',text:''};
  let interruptionStatus:number|undefined;
  const promise=(async()=>{
   assertDownload();
   if(!/^[a-zA-Z0-9_-]{1,128}$/.test(id))return {...base,status:'invalid',reason:'invalid-book-id'};
   if(!fetchPage)return {...base,reason:'reader-unavailable'};
   if(requests>=8||spent>=8000)return {...base,reason:'request-budget'};
   const timeoutMs=Math.max(1,Math.min(4000,8000-spent));requests++;const started=now();
   progress('Reading lorebook page descriptions…');
   try{
    const result=await fetchPage(id,{timeoutMs,maxBytes:4*1024*1024});
    interruptionStatus=result?.httpStatus;
    if(result?.httpStatus===429)observeDownloadResponse(429);
    assertDownload();
    if(!result||result.bookId!==id||result.source!=='lorebook-page'||result.sourceUrl!==base.sourceUrl)
     return {...base,status:'invalid',reason:'different-page'};
    // The adapter supplies only the page's About field. Keep the saved shape
    // explicit so an API envelope or structured book cannot enter this input.
    const text=result.status==='available'&&typeof result.text==='string'?result.text.slice(0,48000):'';
    return {...base,status:result.status,text,sourceCharacters:result.sourceCharacters??text.length,
     truncated:result.truncated===true||text.length<(result.text?.length||0),
     ...failureDetails(result),
     ...(typeof result.httpStatus==='number'?{httpStatus:result.httpStatus}:{})};
   }catch(error){assertDownload();return {...base,status:'unavailable',phase:'evaluate',reason:'unknown-failure'};}
   finally{spent+=Math.max(0,now()-started);}
  })().then(result=>{pages.push(result);return result;},error=>{
   pages.push({...base,status:'interrupted',...(typeof interruptionStatus==='number'?{httpStatus:interruptionStatus}:{})});throw error;
  });
  cache.set(id,promise);return promise;
 };
 return {read,pages,async collect(outcomes:{id:string;title?:string;state:string}[]){
  const pages:LorebookPageDescription[]=[],seen=new Set<string>();
  for(const outcome of outcomes){
   if(outcome.state==='script'||seen.has(outcome.id))continue;
   seen.add(outcome.id);pages.push(await read(outcome.id,outcome.title));
  }
  return pages;
 }};
}

export function lorebookPageEvidence(pages:LorebookPageDescription[]){
 return {version:1,source:'lorebook-page',use:'keyword-discovery-only',
  available:pages.filter(page=>page.status==='available'&&page.text).length,total:pages.length,
  pages:pages.map(({text,...page})=>({...page,characters:text.length,sha256:createHash('sha256').update(text).digest('hex')}))};
}

export function lorebookPageNotice(pages:LorebookPageDescription[]){
 if(!pages.length||pages.every(page=>page.reason==='reader-unavailable'))return '';
 const available=pages.filter(page=>page.status==='available'&&page.text).length;
 const reasons=new Map<string,number>();
 for(const page of pages){
  if(page.status==='available'&&page.text)continue;
  const label=page.status==='timeout'?'timed out':page.reason==='request-budget'?'skipped at the request limit':
   page.status==='too-large'?'exceeded the page-size limit':page.status==='empty'?'had no description':
   page.phase==='parse'||page.status==='invalid'?'had an unrecognized page format':'failed to read';
  reasons.set(label,(reasons.get(label)||0)+1);
 }
 const detail=[...reasons].map(([label,count])=>`${count} ${label}`).join('; ');
 return `Lorebook page descriptions: ${available} of ${pages.length} available for recovery keywords.`+(detail?` ${detail[0].toUpperCase()+detail.slice(1)}.`:'');
}
