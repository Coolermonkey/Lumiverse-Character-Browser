export type CharacterLink={source:'janitor'|'chub'|'saucepan'|'datacat';id:string;url:string};
const uuid='[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}';
const invalid='Paste a character page link from JanitorAI, Chub.ai, or Saucepan.';

/** Shared by the search field and native readers; never resolves or visits a URL. */
export function characterSearch(value:unknown,source?:CharacterLink['source']):{search:string;link?:CharacterLink}{
  const search=typeof value==='string'?value.trim():'';
  const looksLikeLink=/^[a-z][a-z\d+.-]*:/i.test(search)||/^(?:\/\/|www\.)/i.test(search)||
    /^[^\s/]+\.[a-z]{2,}(?::\d+)?(?:[/?#]|$)/i.test(search)||/^[\w.-]+[\\/]/.test(search);
  if(!looksLikeLink){
    if(search.length>150)throw Error('Use a search of 150 characters or fewer.');
    return {search};
  }
  // Check the literal authority/path as well as URL's parsed form: URL normalizes
  // ports, backslashes, dot segments and encoded dot segments before validation.
  if(search.length>2048||/[\s\\]/.test(search))throw Error(invalid);
  const raw=/^https:\/\/([^/?#]+)(\/[^?#]*)?(?:[?#].*)?$/i.exec(search);
  if(!raw||!raw[1]||!/^([a-z\d-]+\.)+[a-z]+$/i.test(raw[1]))throw Error(invalid);
  const host=raw[1].toLowerCase(),path=raw[2]||'/';
  let link:CharacterLink|undefined,match:RegExpExecArray|null;
  if(['janitorai.com','www.janitorai.com'].includes(host)&&(match=new RegExp('^/characters/('+uuid+')(?:_[a-z0-9_-]+)?/?$','i').exec(path))){
    const id=match[1].toLowerCase();link={source:'janitor',id,url:'https://janitorai.com/characters/'+id};
  }else if(host==='chub.ai'&&(match=/^\/characters\/([\w.-]{1,150})\/([\w.-]{1,250})\/?$/.exec(path))&&!match.slice(1).some(v=>v==='.'||v==='..')){
    const id=match[1]+'/'+match[2];link={source:'chub',id,url:'https://chub.ai/characters/'+id};
  }else if(host==='saucepan.ai'&&(match=new RegExp('^/companion/('+uuid+')/?$','i').exec(path))){
    const id=match[1].toLowerCase();link={source:'saucepan',id,url:'https://saucepan.ai/companion/'+id};
  }else if(host==='datacat.run'&&(match=new RegExp('^/characters/recent/('+uuid+')/?$','i').exec(path))){
    const id=match[1].toLowerCase();link={source:'datacat',id,url:'https://datacat.run/characters/recent/'+id};
  }
  if(!link)throw Error(invalid);
  if(link.source==='datacat')throw Error('Datacat is currently unavailable.');
  if(source&&source!==link.source)throw Error('This character link belongs to a different site.');
  return {search:link.url,link};
}

/** Direct lookups still carry view/filter state; do not reuse a reply for another view. */
export function catalogCacheKey(request:any){
  return request.url+(request.link||request.feed==='following'?'#character-view='+JSON.stringify([request.feed,request.period||'24h',request.nsfw,request.tags,request.search]):'');
}
