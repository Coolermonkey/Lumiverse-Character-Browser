import {datacatPreviewCss} from './datacat-preview-style';
import {saucepanPreviewCss} from './saucepan-preview-style';
import {photoGalleryCss} from './photo-gallery-style';
import {tickerCss} from './card-ticker';
import {sourceLayoutCss} from './card-source-layout';
export const pageInfoCss=`${tickerCss}\n${sourceLayoutCss}\n${photoGalleryCss}
.jar-native.info-popup{--site-color:#c4a2ef;--info-accent:color-mix(in srgb,var(--site-color) 38%,var(--cp-text));--info-tint:#a982dc15;display:flex;flex-direction:column;box-sizing:border-box;height:min(920px,calc(100dvh - 112px));padding:0;overflow:hidden}
.jar-native.info-popup[data-source=janitor]{--site-color:#f38fb6;--info-tint:#ba376228}
.jar-native.info-popup[data-source=chub]{--site-color:#8dc8f5;--info-tint:#4c9ada16}
.jar-native.info-popup[data-source=saucepan]{--site-color:#efbe85;--info-tint:#ce99551a}
.jar-native.info-popup[data-source=datacat]{--site-color:#a0d4c6;--info-tint:#58a99018}
.jar-native .info-preview-bar{display:flex;align-items:center;justify-content:space-between;gap:12px;min-width:0;padding:8px 0;border-bottom:1px solid var(--cp-line);margin-bottom:10px}
.jar-native .info-preview-bar h3{margin:0;min-width:0;flex:0 1 auto;font-size:16px;line-height:1.3}
.jar-native .info-preview-actions{display:flex;align-items:center;justify-content:flex-end;gap:8px;min-width:0;max-width:66%;margin-left:auto}
.jar-native .info-preview-actions .info-credit{max-width:100%;flex:0 1 auto}
.jar-native .info-favorite-slot{display:flex;flex:none}.jar-native .info-favorite-slot[hidden]{display:none}
.jar-native button.info-favorite{display:inline-flex;align-items:center;justify-content:center;flex:none;width:44px;height:44px;min-width:44px;padding:10px;border:1px solid color-mix(in srgb,var(--info-accent) 55%,transparent);border-radius:9px;background:var(--info-tint);color:var(--info-accent);cursor:pointer}
.jar-native button.info-favorite svg{display:block;width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linejoin:round}
.jar-native button.info-favorite[data-liked=true] svg{fill:currentColor}
.jar-native button.info-favorite[data-liked=unknown]{color:var(--cp-muted)}
.jar-native button.info-favorite:disabled{opacity:.55;cursor:wait}
.jar-native button.info-favorite:focus-visible{outline:2px solid var(--info-accent);outline-offset:2px}
.jar-native .info-favorite-status{flex:none;margin:0 0 8px;font-size:13px;line-height:1.4;color:var(--cp-muted)}
.jar-native .info-favorite-status.error{color:var(--cp-error)}.jar-native .info-favorite-status[hidden]{display:none}
.jar-native .info-credit{min-width:0;max-width:66%;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;min-height:36px;padding:5px 12px;overflow-wrap:anywhere;text-align:right;line-height:1.25;font-size:14px;font-weight:650;border:1px solid color-mix(in srgb,var(--info-accent) 55%,transparent);background:var(--info-tint);color:var(--info-accent);border-radius:9px}
.jar-native a.info-credit{text-decoration:underline;text-underline-offset:3px}.jar-native a.info-credit:focus-visible{outline:2px solid var(--info-accent);outline-offset:2px}.jar-native .info-credit[hidden]{display:none}
.jar-native.info-shell{padding:0 clamp(10px,2vw,20px) 12px}.jar-native.info-shell .info-preview-bar{margin-inline:calc(-1 * clamp(10px,2vw,20px));padding-inline:clamp(10px,2vw,20px)}
@media(pointer:coarse){.jar-native a.info-credit{min-height:44px}}
.jar-native.info-popup .info-scroll{max-height:none;padding:0 6px 12px 0;scrollbar-gutter:stable;scroll-behavior:auto}
.jar-native.info-shell{height:max(1000px,calc(1000px / var(--lumiverse-ui-scale,1)));max-height:inherit}
.jar-native .info-card-surface{display:contents}.jar-native .info-card-surface[hidden],.jar-native .info-lorebook-view[hidden]{display:none!important}
.jar-native .info-stage{position:relative;display:flex;flex-direction:column;min-width:0;min-height:0}
.jar-native .info-stage:has(>.info-loading:not([hidden])){min-height:min(200px,30dvh)}
.jar-native .info-loading{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;color:var(--cp-muted);font-size:14px}
.jar-native .info-loading>span:first-child{display:flex;color:var(--lumiverse-accent,var(--info-accent))}
.jar-native .info-loading[hidden],.jar-native .info-loading button[hidden]{display:none}
.jar-native .info-image-viewer{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;gap:10px;min-height:0;padding:10px;background:var(--lumiverse-bg-opaque,#18141f);overflow:auto}
.jar-native .info-image-viewer[hidden],.jar-native .info-image-viewer>[hidden]{display:none}
.jar-native .info-image-viewer>button{flex:none;min-height:44px;align-self:flex-start}
.jar-native .info-photo-toolbar{display:flex;flex:none;align-items:center;justify-content:space-between;gap:8px;width:100%;flex-wrap:wrap}
.jar-native .info-photo-toolbar button{min-height:44px;min-width:44px}
.jar-native .info-photo-tools{display:flex;align-items:center;gap:6px}
.jar-native .info-photo-tools[hidden],.jar-native .info-photo-hint[hidden],.jar-native .info-image-viewport>img[hidden]{display:none}
.jar-native .info-photo-percent{min-width:4ch;font-size:12px;color:var(--cp-muted)}
.jar-native .info-photo-hint{flex:none;margin:0;color:var(--cp-muted);font-size:12px}
.jar-native .info-image-viewport{position:relative;flex:1 1 0;min-height:0;width:100%;overflow:hidden;user-select:none}
.jar-native .info-image-viewport>img{position:absolute;display:block;left:50%;top:50%;max-height:none;max-width:none;object-fit:contain;margin:0;transform-origin:center}
@media(min-width:701px) and (any-hover:hover) and (any-pointer:fine){
 .jar-native.info-popup .page-content img{max-height:min(60dvh,600px)!important}
 .jar-native.info-popup .info-cover .info-avatar{max-height:min(55dvh,550px)}
}
.jar-native.info-popup .info-stage,.jar-native.info-popup .info-scroll{flex:1 1 0;min-height:0}
.jar-native.info-popup .info-scroll{height:auto;overflow:auto}
.jar-native.info-shell>.info-preview-bar,.jar-native.info-shell>.info-footer,.jar-native.info-shell>.info-card-surface>.info-preview-bar,.jar-native.info-shell>.info-card-surface>.info-footer{flex:none}
.jar-native .info-page{display:grid;grid-template-columns:minmax(0,34%) minmax(0,1fr);grid-template-areas:"art title" "art meta" "details details";grid-template-rows:auto 1fr auto;align-items:start;gap:10px 24px;min-width:0;padding:clamp(12px,2.2cqi,22px);border:1px solid color-mix(in srgb,var(--info-accent) 35%,var(--cp-line));border-radius:14px;background:linear-gradient(150deg,var(--info-tint),transparent 65%),var(--cp-panel)}
.jar-native .info-cover{grid-area:art;min-width:0;width:100%;box-sizing:border-box;border:1px solid var(--cp-line);border-radius:9px;overflow:hidden;background:var(--cp-panel)}
.jar-native .info-cover .info-avatar{float:none;margin:0;display:block;width:100%;height:auto;max-width:100%;max-height:none;object-fit:contain;border-radius:0}
.jar-native .info-portrait-zoom{display:none}
@container cardreader (width > 600px){
 .jar-native .info-page[data-tall-portrait]:not([data-expanded-portrait]):not([data-without-cover]){grid-template-columns:fit-content(34%) minmax(0,1fr)}
 .jar-native .info-page[data-tall-portrait]:not([data-expanded-portrait]) .info-cover{width:fit-content;max-width:100%}
 .jar-native .info-page[data-tall-portrait]:not([data-expanded-portrait]) .info-avatar{width:auto;max-height:min(44dvh,380px)}
 .jar-native .info-page[data-tall-portrait] .info-cover{position:relative}
 .jar-native .info-page[data-tall-portrait] .info-portrait-zoom{display:block;position:absolute;top:4px;right:4px;max-width:calc(100% - 8px);min-height:32px;padding:2px 6px;font-size:12px;color:#fff;background:#15131be8}
}
.jar-native .info-page[data-without-cover]{grid-template-columns:minmax(0,1fr);grid-template-areas:"title" "meta" "details"}
.jar-native .info-page[data-without-cover] .info-cover{display:none}
.jar-native .info-heading{grid-area:title;min-width:0}
.jar-native .info-metadata{grid-area:meta;min-width:0}
.jar-native .info-source-badge{margin:0 0 5px;color:var(--cp-muted);font-size:12px;font-weight:600;letter-spacing:.03em}
.jar-native .info-heading h2{margin:0;font-size:clamp(24px,3.5cqi,36px);line-height:1.13;letter-spacing:-.025em;color:color-mix(in srgb,var(--info-accent) 45%,var(--cp-text));overflow-wrap:anywhere}
.jar-native .info-main{grid-area:details;min-width:0}
.jar-native .info-teaser{margin:12px 0 0;line-height:1.6}
.jar-native .info-tagline{font-size:15px;line-height:1.6;margin:10px 0 14px;opacity:.9;white-space:pre-wrap}
.jar-native .info-facts{display:flex;flex-wrap:wrap;gap:10px 22px;margin:12px 0 18px}
.jar-native .info-facts>div{min-width:0}.jar-native .info-facts dt{font-size:12px;opacity:.65;margin-bottom:3px}
.jar-native .info-facts dd{font-size:14px;font-weight:600;margin:0;font-variant-numeric:tabular-nums}
.jar-native .info-tags{gap:6px;margin:12px 0}
.jar-native .info-tags span{background:var(--info-tint);border:1px solid #ffffff19;border-radius:6px;padding:3px 8px;font-size:12px;overflow-wrap:anywhere;max-width:100%}
.jar-native .info-section-tabs{display:flex;gap:16px;overflow-x:auto;border-bottom:1px solid #ffffff25;margin:0 0 18px;scrollbar-width:thin}
.jar-native .info-section-tabs button{flex:none;border:0;border-bottom:2px solid transparent;border-radius:0;background:transparent;padding:10px 0;min-height:44px;font-size:13px;color:inherit;opacity:.7}
.jar-native .info-section-tabs button[aria-selected=true]{color:var(--info-accent);border-bottom-color:var(--info-accent);opacity:1}
.jar-native .info-section{min-width:0;padding:clamp(10px,1.8cqi,18px);border:1px solid var(--cp-line);border-radius:10px;background:var(--cp-panel)}
.jar-native .info-section .page-content>:last-child{margin-bottom:0}
.jar-native .info-lorebooks{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(260px,100%),1fr));gap:12px}
.jar-native .info-lorebook-card{display:flex;flex-direction:column;align-items:flex-start;gap:10px;min-width:0;padding:16px;text-align:left;white-space:normal;border:1px solid var(--cp-line);border-radius:12px;background:var(--cp-fill);overflow-wrap:anywhere}
.jar-native article.info-lorebook-card{cursor:default}.jar-native .info-lorebook-card strong{font-size:17px;color:var(--info-accent);line-height:1.35}
.jar-native .info-lorebook-description{font-size:14px;line-height:1.55;color:var(--cp-text)}
.jar-native .info-lorebook-visibility{margin-top:auto;color:var(--cp-muted);font-size:12px}
.jar-native .info-lorebook-view{display:flex;flex-direction:column;min-height:0;min-width:0;max-height:inherit}
.jar-native .lorebook-toolbar{display:flex;flex:none;align-items:center;justify-content:space-between;gap:12px;padding:8px 0;border-bottom:1px solid var(--cp-line)}
.jar-native .lorebook-toolbar button{min-height:44px;flex:none}.jar-native .lorebook-toolbar button:first-child{flex:0 1 auto;min-width:0;text-align:left}
.jar-native .lorebook-stage{position:relative;min-width:0;min-height:0;display:flex;flex-direction:column}
.jar-native.info-popup .lorebook-reader{min-height:0;overflow:auto;overscroll-behavior:contain;padding:16px 6px 12px 0;scrollbar-gutter:stable}
.jar-native.info-popup .info-lorebook-view,.jar-native.info-popup .lorebook-stage,.jar-native.info-popup .lorebook-reader{flex:1 1 0;min-height:0}
.jar-native .lorebook-heading{margin:0 0 18px}.jar-native .lorebook-heading h2{font-size:clamp(25px,4vw,36px);line-height:1.2;margin:5px 0;overflow-wrap:anywhere}
.jar-native .lorebook-summary{white-space:pre-wrap;overflow-wrap:anywhere;margin:0}.jar-native .lorebook-metadata{font-size:13px}
.jar-native pre.lorebook-raw{max-height:none;margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font:13px/1.6 ui-monospace,monospace}
.jar-native .lb-json-key{color:var(--info-accent)}.jar-native .lb-json-string{color:var(--cp-text)}
.jar-native .lb-entry-tools{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:12px}
.jar-native .lb-entry-switch{display:inline-flex;gap:2px;padding:2px;border:1px solid var(--cp-line);border-radius:9px;background:var(--cp-panel)}
.jar-native .lb-entry-switch button{min-height:36px;padding:4px 10px;border:0;border-radius:6px;background:transparent;color:var(--cp-muted)}
.jar-native .lb-entry-switch button[aria-pressed=true]{background:var(--info-tint);color:var(--info-accent)}
.jar-native .lorebook-section [hidden]{display:none!important}
.jar-native .lb-entry{min-width:0;margin-bottom:8px;border:1px solid var(--cp-line);border-radius:9px;background:var(--cp-fill);overflow-wrap:anywhere}
.jar-native .lb-entry[open]{border-color:color-mix(in srgb,var(--info-accent) 52%,var(--cp-line))}
.jar-native .lb-entry summary{display:flex;align-items:center;gap:10px;min-height:48px;padding:9px 12px;list-style:none;cursor:pointer}
.jar-native .lb-entry summary::-webkit-details-marker{display:none}
.jar-native .lb-entry-num{color:var(--cp-muted);font:12px ui-monospace,monospace}.jar-native .lb-entry[open] .lb-entry-num{color:var(--info-accent)}
.jar-native .lb-entry-heading{min-width:0}.jar-native .lb-entry-heading small{display:block;color:var(--cp-muted)}
.jar-native .lb-entry-tail{margin-left:auto;display:flex;gap:7px;align-items:center}
.jar-native .lb-entry-state,.jar-native .lb-entry-key{border:1px solid var(--cp-line);padding:1px 6px;border-radius:5px;font-size:12px}
.jar-native .lb-entry-caret{height:7px;width:7px;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(-45deg)}.jar-native .lb-entry[open] .lb-entry-caret{transform:rotate(45deg)}
.jar-native .lb-entry-body{padding:0 14px 14px}.jar-native .lb-entry-prose{white-space:pre-wrap;line-height:1.6;margin:0}
.jar-native .lb-entry-meta{display:flex;align-items:baseline;flex-wrap:wrap;gap:5px 7px;margin-top:9px;font-size:12px;color:var(--cp-muted)}
.jar-native .lb-entry-key{color:var(--info-accent);background:var(--info-tint);max-width:100%}.jar-native .lb-entry-rule{display:inline-block;color:var(--cp-muted);margin:8px 12px 0 0}
@media(pointer:coarse){.jar-native .lb-entry-switch button{min-height:44px}}
.jar-native .page-content{font-size:15px;line-height:1.65;overflow-wrap:anywhere;isolation:isolate;contain:layout paint;display:flow-root;container-type:inline-size}
.jar-native .page-content *{max-width:100%!important;min-width:0!important;box-sizing:border-box}
@keyframes cp-ring-turn{from{rotate:0turn}to{rotate:1turn}}
.jar-native .page-content .cp-rotating-ring{animation:cp-ring-turn var(--cp-ring-period) linear var(--cp-ring-delay,0s) infinite var(--cp-ring-direction)}
@supports ((background-clip:text) or (-webkit-background-clip:text)){
 @media (forced-colors:none){.jar-native .page-content .cp-gradient-text{-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent}}
}
@media (forced-colors:active){.jar-native .page-content .cp-gradient-text{color:CanvasText!important;-webkit-text-fill-color:CanvasText}}
.jar-native .page-content label{display:inline;margin:0}
.jar-native .page-content .cp-section-tabs{display:block!important;container-type:inline-size}
.jar-native .cp-section-tabs>.cp-section-tablist{display:flex;gap:3px;align-items:stretch;overflow-x:auto;overscroll-behavior-x:contain;scrollbar-width:thin}
.jar-native .cp-section-tablist>button{position:relative;flex:1 0 auto;min-height:44px;width:auto!important;margin:0!important;padding:5px 3px;font-size:10px;line-height:1.2;text-align:center;white-space:nowrap}
.jar-native .cp-section-tablist>button[aria-selected=true]{box-shadow:inset 0 -2px currentColor}
.jar-native .cp-section-tablist>button:focus-visible{outline-offset:-2px}
.jar-native .cp-section-tablist>button>.cp-section-highlight{position:absolute;inset:0;width:100%!important;height:100%!important;margin:0!important;pointer-events:none}
.jar-native .cp-section-tablist>button:not([aria-selected=true])>.cp-section-highlight,.jar-native .cp-section-tabs>[hidden]{display:none!important}
@container (max-width:400px){
 .jar-native .cp-section-tabs>.cp-section-tablist{gap:2px}
 .jar-native .cp-section-tablist>button{padding-inline:2px!important}
}
.jar-native .page-content input[type=range]{appearance:auto;display:block;width:100%;min-height:32px;margin-inline:0;padding:0;border:0;background:transparent;accent-color:var(--info-accent)}
.jar-native .page-content> :first-child{margin-top:0}
.jar-native .page-content h1{font-size:26px;line-height:1.25;margin:24px 0 12px}
.jar-native .page-content h2{font-size:23px;line-height:1.3;margin:22px 0 10px}
.jar-native .page-content h3{font-size:19px;line-height:1.35;margin:20px 0 8px}
.jar-native .page-content p{margin:0 0 16px}
.jar-native .page-content img{display:block;float:none;margin:0;width:auto;max-width:100%!important;max-height:1200px!important;height:auto!important;object-fit:contain;border-radius:0}
.jar-native .page-content blockquote{margin:16px 0;padding:12px 16px;border-left:3px solid var(--info-accent);background:var(--info-tint);border-radius:0 8px 8px 0}
.jar-native .page-content blockquote>:last-child{margin-bottom:0}
.jar-native .page-content hr{border:0;border-top:1px solid #ffffff30;margin:22px 0}
.jar-native .page-content pre{font-family:ui-monospace,monospace;font-size:13px;border:1px solid #ffffff20;border-radius:8px;padding:12px;background:#0002}
.jar-native .page-content code{font-family:ui-monospace,monospace;font-size:.9em;overflow-wrap:anywhere}
.jar-native .page-content .cp-table-scroll{overflow-x:auto;overscroll-behavior-x:contain}
.jar-native .page-content table{display:table;overflow:visible;border-collapse:collapse;overflow-wrap:normal;word-break:normal}
.jar-native .page-content td,.jar-native .page-content th{vertical-align:middle}
.jar-native .page-content table:not([style]):not(:has([style])) :is(th,td){border:1px solid #ffffff25;padding:6px 10px}
.jar-native .page-content input[type=checkbox]:not(.cp-spoiler input){appearance:auto;display:inline-block;width:1em;height:1em;min-height:0;padding:0;vertical-align:middle;margin:0 .4em 0 0;accent-color:var(--info-accent)}
.jar-native .page-content ul,.jar-native .page-content ol{padding-left:24px}
.jar-native .page-content a{color:var(--info-accent);text-decoration:underline;text-underline-offset:3px}
.jar-native .page-content figure{margin:16px 0}.jar-native .page-content figcaption{font-size:13px;text-align:center;opacity:.8}
.jar-native .info-greeting{border:1px solid #ffffff20;background:#ffffff03;border-radius:10px;margin:0 0 12px;padding:0 14px}
.jar-native .greeting-title{font-size:15px;line-height:1.5;margin:0;padding:14px 0 10px;font-weight:600;overflow-wrap:anywhere}
.jar-native .info-greeting>.page-content{padding:4px 0 12px}
.jar-native .greeting-controls{display:flex;align-items:center;justify-content:center;gap:12px;margin:0 0 12px;min-width:0}
.jar-native .greeting-controls>button{flex:none;width:44px;min-width:44px;height:44px;padding:0;font-size:22px;line-height:1}
.jar-native .greeting-controls>button:disabled{opacity:.35;cursor:default}
.jar-native .greeting-jump{display:flex;align-items:center;justify-content:center;gap:7px;font-size:13px;white-space:nowrap;min-width:0;margin:0}
.jar-native .greeting-jump input{box-sizing:border-box;width:62px;min-width:0;min-height:44px;padding:6px;text-align:center;font-size:16px;font-variant-numeric:tabular-nums;border:1px solid #ffffff30;border-radius:8px;background:#ffffff08;color:inherit}
.jar-native .greeting-jump input::-webkit-inner-spin-button,.jar-native .greeting-jump input::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}
.jar-native .greeting-jump input{appearance:textfield;-moz-appearance:textfield}
.jar-native .greeting-slide{touch-action:pan-x pan-y pinch-zoom;overflow-anchor:none}
.jar-native .greeting-slide:focus-visible,.jar-native .greeting-controls :focus-visible{outline:2px solid var(--info-accent);outline-offset:3px}
.jar-native .greeting-announcement{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.jar-native.info-popup .info-footer{margin:0;padding:12px 0 0;gap:8px;align-items:center;background:var(--bg-primary,#18141f)}
.jar-native .card-gallery{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(145px,100%),1fr));gap:12px}
.jar-native .card-gallery[hidden],.jar-native .gallery-detail[hidden]{display:none}
.jar-native .card-gallery button{display:flex;flex-direction:column;gap:6px;min-width:0;padding:6px;overflow-wrap:anywhere}
.jar-native .card-gallery img{display:block;width:100%;aspect-ratio:1;object-fit:cover;border-radius:5px}
.jar-native .gallery-detail img{display:block;float:none;margin:10px auto;max-width:100%;max-height:72vh;object-fit:contain}
.jar-native .gallery-position{margin-inline-start:12px;font-size:13px;font-variant-numeric:tabular-nums}
.jar-native .info-footer .primary{min-width:112px;background:#8056bc}
.jar-native .info-source-link{font-size:13px;color:var(--info-accent);text-decoration:none;margin-left:auto;padding:10px 6px;min-height:44px;display:flex;align-items:center}
.jar-native .info-footer>.info-source-link{margin:0 auto 0 0;padding:8px 10px;border:1px solid var(--cp-line);border-radius:8px;white-space:nowrap}
.jar-native .info-footer>[hidden]{display:none}
@container cardreader (max-width:600px){
 .jar-native .info-page{grid-template-columns:minmax(0,1fr);grid-template-areas:"title" "art" "meta" "details";grid-template-rows:auto;gap:10px;padding:5px}
 .jar-native .info-section:has(>.page-content){padding:0;border:0}
 .jar-native .info-facts,.jar-native .info-tags{margin:8px 0;gap:6px 10px}
}
@media(max-width:600px){
 .jar-native.info-shell{padding:0 3px max(3px,env(safe-area-inset-bottom,0px))}
 .jar-native.info-shell .info-preview-bar{margin:0 0 4px;padding:4px 8px}
 .jar-native.info-shell .info-footer{padding:4px 3px 0}
 .jar-native.info-popup .info-scroll{padding-right:0;scrollbar-gutter:auto}
 .jar-native .info-section-tabs{gap:14px}
 .jar-native .info-footer button{font-size:13px;padding:8px 12px}.jar-native .info-footer .primary{min-width:90px}
 .jar-native .info-source-link{font-size:12px;margin-left:0;flex:1;justify-content:center}
}
${saucepanPreviewCss}
${datacatPreviewCss}
`;

