import {copyOrnamentAttribute} from './card-ornament';
const ns='http://www.w3.org/2000/svg';
const shapes=new Set(['g','path','rect','circle','ellipse','line','polygon','polyline']);
const numeric=/^-?(?:\d+\.?\d*|\.\d+)$/;
const bounded=(value:string,min:number,max:number)=>numeric.test(value)&&+value>=min&&+value<=max;
const fraction=(value:string)=>value.endsWith('%')?bounded(value.slice(0,-1),0,100):bounded(value,0,1);
const clock=(value:string,min:number)=>/^(?:\d+\.?\d*|\.\d+)(?:ms|s)$/.test(value)&&
  parseFloat(value)/(value.endsWith('ms')?1000:1)>=min&&parseFloat(value)/(value.endsWith('ms')?1000:1)<=600;

// Rebuild image-only SVG geometry, local gradients and numeric motion. Never
// adopt source SVG nodes, CSS, links, event timings or external resource inputs.
export function originalSvgImage(value:string,doc:Document,motion=true):string|null{
 const header=/^data:image\/svg\+xml(?:;utf8|;charset=utf-8)?,/i.exec(value);
 if(!header||value.length>65536)return null;
 let markup:string;try{markup=decodeURIComponent(value.slice(header[0].length)).trim();}catch{return null;}
 if(markup.length>24000||!/^<svg(?:\s|>)/.test(markup)||/<[!?]/.test(markup))return null;
 const template=doc.createElement('template');template.innerHTML=markup;
 const source=template.content.firstElementChild;
 if(template.content.childElementCount!==1||source?.namespaceURI!==ns||source.localName!=='svg')return null;
 // The existing tiny static-tile renderer owns the noise-filter exception.
 if(source.querySelector('filter,feTurbulence'))return null;
 const view=(source.getAttribute('viewBox')||'').trim().split(/[ ,]+/);
 if(view.length!==4||!view.every(v=>bounded(v,-4096,4096))||+view[2]<=0||+view[3]<=0)return null;
 const root=doc.createElementNS(ns,'svg');root.setAttribute('xmlns',ns);root.setAttribute('viewBox',view.join(' '));
 const aspect=source.getAttribute('preserveAspectRatio')||'';
 if(/^(?:none|x(?:Min|Mid|Max)Y(?:Min|Mid|Max)(?: (?:meet|slice))?)$/.test(aspect))root.setAttribute('preserveAspectRatio',aspect);
 const gradients=new Map<string,string>();
 for(const gradient of source.querySelectorAll('defs > linearGradient[id],defs > radialGradient[id]')){
   if(gradients.size>=16)break;
   const id=gradient.id;if(/^[\w-]{1,64}$/.test(id)&&!gradients.has(id))gradients.set(id,'paint-'+gradients.size);
 }
 function attributes(from:Element,to:SVGElement){
   for(const attr of Array.from(from.attributes).slice(0,32)){
     const {name,value}=attr;
     if((name==='fill'||name==='stroke')&&/^url\(#[\w-]+\)$/.test(value)){
       const id=gradients.get(value.slice(5,-1));if(id)to.setAttribute(name,'url(#'+id+')');
     }else if(name==='stroke-dasharray'&&value.split(/[ ,]+/).length<=16&&value.split(/[ ,]+/).every(v=>bounded(v,0,8192)))to.setAttribute(name,value);
     else if(name==='stroke-dashoffset'&&bounded(value,-8192,8192))to.setAttribute(name,value);
     else if(name==='vector-effect'&&value==='non-scaling-stroke')to.setAttribute(name,value);
     else copyOrnamentAttribute(to,name,value);
   }
 }
 attributes(source,root);
 const defs=doc.createElementNS(ns,'defs');
 for(const [id,local] of gradients){
   const sourceGradient=Array.from(source.querySelectorAll('defs > linearGradient[id],defs > radialGradient[id]')).find(g=>g.id===id)!;
   const gradient=doc.createElementNS(ns,sourceGradient.localName);gradient.id=local;
   for(const name of ['x1','x2','y1','y2','cx','cy','r','fx','fy']){
     const value=sourceGradient.getAttribute(name)||'';if(fraction(value))gradient.setAttribute(name,value);
   }
   for(const stop of Array.from(sourceGradient.children).filter(s=>s.localName==='stop').slice(0,24)){
     const offset=stop.getAttribute('offset')||'';if(!fraction(offset))continue;
     const copy=doc.createElementNS(ns,'stop');copy.setAttribute('offset',offset);
     const color=doc.createElementNS(ns,'rect');copyOrnamentAttribute(color,'fill',stop.getAttribute('stop-color')||'');
     if(color.hasAttribute('fill'))copy.setAttribute('stop-color',color.getAttribute('fill')!);
     const opacity=stop.getAttribute('stop-opacity')||'';if(bounded(opacity,0,1))copy.setAttribute('stop-opacity',opacity);
     gradient.append(copy);
   }
   if(gradient.children.length)defs.append(gradient);
 }
 if(defs.children.length)root.append(defs);
 let visited=0,copied=0,animations=0;
 function animate(from:Element,into:SVGElement){
   if(!motion||++animations>64||!shapes.has(into.localName))return;
   const transform=from.localName==='animateTransform',attribute=from.getAttribute('attributeName'),type=from.getAttribute('type')||'';
   if(transform?attribute!=='transform'||!['translate','scale','rotate'].includes(type):!['opacity','fill-opacity','stroke-opacity','stroke-dashoffset'].includes(attribute||''))return;
   const valid=(value:string)=>{
     if(!transform)return bounded(value,attribute==='stroke-dashoffset'?-8192:0,attribute==='stroke-dashoffset'?8192:1);
     const values=value.trim().split(/[ ,]+/),limit=type==='scale'?16:2048;
     return (type==='rotate'?[1,3]:[1,2]).includes(values.length)&&values.every(v=>bounded(v,-limit,limit));
   };
   const values=from.getAttribute('values'),start=from.getAttribute('from'),end=from.getAttribute('to');
   if(values?values.length>2000||values.split(';').length>32||!values.split(';').every(valid):start===null||end===null||!valid(start)||!valid(end))return;
   const duration=from.getAttribute('dur')||'',begin=from.getAttribute('begin')||'0s',repeat=from.getAttribute('repeatCount')||'1';
   if(!clock(duration,.1)||!clock(begin,0)||!(repeat==='indefinite'||bounded(repeat,1,100)))return;
   const node=doc.createElementNS(ns,from.localName);node.setAttribute('attributeName',attribute!);
   if(transform)node.setAttribute('type',type);
   if(values)node.setAttribute('values',values);else{node.setAttribute('from',start!);node.setAttribute('to',end!);}
   node.setAttribute('dur',duration);node.setAttribute('begin',begin);node.setAttribute('repeatCount',repeat);
   into.append(node);
 }
 function copy(from:Element,into:SVGElement,depth:number){
   for(const child of from.children){
     if(++visited>256||depth>16)return;
     if(child.namespaceURI!==ns)continue;
     if(child.localName==='animate'||child.localName==='animateTransform'){animate(child,into);continue;}
     if(!shapes.has(child.localName))continue;
     const node=doc.createElementNS(ns,child.localName);attributes(child,node);copy(child,node,depth+1);into.append(node);copied++;
   }
 }
 copy(source,root,0);
 if(!copied||visited>256)return null;
 return 'data:image/svg+xml,'+encodeURIComponent(root.outerHTML);
}
