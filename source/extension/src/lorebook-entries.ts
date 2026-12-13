// A read-only presentation of the export already supplied for this attachment.
// Preserve the original string, including unknown fields, for the Raw JSON view.
type Row = Record<string, unknown>;
const record=(v:unknown):v is Row=>!!v&&typeof v==='object'&&!Array.isArray(v);
function readRows(raw:string):Row[]|undefined{
 let data:unknown;
 try{data=JSON.parse(raw);}catch{return;}
 let rows:unknown=Array.isArray(data)?data:record(data)?data.entries:undefined;
 if(record(rows))rows=Object.values(rows);
 if(Array.isArray(rows)&&rows.every(row=>record(row)&&typeof(row.content??row.text)==='string'))return rows;
}
const keys=(v:unknown):string[]=>(Array.isArray(v)?v:typeof v==='string'?v.split(','):[]).filter((s):s is string=>typeof s==='string'&&!!s.trim()).map(s=>s.trim());
const named=(...values:unknown[])=>values.find((s):s is string=>typeof s==='string'&&!!s.trim())?.trim();

export function mountLorebookEntries(panel:HTMLElement,raw:string){
 const doc=panel.ownerDocument;
 function add<K extends keyof HTMLElementTagNameMap>(parent:HTMLElement,tag:K,text='',cls=''){
  const el=doc.createElement(tag);if(text)el.textContent=text;if(cls)el.className=cls;parent.append(el);return el;
 }
 function source(parent:HTMLElement){
  const pre=add(parent,'pre','','lorebook-raw');pre.tabIndex=0;pre.setAttribute('aria-label','Raw lorebook JSON');
  if(raw.length>16000){pre.textContent=raw;return;}
  let end=0;
  for(const m of raw.matchAll(/"(?:[^"\\]|\\.)*"(\s*:)?/g)){
   pre.append(doc.createTextNode(raw.slice(end,m.index)));
   add(pre,'span',m[0],m[1]?'lb-json-key':'lb-json-string');end=m.index!+m[0].length;
  }
  pre.append(doc.createTextNode(raw.slice(end)));
 }
 const rows=readRows(raw);
 if(!rows){add(panel,'p','This format can be viewed as raw JSON.','muted');source(panel);return;}
 const tools=add(panel,'div','','lb-entry-tools');
 add(tools,'strong',rows.length+' '+(rows.length===1?'entry':'entries'));
 const group=add(tools,'div','','lb-entry-switch');group.setAttribute('role','group');group.setAttribute('aria-label','Lorebook data view');
 const entryBtn=add(group,'button','Entries'),rawBtn=add(group,'button','Raw JSON');
 entryBtn.type=rawBtn.type='button';
 const list=add(panel,'div','','lb-entry-list'),rawPanel=add(panel,'div');
 function mode(json:boolean){
  list.hidden=json;rawPanel.hidden=!json;
  entryBtn.setAttribute('aria-pressed',String(!json));rawBtn.setAttribute('aria-pressed',String(json));
  if(json&&!rawPanel.firstChild)source(rawPanel);
 }
 entryBtn.onclick=()=>mode(false);rawBtn.onclick=()=>mode(true);
 const renderEntry=(r:Row,index:number)=>{
  const primary=keys(r.key??r.keys??r.keywords??r.keysRaw);
  const title=named(r.name,r.title,r.comment)??primary[0]??('Entry '+(index+1));
  const d=add(list,'details','','lb-entry'),s=add(d,'summary');
  add(s,'span',String(index+1).padStart(2,'0'),'lb-entry-num').setAttribute('aria-hidden','true');
  const heading=add(s,'span','','lb-entry-heading');add(heading,'strong',title);
  if(named(r.group))add(heading,'small',named(r.group));
  const tail=add(s,'span','','lb-entry-tail');
  if(r.disable===true||r.disabled===true||r.enabled===false)add(tail,'span','Disabled','lb-entry-state');
  add(tail,'span','','lb-entry-caret').setAttribute('aria-hidden','true');
  let ready=false;
  function body(){
   if(ready||!d.open)return;ready=true;
   const el=add(d,'div','','lb-entry-body');add(el,'p',(r.content??r.text) as string,'lb-entry-prose');
   function field(label:string,tokens:string[]){
    if(!tokens.length)return;
    const meta=add(el,'div','','lb-entry-meta');add(meta,'span',label);
    // A single source field can contain thousands of triggers. Keep the list accessible without creating a node per trigger.
    if(tokens.length>48)add(meta,'span',tokens.join(', '),'lb-entry-key');
    else for(const token of tokens)add(meta,'span',token,'lb-entry-key');
   }
   field('Trigger words',primary);field('Secondary triggers',keys(r.keysecondary??r.secondary_keys??r.keySecondary));
   if(r.constant===true)add(el,'small','Always active','lb-entry-rule');
   if(typeof r.probability==='number'&&r.probability>=0&&r.probability<=100&&r.useProbability!==false){
    const percent=typeof r.useProbability!=='boolean'&&r.probability<=1?r.probability*100:r.probability;
    add(el,'small','Chance '+Number(percent.toFixed(4))+'%','lb-entry-rule');
   }
  }
  d.addEventListener('toggle',body);if(index===0){d.open=true;body();}
 };
 if(!rows.length)add(list,'p','This lorebook has no entries.','muted');
 let shown=0;
 function appendBatch(){
  const start=shown;shown=Math.min(start+40,rows!.length);
  for(let i=start;i<shown;i++)renderEntry(rows![i],i);
  if(shown<rows!.length){
   const more=add(list,'button','Show more entries ('+(rows!.length-shown)+' remaining)');more.type='button';
   const next=shown;
   more.onclick=()=>{more.remove();appendBatch();list.querySelectorAll('summary')[next]?.focus();};
  }
 }
 appendBatch();mode(false);
}
