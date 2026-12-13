// Evaluate only bounded, static selectors against the inert source fragment.
// Interactive states stay with the existing preview-control implementations.
export function cardSelector(selector:string):{selector:string;rank:number}|null{
  if(!selector||selector.length>240||/[\\{};@]/.test(selector))return null;
  let rest=selector,classes=0,ids=0,types=0;
  rest=rest.replace(/\[\s*[\w-]+\s*(?:[~|^$*]?=\s*(?:"[^"\r\n]{0,80}"|'[^'\r\n]{0,80}'|[\w-]+)\s*(?:[is]\s*)?)?\]/gi,()=>{classes++;return '';});
  rest=rest.replace(/:(?:first-child|last-child|only-child|first-of-type|last-of-type|only-of-type|empty)\b/g,()=>{classes++;return '';});
  rest=rest.replace(/:nth-(?:child|of-type)\(\s*(?:odd|even|[+-]?\d{1,3}|[+-]?(?:\d{1,2})?n(?:\s*[+-]\s*\d{1,3})?)\s*\)/g,()=>{classes++;return '';});
  if(!/^[\w\s.#>+~*-]*$/.test(rest))return null;
  ids=(rest.match(/#[\w-]+/g)||[]).length;
  classes+=(rest.match(/\.[\w-]+/g)||[]).length;
  types=(rest.match(/(?:^|[\s>+~])[a-z_][\w-]*/gi)||[]).length;
  return {selector,rank:ids*65536+classes*256+types};
}

export function cardSelectorList(value:string):string[]{
  const result:string[]=[];let start=0,quote='',depth=0;
  for(let i=0;i<value.length;i++){
    const c=value[i];
    if(quote){if(c==='\\')i++;else if(c===quote)quote='';continue;}
    if(c==='"'||c==="'")quote=c;
    else if(c==='['||c==='(')depth++;
    else if(c===']'||c===')')depth--;
    else if(c===','&&!depth){result.push(value.slice(start,i));start=i+1;}
  }
  result.push(value.slice(start));return result;
}
