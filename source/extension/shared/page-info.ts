import {creatorProfile,janitorCreatorName} from './creator-profile';
import {catalogAvatar} from './catalog';
import {tagKey} from './tags';
import {definitionVisibility} from './public-lore/visibility';
import {janitorAttachments} from './lorebook-preview';
const text=(v:unknown)=>typeof v==='string'?v:'';
export const pageText=(v:unknown)=>text(v).slice(0,200000);
export const pageHtml=(v:unknown)=>Bun.markdown.html(pageText(v));
export function pageTags(...groups:unknown[]){
  const tags=new Map<string,string>();
  for(const group of groups)if(Array.isArray(group))for(const item of group.slice(0,512)){
    const label=text(typeof item==='string'?item:item?.name||item?.label||item?.tag_name||item?.slug).trim().slice(0,100),key=tagKey(label);
    if(key&&!tags.has(key)&&tags.size<60)tags.set(key,label);
  }
  return [...tags.values()];
}
export function pageGreetingInfo(values:{text:string;title?:unknown;locked?:boolean}[],total?:unknown){
  const greetingItems=values.slice(0,30).map((value,i)=>({title:text(value.title).trim().slice(0,200)||(i===0?'First greeting':`Alternate greeting ${i}`),html:value.locked?'':pageHtml(value.text),locked:value.locked===true}));
  const greetingCount=typeof total==='number'&&Number.isSafeInteger(total)&&total>=values.length&&total<=10000?total:values.length;
  return {greetingItems,greetingCount};
}
export function pageStats(values:Record<string,unknown>){return Object.entries(values).flatMap(([label,value])=>typeof value==='number'&&Number.isFinite(value)&&value>=0&&Number.isSafeInteger(value)?[{label,value}]:[]).slice(0,6);}
export function janitorPageInfo(meta:any,url:string,greetings:string[],viewerId?:string){
  if(!text(meta?.name).trim())throw Error('JanitorAI did not return the character page. Use Sign in / verify access, then retry.');
  const visible=definitionVisibility(meta)==='public';
  // Rich descriptions share the reader's one-million-character budget. Keep
  // the smaller per-field limit for greetings, which can occur 30 times.
  const limit=1_000_000,raw=text(meta.description);
  const rendered=Bun.markdown.html(raw.slice(0,limit));
  const shortened=raw.length>limit||rendered.length>limit;
  let descriptionHtml=rendered.slice(0,limit);
  if(shortened&&descriptionHtml.lastIndexOf('<')>descriptionHtml.lastIndexOf('>'))descriptionHtml=descriptionHtml.slice(0,descriptionHtml.lastIndexOf('<'));
  return {source:'janitor',creatorProfileUrl:creatorProfile('janitor',meta),url,name:meta.name,creator:janitorCreatorName(meta),avatar:catalogAvatar(meta.avatar||meta.profile_image,800),descriptionHtml,tags:pageTags(meta.tags,meta.custom_tags),...janitorAttachments(meta,viewerId),...pageGreetingInfo(greetings.map(text=>({text}))),definitionHtml:visible?pageHtml(meta.personality):'',scenarioHtml:visible?pageHtml(meta.scenario):'',definitionPublic:visible,...(shortened?{notice:'This description exceeds the preview size limit. Open the source page to read the rest.'}:{})};
}
