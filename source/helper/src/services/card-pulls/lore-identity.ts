import {isLoreWrapperTag} from './lore-boundaries';

/** Classification view only; never use this text as the saved entry content. */
export function identityView(content:string){
 return content.replace(/^(?:[ \t]*>[ \t]*)+/gm,'').replace(/\*\*|__/g,'').trim();
}

/** Explicit first-line identity fields, including Markdown label decoration. */
export function loreIdentity(content:string){
 const text=identityView(content),line=text.split(/\r?\n/)[0].replace(/^\[\s*/,'');
 const field=line.match(/^(?:full\s+name|character(?:\s+name)?|name|npc)\s*(?:[:=]\s*([^;|\r\n]{1,160})|\(([^()\r\n]{1,160})\))\s*$/i);
 if(!field)return;
 const name=(field[1]||field[2]).replace(/\]\s*$/,'').replace(/^["“']|["”']$/g,'').trim();
 if(!name||/[.!?]$/.test(name))return;
 // An explicit epithet is one person's title, not a second character.
 const titled=name.match(/^([^,;&]+),\s+the\s+([\p{Lu}][\p{L}'’ -]{1,60})$/u);
 const keys=titled?[titled[1].trim(),titled[2].trim()]:name.split(/\s+(?:and|&)\s+|,\s*/i);
 return {name,keys,singleTitled:!!titled};
}

/** Wrapper labels supply a topic; the explicit opening label can refine it. */
export function wrapperIdentity(content:string){
 const text=content.trim(),match=text.match(/^<([a-z][\w-]{0,79})>\s*\r?\n([\s\S]*)/i);
 if(!match||!isLoreWrapperTag(match[1])||!match[2].trimEnd().toLowerCase().endsWith(`</${match[1].toLowerCase()}>`))return;
 let name=match[1].replace(/[_-]+/g,' '),keys=[name];
 const opening=match[2].split(/\r?\n/).find(line=>line.trim())?.trim().replace(/^[-*+]\s+/,'')||'';
 const label=opening.match(/^([\p{Lu}][\p{L}\p{N}'’ ,&-]{1,79}):/u)?.[1];
 const ordinal=label?.match(/^([^,]+),\s+((?:First|Second|Third|Fourth|Fifth|Sixth|Seventh|Eighth|Ninth|Tenth)\s+\p{Lu}[\p{L} -]+)$/u);
 if(label&&(label.replace(/\s/g,'').toLowerCase()===name.replace(/\s/g,'').toLowerCase()||ordinal)){
  name=label;
  // The specific ordinal title is a better trigger than an abstract word
  // such as Despair or Doubt; keep that name in the displayed entry title.
  keys=ordinal?[ordinal[2]]:[label];
 }
 return {name,keys};
}
