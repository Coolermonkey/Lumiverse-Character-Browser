/** Attachment metadata only. A description, tag, script or failed lookup is
 * never evidence that a card has a lorebook. null means not established. */
export type LorebookPresence=boolean|null;
const object=(value:unknown):value is Record<string,any>=>!!value&&typeof value==='object'&&!Array.isArray(value);
const owns=(value:unknown,key:string)=>object(value)&&Object.prototype.hasOwnProperty.call(value,key);
const id=(value:unknown)=>typeof value==='string'?!!value.trim()&&value.length<=500:typeof value==='number'&&Number.isSafeInteger(value)&&value>0;
function attachments(value:unknown):LorebookPresence{
 if(!Array.isArray(value))return null;
 if(value.some(row=>object(row)&&row.type==='lorebook'&&id(row.id)))return true;
 // An incomplete/unknown row cannot establish that the entire list is empty.
 return value.every(row=>object(row)&&id(row.id)&&['script','advanced'].includes(row.type))?false:null;
}
function embedded(owner:unknown,key:string):LorebookPresence{
 if(!owns(owner,key))return null;
 const value=(owner as any)[key];if(value===null)return false;
 return object(value)&&value.entries!==null&&typeof value.entries==='object'?true:null;
}
function inlineBook(owner:unknown):LorebookPresence{
 const keys=['embedded_lorebook','character_book'].filter(key=>owns(owner,key));
 if(!keys.length)return null;
 const values=keys.map(key=>embedded(owner,key));
 return values.includes(true)?true:values.every(value=>value===false)?false:null;
}
const combine=(a:LorebookPresence,b:LorebookPresence):LorebookPresence=>a===true||b===true?true:a===false&&b===false?false:null;
export function janitorLorebookPresence(meta:unknown):LorebookPresence{return object(meta)?attachments(meta.scripts):null;}
export function chubLorebookPresence(node:unknown):LorebookPresence{
 if(!object(node))return null;
 const related=Array.isArray(node.related_lorebooks)?node.related_lorebooks.some(id)?true:node.related_lorebooks.length===0?false:null:null;
 return combine(related,inlineBook(node.definition));
}
export function saucepanLorebookPresence(meta:unknown):LorebookPresence{
 if(!object(meta)||!Number.isSafeInteger(meta.lorebook_count)||meta.lorebook_count<0)return null;
 return meta.lorebook_count>0;
}
export function datacatLorebookPresence(meta:unknown):LorebookPresence{
 if(!object(meta))return null;
 // Archived source attachments and an embedded card book are distinct. A
 // missing export field cannot prove absence of the other kind of attachment.
 return combine(attachments(meta.scripts),inlineBook(meta));
}
