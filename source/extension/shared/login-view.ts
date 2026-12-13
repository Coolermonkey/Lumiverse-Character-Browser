import {randomBytes,timingSafeEqual} from 'node:crypto';
import type {AccountSource} from './accounts';

export type LoginViewAccess={id:string;token:string};
export type LoginViewHook={assertActive?:()=>void;attach:(context:any)=>Promise<void>};
const sources=['janitor','chub','saucepan','datacat'];
const hostnames:Record<AccountSource,string[]>={janitor:['janitorai.com','www.janitorai.com'],chub:['chub.ai','www.chub.ai','gateway.chub.ai'],saucepan:['saucepan.ai','www.saucepan.ai'],datacat:['datacat.run','www.datacat.run']};
export function loginPageAllowed(source:AccountSource,value:string){
 if(value==='about:blank')return true;
 try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&(hostnames[source].includes(u.hostname)||u.hostname==='discord.com'&&/^\/(?:login|register|oauth2|api\/(?:v\d+\/)?(?:auth|oauth2))(?:\/|$)/.test(u.pathname)||source==='janitor'&&u.hostname.endsWith('.supabase.co'));}catch{return false;}
}
// Only visible first-party, single-line editors participate in direct touch.
type FieldRegistry={prefix:string;sequence:number;keys:WeakMap<HTMLInputElement,{id:string;type:string}>;groups:WeakMap<HTMLFormElement,number>};
async function fieldPositions(row:Session,page:any,url:string){
  if(row.form?.page!==page||row.form?.url!==url){
    await row.form?.handle.dispose().catch(()=>{});
    row.form=undefined;
    const id=randomBytes(12).toString('hex');
    const handle=await page.evaluateHandle((prefix:string)=>({prefix,sequence:0,keys:new WeakMap(),groups:new WeakMap()}),id);
    row.form={id,page,url,handle};
  }
  const form=row.form!;
  try{
    return await page.evaluate((registry:FieldRegistry)=>{
      const inputs=Array.from(document.querySelectorAll<HTMLInputElement>('input:not([disabled]):not([readonly])'));
      return inputs.filter(node=>['text','email','password','tel','search','url'].includes(node.type)).slice(0,40).flatMap(node=>{
        const rect=node.getBoundingClientRect();
        const x=Math.max(0,rect.left),y=Math.max(0,rect.top);
        const right=Math.min(innerWidth,rect.right),bottom=Math.min(innerHeight,rect.bottom);
        if(right<=x||bottom<=y||document.elementFromPoint((x+right)/2,(y+bottom)/2)!==node)return [];
        let key=registry.keys.get(node);
        if(!key||key.type!==node.type){
          key={id:registry.prefix+'-'+(++registry.sequence),type:node.type};registry.keys.set(node,key);
        }
        let group=node.form?registry.groups.get(node.form):undefined;
        if(node.form&&group===undefined){group=++registry.sequence;registry.groups.set(node.form,group);}
        return [{id:key.id,group,filled:node.value.length>0,x:x/innerWidth,y:y/innerHeight,right:right/innerWidth,bottom:bottom/innerHeight,
          password:node.type==='password',email:node.type==='email'}];
      });
    },form.handle);
  }catch(error){
    // A reload at the same URL invalidates Playwright handles from the old document.
    if(row.form===form)row.form=undefined;
    await form.handle.dispose().catch(()=>{});throw error;
  }
}
// Give the phone a continuous surface to pan. Inspect once per document;
 // never grow again from a height introduced by our own viewport adjustment.
