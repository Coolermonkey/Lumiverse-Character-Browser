type Direction = 'left' | 'right';
export type Ticker = { direction: Direction; seconds: number };

function horizontalOffset(transform: string): number | null {
  if (transform === 'none') return 0;
  const match = /^translate(?:X\(\s*(-?[\d.]+)(?:%|px)?\s*\)|(?:3d)?\(\s*(-?[\d.]+)(?:%|px)?\s*,\s*0(?:px|%)?(?:\s*,\s*0(?:px)?)?\s*\))$/i.exec(transform);
  return match ? Number(match[1] || match[2]) : null;
}

export function scrollDirection(rule: CSSKeyframesRule): Direction | null {
  let from: number | null = null, to: number | null = null;
  for (const frame of Array.from(rule.cssRules) as CSSKeyframeRule[]) {
    const offset = horizontalOffset(frame.style.transform);
    if (offset === null || !Number.isFinite(offset)) return null;
    if (/^(from|0%)$/.test(frame.keyText)) from = offset;
    if (/^(to|100%)$/.test(frame.keyText)) to = offset;
  }
  return from === null || to === null || from === to ? null : to < from ? 'left' : 'right';
}

function timedMotion(direction: Direction, values: Map<string, string>): Ticker {
  const time = /^(\d*\.?\d+)(ms|s)$/.exec(values.get('animation-duration') || '');
  const seconds = time ? Number(time[1]) / (time[2] === 'ms' ? 1000 : 1) : 32;
  const reverse = values.get('animation-direction') === 'reverse';
  return {direction: reverse ? (direction === 'left' ? 'right' : 'left') : direction, seconds: Math.min(180, Math.max(12, seconds))};
}

export function textTicker(source: Element, values: Map<string, string>, motions: Map<string, Direction>): Ticker | null {
  if (source.localName === 'marquee') {
    const direction = (source.getAttribute('direction') || 'left').toLowerCase();
    if (direction === 'left' || direction === 'right') return {direction, seconds: 32};
  }
  const direction = motions.get(values.get('animation-name') || '');
  if (!direction || values.get('animation-iteration-count') !== 'infinite') return null;
  return timedMotion(direction,values);
}

// Some card descriptions retain the loop text but lose the author’s keyframes.
// Only collapse complete cycles of a multi-item bulletin; a different final
// item may be intentional and must remain readable.
function repeatedBulletin(text: string) {
  const separator = text.match(/\/{3,}|\|{2,}|[•◆]/)?.[0];
  if (!separator) return null;
  const fields = text.split(separator).map(field => field.trim());
  const trailing = fields.at(-1) === '';
  if (trailing) fields.pop();
  if (fields.length < 6 || fields.length > 192 || fields.some(field => !field)) return null;
  for (let period = 3; period * 2 <= fields.length; period++) {
    if (fields.length % period || fields[period] !== fields[0]) continue;
    if (!fields.every((field, i) => field === fields[i % period])) continue;
    const cycle = fields.slice(0, period);
    if (new Set(cycle).size < 3) continue;
    const message = cycle.join(' '+separator+' ');
    return message.length >= 32 ? message + (trailing ? ' '+separator : '') : null;
  }
  return null;
}

type ReadStyles = (source: Element) => Map<string,string> | undefined;

function offsetLoopMotion(source: Element, styles: ReadStyles): Ticker | null {
  const strip=source.parentElement, text=styles(source);
  if(!strip||text?.get('margin-left')!=='-100%'||text.get('display')!=='inline-block')return null;
  const motion=styles(strip);
  if(motion?.get('white-space')!=='nowrap'||motion.get('animation-iteration-count')!=='infinite'||
    motion.get('animation-timing-function')!=='linear'||!motion.get('animation-name')||motion.get('animation-name')==='none')return null;
  // With the leading copy one cycle to the left, a forward loop brings it
  // into view. The site can supply the keyframes separately from the card.
  return timedMotion('right',motion);
}

