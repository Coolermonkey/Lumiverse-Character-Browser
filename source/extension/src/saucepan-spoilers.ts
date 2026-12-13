const inlineTags = new Set('A B DEL EM FONT I INS KBD MARK S SMALL SPAN STRONG SUB SUP U'.split(' '));
const opaqueTags = new Set('BR CODE IMG PICTURE SVG'.split(' '));
type Marker = {node: Text; offset: number; length: number};
type Pair = {open: Marker; close: Marker};

function spoilerControl(doc: Document, block=false) {
  const wrap = doc.createElement(block?'div':'span');
  wrap.className = 'cp-spoiler';
  const label = doc.createElement('label');
  const check = doc.createElement('input');
  check.type = 'checkbox';
  check.setAttribute('aria-label','Reveal spoiler');
  const caption = doc.createElement('span');
  caption.className = 'cp-spoiler-label';
  caption.textContent = 'Spoiler';
  const hide = doc.createElement('span');
  hide.className = 'cp-spoiler-label cp-spoiler-hide';
  hide.textContent = 'Hide spoiler';
  label.append(check,caption,hide);
  const body = doc.createElement(block?'div':'span');
  body.className = 'cp-spoiler-body';
  wrap.append(label,body);
  return {wrap,body};
}

// Work on sanitized inline content before attaching it to the preview. Formatting
// and links can span the delimiters, but code samples keep their literal syntax.
export function saucepanSpoilers(root: HTMLElement) {
  const doc = root.ownerDocument;
  let remaining = 128;
  // Markdown may split a single spoiler into sibling paragraphs. Move the
  // intervening formatted content into one disclosure before handling inline
  // pairs. Work backwards so earlier text offsets remain valid.
  function bridgeParagraphs() {
    const paragraphs=Array.from(root.querySelectorAll('p'));
    let pending:Marker|undefined, first:Element|undefined;
    const across:{open:Marker;close:Marker;first:Element;last:Element}[]=[];
    for(const p of paragraphs){
      const walker=doc.createTreeWalker(p,4);
      let atStart=true;
      while(walker.nextNode()){
        const node=walker.currentNode as Text;
        if(node.parentElement?.closest('pre,code,summary')){atStart=false;continue;}
        const str=node.data;
        for(const m of str.matchAll(/>!|!<|!/g)){
          const offset=m.index!;
          const implicit=atStart && /^\s*$/.test(str.slice(0,offset)) && m[0]==='!' && !!p.closest('blockquote');
          if(!pending && (m[0]==='>!' || implicit)){pending={node,offset,length:m[0].length};first=p;}
          else if(m[0]==='!<'&&pending){
            if(first && first!==p)across.push({open:pending,close:{node,offset,length:2},first,last:p});
            pending=undefined;first=undefined;
          }
          atStart=false;
        }
        if(str.trim())atStart=false;
      }
    }
    // In an exceptionally dense card, a single collapsed block bounds the
    // number of controls while keeping every marked passage out of sight.
    if(across.length>remaining){
      const all=spoilerControl(doc,true);all.body.append(...Array.from(root.childNodes));root.append(all.wrap);return;
    }
    for(const pair of across.reverse()){
      const {open,close}=pair;
      const range=doc.createRange();
      range.setStart(open.node,open.offset);range.setEnd(close.node,close.offset+close.length);
      const common=range.commonAncestorContainer;
      let left:Node=open.node,right:Node=close.node;
      while(left.parentNode!==common)left=left.parentNode!;
      while(right.parentNode!==common)right=right.parentNode!;
      // Only transform paragraph and quotation flows. Leave unrelated widgets,
      // lists and section boundaries under their normal renderer.
      if(!['P','BLOCKQUOTE'].includes(left.nodeName)||!['P','BLOCKQUOTE'].includes(right.nodeName))continue;
      const after=doc.createRange();after.setStart(close.node,close.offset+close.length);after.setEndAfter(right);
      const tail=after.extractContents();
      const tailFirst=tail.firstChild;
      close.node.deleteData(close.offset,close.length);
      range.setStart(open.node,open.offset+open.length);range.setEndAfter(right);
      const box=spoilerControl(doc,true);
      box.body.append(range.extractContents());
      open.node.deleteData(open.offset,open.length);
      left.parentNode!.insertBefore(tail,left.nextSibling);
      left.parentNode!.insertBefore(box.wrap,left.nextSibling);
      for(const edge of [left,tailFirst])if(edge?.nodeType===1 && !edge.textContent?.trim() && !(edge as Element).querySelector('img,svg,hr'))edge.parentNode?.removeChild(edge);
      remaining--;
    }
  }
  function processRun(nodes: Node[], quoted: boolean) {
    if (!nodes.length) return;
    const pairs: Pair[] = [];
    let open: Marker | undefined;
    let lineStart = true;
    function scan(node: Node) {
      if (node.nodeType === 3) {
        const str = (node as Text).data;
        // Markdown consumes the leading '>' when a line starts with '>!'.
        const tokens = quoted ? /[\n]|>!|!<|!/g : /[\n]|>!|!</g;
        let last = 0;
        for (const match of str.matchAll(tokens)) {
          const offset = match.index!;
          if (/\S/.test(str.slice(last,offset))) lineStart = false;
          const token = match[0];
          const marker = {node:node as Text,offset,length:token.length};
          if (token === '!<' && open) {
            pairs.push({open,close:marker});open=undefined;
          } else if (!open && (token === '>!' || (quoted && token==='!' && lineStart))) open=marker;
          lineStart = token === '\n';last = offset+token.length;
          if (pairs.length > remaining) return;
        }
        if (/\S/.test(str.slice(last))) lineStart=false;
      } else if (inlineTags.has((node as Element).tagName)) {
        for (const child of node.childNodes) {scan(child);if(pairs.length>remaining)break;}
      } else lineStart=(node as Element).tagName==='BR';
    }
    for (const node of nodes) {scan(node);if(pairs.length>remaining)break;}
    if (!pairs.length) return;
    if (pairs.length>remaining) {
      const collapsed=spoilerControl(doc);
      nodes[0].parentNode!.insertBefore(collapsed.wrap,nodes[0]);
      collapsed.body.append(...nodes);remaining=0;return;
    }
    remaining-=pairs.length;
    const boundaries=new Map<Text, {offset:number;length:number;opening:boolean}[]>();
    for(const pair of pairs)for(const [marker,opening] of [[pair.open,true],[pair.close,false]] as const){
      const list=boundaries.get(marker.node)||[];
      list.push({...marker,opening});boundaries.set(marker.node,list);
    }
    const out=doc.createDocumentFragment();
    const anchor=doc.createComment('spoiler');
    nodes[0].parentNode!.insertBefore(anchor,nodes[0]);
    let dest: Node=out;
    const ancestors: Element[]=[];
    let copies: Element[]=[];
    function target(): Node {
      while(copies.length<ancestors.length){
        const clone=ancestors[copies.length].cloneNode(false) as Element;
        (copies.at(-1)||dest).appendChild(clone);copies.push(clone);
      }
      return copies.at(-1)||dest;
    }
    function write(node: Node) {
      if(node.nodeType===3){
        const markers=boundaries.get(node as Text);
        if(!markers){target().appendChild(node);return;}
        const str=(node as Text).data;let last=0;
        for(const marker of markers){
          if(marker.offset>last)target().appendChild(doc.createTextNode(str.slice(last,marker.offset)));
          if(marker.opening){
            const spoiler=spoilerControl(doc);out.append(spoiler.wrap);dest=spoiler.body;
          }else dest=out;
          copies=[];last=marker.offset+marker.length;
        }
        if(last<str.length)target().appendChild(doc.createTextNode(str.slice(last)));
      }else if(inlineTags.has((node as Element).tagName)&&node.hasChildNodes()){
        ancestors.push(node as Element);
        for(const child of Array.from(node.childNodes))write(child);
        ancestors.pop();copies.length=Math.min(copies.length,ancestors.length);
      }else target().appendChild(node);
    }
    for(const node of nodes)write(node);
    for(const node of nodes)if(node.parentNode===anchor.parentNode)node.parentNode!.removeChild(node);
    anchor.replaceWith(out);
  }
  function visit(parent: Element) {
    const quoted=!!parent.closest('blockquote');
    let run: Node[]=[];
    for(const child of Array.from(parent.childNodes)){
      const tag=(child as Element).tagName;
      if(child.nodeType===3 || inlineTags.has(tag) || opaqueTags.has(tag)){run.push(child);continue;}
      processRun(run,quoted);run=[];
      if(child.nodeType===1 && !(child as Element).classList.contains('cp-spoiler') && !['PRE','SUMMARY','INPUT','BUTTON'].includes(tag))visit(child as Element);
    }
    processRun(run,quoted);
  }
  bridgeParagraphs();
  visit(root);
}
