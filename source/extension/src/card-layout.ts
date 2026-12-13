// Validate the additional layout vocabulary before passing a value to CSSOM.
// Unrecognized declarations still use the existing presentation filter.
const spacing = /^(padding|margin)-(inline|block)(-start|-end)?$/;
const length = /^(\d*\.?\d+)(px|em|rem|%)?$/i;
const gridTracks=64;

// Numeric grid art often overlaps layers and spans several cells. Keep its
// coordinates local and bounded, including the implicit end of a span.
export function gridPlacement(start:string,end:string){
  const line=(v:string)=>/^[1-9]\d?$/.test(v)&&Number(v)<=gridTracks+1;
  if(!line(start)||Number(start)>gridTracks)return null;
  if(!end||end==='auto')return start;
  const span=/^span ([1-9]\d?)$/.exec(end);
  if(span)return Number(start)+Number(span[1])<=gridTracks+1?start+' / '+end:null;
  return line(end)&&Number(end)>Number(start)?start+' / '+end:null;
}

function containerLength(property:string,value:string):string|null|undefined{
  if(!value.includes('cqw'))return undefined;
  const font=property==='font-size';
  const wide=/^(width|max-width|inline-size|flex-basis)$/.test(property);
  const high=/^(height|block-size)$/.test(property);
  const spacing=/^(?:padding|margin)(?:-(?:top|right|bottom|left|inline|block)(?:-start|-end)?)?$/.test(property)||/^(?:gap|row-gap|column-gap)$/.test(property);
  if(!font&&!wide&&!high&&!spacing)return null;
  const parts=value.trim().split(/\s+/);
  if(parts.length>(spacing?4:1))return null;
  const out:string[]=[];
  for(const part of parts){
    const match=/^(\d*\.?\d+)cqw$/.exec(part);
    if(!match){if(spacing&&(boundedLength(part,64)||part==='auto'&&property.startsWith('margin'))){out.push(part);continue;}return null;}
    const n=Number(match[1]);
    if(n>(wide?100:high?25:16))return null;
    out.push(font?`clamp(9px, ${part}, 64px)`:`min(${high?96:wide?1200:64}px, ${part})`);
  }
  return out.join(' ');
}

function boundedLength(value: string, px: number, percent = 100, em = 4) {
  const match = length.exec(value);
  if (!match) return false;
  const n = Number(match[1]);
  return match[2] ? n <= (match[2] === '%' ? percent : match[2] === 'px' ? px : em) : n === 0;
}

function gridColumns(value: string): string | null {
  const repeat = /^repeat\(\s*([1-9]\d?|auto-fit|auto-fill)\s*,\s*(.+)\)$/i.exec(value);
  const automatic = repeat && repeat[1].startsWith('auto');
  // Authors often include the same 100% cap we add for a narrow preview.
  const trackList=(repeat ? repeat[2] : value).trim();
  const capped=automatic&&/^minmax\(\s*min\(\s*100%\s*,\s*(\d*\.?\d+(?:px|rem))\s*\)\s*,\s*(\d*\.?\d+fr)\s*\)$/.exec(trackList);
  const tracks = capped ? ['minmax('+capped[1]+','+capped[2]+')'] : trackList.match(/minmax\([^()]+\)|[^\s]+/g) || [];
  if (!tracks.length || tracks.length * (repeat && /^\d+$/.test(repeat[1]) ? +repeat[1] : 1) > gridTracks) return null;
  if (automatic && tracks.length !== 1) return null;
  const result: string[] = [];
  for (const track of tracks) {
    const range = /^minmax\(\s*([^,\s]+)\s*,\s*([^()\s]+)\s*\)$/.exec(track);
    if (range) {
      const [, min, max] = range;
      if (!boundedLength(min, 320, 100, 20) || !(fraction(max) || max === 'auto' || boundedLength(max, 640, 100, 40))) return null;
      if (automatic && !(min.endsWith('px') && parseFloat(min)>=64 || min.endsWith('rem') && parseFloat(min)>=4)) return null;
      result.push(`minmax(${parseFloat(min) ? 'min(100%, '+min+')' : '0'}, ${max})`);
    } else if (!automatic && (fraction(track) || track === 'auto' || boundedLength(track, 640, 100, 40) || (/^\d*\.?\d+ch$/.test(track) && parseFloat(track)<=40))) {
      result.push(`minmax(0, ${track})`);
    } else return null;
  }
  return repeat ? `repeat(${repeat[1]}, ${result.join(' ')})` : result.join(' ');
}

function fraction(value: string) {
  return /^(?:\d+(?:\.\d+)?|\.\d+)fr$/.test(value) && parseFloat(value) > 0 && parseFloat(value) <= 6;
}