export function populateTicker(source: Element, target: HTMLElement, ticker: Ticker | null, styles?: ReadStyles) {
  const first = source.firstChild;
  if (!first) return false;
  if (!ticker && !first.nextSibling && (first.nodeType !== 3 || (first as Text).length < 64)) return false;
  // A text ticker must not absorb real links, images, or other interactive content.
  let visited = 0, length = 0;
  const parts: string[] = [];
  const doc = target.ownerDocument;
  const walker = doc.createTreeWalker(source, 5); // elements and text
  let node: Node | null;
  while ((node = walker.nextNode())) {
    if (node.nodeType === 3) {
      const part = (node as Text).data;
      if ((length += part.length) > 8192) return false;
      parts.push(part);
    } else {
      const tag = (node as Element).localName;
      if (++visited > 96 || !/^(span|b|strong|em|i|small|div|p|br)$/.test(tag)) return false;
      if (tag === 'div' || tag === 'p' || tag === 'br') parts.push(' ');
    }
  }
  const full = parts.join('').replace(/\s+/g, ' ').trim();
  if (!full) return false;
  let message = repeatedBulletin(full);
  if (!ticker && message && source.closest('a,pre,code,summary,kbd')) return false;
  if (!ticker && message && styles) ticker=offsetLoopMotion(source,styles);
  if (!message) {
    if (!ticker) return false;
    const chunks = Array.from(source.children, el => (el.textContent || '').replace(/\s+/g, ' ').trim());
    if (chunks.length >= 2 && chunks[0] && chunks.every(chunk => chunk === chunks[0]) &&
        !Array.from(source.childNodes).some(n => n.nodeType === 3 && n.textContent?.trim())) {
      message = chunks[0];
    } else {
      const half = Math.floor(full.length / 2);
      message = half && full.slice(0,half).trim() === full.slice(half).trim() ? full.slice(0,half).trim() : full;
    }
  }
  target.classList.add('cp-ticker');
  target.style.setProperty('--cp-scroll-duration', (ticker?.seconds ?? 32) + 's');
  target.dataset.direction = ticker?.direction ?? 'left';
  const pause = doc.createElement('input');
  pause.type = 'checkbox';
  pause.className = 'cp-ticker-pause';
  pause.setAttribute('aria-label', 'Pause scrolling text');
  pause.title = 'Pause or resume scrolling';
  const viewport = doc.createElement('span');
  viewport.className = 'cp-ticker-window';
  viewport.tabIndex = 0;
  const track = doc.createElement('span');
  track.className = 'cp-ticker-track';
  for (const duplicate of [false, true]) {
    const copy = doc.createElement('span');
    copy.className = 'cp-ticker-copy';
    copy.textContent = message;
    if (duplicate) copy.setAttribute('aria-hidden', 'true');
    track.append(copy);
  }
  viewport.append(track);
  target.replaceChildren(pause, viewport);
  return true;
}

export const tickerCss = `
.jar-native .page-content .cp-ticker{display:flex!important;align-items:center;width:100%!important;overflow:hidden;gap:0}
.cp-ticker>.cp-ticker-window{display:block;flex:1;order:0;overflow:hidden;white-space:nowrap;line-height:1.4}
.jar-native .page-content .cp-ticker-track{display:inline-flex;width:max-content;max-width:none!important;animation:cp-reader-ticker var(--cp-scroll-duration,32s) linear infinite}
.cp-ticker[data-direction=right] .cp-ticker-track{animation-direction:reverse}
.jar-native .page-content .cp-ticker-copy{flex:none;max-width:none!important;padding-inline-end:2em;white-space:nowrap;overflow-wrap:normal}
@keyframes cp-reader-ticker{from{transform:translateX(0)}to{transform:translateX(-50%)}}
.jar-native .page-content .cp-ticker-pause{appearance:none;display:grid;place-items:center;order:1;flex:none;width:25px;height:24px;padding:0;margin:0;border:0;cursor:pointer;font:10px system-ui;color:inherit;background:transparent}
.cp-ticker-pause::after{content:'Ⅱ'}.cp-ticker-pause:checked::after{content:'▶'}
.cp-ticker-pause:focus-visible,.cp-ticker-window:focus-visible{outline:1px solid currentColor;outline-offset:-1px}
.cp-ticker-pause:checked~.cp-ticker-window .cp-ticker-track,.cp-ticker-window:focus-visible .cp-ticker-track{animation-play-state:paused}
`;
