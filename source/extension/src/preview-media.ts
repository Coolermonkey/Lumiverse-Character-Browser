// Only enter shadow roots owned by the card renderer, never arbitrary host UI.
export function previewRoots(root:HTMLElement):Array<HTMLElement|ShadowRoot>{
  const roots:Array<HTMLElement|ShadowRoot>=[root];
  for(let i=0;i<roots.length&&i<32;i++){
    for(const host of roots[i].querySelectorAll('.cp-original-card')){
      if(host.shadowRoot&&roots.length<32)roots.push(host.shadowRoot);
    }
  }
  return roots;
}

export function previewArtwork(root:HTMLElement){
  return previewRoots(root).flatMap(tree=>Array.from(tree.querySelectorAll<HTMLElement>('img,[style*="url"]')));
}
