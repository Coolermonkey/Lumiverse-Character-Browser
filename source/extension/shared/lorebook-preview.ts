import {parseScriptResponse,SCRIPT_LIMITS} from './script-source';
import lorePolicy from './public-lore/policy.js';

export type LorebookVisibility='public'|'private'|'unknown';
export type AttachedLorebook={id:string;title:string;description?:string;url?:string;canOpen?:boolean;visibility:LorebookVisibility;codePublic?:boolean;kind:'lorebook'};
export type AttachedScript=Omit<AttachedLorebook,'kind'> & {kind:'script'};
export type LorebookPreview={source:'janitor';id:string;title:string;url:string;descriptionHtml:string;rawJson?:string;entryCount?:number;notice?:string;visibility:LorebookVisibility;codePublic?:boolean;pageAvailable:boolean};
export const LOREBOOK_PREVIEW_LIMITS=Object.freeze({responseBytes:4*1024*1024,rawBytes:8*1024*1024,descriptionCharacters:1000000,requestMs:6000,entries:10000,attachments:100});
type Response={status:number;body:string};
type Request=(url:string,init:{method:'GET';headers:{accept:string}},limits:{timeoutMs:number;maxBytes:number;strictUtf8:boolean})=>Promise<Response>;
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const object=(value:unknown):value is Record<string,any>=>!!value&&typeof value==='object'&&!Array.isArray(value);
const text=(value:unknown)=>typeof value==='string'?value:'';
const bytes=(value:string)=>new TextEncoder().encode(value).byteLength;
export function lorebookIdentifier(value:unknown):string{
  if(typeof value!=='string'||!UUID.test(value))throw Error('Choose a valid attached lorebook.');
  return value.toLowerCase();
}
function visibility(...records:any[]):LorebookVisibility{
  if(records.some(row=>row?.is_public===false||row?.is_private===true))return 'private';
  if(records.some(row=>row?.is_public===true))return 'public';
  return 'unknown';
}
function codeVisibility(...records:any[]):boolean|undefined{
  if(records.some(row=>row?.is_code_public===false))return false;
  if(records.some(row=>row?.is_code_public===true))return true;
}
function shortDescription(value:unknown){
  return text(value).slice(0,10000).replace(/<(script|style|template|noscript)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi,'')
    .replace(/<[^>]*>/g,' ').replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/gi,'&').replace(/&lt;/gi,'<').replace(/&gt;/gi,'>')
    .replace(/\s+/g,' ').trim().slice(0,1200);
}
/** Card metadata only. Missing metadata is not evidence of a zero entry count. */
export function janitorAttachments(meta:unknown,viewerId?:string):{lorebooks:AttachedLorebook[];scripts:AttachedScript[]}{
  const lorebooks:AttachedLorebook[]=[],scripts:AttachedScript[]=[];
  if(!object(meta)||!Array.isArray(meta.scripts))return {lorebooks,scripts};
  const groups=new Map<string,any[]>();
  for(const row of meta.scripts.slice(0,2000)){
    if(!object(row)||typeof row.id!=='string'||!UUID.test(row.id))continue;
    const id=row.id.toLowerCase();
    if(!groups.has(id))groups.set(id,[]);
    groups.get(id)!.push(row);
  }
  for(const [id,rows]of groups){
    const books=rows.filter(row=>text(row.type).toLowerCase()==='lorebook'),programs=rows.filter(row=>['advanced','script'].includes(text(row.type).toLowerCase()));
    if(Boolean(books.length)===Boolean(programs.length))continue;
    const kind=books.length?'lorebook':'script',refs=books.length?books:programs;
    const description=refs.map(row=>shortDescription(row.description)).find(Boolean),codePublic=codeVisibility(...rows);
    const status=visibility(...rows),owners=new Set(rows.map(row=>text(row.user_id).toLowerCase()).filter(Boolean));
    // Janitor's character-page handler opens a public item or one owned by its viewer.
    // Code visibility is independent. Do not infer ownership from the character's creator.
    const canOpen=status==='public'||(typeof viewerId==='string'&&UUID.test(viewerId)&&owners.size===1&&owners.has(viewerId.toLowerCase()));
    const ref={id,title:refs.map(row=>text(row.title).trim()).find(Boolean)?.slice(0,300)||'Untitled '+kind,
      ...(description?{description}:{}),canOpen,...(canOpen?{url:'https://janitorai.com/scripts/'+id}:{}),visibility:status,...(codePublic!==undefined?{codePublic}:{})};
    if(kind==='lorebook'&&lorebooks.length<LOREBOOK_PREVIEW_LIMITS.attachments)lorebooks.push({...ref,kind});
    if(kind==='script'&&scripts.length<LOREBOOK_PREVIEW_LIMITS.attachments)scripts.push({...ref,kind});
  }
  return {lorebooks,scripts};
}
export function needsAttachmentViewer(meta:unknown,id?:string):boolean{
  return object(meta)&&Array.isArray(meta.scripts)&&meta.scripts.slice(0,2000).some(row=>object(row)&&typeof row.id==='string'&&UUID.test(row.id)&&(!id||row.id.toLowerCase()===id)&&
    ['lorebook','script','advanced'].includes(text(row.type).toLowerCase())&&visibility(row)!=='public'&&typeof row.user_id==='string'&&UUID.test(row.user_id));
}
export function janitorAttachedLorebooks(meta:unknown){return janitorAttachments(meta).lorebooks;}
function renderDescription(raw:string){
  const bounded=raw.slice(0,LOREBOOK_PREVIEW_LIMITS.descriptionCharacters),html=Bun.markdown.html(bounded);
  let result=html.slice(0,LOREBOOK_PREVIEW_LIMITS.descriptionCharacters);
  if(result.lastIndexOf('<')>result.lastIndexOf('>'))result=result.slice(0,result.lastIndexOf('<'));
  return {html:result,truncated:raw.length>bounded.length||html.length>result.length};
}
function meaningful(raw:string){
  const inert=raw.replace(/<(script|style|template|noscript)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi,'');
  return !!inert.replace(/<[^>]*>/g,'').replace(/&nbsp;|&#160;/gi,' ').trim()||/<(?:img|video|audio)\b/i.test(inert);
}
/** Parse the known escaped page store without evaluating source JavaScript.
 * Only the requested attachment's published About/description fields qualify;
 * raw source, account fields and unrelated page text never enter the result.
 * Rendering remains the frontend's sanitizing rich-content responsibility. */
export function parseLorebookAbout(html:unknown,value:unknown,kind:'lorebook'|'script'='lorebook'):{descriptionHtml:string;pageAvailable:boolean;notice?:string;kindMismatch?:true;visibility?:LorebookVisibility;codePublic?:boolean}{
  const id=lorebookIdentifier(value),empty={descriptionHtml:'',pageAvailable:false};
  if(typeof html!=='string'||bytes(html)>LOREBOOK_PREVIEW_LIMITS.responseBytes)return {...empty,notice:'The attachment page could not be read within the preview size limit.'};
  const stores=/(?:window\.)?mbxM\.push\(\s*JSON\.parse\(\s*("(?:[^"\\]|\\.)*")\s*\)\s*\)/g;
  const candidates:{raw:string;identified:boolean;published:boolean}[]=[];
  let match:RegExpExecArray|null,kindConflict=false;
  const confirmed:any[]=[];
  while((match=stores.exec(html))){
    let store:any;try{store=JSON.parse(JSON.parse(match[1]));}catch{continue;}
    if(!object(store))continue;
    const local:{raw:string;identified:boolean;published:boolean}[]=[];
    let storeIdentified=false,storeRejected=false;
    for(const value of [store,...Object.values(store).filter(object)]){
      const script=object(value.script)?value.script:null,published=object(value.scriptPublishedContent)?value.scriptPublishedContent:null;
      if(!script&&!published)continue;
      const ids=[value.script_id,value.scriptId,value.book_id,value.bookId,script?.id,script?.script_id,script?.scriptId,published?.script_id,published?.scriptId,published?.book_id,published?.bookId].filter(id=>id!=null);
      const wrong=ids.some(given=>typeof given!=='string'||given.toLowerCase()!==id);
      const executable=[value.type,script?.type,published?.type].some(type=>typeof type==='string'&&['advanced','script'].includes(type.toLowerCase()));
      const book=[value.type,script?.type,published?.type].some(type=>text(type).toLowerCase()==='lorebook');
      const conflicting=kind==='script'?book:executable;
      if(conflicting&&ids.length&&!wrong)kindConflict=true;
      if(wrong||conflicting){storeRejected=true;continue;}
      if(typeof script?.id==='string'&&script.id.toLowerCase()===id&&(kind==='script'?executable:book))confirmed.push(script);
      if(ids.length)storeIdentified=true;
      const primary=text(published?.content),fallback=text(script?.description),hasPublished=meaningful(primary);
      local.push({raw:hasPublished?primary:fallback,identified:ids.length>0,published:hasPublished});
    }
    // Sibling published prose can be bound only within its own agreeing store.
    for(const candidate of local)candidates.push({...candidate,identified:candidate.identified||candidate.published&&storeIdentified&&!storeRejected});
  }
  if(kindConflict)return {...empty,kindMismatch:true,notice:kind==='script'?'The source identified a different attachment type.':'This attachment was identified as a script rather than a lorebook.'};
  const permissions=confirmed.length?{visibility:visibility(...confirmed),codePublic:codeVisibility(...confirmed)}:{};
  // Unlike the legacy discovery-only reader, rich preview requires explicit
  // identity proof; an idless login/related-page store is not enough.
  const eligible=candidates.filter(candidate=>candidate.identified),published=eligible.filter(candidate=>candidate.published);
  const values=[...new Set((published.length?published:eligible).map(candidate=>candidate.raw).filter(meaningful))];
  if(!values.length)return {...empty,...permissions};
  if(values.length>1)return {...empty,...permissions,notice:'The page supplied conflicting descriptions for this '+kind+'.'};
  const rendered=renderDescription(values[0]);
  return {...permissions,descriptionHtml:rendered.html,pageAvailable:!!rendered.html,...(rendered.truncated?{notice:'This description exceeds the preview size limit. Open JanitorAI to read the rest.'}:{})};
}
type ExportResult={rawJson?:string;entryCount?:number;title?:string;descriptionHtml?:string;visibility?:LorebookVisibility;codePublic?:boolean;notice?:string};
/** Whitelist the structured authored export. Never return the API envelope or
 * evaluate a JavaScript script body, even if its attachment was mislabeled. */
export function parseLorebookExport(body:unknown,attachment:AttachedLorebook):ExportResult{
  const id=lorebookIdentifier(attachment.id);
  if(typeof body!=='string'||bytes(body)>LOREBOOK_PREVIEW_LIMITS.responseBytes)return {notice:'The raw lorebook export exceeds the preview size limit or was unreadable.'};
  let record:any;try{record=JSON.parse(body);}catch{return {notice:'The source did not return a readable lorebook export.'};}
  if(!object(record)||typeof record.id!=='string'||record.id.toLowerCase()!==id)return {notice:'The source returned a different or unidentified lorebook.'};
  if(record.type!=null&&record.type!=='lorebook')return {notice:'The attachment did not return a structured lorebook.'};
  const status=visibility(record,...(attachment.visibility==='private'?[{is_public:false}]:attachment.visibility==='public'?[{is_public:true}]:[]));
  const codePublic=codeVisibility(record,...(typeof attachment.codePublic==='boolean'?[{is_code_public:attachment.codePublic}]:[]));
  const base:ExportResult={visibility:status,...(codePublic!==undefined?{codePublic}:{}),...(text(record.title).trim()?{title:text(record.title).trim().slice(0,300)}:{})};
  if(meaningful(text(record.description)))base.descriptionHtml=renderDescription(record.description).html;
  if(lorePolicy.enforceLoreVisibility&&(status!=='public'||codePublic!==true))return {...base,notice:'The source did not confirm public access to the lorebook code.'};
  let raw=record.script;if(typeof raw==='string')try{raw=JSON.parse(raw);}catch{return {...base,notice:'The source did not expose structured lorebook entries.'};}
  let rows:any;
  if(Array.isArray(raw))rows=raw;
  else if(object(raw)){
    rows=raw.entries??(Array.isArray(raw.lorebook)?raw.lorebook:raw.lorebook?.entries)??raw.worldInfo?.entries??raw.character_book?.entries??raw.data?.character_book?.entries;
    if(object(rows))rows=Object.values(rows);
  }
  if(!Array.isArray(rows)||rows.length>LOREBOOK_PREVIEW_LIMITS.entries||rows.some(row=>!object(row)||typeof (row.content??row.text)!=='string'))
    return {...base,notice:'The source did not return a supported structured entry export.'};
  if(!rows.length&&(status!=='public'||codePublic!==true))return {...base,notice:'No entries were supplied; the source did not confirm a complete empty public book.'};
  // Compact serialization avoids unbounded indentation growth from nested
  // authored extension fields; deeply nested values still fail conservatively.
  let rawJson:string;try{rawJson=JSON.stringify(rows);}catch{return {...base,notice:'The raw export was too deeply nested to preview safely.'};}
  if(bytes(rawJson)>LOREBOOK_PREVIEW_LIMITS.rawBytes)return {...base,notice:'The raw export exceeds the preview size limit.'};
  return {...base,rawJson,entryCount:rows.length};
}
function limitedError(){return Object.assign(Error('JanitorAI is limiting requests. Wait a little before opening another attachment.'),{status:429});}
export async function readJanitorLorebookPreview(attachment:AttachedLorebook|AttachedScript,request:Request):Promise<LorebookPreview & {kind?:'script';rawSource?:string}>{ 
  if(attachment.canOpen===false)throw Error('This attachment has no page available to this account.');
  const id=lorebookIdentifier(attachment.id),url='https://janitorai.com/scripts/'+id;
  const result:LorebookPreview & {kind?:'script';rawSource?:string}={...(attachment.kind==='script'?{kind:'script' as const}:{}),source:'janitor',id,title:attachment.title,url,descriptionHtml:'',visibility:attachment.visibility,...(typeof attachment.codePublic==='boolean'?{codePublic:attachment.codePublic}:{}),pageAvailable:false};
  const notices:string[]=[];
  const read=async(target:string,accept:string,maxBytes:number=LOREBOOK_PREVIEW_LIMITS.responseBytes):Promise<Response|undefined>=>{
    try{
      const response=await request(target,{method:'GET',headers:{accept}},{timeoutMs:LOREBOOK_PREVIEW_LIMITS.requestMs,maxBytes,strictUtf8:true});
      if(response?.status===429)throw limitedError();
      if(!response||!Number.isInteger(response.status)||response.status<100||response.status>599||typeof response.body!=='string'||bytes(response.body)>maxBytes)return;
      return response;
    }catch(error:any){
      if(error?.status===429||/\bhttpStatus=429\b|\bAUTHED_FETCH_TOO_LARGE_HTTP_429\b/.test(String(error?.message||'')))throw limitedError();
      return;
    }
  };
  const about=await read(url,'text/html');
  if(about&&about.status>=200&&about.status<300){
    const parsed=parseLorebookAbout(about.body,id,attachment.kind);result.descriptionHtml=parsed.descriptionHtml;result.pageAvailable=parsed.pageAvailable;
    if(parsed.visibility==='private'||(result.visibility==='unknown'&&parsed.visibility))result.visibility=parsed.visibility;
    if(parsed.codePublic===false||result.codePublic===undefined)result.codePublic=parsed.codePublic;
    if(parsed.kindMismatch)return {...result,notice:parsed.notice};
    if(parsed.notice)notices.push(parsed.notice);
  }else if(!about||![404,410].includes(about.status)){
    notices.push(about?'The published description is unavailable (HTTP '+about.status+').':'The published description could not be read.');
  }
  const useListingDescription=()=>{
    if(!result.pageAvailable&&attachment.description){
      const literal=attachment.description.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
      result.descriptionHtml='<p>'+literal+'</p>';result.pageAvailable=true;
    }
  };
  if(attachment.kind==='script'){
    useListingDescription();
    const denied=about&&[401,403,404,410].includes(about.status);
    if(!denied&&result.visibility==='public'&&result.codePublic===true){
      const response=await read('https://janitorai.com/hampter/script/'+id,'application/json',SCRIPT_LIMITS.responseBytes);
      if(response){
        const parsed=await parseScriptResponse({id,title:result.title,type:'script'},response);
        if(parsed.visibility?.isPublic===false)result.visibility='private';
        if(parsed.visibility?.isCodePublic===false)result.codePublic=false;
        if(parsed.state==='retrieved'&&parsed.visibility?.isPublic!==false&&parsed.visibility?.isCodePublic!==false){
          result.rawSource=parsed.source?.text;result.title=parsed.title;
        }else notices.push(parsed.state==='retrieved'?'The script source is unavailable.':parsed.reason);
      }else notices.push('The script source could not be read.');
    }
    if(notices.length)result.notice=notices.join(' ');
    return result;
  }
  if(attachment.canOpen===true&&attachment.visibility!=='public'){
    useListingDescription();
    if(notices.length)result.notice=notices.join(' ');
    return result;
  }
  const exported=await read('https://janitorai.com/hampter/script/'+id,'application/json');
  if(exported&&exported.status>=200&&exported.status<300){
    const parsed=parseLorebookExport(exported.body,{...attachment,visibility:result.visibility,codePublic:result.codePublic});
    if(parsed.title)result.title=parsed.title;if(parsed.visibility)result.visibility=parsed.visibility;if(parsed.codePublic!==undefined)result.codePublic=parsed.codePublic;
    if(!result.descriptionHtml&&parsed.descriptionHtml){result.descriptionHtml=parsed.descriptionHtml;result.pageAvailable=true;}
    if(parsed.rawJson!==undefined){result.rawJson=parsed.rawJson;result.entryCount=parsed.entryCount;}
    if(parsed.notice)notices.push(parsed.notice);
  // The data view already explains explicit code privacy. These export-only
  // responses add no useful detail in that case; keep all other failures visible.
  }else if(!(result.codePublic===false&&exported&&[403,404].includes(exported.status))){
    notices.push(exported?'Raw entries are unavailable (HTTP '+exported.status+').':'The raw entry export could not be read.');
  }
  useListingDescription();
  if(notices.length)result.notice=[...new Set(notices)].join(' ');
  return result;
}
