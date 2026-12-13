/** Keep extension readers clear of the app edges, including zoom and keyboard resize. */
export function readerHeight(viewport:number,scale=1,limit=900){
 const zoom=Number.isFinite(scale)&&scale>0?scale:1;
 return Math.max(80,Math.min(limit,(viewport-Math.min(112,viewport*.18))/zoom));
}
export function fitReader(body:HTMLElement,limit=900){
 const doc=body.ownerDocument,win=doc.defaultView;if(!win)return ()=>{};
 const update=()=>{
  const scale=Number.parseFloat(win.getComputedStyle(body).getPropertyValue('--lumiverse-ui-scale'))||1;
  const height=readerHeight(win.visualViewport?.height||win.innerHeight,scale,limit)+'px';
  if(body.style.height!==height)body.style.height=height;
  body.style.maxHeight='100%';
 };
 update();win.addEventListener('resize',update);win.visualViewport?.addEventListener('resize',update);
 const observer=typeof ResizeObserver==='function'?new ResizeObserver(update):null;observer?.observe(doc.documentElement);
 return ()=>{win.removeEventListener('resize',update);win.visualViewport?.removeEventListener('resize',update);observer?.disconnect();};
}
export const disclosureCss=`
.jar-native details.cp-disclosure{min-width:0;border:1px solid var(--cp-line,#ffffff25);border-radius:10px;padding:0;margin:12px 0;background:var(--cp-fill,#ffffff06);overflow:hidden}
.jar-native details.cp-disclosure>summary{display:flex;align-items:center;justify-content:space-between;gap:12px;list-style:none;cursor:pointer;min-height:48px;padding:12px 14px;color:var(--cp-text,inherit);font-size:14px;font-weight:600;line-height:1.5;overflow-wrap:anywhere}
.jar-native details.cp-disclosure>summary::-webkit-details-marker{display:none}
.jar-native details.cp-disclosure>summary:after{content:'';flex:none;width:7px;height:7px;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(45deg);margin-right:3px}
.jar-native details.cp-disclosure[open]>summary:after{transform:rotate(225deg)}
.jar-native details.cp-disclosure[open]>summary{border-bottom:1px solid var(--cp-line,#ffffff25)}
.jar-native details.cp-disclosure>summary:hover{background:var(--cp-raised,#ffffff09)}
.jar-native details.cp-disclosure>summary:focus-visible{outline:2px solid var(--cp-accent,#a982dc);outline-offset:-3px;border-radius:8px}
.jar-native details.cp-disclosure>:not(summary){margin:12px 14px}
.jar-native details.cp-disclosure>ul,.jar-native details.cp-disclosure>ol{padding-left:20px}
.jar-native details.review-notices.cp-disclosure{margin:12px 14px}
.jar-native .following-note{font-size:13px;line-height:1.5;margin:0 0 12px}
`;
