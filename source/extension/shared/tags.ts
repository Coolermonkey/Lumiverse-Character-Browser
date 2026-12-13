const label=(value:string)=>value.normalize('NFKC').trim().replace(/^[^\p{L}\p{N}]+/u,'').trim();
export const tagKey=(value:string)=>label(value).toLowerCase().replace(/[\s_-]+/g,'');
export function catalogTags(...groups:unknown[]):string[]{
  const result=new Map<string,string>();
  const add=(value:unknown)=>{if(typeof value!=='string')return;const name=label(value).slice(0,100),key=tagKey(name);if(key&&!result.has(key)&&result.size<512)result.set(key,name);};
  for(let group of groups){
    if(typeof group==='string'&&group.startsWith('[')){try{group=JSON.parse(group);}catch{continue;}}
    if(!Array.isArray(group))continue;
    for(const value of group)if(typeof value==='string')add(value);else if(value&&typeof value==='object'){add(value.name||value.label||value.tag_name);add(value.slug||value.tagSlug);}
  }
  return [...result.values()];
}
export function validateExcludedTags(value:unknown):string[]{
  if(!Array.isArray(value)||value.length>200||value.some(v=>typeof v!=='string'||v.length>100||!tagKey(v)))throw Error('Choose up to 200 tags, each between 1 and 100 characters.');
  return catalogTags(value);
}
export type TagFilter={value:string;label:string};
export function validateTagFilters(value:unknown,source:string):TagFilter[]{
  if(value===undefined)return [];
  if(!Array.isArray(value)||value.length>20)throw Error('Choose up to 20 tags.');
  const tags=new Map<string,TagFilter>();
  for(const item of value){
    if(!item||typeof item.value!=='string'||!item.value.trim()||item.value.length>100||/[,\r\n]/.test(item.value)||typeof item.label!=='string'||!tagKey(item.label)||item.label.length>100)throw Error('Invalid selected tag.');
    const id=item.value.trim();
    if(source==='datacat'&&!/^[1-9][0-9]{0,9}$/.test(id)||source==='janitor'&&!/^(?:[1-9][0-9]{0,9}|custom:.+)$/.test(id)||source==='saucepan'&&!/^[a-z0-9_]+$/.test(id))throw Error('Invalid source tag.');
    tags.set(id,{value:id,label:catalogTags([item.label])[0]});
  }
  return [...tags.values()];
}
export function contentRating(primary:unknown,...flags:unknown[]):boolean|null{
  if([primary,...flags].some(v=>v===true||v===1))return true;
  // An unflagged thumbnail does not establish the card's content rating.
  return primary===false||primary===0?false:null;
}
