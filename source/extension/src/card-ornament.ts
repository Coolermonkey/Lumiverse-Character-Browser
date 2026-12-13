const svgNS = 'http://www.w3.org/2000/svg';
const shapes = new Set(['g','path','circle','ellipse','rect','line','polygon','polyline','title']);
const geometry = new Set('x y x1 x2 y1 y2 cx cy rx ry r width height'.split(' '));
const number = /^-?(?:\d+\.?\d*|\.\d+)$/;
const paint = /^(?:none|currentcolor|transparent|#[\da-f]{3,8}|[a-z]{1,20}|rgba?\([\d\s,.%/]+\)|hsla?\([\d\s,.%/]+\))$/i;
export {copyAttribute as copyOrnamentAttribute};

function copyAttribute(target: SVGElement, name: string, value: string) {
  if (value.length > 1800) return;
  let keep = false;
  if (geometry.has(name)) keep = number.test(value) && Math.abs(+value) <= 2048;
  else if (name === 'fill' || name === 'stroke' || name === 'color') keep = paint.test(value);
  else if (name === 'stroke-width') keep = number.test(value) && +value >= 0 && +value <= 32;
  else if (/^(opacity|fill-opacity|stroke-opacity)$/.test(name)) keep = number.test(value) && +value >= 0 && +value <= 1;
  else if (name === 'stroke-dasharray') keep = value.split(/[ ,]+/).length <= 12 && value.split(/[ ,]+/).every(x => number.test(x) && +x >= 0 && +x <= 100);
  else if (name === 'stroke-linejoin') keep = /^(round|bevel|miter)$/.test(value);
  else if (name === 'stroke-linecap') keep = /^(round|butt|square)$/.test(value);
  else if (name === 'fill-rule') keep = /^(nonzero|evenodd)$/.test(value);
  else if (name === 'transform') {
    const match = /^(rotate|translate|scale)\(([^()]*)\)$/.exec(value);
    const args = match ? match[2].trim().split(/[ ,]+/) : [];
    const limit = match?.[1] === 'scale' ? 8 : 2048;
    keep = !!match && args.every(n => number.test(n) && Math.abs(+n) <= limit) &&
      (match[1] === 'rotate' ? (args.length === 1 || args.length === 3) : (args.length === 1 || args.length === 2));
  }
  else if (name === 'points' || name === 'd') {
    const tokens = value.match(/-?(?:\d+\.?\d*|\.\d+)|[A-Za-z]|[,\s]+/g) || [];
    keep = tokens.length <= 300 && tokens.join('') === value && tokens.every(t =>
      number.test(t) ? Math.abs(+t) <= 2048 : /^[,\s]+$/.test(t) || (name === 'd' && /^[MmLlHhVvCcSsQqTtAaZz]$/.test(t)));
  }
  if (keep) target.setAttribute(name, value);
}

// Rebuild small static geometry. URLs, foreign namespaces, and unknown subtrees
// are never copied. A large illustration is outside this badge renderer.
export function staticOrnament(source: Element, document: Document, tile=false): SVGSVGElement | null {
  const view = (source.getAttribute('viewBox') || '').trim().split(/[ ,]+/);
  const size = (name: string) => {
    const v = (source.getAttribute(name) || '').replace(/px$/, '');
    return number.test(v) && +v > 0 && +v <= 160 ? +v : 0;
  };
  const width = size('width'), height = size('height');
  const validView = view.length === 4 && view.every(v => number.test(v) && Math.abs(+v) <= 2048) && +view[2]>0 && +view[3]>0;
  if (!validView && !(width && height)) return null;
  const root = document.createElementNS(svgNS, 'svg');
  root.setAttribute('viewBox', validView ? view.join(' ') : `0 0 ${width} ${height}`);
  root.setAttribute('width', String(width || (validView ? Math.min(+view[2], 64) : 32)));
  root.setAttribute('height', String(height || (validView ? Math.min(+view[3], 64) : 32)));
  function inlinePaint(from: Element, to: SVGElement) {
    const style = (from as SVGElement).style;
    if (!style) return;
    for (const prop of ['fill','stroke','color','stroke-width','opacity','stroke-linecap','stroke-linejoin']) {
      const value = style.getPropertyValue(prop);
      if (value) copyAttribute(to, prop, value);
    }
  }
  for (const attr of ['fill','stroke','color','stroke-width']) {
    const value = source.getAttribute(attr);
    if (value) copyAttribute(root, attr, value);
  }
  inlinePaint(source,root);
  // A small isolated tile may reference its own single noise primitive.
  // Build the graph locally so a paint attribute cannot address other assets.
  let noiseId='';
  const noise=tile?source.querySelector('filter[id] > feTurbulence:only-child'):null;
  if(noise&&width&&height&&width<=160&&height<=160){
    const id=noise.parentElement!.id,freq=noise.getAttribute('baseFrequency')||'0',oct=noise.getAttribute('numOctaves')||'1';
    if(/^[\w-]{1,60}$/.test(id)&&/^\d*\.?\d+$/.test(freq)&&+freq>0&&+freq<=1&&/^[1-3]$/.test(oct)){
      const filter=document.createElementNS(svgNS,'filter'),grain=document.createElementNS(svgNS,'feTurbulence');
      filter.id='tile-grain';noiseId=id;
      grain.setAttribute('baseFrequency',freq);grain.setAttribute('numOctaves',oct);
      if(noise.getAttribute('type')==='fractalNoise')grain.setAttribute('type','fractalNoise');
      if(noise.getAttribute('stitchTiles')==='stitch')grain.setAttribute('stitchTiles','stitch');
      filter.append(grain);root.append(filter);
    }
  }
  let visited = 0, shapesCopied = 0;
  function copy(parent: Element, into: SVGElement, depth: number) {
    for (const child of parent.children) {
      if (++visited > 64 || depth > 8) return;
      if (child.namespaceURI !== svgNS || !shapes.has(child.localName)) continue;
      const shape = document.createElementNS(svgNS, child.localName);
      if (child.localName === 'title') shape.textContent = (child.textContent || '').slice(0,120);
      else {
        for (const attr of Array.from(child.attributes).slice(0,24)) copyAttribute(shape, attr.name, attr.value);
        if(noiseId&&child.getAttribute('filter')==='url(#'+noiseId+')')shape.setAttribute('filter','url(#tile-grain)');
        inlinePaint(child,shape);
        if (child.localName === 'g') copy(child, shape, depth + 1);
        else shapesCopied++;
      }
      into.append(shape);
    }
  }
  copy(source, root, 0);
  if (!shapesCopied || visited > 64) return null;
  if (root.querySelector('title')) root.setAttribute('role','img');
  else root.setAttribute('aria-hidden','true');
  return root;
}

// A CSS tile can use the same static shapes as an inline badge. Serialize
// only the rebuilt geometry into the image used by the preview.
export function staticSvgTile(value:string,doc:Document):string|null{
  const prefix='data:image/svg+xml,';
  const header=/^data:image\/svg\+xml(?:;utf8|;charset=utf-8)?,/i.exec(value);
  if(value.length>3072||!header)return null;
  let markup:string;
  try{markup=decodeURIComponent(value.slice(header[0].length)).trim();}catch{return null;}
  if(!/^<svg(?:\s|>)/.test(markup)||/<[!?]/.test(markup))return null;
  const template=doc.createElement('template');
  template.innerHTML=markup;
  const source=template.content.firstElementChild;
  if(template.content.childElementCount!==1||source?.namespaceURI!==svgNS||source.localName!=='svg')return null;
  const clean=staticOrnament(source,doc,true);
  if(!clean)return null;
  clean.setAttribute('xmlns',svgNS);
  return prefix+encodeURIComponent(clean.outerHTML);
}
