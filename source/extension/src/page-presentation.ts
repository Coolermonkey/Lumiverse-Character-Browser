import {cardPolygon,layoutValue,gridPlacement} from './card-layout';
import {pixelShadowCount} from './pixel-shadows';
import {scrollDirection, textTicker} from './card-ticker';
import {fullTurn,applyRingMotion} from './card-ring';
import {backgroundLayers, cssImage, type CardBackdrop} from './card-source-layout';
import {cardCssTokens} from './card-css-tokens';
import {cardSelector,cardSelectorList} from './card-css-selector';
// Copy bounded presentation values, never attach a source stylesheet to the app.
// Selectors are evaluated only against the inert source fragment; IDs/classes,
// URLs, custom properties, positioning and interactive CSS are not copied.
const properties=new Set(`color background background-color background-image font-family font-size font-weight font-style text-align text-transform text-decoration text-decoration-color text-decoration-style line-height letter-spacing white-space border border-top border-right border-bottom border-left border-color border-style border-width border-radius border-top-left-radius border-top-right-radius border-bottom-left-radius border-bottom-right-radius padding padding-top padding-right padding-bottom padding-left margin margin-top margin-right margin-bottom margin-left width max-width display flex-direction flex-wrap justify-content align-items gap row-gap column-gap object-fit`.split(' '));
for(const side of ['top','right','bottom','left'])for(const part of ['width','style','color'])properties.add(`border-${side}-${part}`);
properties.add('text-decoration-line');
properties.add('accent-color');
const functions=new Set(['rgb','rgba','hsl','hsla','hwb','lab','lch','oklab','oklch','linear-gradient','radial-gradient','conic-gradient','repeating-linear-gradient','repeating-radial-gradient','repeating-conic-gradient']);
export function presentationValue(property:string,value:string):string|null{
  if(!value||value.length>600||/[\\@{};<>]|\/\*|\*\//.test(value))return null;
  // CSS fits overlapping radii to the box. Large lengths are how authors
  // request a pill without knowing its final width or height.
  if(/^border-(?:(?:top|bottom)-(?:left|right)-)?radius$/.test(property)){
    const groups=value.trim().split(/\s*\/\s*/);
    const shorthand=property==='border-radius';
    if(groups.length>(shorthand?2:1))return null;
    return groups.every(group=>{
      const axes=group.split(/\s+/);
      return axes.length<=(shorthand?4:2)&&axes.every(axis=>/^(?:0|\d*\.?\d+(?:px|%|em|rem))$/i.test(axis));
    })?value:null;
  }
  const layout=layoutValue(property,value);
  if(layout!==undefined)return layout;
  if(!properties.has(property) && property!=='box-shadow' && property!=='text-shadow')return null;
  if(/(?:url|image|image-set|cross-fade|element|paint|var|attr|env|expression)\s*\(/i.test(value))return null;
  for(const match of value.matchAll(/([\w-]+)\s*\(/g))if(!functions.has(match[1].toLowerCase()))return null;
  if(/\b(?:inherit|revert|revert-layer|initial|unset)\b/i.test(value))return null;
  if(property==='display'&&!/^(?:block|inline|inline-block|flex|inline-flex)$/.test(value))return null;
  if(property==='flex-wrap'&&value!=='wrap')return null;
  if(property==='white-space'&&!/^(?:normal|pre-wrap|break-spaces)$/.test(value))return null;
  if(property==='object-fit'&&!/^(?:contain|cover|scale-down)$/.test(value))return null;
  if(property==='font-size'&&!/^(?:[\d.]+(?:px|em|rem|%)|small|medium|large|x-large|xx-large)$/.test(value))return null;
  if(property==='line-height'){
    if(value==='normal')return value;
    if(!/^\d*\.?\d+(?:px|em|rem|%)?$/.test(value))return null;
    if(/^[\d.]+$/.test(value)&&(+value<1||+value>3))return null;
  }
  const wide=property==='width'||property==='max-width';
  const gradient=property==='background-image'&&/^(?:repeating-)?(?:linear|radial|conic)-gradient\(/.test(value);
  if(wide&&!/^(?:auto|\d*\.?\d+(?:px|%|em|rem))$/.test(value))return null;
  for(const match of value.matchAll(/(-?\d*\.?\d+)\s*(px|em|rem|%|vh|vw|vmin|vmax|cm|mm|in|pt|pc|ch|ex)(?![\w-])/gi)){
    const n=+match[1],unit=match[2].toLowerCase();
    if(gradient&&unit==='%'&&Math.abs(n)<=400)continue;
    if(!['px','em','rem','%'].includes(unit)||n<0||n>(unit==='px'?(wide?1200:64):unit==='%'?(property==='font-size'||property==='line-height'?300:100):(wide?75:4)))return null;
    if(property==='font-size'&&n<(unit==='px'?9:unit==='%'?65:.65))return n>0?'max(9px, '+value+')':null;
  }
  return value;
}

function isLayoutMedia(query:string){
  const viewportTerm=/^(?:(?:only\s+)?screen|all|\(\s*(?:(?:min-|max-)?(?:width|height)\s*:\s*\d*\.?\d+(?:px|em|rem)|orientation\s*:\s*(?:portrait|landscape))\s*\))$/i;
  return query.length<=300&&query.split(',').every(clause=>
    clause.trim().split(/\s+and\s+/i).every(term=>viewportTerm.test(term.trim())));
}

type Values = Map<string, string>;
// Selectors are limited to type, ID, class and combinators (240 characters).
// Base 256 keeps each specificity component separate from the next.
function specificity(selector:string){
  const ids=(selector.match(/#/g)||[]).length,classes=(selector.match(/\./g)||[]).length;
  const types=(selector.match(/(?:^|[\s>+~])[a-z_][\w-]*/gi)||[]).length;
  return ids*65536+classes*256+types;
}
const inlineRank=256**3,importantRank=2*inlineRank;
const priorities=new WeakMap<Values,Map<string,number>>();
const declarationOrder=new WeakMap<Values,Map<string,number>>();
let declarationSequence=0;
function orderedValues(values:Values){
  const ranks=priorities.get(values),order=declarationOrder.get(values);
  return [...values].sort(([a],[b])=>(ranks?.get(a)??0)-(ranks?.get(b)??0)||(order?.get(a)??0)-(order?.get(b)??0));
}
const motionKeys = new Set(['animation-name','animation-iteration-count','animation-direction','animation-duration']);
const tokenName = /^--[\w-]{1,60}$/;
function declarations(map: Values, css: CSSStyleDeclaration, rank=inlineRank) {
  let priority=priorities.get(map);
  if(!priority){priority=new Map();priorities.set(map,priority);}
  let order=declarationOrder.get(map);if(!order){order=new Map();declarationOrder.set(map,order);}
  function put(key:string,value:string){
    if(priority){
      const score=rank+(css.getPropertyPriority(key)==='important'?importantRank:0);
      if(score<(priority.get(key)??0))return;
      priority.set(key,score);
    }
    map.set(key,value);
    order!.set(key,++declarationSequence);
  }
  // Some engines enumerate the two longhands even for an authored nowrap.
  const whiteSpace=css.getPropertyValue('white-space');
  if(whiteSpace&&whiteSpace.length<=40)put('white-space',whiteSpace);
  for (let i = 0; i < Math.min(css.length, 100); i++) {
    const prop = css.item(i);
    const value = css.getPropertyValue(prop).trim();
    const limit=prop==='box-shadow'?16384:prop==='background-image'?3072:600;
    if (value.length <= limit && (map.size < 180||map.has(prop))) put(prop, value);
  }
  // Browsers enumerate empty pending longhands for a shorthand containing var().
  // The original shorthand is still available until one of its parts is changed.
  // Resolve it before asking the destination CSSOM to expand its longhands.
  for(const prop of ['border','border-top','border-right','border-bottom','border-left','border-color','border-style','border-width','border-radius','padding','margin','background','gap','padding-inline','padding-block','margin-inline','margin-block']){
    const value=css.getPropertyValue(prop).trim();
    if(value.includes('var(')&&value.length<=600&&(map.size<180||map.has(prop)))put(prop,value);
  }
  // A variable anywhere in a margin shorthand can leave every CSSOM
  // longhand empty. A literal first length still identifies the top offset.
  const margin=css.getPropertyValue('margin');
  if(margin&&!css.getPropertyValue('margin-top')){
    const top=/^(-?(?:\d+(?:\.\d+)?|\.\d+)(?:px|em|rem|%)|0)(?=\s|$)/i.exec(margin.trim());
    put('margin-top',top?.[1]||'');
  }
}
function applyValues(values: Values, target: HTMLElement, resolve: (v:string)=>string, decoration: boolean, boundedParent=false) {
  for (const [property, raw] of orderedValues(values)) {
    if (tokenName.test(property) || motionKeys.has(property) || raw.length>600) continue;
    const value = presentationValue(property, resolve(raw));
    if (value === null) continue;
    if ((property === 'height' || property === 'block-size') && (!decoration || value.endsWith('%')&&!boundedParent)) continue;
    if (property === 'max-width' && value !== 'auto') target.style.setProperty(property,`min(100%, ${value})`,'important');
    else target.style.setProperty(property,value);
  }
}

function onlyShapes(source:Element){
  // Fixed heights and local positioning belong only to small decorative trees.
  const walker=source.ownerDocument.createTreeWalker(source,5);
  let node:Node|null, visited=0;
  while((node=walker.nextNode())){
    if(++visited>32)return false;
    if(node.nodeType===3){if((node as Text).data.trim())return false;}
    else if(!/^(div|span|i|b|em|strong)$/.test((node as Element).localName))return false;
  }
  return true;
}

function applyArtScale(values:Values, target:HTMLElement, resolve:(v:string)=>string){
  const transform=resolve(values.get('transform')||'');
  const match=/^scale\((\d*\.?\d+)\)$/.exec(transform);
  const scale=resolve(values.get('scale')||'');
  if(match&&Number(match[1])>0&&Number(match[1])<=1)target.style.transform=transform;
  if(/^\d*\.?\d+$/.test(scale)&&Number(scale)>0&&Number(scale)<=1)target.style.scale=scale;
  if(!target.style.transform&&!target.style.scale)return;
  const origin=resolve(values.get('transform-origin')||'');
  const parts=origin.trim().split(/\s+/);
  if(parts.length<=2&&parts.every(part=>/^(left|right|top|bottom|center|0(?:px)?)$/.test(part)||/^\d*\.?\d+%$/.test(part)&&parseFloat(part)<=100))
    target.style.transformOrigin=origin;
}

function placeShape(box:HTMLElement,shape:HTMLElement,values:Values,resolve:(v:string)=>string){
  if(box.style.position!=='absolute')box.style.position='relative';
  box.style.overflow='hidden';
  shape.style.position='absolute';
  for(const side of ['top','right','bottom','left']){
    const raw=values.get(side);
    if(raw){
      const v=resolve(raw);
      if(v==='auto'||layoutValue('height',v))shape.style.setProperty(side,v);
    }
  }
}

export function pagePresentation(fragment: DocumentFragment, artwork: ((raw:string)=>string|null)|undefined, bodyBackdrop:boolean) {
  const styles = new WeakMap<Element, Values>();
  const inlineRead=new WeakSet<Element>();
  const htmlValues:Values=new Map(),bodyValues:Values=new Map();
  function valuesFor(source:Element){
    const values=styles.get(source)||new Map<string,string>();
    if(!inlineRead.has(source)){
      if('style' in source)declarations(values,(source as HTMLElement).style);
      inlineRead.add(source);styles.set(source,values);
    }
    return values;
  }
  const resolveTokens=cardCssTokens(valuesFor,htmlValues,bodyValues);
  const before = new WeakMap<Element, Values>();
  const after = new WeakMap<Element, Values>();
  const motions = new Map<string, 'left' | 'right'>();
  const rotations=new Map<string,number|null>();
  let ringCount=0;
  const pageStyles = new Map<string,Values>();
  const boundedGraphics = new WeakSet<Node>();
  let pixelsLeft=1024;
  let shadowTextLeft=131072;
  const Sheet = document.defaultView?.CSSStyleSheet;
  const media=new Map<string,MediaQueryList>();
  let rules = 0, matches = 0;
  function readRules(list:CSSRuleList,depth=0){
    for (const rule of list) {
      if (++rules > 150 || matches >= 12000) break;
      if(rule.type===4&&depth<4){
        const group=rule as CSSMediaRule,query=group.conditionText;
        // Only viewport breakpoints affect the layout of the copied card.
        if(!isLayoutMedia(query))continue;
        let condition=media.get(query);
        if(!condition&&media.size<32&&document.defaultView?.matchMedia){
          condition=document.defaultView.matchMedia(query);media.set(query,condition);
        }
        if(condition?.matches)readRules(group.cssRules,depth+1);
        continue;
      }
      if (rule.type === 7) {
        const frames = rule as CSSKeyframesRule;
        rotations.set(frames.name,fullTurn(frames));
        if (frames.cssRules.length <= 8) {
          const direction = scrollDirection(frames);
          if (direction) motions.set(frames.name, direction);
        }
        continue;
      }
      if (rule.type !== 1) continue;
      const style = rule as CSSStyleRule;
      const selector = style.selectorText;
      if (!selector || selector.length > 240) continue;
      for (const part of cardSelectorList(selector)) {
        const rank=specificity(part.trim());
        if(/^(?::root|html|body|html\s+body)$/.test(part.trim())){
          const rootValues=/body$/.test(part.trim())?bodyValues:htmlValues;
          declarations(rootValues,style.style,part.trim()===':root'?256:rank);
        }
        const pageSelector=/^(?:html\s+)?body(?::{1,2}(before|after))?$/i.exec(part.trim());
        if (artwork && bodyBackdrop && pageSelector) {
          const key=pageSelector[1]||'body';
          const values=pageStyles.get(key)||new Map();
          declarations(values,style.style,rank);pageStyles.set(key,values);
          continue;
        }
        const pseudo = /::?(before|after)\s*$/.exec(part);
        const base = (pseudo ? part.slice(0,pseudo.index) : part).trim();
        const parsed=cardSelector(base);
        if (!parsed) continue;
        const store = !pseudo ? styles : pseudo[1] === 'before' ? before : after;
        try {
          for (const el of fragment.querySelectorAll(base)) {
            if (++matches > 12000) break;
            const values = store.get(el) || new Map();
            declarations(values,style.style,parsed.rank+(pseudo?1:0));
            store.set(el,values);
          }
        } catch { /* Ignore an unsupported selector. */ }
      }
    }
  }
  if (Sheet) for (const tag of Array.from(fragment.querySelectorAll('style')).slice(0,10)) {
    if (rules >= 150 || matches >= 12000 || (tag.textContent || '').length > 50000) continue;
    try {
      const sheet = new Sheet();
      sheet.replaceSync(tag.textContent || '');
      readRules(sheet.cssRules);
    } catch { /* Malformed CSS still leaves readable content. */ }
  }
  function apply(source: Element, target: HTMLElement, parent?:Node) {
    const values = valuesFor(source);
    // Resolve simple author tokens only inside the inert card tree. Every
    // substituted result goes through the normal property-specific validation.
    const resolve = (raw: string) => resolveTokens(raw,source);
    const boundedParent=!!parent&&boundedGraphics.has(parent);
    const hasScale=values.has('transform')||values.has('scale');
    const needsGeometry=values.has('height')||values.has('block-size')||hasScale||boundedParent&&values.get('position')==='absolute';
    const decoration=!source.firstChild||needsGeometry&&(/^(meter|progress)$/.test(source.localName)||onlyShapes(source));
    applyValues(values, target, resolve, decoration, boundedParent);
    if(/^(div|section|article|figure)$/.test(source.localName)&&target.style.borderRadius&&
      !target.style.height&&!target.style.blockSize&&
      (values.get('overflow')==='hidden'||values.get('overflow-x')==='hidden'&&values.get('overflow-y')==='hidden')){
      target.style.overflow='hidden';
    }
    const clip=values.get('clip-path');
    if(clip&&(decoration||values.get('overflow')==='hidden'||values.get('overflow-x')==='hidden'&&values.get('overflow-y')==='hidden')){
      const polygon=cardPolygon(resolve(clip));
      if(polygon)target.style.clipPath=polygon;
    }
    if((values.get('background-clip')||values.get('-webkit-background-clip'))==='text'&&
      (values.get('-webkit-text-fill-color')==='transparent'||values.get('color')==='transparent')&&
      /^(?:repeating-)?(?:linear|radial|conic)-gradient\(/.test(target.style.backgroundImage))target.classList.add('cp-gradient-text');
    if(parent?.nodeType===1&&/^(?:inline-)?grid$/.test((parent as HTMLElement).style.display)){
      for(const axis of ['row','column']){
        const placement=gridPlacement(resolve(values.get('grid-'+axis+'-start')||''),resolve(values.get('grid-'+axis+'-end')||''));
        if(placement)target.style.setProperty('grid-'+axis,placement);
      }
    }
    if(decoration&&target.style.clipPath){
      const opacity=resolve(values.get('opacity')||'');
      if(/^(?:0(?:\.\d+)?|\.\d+|1(?:\.0+)?)$/.test(opacity))target.style.opacity=opacity;
    }
    if(values.get('container-type')==='inline-size'&&/^(div|section|article|main)$/.test(source.localName))
      target.style.containerType='inline-size';
    // An em can be a drawing unit. Keep the artist's coordinate system on
    // purely decorative boxes, while text uses the regular reading limits.
    if(decoration&&/^(div|span|i|b|em|strong)$/.test(source.localName)){
      const unit=resolve(values.get('font-size')||'');
      if(/^\d*\.?\d+px$/.test(unit)&&parseFloat(unit)>0&&parseFloat(unit)<9)target.style.fontSize=unit;
      if(values.get('line-height')==='0'||values.get('line-height')==='0px')target.style.lineHeight='0';
      const height=resolve(values.get('height')||'');
      if(unit.endsWith('px')&&/^\d*\.?\d+em$/.test(height)&&parseFloat(height)*parseFloat(unit)<=96)target.style.height=height;
    }
    if(hasScale&&decoration&&/^(div|span|i|b|em|strong)$/.test(source.localName))applyArtScale(values,target,resolve);
    if(/^(td|th)$/.test(source.localName)&&values.get('white-space')==='nowrap')target.style.whiteSpace='nowrap';
    function applyPixels(styles:Values,box:HTMLElement){
      const shadow=styles.get('box-shadow');
      if(!shadow||!pixelsLeft||shadow.length>shadowTextLeft||!shadow.includes(','))return;
      const side=box.style.width||box.style.inlineSize;
      if(side!==(box.style.height||box.style.blockSize)||!/^(\d*\.?\d+)(px|em|rem)$/.test(side))return;
      if(parseFloat(side)<=0||parseFloat(side)>(side.endsWith('px')?24:1))return;
      shadowTextLeft-=shadow.length;
      const value=resolve(shadow),pixels=pixelShadowCount(value);
      if(pixels&&pixels<=pixelsLeft){
        pixelsLeft-=pixels;
        box.style.boxShadow=value;
        for(const side of ['top','right','bottom','left']){
          const margin=resolve(styles.get('margin-'+side)||'');
          if(/^-(?:\d*\.)?\d+(?:px|em|rem)$/.test(margin)&&Math.abs(parseFloat(margin))<=(margin.endsWith('px')?96:8))box.style.setProperty('margin-'+side,margin);
        }
      }
    }
    if(decoration&&!source.childElementCount&&/^(div|span|i|b|em|strong)$/.test(source.localName))applyPixels(values,target);
    const height=target.style.blockSize||target.style.height;
    if(decoration&&/^(div|span|i|b|em|strong)$/.test(source.localName)&&(parseFloat(height)>0||height.startsWith('clamp(')))boundedGraphics.add(target);
    if(decoration&&boundedParent&&values.get('position')==='absolute')placeShape(parent as HTMLElement,target,values,resolve);
    const background=values.get('background-image')||'';
    if(artwork&&background.includes('url(')){
      const layers=backgroundLayers(background).map(layer=>{
        const raw=cssImage(layer);
        if(!raw)return presentationValue('background-image',layer)||'none';
        const image=artwork(raw);
        return image?'url("'+image+'")':'none';
      });
      if(layers.some(layer=>layer!=='none'))target.style.backgroundImage=layers.join(', ');
    }
    if(source.localName==='select'&&values.get('appearance')==='none'&&target.style.backgroundImage.includes('url('))target.style.appearance='none';
    const align = source.getAttribute('align');
    if (align && /^(left|right|center|justify)$/.test(align) && !target.style.textAlign) target.style.textAlign = align;
    if (source.localName === 'center') target.style.textAlign = 'center';
    if (source.localName === 'font') {
      const color = source.getAttribute('color');
      if (color && presentationValue('color',color)) target.style.color = color;
    }
    if (source.localName === 'img') {
      const filter=resolve(values.get('filter')||'');
      if(filter.length<=160&&/^(?:(?:brightness|contrast|saturate|grayscale|sepia|invert)\(\s*\d*\.?\d+%?\s*\)\s*){1,8}$/.test(filter)&&
        Array.from(filter.matchAll(/([\d.]+)(%?)\s*\)/g)).every(([,n,unit])=>Number(n)<=(unit?400:4)))target.style.filter=filter;
      const w = source.getAttribute('width');
      if (w && /^\d{1,4}$/.test(w) && +w > 0 && +w <= 1200 && !target.style.width) target.style.width = w+'px';
    }
    function ornament(store: WeakMap<Element,Values>) {
      const v = store.get(source);
      if (!v || !/^(?:""|'')$/.test(v.get('content') || '')) return null;
      // An absolutely positioned status light can be drawn in-flow. All other
      // positioned pseudo-elements are omitted rather than covering nearby text.
      const positioned = v.has('position') && v.get('position') !== 'static';
      const smallDot = v.get('position') === 'absolute' && v.get('border-top-left-radius') === '50%' &&
        v.get('width') === v.get('height') && /^(?:[1-9]|1[0-8])px$/.test(v.get('width') || '');
      const localFill=v.get('position')==='absolute'&&boundedGraphics.has(target);
      if (positioned && !smallDot && !localFill) return null;
      const element = target.ownerDocument.createElement('span');
      element.setAttribute('aria-hidden','true');
      applyValues(v, element, resolve, true,boundedGraphics.has(target));
      if(v.has('transform')||v.has('scale'))applyArtScale(v,element,resolve);
      applyPixels(v,element);
      if(localFill)placeShape(target,element,v,resolve);
      else if (smallDot) {
        element.style.display = 'inline-block';
        element.style.marginInline = store === before ? '0 .4em' : '.4em 0';
      }
      return element;
    }
    const overflow=values.get('overflow-x')||values.get('overflow');
    const authorScroller=(overflow==='auto'||overflow==='scroll') &&
      (values.get('white-space')==='nowrap' || (['flex','inline-flex'].includes(values.get('display')||'') && !values.get('flex-direction')?.startsWith('column')));
    return {ticker: textTicker(source,values,motions), before: ornament(before), after: ornament(after), authorScroller};
  }
  function backdrop(): CardBackdrop | null {
    if(!artwork)return null;
    for(const key of ['after','before','body']){
      const values=pageStyles.get(key);
      if(!values || (key!=='body' && !/^(?:""|'')$/.test(values.get('content')||'')))continue;
      const image=cssImage(values.get('background-image'));
      if(!image)continue;
      const opacity=values.get('opacity');
      let alpha=opacity===undefined ? .22 : parseFloat(opacity)/(opacity.endsWith('%')?100:1);
      if(!Number.isFinite(alpha))alpha=.22;
      if(alpha<=0)continue;
      const url=artwork(image);
      if(!url)continue;
      return {url,opacity:Math.min(.38,alpha),size:presentationValue('background-size',values.get('background-size')||'')||'cover',
        position:presentationValue('background-position',values.get('background-position')||'')||'center',
        repeat:presentationValue('background-repeat',values.get('background-repeat')||'')||'no-repeat'};
    }
    return null;
  }
  function finishRing(source:Element,target:HTMLElement){
    const values=styles.get(source);
    if(ringCount<8&&values?.has('animation-name')&&applyRingMotion(target,values,rotations))ringCount++;
  }
  function applyDocument(target:HTMLElement){
    // Page typography/colors belong inside the card, never on Lumiverse's body.
    // Keep page layout and positioning out: the preview owns its reading width.
    const inherited=/^(?:color|font-family|font-size|font-weight|font-style|line-height|letter-spacing|text-align|text-transform|white-space)$/;
    for(const [values,scope] of [[htmlValues,'html'],[bodyValues,'body']] as const){
      const safe=new Map(orderedValues(values).filter(([key])=>inherited.test(key)||scope==='body'&&/^(background-color|background-image)$/.test(key)));
      applyValues(safe,target,raw=>resolveTokens(raw,scope),false);
    }
    return !!target.style.length;
  }
  return {apply,applyDocument,backdrop,finishRing,media,valuesFor};
}