async function fitLoginDocument(page:any){
  const height=await page.evaluate(()=>{
    const doc=document.documentElement;
    if(doc.dataset.cardPullsViewport==='ready')return 0;
    if(!document.body || document.readyState==='loading')return 0;
    const scrollers=Array.from(document.querySelectorAll<HTMLElement>('main,form,section,div')).slice(0,400);
    const nested=scrollers.reduce((extra,node)=>{
      if(node.clientHeight<100||node.clientWidth<innerWidth/2||!['auto','scroll'].includes(getComputedStyle(node).overflowY))return extra;
      return Math.max(extra,node.scrollHeight-node.clientHeight);
    },0);
    const needed=Math.max(doc.scrollHeight,document.body.scrollHeight,620+nested);
    if(needed<=620)return 0;
    doc.dataset.cardPullsViewport='ready';
    return Math.min(1800,Math.ceil(needed));
  });
  if(height&&height!==page.viewportSize()?.height)await page.setViewportSize({width:440,height});
}
type Session={form?:{id:string;page:any;url:string;handle:any};editor?:{id:string;page:any;url:string;handle:any;type:string};owner:string;source:AccountSource;access:LoginViewAccess;created:number;touched:number;context?:any;selected?:any;pageIds:Map<any,string>;frames:Map<string,{page:any;url:string;at:number}>;cached?:any;lastFrame:number;pending?:Promise<any>;input?:Promise<void>;windowAt:number;inputs:number;onCancel:()=>void};
const unavailable=()=>Error('This sign-in window is unavailable or has expired. Start sign-in again.');
export function createLoginViews(now=Date.now){
 const sessions=new Map<string,Session>();
 async function finish(id:string,canceled=false){const row=sessions.get(id);if(!row)return;sessions.delete(id);if(canceled)row.onCancel();row.frames.clear();row.cached=undefined;await row.context?.close().catch(()=>{});}
 function lookup(owner:string,access:LoginViewAccess){
  const row=typeof access?.id==='string'?sessions.get(access.id):undefined;
  if(!row||row.owner!==owner||typeof access.token!=='string'||! /^[a-f0-9]{64}$/.test(access.token)||!timingSafeEqual(Buffer.from(row.access.token),Buffer.from(access.token)))throw unavailable();
  if(now()-row.created>=600000||now()-row.touched>=120000){void finish(row.access.id,true);throw unavailable();}
  return row;
 }
 function sweep(){for(const row of sessions.values())if(now()-row.created>=600000||now()-row.touched>=120000)void finish(row.access.id,true);}
 const timer=setInterval(sweep,10000);timer.unref?.();
 function pages(row:Session){
  const open=(row.context?.pages()||[]).filter((p:any)=>!p.isClosed());
  for(const page of open)if(!row.pageIds.has(page))row.pageIds.set(page,randomBytes(12).toString('hex'));
  for(const page of row.pageIds.keys())if(!open.includes(page))row.pageIds.delete(page);
  return open.slice(-6);
 }
 async function capture(row:Session){
  const access=row.access;
  if(!row.context)return {ready:false};
  if(row.pending)return row.pending;
  row.pending=(async()=>{
   const open=pages(row);if(!open.length)return {ready:false};
   const page=open.includes(row.selected)?row.selected:open.at(-1);row.selected=page;
   const url=page.url(),allowed=loginPageAllowed(row.source,url);
   const tabs=open.map((p:any)=>({id:row.pageIds.get(p),host:p.url()==='about:blank'?'Starting…':(()=>{try{return new URL(p.url()).hostname;}catch{return 'Unavailable';}})()}));
   if(!allowed)return {ready:false,blocked:true,tabs,pageId:row.pageIds.get(page)};
   const cached=row.frames.get(row.cached?.id);
   if(cached&&cached.page===page&&cached.url===url&&now()-row.lastFrame<600)return row.cached;
   try{
    if(page.evaluate && url!=='about:blank' && hostnames[row.source].includes(new URL(url).hostname))await fitLoginDocument(page);
    if(page.url()!==url||row.selected!==page||!sessions.has(access.id))return {ready:false};
    let bytes=await page.screenshot({type:'jpeg',quality:86,scale:'device',timeout:5000});
    // A busy background can exceed one helper transfer after base64 encoding.
    // Keep text sharp on ordinary forms and send a smaller frame in that case.
    if(bytes.length>360*1024){
     if(page.url()!==url||row.selected!==page||!sessions.has(access.id))return {ready:false};
     bytes=await page.screenshot({type:'jpeg',quality:78,scale:'css',timeout:5000});
    }
    if(bytes.length>2_000_000)throw Error('Frame too large');
    if(page.url()!==url||row.selected!==page||!sessions.has(access.id))return {ready:false};
    const firstParty = url !== 'about:blank' && hostnames[row.source].includes(new URL(url).hostname);
    const fields = firstParty && page.locator ? await fieldPositions(row,page,url).catch(()=>undefined) : undefined;
    if(page.url()!==url||row.selected!==page||!sessions.has(access.id))return {ready:false};
    const viewport=page.viewportSize()||{width:440,height:620},id=randomBytes(12).toString('hex');
    row.frames.set(id,{page,url,at:now()});while(row.frames.size>4)row.frames.delete(row.frames.keys().next().value!);
    const image='data:image/jpeg;base64,'+bytes.toString('base64');
    const imageKey=cached&&cached.page===page&&cached.url===url&&row.cached?.image===image?row.cached.imageKey:id;
    row.lastFrame=now();return row.cached={ready:true,fields,formId:fields?row.form?.id:undefined,externalProvider:!firstParty&&url!=='about:blank',id,pageId:row.pageIds.get(page),tabs,width:viewport.width,height:viewport.height,image,imageKey};
   }catch{throw Error('The sign-in page is changing. Wait a moment and try again.');}
  })().finally(()=>{row.pending=undefined;});return row.pending;
 }
 async function frame(owner:string,access:LoginViewAccess&{knownImage?:string}){
  const row=lookup(owner,access);row.touched=now();
  const result=await capture(row);
  if(result.ready&&result.imageKey&&result.imageKey===access.knownImage){
   const {image,...metadata}=result;
   return {...metadata,imageUnchanged:true};
  }
  return result;
 }
 async function input(owner:string,access:LoginViewAccess,value:any){
  const row=lookup(owner,access);row.touched=now();
  if(now()-row.windowAt>=1000){row.windowAt=now();row.inputs=0;}
  if(++row.inputs>15)throw Error('Please slow down and wait for the sign-in page.');
  if(row.input)throw Error('Wait for the previous input to finish.');
  if(value?.kind==='select'){
   const page=pages(row).find((p:any)=>row.pageIds.get(p)===value.pageId);
   if(!page)throw unavailable();row.selected=page;row.cached=undefined;return;
  }
  const current=row.frames.get(value?.frameId);
  if(!current||now()-current.at>15000||current.page.isClosed()||current.page!==row.selected||current.url!==current.page.url()||!loginPageAllowed(row.source,current.url))throw Error('The page changed. Wait for the latest view, then try again.');
  const page=current.page,size=page.viewportSize()||{width:440,height:620};
  let apply:()=>Promise<void>;
  if(value.kind==='touch-focus' && /^[a-zA-Z0-9-]{1,80}$/.test(value.editorId) &&
     Number.isFinite(value.x)&&value.x>=0&&value.x<=1&&Number.isFinite(value.y)&&value.y>=0&&value.y<=1 &&
     current.url!=='about:blank' && hostnames[row.source].includes(new URL(current.url).hostname)){
    apply=async()=>{
      const previous=row.editor;row.editor=undefined;await previous?.handle.dispose();
      const x=Math.min(size.width-1,value.x*size.width),y=Math.min(size.height-1,value.y*size.height);
      const handle=await page.evaluateHandle(({x,y}:{x:number;y:number})=>document.elementFromPoint(x,y),{x,y});
      try{
        const form=row.form;
        if(!form||form.page!==page||form.url!==current.url)throw Error('Field changed');
        if(value.expectedText!==undefined&&(typeof value.expectedText!=='string'||value.expectedText.length>4096))throw Error('Invalid draft');
        const type=await handle.evaluate((node:HTMLInputElement,{registry,id,expectedText}:{registry:FieldRegistry;id:string;expectedText?:string})=>{
          const key=registry.keys.get(node);
          const matches=key&&(id===undefined?node.value.length===0:key.id===id);
          return matches&&key.type===node.type&&node.isConnected&&!node.disabled&&!node.readOnly&&
            (expectedText===undefined||node.value===expectedText)?node.type:null;
        },{registry:form.handle,id:value.fieldId,expectedText:value.expectedText});
        if(!type)throw Error('Field moved or its contents changed');
        await page.mouse.click(x,y);
        if(page.url()!==current.url||!await handle.evaluate((node:HTMLInputElement,type:string)=>node===document.activeElement&&node.type===type,type))throw Error('Field changed');
        row.editor={id:value.editorId,page,url:current.url,handle,type};
      }catch(err){await handle.dispose();throw err;}
    };
  }else if(value.kind==='touch-edit'||value.kind==='touch-enter'){
    const editor=row.editor;
    if(!editor||editor.id!==value.editorId||editor.url!==current.url||editor.page!==page)throw Error('Select the field again.');
    if(value.kind==='touch-edit' && (typeof value.text!=='string'||value.text.length>4096||/[\x00-\x1f\x7f]/.test(value.text)))throw Error('Unsupported sign-in input.');
    apply=async()=>{
      if(!await editor.handle.evaluate((node:HTMLInputElement,type:string)=>node.isConnected&&!node.readOnly&&!node.disabled&&document.activeElement===node&&node.type===type,editor.type))throw Error('Field changed');
      if(value.kind==='touch-enter')await editor.handle.press('Enter',{timeout:1500});
      else await editor.handle.fill(value.text,{timeout:1500});
    };
  }else if(value.kind==='tap'&&Number.isFinite(value.x)&&value.x>=0&&value.x<=1&&Number.isFinite(value.y)&&value.y>=0&&value.y<=1)apply=()=>page.mouse.click(Math.min(size.width-1,value.x*size.width),Math.min(size.height-1,value.y*size.height));
  else if(value.kind==='scroll'&&Number.isFinite(value.delta)&&Math.abs(value.delta)<=1200)apply=()=>page.mouse.wheel(0,value.delta);
  else throw Error('Unsupported sign-in input.');
  row.input=(async()=>{try{await apply();}catch(cause){throw Error('Could not send input to the sign-in page. Try again.',{cause});}finally{row.cached=undefined;}})().finally(()=>{row.input=undefined;});await row.input;
 }
 return {
  create(owner:string,source:AccountSource,onCancel=()=>{}){
   sweep();if(!owner||!sources.includes(source))throw unavailable();
   if(sessions.size>=8||[...sessions.values()].some(row=>row.owner===owner))throw Error('Finish or cancel your existing sign-in window first.');
   const access={id:randomBytes(24).toString('hex'),token:randomBytes(32).toString('hex')};
   const row:Session={owner,source,access,onCancel,created:now(),touched:now(),pageIds:new Map(),frames:new Map(),lastFrame:0,windowAt:now(),inputs:0};sessions.set(access.id,row);
   const hook:LoginViewHook={assertActive:()=>{if(!sessions.has(access.id))throw unavailable();},attach:async context=>{
    if(!sessions.has(access.id)){await context.close().catch(()=>{});throw unavailable();}
    // Cancellation and the login worker's finally block can close concurrently.
    // Camoufox's launcher cleanup must run once for this context.
    const close=context.close.bind(context);let closing:Promise<void>|undefined;
    context.close=()=>closing??=(async()=>{await close();})();
    row.context=context;context.on('page',(page:any)=>{row.selected=page;row.cached=undefined;void page.setViewportSize({width:440,height:620}).catch(()=>{});});
    for(const page of context.pages())await page.setViewportSize({width:440,height:620});
   }};
   return {access,hook,finish:()=>finish(access.id)};
  },frame,input,
  async cancel(owner:string,access:LoginViewAccess){lookup(owner,access);await finish(access.id,true);return {canceled:true};},
  sweep,
  async dispose(){clearInterval(timer);await Promise.all([...sessions.keys()].map(id=>finish(id)));}
 };
}
