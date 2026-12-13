// Resolve authored custom properties in their original scope. No variables are
// installed on the host DOM; callers still validate every resulting CSS value.
export function cardCssTokens(values:(node:Element)=>Map<string,string>,html:Map<string,string>,body:Map<string,string>){
  type Scope=Element|'html'|'body';
  const scopes=(scope:Scope):Scope[]=>{
    if(scope==='html')return ['html'];
    if(scope==='body')return ['body','html'];
    const result:Scope[]=[];let current:Element|null=scope;
    for(let i=0;current&&i<60;i++,current=current.parentElement)result.push(current);
    return [...result,'body','html'];
  };
  const declarations=(scope:Scope)=>scope==='html'?html:scope==='body'?body:values(scope);
  return (raw:string,scope:Scope):string=>{
    if(!raw.includes('var('))return raw;
    let work=0;
    const pending:{scope:Scope;key:string;cyclic:boolean}[]=[];
    function token(key:string,at:Scope,depth:number):string|null{
      const owner=scopes(at).find(candidate=>declarations(candidate).has(key));
      if(owner===undefined)return null;
      const cycle=pending.findIndex(item=>item.scope===owner&&item.key===key);
      if(cycle>=0){for(const item of pending.slice(cycle))item.cyclic=true;return null;}
      const entry={scope:owner,key,cyclic:false};pending.push(entry);
      const result=expand(declarations(owner).get(key)!,owner,depth+1);
      pending.pop();return entry.cyclic?null:result;
    }
    function expand(value:string,at:Scope,depth:number):string|null{
      if(depth>20||value.length>4096||++work>200)return null;
      let result='',quote='';
      for(let i=0;i<value.length;){
        const char=value[i];
        if(quote){result+=char;i++;if(char==='\\'&&i<value.length)result+=value[i++];else if(char===quote)quote='';continue;}
        if(char==='"'||char==="'"){quote=char;result+=char;i++;continue;}
        if(!value.startsWith('var(',i)||i>0&&/[\w-]/.test(value[i-1])){result+=char;i++;continue;}
        let end=i+4,level=1,comma=-1,innerQuote='';
        for(;end<value.length;end++){
          const c=value[end];
          if(innerQuote){if(c==='\\')end++;else if(c===innerQuote)innerQuote='';continue;}
          if(c==='"'||c==="'"){innerQuote=c;continue;}
          if(c==='(')level++;else if(c===')'&&!--level)break;else if(c===','&&level===1&&comma<0)comma=end;
        }
        if(level)return null;
        const key=value.slice(i+4,comma<0?end:comma).trim();
        if(!/^--[\w-]{1,60}$/.test(key))return null;
        const replacement=token(key,at,depth)??(comma<0?null:expand(value.slice(comma+1,end).trim(),at,depth+1));
        if(replacement===null)return null;
        result+=replacement;if(result.length>4096)return null;i=end+1;
      }
      return result;
    }
    return expand(raw,scope,0)??'var()';
  };
}
