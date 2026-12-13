function turns(value:string){
  if(value==='none')return 0;
  const angle=/^(-?\d*\.?\d+)(deg|turn)$/.exec(value);
  return angle?Number(angle[1])/(angle[2]==='deg'?360:1):NaN;
}

// Reproduce simple full turns using a local animation. Other keyframes
// can describe pulses or translations, even on a circle.
export function fullTurn(rule:CSSKeyframesRule):number|null{
  if(rule.cssRules.length>2)return null;
  let start=0,end=0;
  for(const frame of Array.from(rule.cssRules) as CSSKeyframeRule[]){
    const style=frame.style;
    const rotate=/^rotate(?:Z)?\(([^)]+)\)$/i.exec(style.transform||'');
    const angle=turns(rotate?.[1]||style.getPropertyValue('rotate')||style.transform||'');
    if(!Number.isFinite(angle))return null;
    if(/^(0%|from)$/.test(frame.keyText))start=angle;
    else if(/^(100%|to)$/.test(frame.keyText))end=angle;
    else return null;
  }
  return Number.isInteger(start)&&Math.abs(end-start)===1?end-start:null;
}

function seconds(value:string){
  const match=/^(-?\d*\.?\d+)(ms|s)$/.exec(value);
  return match?Number(match[1])/(match[2]==='ms'?1000:1):NaN;
}

export function applyRingMotion(box:HTMLElement,values:Map<string,string>,rotations:Map<string,number|null>){
  const name=values.get('animation-name')||'';
  const turn=rotations.has(name)?rotations.get(name):/^(loading|spin|spinner|rotate)$/i.test(name)?1:null;
  const duration=seconds(values.get('animation-duration')||'');
  const direction=values.get('animation-direction')||'normal';
  if(!turn||!Number.isFinite(duration)||duration<=0||values.get('animation-iteration-count')!=='infinite'||
    values.get('animation-timing-function')!=='linear'||!['normal','reverse'].includes(direction)||
    values.get('animation-play-state')==='paused')return false;

  // A spinner may paint its border on one empty child of the animated box.
  // Check the rebuilt artwork, including styles supplied through selectors.
  const shape=(box.firstElementChild||box) as HTMLElement;
  if(!['span','div','i','b','em'].includes(box.localName)||!['span','div','i','b','em'].includes(shape.localName)||
    box.childElementCount>1||shape.childElementCount||box.textContent?.trim())return false;
  const css=shape.style;
  if(!['top-left','top-right','bottom-left','bottom-right'].every(corner=>css.getPropertyValue('border-'+corner+'-radius')==='50%'))return false;
  const sides=['top','right','bottom','left'];
  const edges=sides.map(side=>css.getPropertyValue('border-'+side));
  if(!edges.some(Boolean)||new Set(edges).size<2)return false;
  box.classList.add('cp-rotating-ring');
  box.style.setProperty('--cp-ring-period',duration+'s');
  box.style.setProperty('--cp-ring-direction',(turn<0)!==(direction==='reverse')?'reverse':'normal');
  const delay=seconds(values.get('animation-delay')||'');
  if(Number.isFinite(delay)&&delay!==0)box.style.setProperty('--cp-ring-delay',delay+'s');
  return true;
}
