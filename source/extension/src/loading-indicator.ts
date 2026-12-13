import type {SpindleFrontendContext,SpindleSpinnerHandle} from 'lumiverse-spindle-types';

export type SpinnerComponents=Pick<SpindleFrontendContext['components'],'mountSpinner'>;

export function spinnerSlot(slot:HTMLElement,components?:SpinnerComponents,size=20){
  slot.classList.add('cp-spinner');
  slot.hidden=true;
  let handle:SpindleSpinnerHandle|undefined;
  return (visible:boolean)=>{
    if(slot.hidden===!visible)return;
    slot.hidden=!visible;
    if(visible)handle=components?.mountSpinner?.(slot,{size});
    else{handle?.destroy();handle=undefined;}
  };
}

export const loadingCss=`
.jar-native .cp-spinner{display:inline-flex;align-items:center;justify-content:center;color:var(--lumiverse-accent,var(--cp-muted))}
.jar-native .catalog-skeletons[hidden],.jar-native .load-more[hidden],.jar-native .gallery-detail img[hidden]{display:none}
.jar-native .cp-spinner:empty::before{content:"";width:16px;height:16px;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:cp-wait-spin 1s linear infinite}
@keyframes cp-wait-spin{to{transform:rotate(1turn)}}
.jar-native .catalog-more-spinner{display:flex;min-height:44px;margin:18px auto;width:min(100%,320px)}
.jar-native .catalog-skeletons>div{position:relative;padding:8px;border:1px solid var(--cp-line);border-radius:10px;background:var(--cp-fill)}
.jar-native .catalog-skeletons>div::before{content:"";display:block;aspect-ratio:4/5;margin-bottom:5.5rem}
.jar-native .catalog-art[aria-busy=true]{position:relative;min-height:160px}
.jar-native .catalog-art[aria-busy=true]>img{visibility:hidden}
.jar-native .catalog-tile-spinner{position:absolute;inset:0;pointer-events:none}
.jar-native .review-loading,.jar-native .gallery-loading{display:flex;align-items:center;justify-content:center;gap:10px;min-height:90px}
.jar-native .review-loading{min-height:min(30dvh,200px)}
.jar-native .gallery-loading:has(.cp-spinner:not([hidden])){min-height:clamp(10rem,40dvh,20rem)}
.jar-native .gallery-loading:has(>button:not([hidden])){flex-direction:column;align-items:flex-start;justify-content:flex-start;gap:12px;min-height:0}
.jar-native .gallery-loading>span:not(.cp-spinner){min-width:0;overflow-wrap:anywhere;line-height:1.5}
.jar-native .gallery-loading>button{flex:none;align-self:flex-start;min-height:44px;max-width:100%;white-space:nowrap;overflow-wrap:normal}
.jar-native .gallery-image-stage{position:relative;min-height:44px}
.jar-native .gallery-image-stage>.cp-spinner{position:absolute;inset:0;pointer-events:none}
.jar-native .gallery-thumb-wait{display:block;width:100%;aspect-ratio:4/5;background:var(--cp-fill);border-radius:5px}
.jar-native .gallery-thumb-wait img{opacity:0}
.jar-native .card-gallery button>span:first-child{display:block;width:100%}
.jar-native .gallery-detail .gallery-image-placeholder{width:auto;max-width:min(100%,200px)}
.jar-native .gallery-loading[hidden],.jar-native .gallery-detail button[hidden]{display:none}
.jar-native .login-stage>.cp-spinner{position:absolute;inset:0;pointer-events:none}
.jar-native .history-loading{display:flex;width:100%;min-height:clamp(10rem,40dvh,20rem)}
.jar-native .cp-spinner[hidden],.jar-native .catalog[aria-busy=true]:empty{display:none!important}
`;
