export const photoGalleryCss=`
dialog.jar-native.cp-photo-gallery{
  box-sizing:border-box;position:fixed;inset:0;margin:auto;
  width:min(1120px,calc((100vw - 48px) / var(--lumiverse-ui-scale,1)));
  height:min(980px,calc((100dvh - 48px) / var(--lumiverse-ui-scale,1)));
  max-width:none;max-height:none;padding:0;overflow:hidden;
  border:1px solid var(--lumiverse-border,#9370db30);border-radius:var(--lumiverse-radius-xl,16px);
  background:var(--lumiverse-gradient-modal,var(--lumiverse-bg-opaque,#1c1826));
  color:var(--lumiverse-text,#eee9f3);font-family:var(--lumiverse-font-family,system-ui,sans-serif);
  font-size:calc(14px * var(--lumiverse-font-scale,1));line-height:1.4;
  box-shadow:var(--lumiverse-shadow-xl,0 20px 60px #0008)
}
dialog.cp-photo-gallery:not([open]){display:none}dialog.cp-photo-gallery[open]{display:flex;flex-direction:column;gap:0}
.cp-photo-gallery::backdrop{background:var(--lumiverse-modal-backdrop,#0009);backdrop-filter:blur(var(--lcs-glass-soft-blur,6px))}
dialog.cp-photo-gallery .gallery-popup-header{display:flex;align-items:center;justify-content:space-between;gap:12px;flex:none;padding:12px 16px;border-bottom:1px solid var(--lumiverse-border,#9370db30)}
dialog.cp-photo-gallery h2{display:flex;align-items:center;gap:10px;font:inherit;font-weight:600;min-width:0;margin:0}
dialog.cp-photo-gallery svg{width:18px;height:18px;flex:none}
dialog.cp-photo-gallery h2 svg{color:var(--lumiverse-primary-text,#ba87ff);box-sizing:content-box;padding:8px;border-radius:var(--lumiverse-radius-md,10px);background:var(--lumiverse-primary-soft,#9370db26)}
dialog.cp-photo-gallery button{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;min-width:44px;padding:8px 14px;font:inherit;font-weight:500;border:1px solid var(--lumiverse-border,#9370db30);border-radius:var(--lumiverse-radius-md,10px);background:var(--lumiverse-surface-raised,var(--lumiverse-bg-elevated,#231e30));color:var(--lumiverse-text,#eee9f3);cursor:pointer;transition:background var(--lumiverse-transition-fast,150ms ease),border-color var(--lumiverse-transition-fast,150ms ease)}
dialog.cp-photo-gallery button:hover:not(:disabled){background:var(--lumiverse-primary-soft,#9370db26);border-color:var(--lumiverse-border-hover,#9370db66)}
dialog.cp-photo-gallery button:disabled{opacity:.4;cursor:default}
dialog.cp-photo-gallery :focus-visible{outline:2px solid var(--lumiverse-primary,#9370db);outline-offset:2px}
dialog.cp-photo-gallery .gallery-popup-header button{padding:10px;background:transparent;border-color:transparent;color:var(--lumiverse-text-muted,#b7acbf)}
dialog.cp-photo-gallery .info-image-viewport{width:auto;margin:16px 16px 0;border-radius:var(--lumiverse-radius-lg,12px);background:var(--lumiverse-card-image-bg,var(--lumiverse-fill-subtle,#0002));flex:1 1 0;min-height:0;overscroll-behavior:contain}
dialog.cp-photo-gallery .gallery-popup-caption{margin:0;padding:10px 16px;max-height:4.8em;box-sizing:border-box;overflow:auto;overflow-wrap:anywhere;text-align:center;font-size:.93em;color:var(--lumiverse-text-muted,#b7acbf);flex:none}
dialog.cp-photo-gallery .gallery-popup-footer{display:flex;align-items:center;justify-content:center;gap:20px;flex:none;padding:12px 16px;border-top:1px solid var(--lumiverse-border,#9370db30)}
dialog.cp-photo-gallery .gallery-popup-footer>span{min-width:100px;padding:6px 10px;border-radius:var(--lumiverse-radius,8px);text-align:center;font-variant-numeric:tabular-nums;white-space:nowrap;font-size:.86em;background:var(--lumiverse-primary-soft,#9370db26);color:var(--lumiverse-primary-text,#ba87ff)}
dialog.cp-photo-gallery .info-photo-hint{text-align:center;font-size:.86em;color:var(--lumiverse-text-muted,#b7acbf);padding:0 16px 12px;margin:0;flex:none}
dialog.cp-photo-gallery .gallery-popup-message{margin:0;padding:8px 16px;text-align:center;color:var(--lumiverse-text-muted,#b7acbf);flex:none}
dialog.cp-photo-gallery>button{align-self:center;margin:0 16px 8px}
dialog.cp-photo-gallery [hidden]{display:none!important}
@media(max-width:600px){
  dialog.jar-native.cp-photo-gallery{width:calc((100vw - 16px - env(safe-area-inset-left,0px) - env(safe-area-inset-right,0px)) / var(--lumiverse-ui-scale,1));height:calc((100dvh - 16px - env(safe-area-inset-top,0px) - env(safe-area-inset-bottom,0px)) / var(--lumiverse-ui-scale,1));border-radius:var(--lumiverse-radius-lg,12px)}
  dialog.cp-photo-gallery .gallery-popup-header{padding:8px 12px}
  dialog.cp-photo-gallery .info-image-viewport{margin:12px 12px 0}
  dialog.cp-photo-gallery .gallery-popup-footer{gap:8px;padding:10px 12px}
  dialog.cp-photo-gallery .gallery-popup-footer button{padding:8px 10px;font-size:.93em;gap:4px}
  dialog.cp-photo-gallery .gallery-popup-footer>span{min-width:0;padding:6px 8px}
}
@media(prefers-reduced-motion:reduce){dialog.cp-photo-gallery button{transition:none}}
`;