// Shapes stay inside their element. A fixed inset from the far edge is
// common for a clipped corner on a fluid-width panel.
export function cardPolygon(value:string){
  if(value.length>600||!value.startsWith('polygon(')||!value.endsWith(')'))return null;
  const points=value.slice(8,-1).split(',');
  if(points.length<3||points.length>32)return null;
  const coordinate=/calc\(100% - (\d*\.?\d+)px\)|(\d*\.?\d+)(px|%)?/y;
  for(const point of points){
    const pair=point.trim();
    coordinate.lastIndex=0;
    for(let i=0;i<2;i++){
      const match=coordinate.exec(pair);
      if(!match)return null;
      if(match[1]!==undefined?Number(match[1])>64:!boundedLength(match[2]+(match[3]||''),64))return null;
      if(i===0){
        const gap=/^\s+/.exec(pair.slice(coordinate.lastIndex));
        if(!gap)return null;
        coordinate.lastIndex+=gap[0].length;
      }
    }
    if(coordinate.lastIndex!==pair.length)return null;
  }
  return value;
}

export function layoutValue(property: string, value: string): string | null | undefined {
  if(value.startsWith('clamp(')){
    const match=/^clamp\(\s*(\d*\.?\d+)(px|rem)\s*,\s*(\d*\.?\d+)(vw|cqw)\s*,\s*(\d*\.?\d+)\2\s*\)$/.exec(value);
    if(!match)return null;
    const lower=Number(match[1]),unit=match[2],fluid=Number(match[3]),upper=Number(match[5]);
    const isSize=/^(width|height|inline-size|block-size)$/.test(property);
    const isFont=property==='font-size';
    if(!isSize&&!isFont&&!/^(padding|margin)-(top|right|bottom|left)$/.test(property))return null;
    const limit=unit==='px'?(isSize?96:64):(isSize?6:4);
    if(lower<=0||upper<lower||upper>limit||fluid<=0||fluid>20)return null;
    const floor=isFont?(unit==='px'?9:0.5625):0;
    return 'clamp('+Math.max(floor,lower)+unit+', '+fluid+match[4]+', '+Math.max(floor,upper)+unit+')';
  }
  const fluid=containerLength(property,value);
  if(fluid!==undefined)return fluid;
  if(property==='justify-items'||property==='justify-self'||property==='align-self')return /^(start|end|center|stretch)$/.test(value)?value:null;
  if(property==='table-layout')return /^(auto|fixed)$/.test(value)?value:null;
  if(property==='border-collapse')return /^(collapse|separate)$/.test(value)?value:null;
  if(property==='vertical-align')return /^(baseline|top|middle|bottom)$/.test(value)?value:null;
  if (spacing.test(property)) {
    const parts = value.split(/\s+/);
    return parts.length <= 2 && parts.every(x => boundedLength(x, 64) || (property.startsWith('margin') && x === 'auto')) ? value : null;
  }
  if (property === 'grid-template-columns') return gridColumns(value);
  if (property === 'grid-template-rows') {
    const tracks=value.trim().split(/\s+(?![^()]*\))/);
    if(tracks.length>12)return null;
    for(const track of tracks){
      const range=/^minmax\(0(?:px)?,\s*([.\d]+fr)\)$/.exec(track);
      if(fraction(range?.[1]??track))continue;
      if(!/^\d*\.?\d+%$/.test(track)||parseFloat(track)>100)return null;
    }
    return value;
  }
  if (property === 'display' && /^(grid|inline-grid)$/.test(value)) return value;
  if (property === 'height' || property === 'block-size') return boundedLength(value, 96, 100, 6) ? value : null;
  if (property === 'inline-size') return boundedLength(value, 1200, 100, 75) || value === 'auto' ? value : null;
  if (property === 'aspect-ratio') {
    const ratio = /^(\d+(?:\.\d+)?)(?:\s*\/\s*(\d+(?:\.\d+)?))?$/.exec(value);
    const n = ratio ? +ratio[1] / Number(ratio[2] || 1) : 0;
    return n >= 0.25 && n <= 4 ? value : null;
  }
  if (property === 'background-size' || property === 'background-repeat' || property === 'background-position' || /^background-position-[xy]$/.test(property)) {
    const layers = value.split(/,\s*/);
    if (layers.length > 5) return null;
    for (const layer of layers) {
      const parts = layer.trim().split(/\s+/);
      if (!parts.length || parts.length > 2) return null;
      for (const part of parts) {
        if (property === 'background-repeat' && !/^(repeat|no-repeat|repeat-x|repeat-y|space|round)$/.test(part)) return null;
        if (property === 'background-size' && !/^(auto|cover|contain)$/.test(part) && !boundedLength(part, 512, 100, 32)) return null;
        if (property.startsWith('background-position') && !/^(left|right|top|bottom|center)$/.test(part) && !boundedLength(part, 512, 100, 32)) return null;
      }
    }
    return value;
  }
  if (property === 'flex-grow' || property === 'flex-shrink') return /^[0-6]$/.test(value) ? value : null;
  if (property === 'flex-basis') return value === 'auto' || boundedLength(value, 640, 100, 40) ? value : null;
  return undefined;
}
