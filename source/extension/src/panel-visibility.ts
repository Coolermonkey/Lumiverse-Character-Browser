// Spindle exposes drawer activation, but no deactivation callback. Observe the
// registered root so switching drawers or closing one also lowers idle polling.
export function observePanelVisibility(root:HTMLElement,onVisible?:()=>void){
  const doc=root.ownerDocument,view=doc.defaultView;
  let intersecting:boolean|undefined;
  const observer=view?.IntersectionObserver?new view.IntersectionObserver(entries=>{
    for(const entry of entries)if(entry.target===root){
      intersecting=entry.isIntersecting;
      if(intersecting&&entry.intersectionRatio>0)onVisible?.();
    }
  }):undefined;
  observer?.observe(root);
  return {
    visible(){
      if(!root.isConnected||doc.visibilityState==='hidden')return false;
      // Check explicit visibility too: a tab activation can precede the next
      // observer delivery, and an invisible ancestor still has a layout box.
      for(let node:HTMLElement|null=root;node;node=node.parentElement){
        if(node.hidden)return false;
        const style=view?.getComputedStyle(node);
        if(style?.display==='none'||style?.visibility==='hidden'||style?.visibility==='collapse')return false;
      }
      return intersecting!==false;
    },
    activated(){intersecting=undefined;},
    dispose(){observer?.disconnect();},
  };
}
