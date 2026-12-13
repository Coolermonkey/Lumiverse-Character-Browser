import {readIdentity,conciseIdentityName} from './identity';

const norm=(s:string)=>s.normalize('NFKC').replace(/[‘’]/g,"'").toLowerCase().replace(/\s+/g,' ').trim();
const fieldNames=String.raw`(?:full\s+name|real\s+name|legal\s+name|birth\s+name|name|age|species|race|gender|sex|rank|faction|affiliation|path|occupation(?:\s*\/\s*role)?|role|appearance|physical\s+(?:description|form)|physical|personality(?:\s+traits)?|backstory|birthplace|pronouns|height|weight|alias(?:es)?|nicknames?|birthday|birthdate|date\s+of\s+birth|alignment|outfit|clothing|description|behaviou?r|nationality|origin|gene|dungeon\s+floors\s+achieved|contradiction)`;
const fieldStart=new RegExp(`^${fieldNames}\\s*(?:[:=]|\\()`, 'i');
const fieldLine=new RegExp(`^(${fieldNames})\\s*(?:[:=]\\s*(.*)|\\((.*)\\))\\s*$`, 'i');
const characterHeading=/^(?:description\s+(?:of\s+)?(?:the\s+)?characters?|details\s+(?:regarding|about)\s+(?:the\s+)?character|(?:inmates?\s+)?characters?(?:\s+(?:profile|description))?|npc(?:\s+profile)?)\s*(?::\s*|\s+)(.+)$/i;
function plain(line:string){return line.trim().replace(/^(?:>\s*)+/,'').replace(/^#{1,6}\s+|^[-*•]\s+/,'').replace(/\*\*|__/g,'').trim();}

/** Analysis only: retain section barriers, skip code, and separate only explicit
 * field delimiters outside quotations/parentheses. Never rewrite stored lore. */
export function profileLines(body:string){
  const output:string[]=[];let fence='';
  for(const raw of body.split(/\r?\n/)){
    let line=raw.trim();const marker=/^(`{3,}|~{3,})(.*)$/.exec(line);
    if(marker){if(!fence)fence=marker[1];else if(fence[0]===marker[1][0]&&marker[1].length>=fence.length&&!marker[2].trim())fence='';output.push('## Code block');continue;}
    if(fence)continue;
    const unwrapped=plain(line).replace(/^\[\s*/,'');
    const wrapped=line.startsWith('[')&&(fieldStart.test(unwrapped)||characterHeading.test(unwrapped));
    const closed=wrapped&&/\]\s*$/.test(line);
    if(wrapped)line=unwrapped.replace(/\]\s*$/,'');
    const active=fieldStart.test(plain(line));
    if(!active){output.push(line);if(closed)output.push('## End profile');continue;}
    let start=0,depth=0,quote='';
    for(let i=0;i<line.length;i++){
      const c=line[i];
      if(quote){if(c===quote&&line[i-1]!=='\\')quote='';continue;}
      if(line[i-1]!=='\\'&&(c==='"'||c==='“'||c==='‘'||c==="'"&&!/[\p{L}\p{N}]/u.test(line[i-1]||''))){quote=c==='“'?'”':c==='‘'?'’':c;continue;}
      if(c==='('){depth++;continue;}
      if(c===')'){depth=Math.max(0,depth-1);if(!depth&&fieldStart.test(plain(line.slice(i+1)))){output.push(line.slice(start,i+1));start=i+1;}continue;}
      if(!depth&&(c===';'||c==='|')&&fieldStart.test(plain(line.slice(i+1)))){output.push(line.slice(start,i));start=i+1;}
    }
    output.push(line.slice(start));
    if(closed)output.push('## End profile');
  }
  return output.map(line=>{
    const cleaned=plain(line),match=fieldLine.exec(cleaned);
    if(!match)return line.trim();
    let label=match[1].replace(/\s+/g,' ').toLowerCase();
    if(/^(?:physical(?: description| form)?|appearance)$/.test(label))label='appearance';
    if(label==='personality traits')label='personality';
    if(/^(?:occupation\s*\/\s*role|role)$/.test(label))label='occupation';
    return `${label}: ${match[2]??match[3]}`;
  }).filter(Boolean);
}

function compatible(a:string,b:string){
  if(norm(a)===norm(b))return true;
  // Only an explicitly named short identity may expand to a compatible full name.
  const short=norm(a),full=norm(b);
  return !short.includes(' ')&&full.startsWith(short+' ')&&!/\b(?:of|and|the|for)\b/i.test(full);
}
function openingHead(text:string){
  let depth=0,quote='';
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(quote){if(c===quote)quote='';continue;}
    if(c==='"'||c==='“'||c==='‘'||c==="'"&&!/[\p{L}\p{N}]/u.test(text[i-1]||'')){quote=c==='“'?'”':c==='‘'?'’':c;continue;}
    if(c==='(')depth++;
    else if(c===')')depth=Math.max(0,depth-1);
    else if(!depth&&(/[,:;=]/.test(c)||c==='.'&&(/\s|$/.test(text[i+1]||''))&&!/\b(?:Dr|Mr|Mrs|Ms|St|Jr|Sr|Capt|Lt|[A-Z])$/i.test(text.slice(0,i))))return {head:text.slice(0,i).trim(),rest:text.slice(i+1).trim(),separator:c};
  }
  return {head:text.trim(),rest:'',separator:''};
}

/** A named character header belongs to the root entry only. A city's nested
 * keeper/profile must never establish the city's identity or aliases. */
export function characterProfile(lines:string[],subject:string|null,initialAliases:string[]){
  const first=plain(lines[0]||'').replace(/^\[\s*/,'').replace(/\]\s*$/,'');
  const match=characterHeading.exec(first);
  const empty={lines,subject:null as string|null,aliases:[] as string[],character:false,multiple:false};
  if(!match)return empty;
  let {head,rest,separator}=openingHead(match[1]);
  // A list of people is not an identity declaration for its first member.
  // Compact single-person demographics are a distinct, explicit convention.
  if(separator===','){
    const next=openingHead(rest).head;
    if(conciseIdentityName(next)&&!/^(?:male|female|non[- ]?binary|man|woman|boy|girl|age|aged|appears|born|gender|sex)\b/i.test(next))return empty;
  }
  const identity=readIdentity(head);
  // Role/age parentheses annotate the header; only explicitly named aliases
  // returned by readIdentity are identity evidence.
  const base=identity.name.replace(/\s*\([^()]*\)\s*$/,'').trim();
  if(!conciseIdentityName(base))return empty;
  const named=[base,...identity.aliases];
  let tail=rest;
  if(rest){
    const detail=openingHead(rest.replace(/^(?:(?:details|full name|name)\s*:\s*)+/i,''));
    const full=readIdentity(detail.head);
    if(conciseIdentityName(full.name)&&named.some(name=>[full.name,...full.aliases].some(other=>compatible(name,other)||compatible(other,name)))){
      named.push(full.name,...full.aliases);tail=detail.rest;
    }
  }
  const owners=[subject,...initialAliases].filter((name):name is string=>!!name);
  // Cleanup sometimes displays "Alias (Full Name)". Accept that spelling only
  // when this very header explicitly declares both identities.
  const declaredComposite=identity.aliases.some(alias=>norm(subject??'')===norm(`${base} (${alias})`));
  if(owners.length&&!declaredComposite&&!owners.some(owner=>named.some(name=>compatible(name,owner)||compatible(owner,name))))return empty;
  const multiple=/[,;&]|\s+and\s+/i.test(base);
  const inferred=subject??named.reduce((longest,name)=>name.length>longest.length?name:longest,base);
  const aliases=multiple?[]:[...new Map(named.filter(name=>norm(name)!==norm(inferred)).map(name=>[norm(name),name])).values()];
  const normalized=[`# ${inferred}`,...(multiple?[]:[`Name: ${base}`]),...(fieldStart.test(plain(tail))?profileLines(tail):[]),...lines.slice(1)];
  return {lines:normalized,subject:inferred,aliases,character:true,multiple};
}
