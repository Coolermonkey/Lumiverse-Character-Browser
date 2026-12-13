/** Diagnostic evidence only. This does not change extraction or its parser. */
export type DiagnosticLoreRegion={kind:'context'|'system-lore';text:string};
export type DiagnosticRegionResult={regions:DiagnosticLoreRegion[];warnings:string[];unsupportedContent:boolean;activationTextPresent:boolean};

const MAX_CHARACTERS=4_000_000,MAX_MESSAGES=256,MAX_REGIONS=2048,MAX_KNOWN_BLOCK=262_144;
const normalize=(text:string)=>text.replace(/\s+/gu,' ').trim().toLocaleLowerCase('en-US');
const escape=(text:string)=>text.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
type Range={start:number;end:number};

/** Only names which the native prompt uses for non-lore scaffolding. */
function scaffold(tag:string){
  const name=tag.trim().replace(/^\//,'').replace(/\/$/,'').trim();
  return /Persona$/i.test(name)||/^Scenario$/i.test(name)||/^Example[^<>\n]*$/i.test(name)
    ?normalize(name):'';
}

function residuals(text:string,ranges:Range[]){
  const result:string[]=[];
  let cursor=0;
  for(const range of ranges.sort((a,b)=>a.start-b.start||b.end-a.end)){
    if(range.start>cursor){const span=text.slice(cursor,range.start).trim();if(span)result.push(span);}
    cursor=Math.max(cursor,range.end);
  }
  const tail=text.slice(cursor).trim();if(tail)result.push(tail);
  return result;
}

/** Never join text across a removed wrapper, known-card line, or message. */
function systemRegions(text:string,known:string[],knownLines:Set<string>,warn:(code:string)=>void){
  const removed:Range[]=[];
  const stack:{name:string;start:number}[]=[];
  const tokens=/<([^<>]*)>/g;
  let match:RegExpExecArray|null,tags=0,malformed=false;
  while((match=tokens.exec(text))){
    if(++tags>16_384){warn('diagnostic-region-limit');return [];}
    const raw=match[1].trim(),name=scaffold(raw);if(!name)continue;
    const closing=raw.startsWith('/'),selfClosing=raw.endsWith('/');
    if(closing){
      if(!stack.length||stack.at(-1)!.name!==name){malformed=true;break;}
      const opened=stack.pop()!;
      if(!stack.length)removed.push({start:opened.start,end:tokens.lastIndex});
    }else if(selfClosing){
      if(!stack.length)removed.push({start:match.index,end:tokens.lastIndex});
    }else{
      stack.push({name,start:match.index});
      if(stack.length>128){malformed=true;break;}
    }
    if(removed.length>MAX_REGIONS){warn('diagnostic-region-limit');return [];}
  }
  if(stack.length)malformed=true;
  // A recognized but unfinished marker must not leak its card body into lore.
  if(!malformed)for(const span of residuals(text,removed)){
    if(/<\s*\/?\s*(?:[^<>\n]{0,128}Persona|Scenario|Example)(?=[\s>]|$)/i.test(span)){
      malformed=true;break;
    }
  }
  if(malformed){warn('unmatched-scaffolding');return [];}

  let knownRemoved=false;
  for(const value of known){
    if(normalize(value).length<12)continue;
    if(value.length>MAX_KNOWN_BLOCK){warn('diagnostic-known-text-limit');return [];}
    const pattern=value.trim().split(/\s+/u).map(escape).join('\\s+');
    try{
      const re=new RegExp(pattern,'giu');
      while((match=re.exec(text))){
        if(removed.some(range=>range.start<=match!.index&&range.end>=re.lastIndex))continue;
        // Don't remove a known sentence as a substring of a longer identifier.
        const first=match[0][0],last=match[0].at(-1)!;
        const before=text[match.index-1]||'',after=text[re.lastIndex]||'';
        if(/\p{L}|\p{N}/u.test(first)&&/\p{L}|\p{N}/u.test(before)||/\p{L}|\p{N}/u.test(last)&&/\p{L}|\p{N}/u.test(after))continue;
        removed.push({start:match.index,end:re.lastIndex});knownRemoved=true;
        if(removed.length>MAX_REGIONS){warn('diagnostic-region-limit');return [];}
      }
    }catch{warn('diagnostic-known-text-limit');return [];}
  }
  for(const line of text.matchAll(/[^\r\n]+(?:\r?\n|$)/g)){
    if(knownLines.has(normalize(line[0]))){
      if(removed.some(range=>range.start<=line.index!&&range.end>=line.index!+line[0].trimEnd().length))continue;
      removed.push({start:line.index!,end:line.index!+line[0].length});knownRemoved=true;
      if(removed.length>MAX_REGIONS){warn('diagnostic-region-limit');return [];}
    }
  }
  if(knownRemoved)warn('known-card-text-removed');
  return residuals(text,removed);
}

export function diagnosticLoreRegions(payload:unknown,submitted:string,knownCardTexts:string[]=[]):DiagnosticRegionResult{
  const result:DiagnosticRegionResult={regions:[],warnings:[],unsupportedContent:false,activationTextPresent:false};
  const warn=(code:string)=>{if(!result.warnings.includes(code))result.warnings.push(code);};
  const messages=(payload as {messages?:unknown})?.messages;
  if(!Array.isArray(messages)){result.unsupportedContent=true;warn('unsupported-message-content');return result;}
  if(messages.length>MAX_MESSAGES){warn('diagnostic-message-limit');return result;}
  const known=knownCardTexts.filter(value=>typeof value==='string'&&value.trim());
  if(known.length>MAX_MESSAGES){warn('diagnostic-known-text-limit');return result;}
  let characters=submitted.length+known.reduce((n,text)=>n+text.length,0);
  for(const message of messages){
    if(!message||typeof message.content!=='string'){result.unsupportedContent=true;warn('unsupported-message-content');}
    else characters+=message.content.length;
    if(characters>MAX_CHARACTERS){warn('diagnostic-character-limit');return result;}
  }
  if(characters>MAX_CHARACTERS){warn('diagnostic-character-limit');return result;}

  const latest=messages.filter(message=>message?.role==='user').at(-1)?.content;
  if(typeof latest==='string'){
    const source=latest.trimStart(),expected=normalize(submitted);
    let outside=source;
    if(source.startsWith('<context>')){
      const close=source.indexOf('</context>'),inner=close<0?'':source.slice(9,close);
      if(close<0){warn('malformed-context');outside='';}
      else{
        outside=source.slice(close+10);
        const prefix=source.slice(0,close+10);
        if(/<\s*\/?\s*context\b/i.test(inner)){warn('nested-context');}
        else if(/<\s*\/?\s*context\b/i.test(expected?normalize(outside).replace(expected,''):outside)){warn('malformed-context');}
        else if(normalize(submitted).includes(normalize(prefix))){warn('context-echoes-submitted-input');}
        else if(!expected||!normalize(outside).includes(expected)){warn('context-input-unverified');}
        else if(inner.trim())result.regions.push({kind:'context',text:inner.trim()});
      }
    }else if(/^<\s*\/?\s*context\b/i.test(source)){
      warn('malformed-context');outside='';
    }
    result.activationTextPresent=!!expected&&normalize(outside).includes(expected);
  }

  const knownLines=new Set(known.flatMap(text=>text.split(/\r?\n/)).map(normalize).filter(Boolean));
  for(const message of messages){
    if(message?.role!=='system'||typeof message.content!=='string')continue;
    for(const text of systemRegions(message.content,known,knownLines,warn)){
      result.regions.push({kind:'system-lore',text});
      if(result.regions.length>MAX_REGIONS){warn('diagnostic-region-limit');result.regions=[];return result;}
    }
  }
  if(result.warnings.includes('diagnostic-region-limit'))result.regions=[];
  return result;
}
