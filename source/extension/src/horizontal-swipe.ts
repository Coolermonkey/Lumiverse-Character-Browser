/** A horizontal swipe pages once on release. Vertical reading and pinch zoom stay native. */
export function onHorizontalSwipe(surface:HTMLElement,onSwipe:(step:number)=>void){
  const selectedText=()=>!!surface.ownerDocument.getSelection()?.toString();
  let swipe:{id:number;x:number;y:number;at:number}|null=null;
  surface.addEventListener('touchstart',event=>{
    if(event.touches.length!==1||selectedText()||(surface.ownerDocument.defaultView?.visualViewport?.scale??1)>1){swipe=null;return;}
    const target=event.target as HTMLElement;
    // Links, disclosures, code/table scrollers and text selection retain their
    // own gestures. Two-finger zoom and ordinary vertical reading remain native.
    if(target.closest('a,button,input,textarea,select,summary,pre,table,.cp-swipe-gallery,[contenteditable]')){swipe=null;return;}
    for(let node:HTMLElement|null=target;node&&node!==surface;node=node.parentElement){
      if(node.scrollWidth>node.clientWidth+2&&/auto|scroll/.test(getComputedStyle(node).overflowX)){swipe=null;return;}
    }
    const touch=event.touches[0];swipe={id:touch.identifier,x:touch.clientX,y:touch.clientY,at:performance.now()};
  },{passive:true});
  surface.addEventListener('touchmove',event=>{
    if(!swipe)return;
    if(event.touches.length!==1||selectedText()||performance.now()-swipe.at>900){swipe=null;return;}
    const touch=event.touches[0];if(touch.identifier!==swipe.id){swipe=null;return;}
    const dx=Math.abs(touch.clientX-swipe.x),dy=Math.abs(touch.clientY-swipe.y);
    if(dy>12&&dy>dx){swipe=null;return;}
    if(dx>12&&dx>dy*1.5){if(event.cancelable)event.preventDefault();else swipe=null;}
  },{passive:false});
  surface.addEventListener('touchcancel',()=>{swipe=null;},{passive:true});
  surface.addEventListener('touchend',event=>{
    const gesture=swipe;swipe=null;
    if(!gesture||event.touches.length||performance.now()-gesture.at>900||selectedText())return;
    const touch=[...event.changedTouches].find(t=>t.identifier===gesture.id);if(!touch)return;
    const dx=touch.clientX-gesture.x,dy=touch.clientY-gesture.y;
    if(Math.abs(dx)>=50&&Math.abs(dx)>Math.abs(dy)*1.5)onSwipe(dx<0?1:-1);
  },{passive:true});
}
