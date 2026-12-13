export function photoZoom(viewport:HTMLElement,image:HTMLImageElement,toolbar:HTMLElement,showControls=true){
  const doc=viewport.ownerDocument,win=doc.defaultView!;
  const desktop=win.matchMedia('(min-width: 701px) and (any-hover: hover) and (any-pointer: fine)');
  const controls=doc.createElement('div');controls.className='info-photo-tools';
  const button=(label:string,text:string,run:()=>void)=>{const b=doc.createElement('button');b.type='button';b.textContent=text;b.setAttribute('aria-label',label);b.onclick=run;controls.append(b);return b;};
  const minus=button('Zoom out','−',()=>zoom(scale/1.25));
  const fit=button('Fit image','Fit',()=>reset());
  const plus=button('Zoom in','+',()=>zoom(scale*1.25));
  const percent=doc.createElement('span');percent.className='info-photo-percent';controls.append(percent);
  if(showControls)toolbar.append(controls);
  const hint=doc.createElement('p');hint.className='info-photo-hint';hint.textContent='Scroll to zoom · drag to pan';toolbar.after(hint);
  viewport.tabIndex=0;viewport.setAttribute('role','group');viewport.setAttribute('aria-label','Photo viewer');image.draggable=false;
  let ready=false,scale=1,x=0,y=0,width=0,height=0,drag:{id:number;x:number;y:number}|undefined;
  const clamp=(v:number,max:number)=>Math.max(-max,Math.min(max,v));
  function end(){
    const previous=drag;drag=undefined;
    if(previous&&viewport.hasPointerCapture?.(previous.id))viewport.releasePointerCapture(previous.id);
  }
  function paint(){
    x=clamp(x,Math.max(0,(width*scale-viewport.clientWidth)/2));
    y=clamp(y,Math.max(0,(height*scale-viewport.clientHeight)/2));
    image.style.width=width+'px';image.style.height=height+'px';
    image.style.transform=`translate(-50%,-50%) translate(${x}px,${y}px) scale(${scale})`;
    viewport.style.cursor=desktop.matches&&ready&&(width*scale>viewport.clientWidth||height*scale>viewport.clientHeight)?(drag?'grabbing':'grab'):'default';
    percent.textContent=Math.round(scale*100)+'%';
    minus.disabled=!ready||scale<=.25;plus.disabled=!ready||scale>=4;fit.disabled=!ready;
  }
  function measure(){
    controls.hidden=!showControls||!desktop.matches;hint.hidden=!desktop.matches;
    if(!desktop.matches){scale=1;x=y=0;end();}
    if(!ready||!image.naturalWidth||!image.naturalHeight)return;
    const ratio=Math.min(1,viewport.clientWidth/image.naturalWidth,viewport.clientHeight/image.naturalHeight);
    width=image.naturalWidth*ratio;height=image.naturalHeight*ratio;paint();
  }
  function reset(){end();scale=1;x=y=0;measure();}
  function zoom(next:number,clientX?:number,clientY?:number){
    if(!ready||!desktop.matches||!width||!height)return;
    const bounded=Math.max(.25,Math.min(4,next)),ratio=bounded/scale,box=viewport.getBoundingClientRect();
    // Pointer coordinates are screen CSS pixels; transforms use local pixels.
    // Lumiverse can scale the entire UI with CSS zoom.
    const px=clientX===undefined?0:(clientX-box.left-box.width/2)*(box.width?viewport.clientWidth/box.width:1);
    const py=clientY===undefined?0:(clientY-box.top-box.height/2)*(box.height?viewport.clientHeight/box.height:1);
    x=px-(px-x)*ratio;y=py-(py-y)*ratio;scale=bounded;paint();
  }
  const wheel=(event:WheelEvent)=>{
    if(!desktop.matches||!ready||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey||!event.deltaY)return;
    event.preventDefault();event.stopPropagation();
    const unit=event.deltaMode===1?16:event.deltaMode===2?viewport.clientHeight:1;
    zoom(scale*Math.exp(-Math.max(-160,Math.min(160,event.deltaY*unit))*.0025),event.clientX,event.clientY);
  };
  const down=(event:PointerEvent)=>{
    if(!desktop.matches||!ready||event.pointerType!=='mouse'||event.button!==0||viewport.style.cursor!=='grab')return;
    event.preventDefault();viewport.focus({preventScroll:true});drag={id:event.pointerId,x:event.clientX,y:event.clientY};
    viewport.setPointerCapture?.(event.pointerId);paint();
  };
  const move=(event:PointerEvent)=>{
    if(!drag||event.pointerId!==drag.id)return;
    const box=viewport.getBoundingClientRect();
    x+=(event.clientX-drag.x)*(box.width?viewport.clientWidth/box.width:1);
    y+=(event.clientY-drag.y)*(box.height?viewport.clientHeight/box.height:1);
    drag.x=event.clientX;drag.y=event.clientY;paint();
  };
  const up=()=>{end();paint();};
  const key=(event:KeyboardEvent)=>{
    if(!desktop.matches||!ready||event.ctrlKey||event.metaKey||event.altKey)return;
    if(event.key==='+'||event.key==='=')zoom(scale*1.25);
    else if(event.key==='-')zoom(scale/1.25);
    else if(event.key==='0')reset();
    else return;
    event.preventDefault();event.stopPropagation();
  };
  viewport.addEventListener('wheel',wheel,{passive:false});viewport.addEventListener('pointerdown',down);
  viewport.addEventListener('pointermove',move);viewport.addEventListener('pointerup',up);viewport.addEventListener('pointercancel',up);viewport.addEventListener('lostpointercapture',up);viewport.addEventListener('keydown',key);
  desktop.addEventListener('change',reset);
  const observer=win.ResizeObserver?new win.ResizeObserver(measure):undefined;observer?.observe(viewport);
  measure();
  return {ready(value:boolean){ready=value;reset();controls.querySelectorAll('button').forEach(b=>{if(!value)b.disabled=true;});},dispose(){
    end();observer?.disconnect();desktop.removeEventListener('change',reset);
    viewport.removeEventListener('wheel',wheel);viewport.removeEventListener('pointerdown',down);viewport.removeEventListener('pointermove',move);
    viewport.removeEventListener('pointerup',up);viewport.removeEventListener('pointercancel',up);viewport.removeEventListener('lostpointercapture',up);viewport.removeEventListener('keydown',key);
  }};
}
