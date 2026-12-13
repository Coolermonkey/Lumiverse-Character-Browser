// Saucepan presentation only: retain the shared DOM, section navigation and actions.
export const saucepanPreviewCss=`
.jar-native.info-popup[data-source=saucepan] .info-page{
  gap:14px 24px;padding:20px;border-color:var(--cp-line);
  background:var(--lumiverse-bg-opaque,var(--cp-panel));color:var(--cp-text);
}
.jar-native.info-popup[data-source=saucepan] .info-heading h2{
  font-size:clamp(22px,3cqi,30px);line-height:1.2;letter-spacing:-.015em;color:var(--cp-text)
}
.jar-native.info-popup[data-source=saucepan] .info-tagline{margin:0 0 12px;font-size:14px;line-height:1.65;color:var(--cp-muted);opacity:1}
.jar-native.info-popup[data-source=saucepan] .info-tags{margin:10px 0;gap:6px}
.jar-native.info-popup[data-source=saucepan] .info-tags span{padding:3px 8px;line-height:1.4;background:var(--cp-fill);border-color:var(--cp-line);color:var(--cp-muted)}
.jar-native.info-popup[data-source=saucepan] .info-facts{gap:8px 22px;margin:12px 0 0;padding-top:12px;border-top:1px solid var(--cp-line)}
.jar-native.info-popup[data-source=saucepan] .info-facts dt{color:var(--cp-muted);opacity:1}
.jar-native.info-popup[data-source=saucepan] .info-cover{border-color:var(--cp-line);background:var(--lumiverse-card-image-bg,var(--cp-fill))}
.jar-native.info-popup[data-source=saucepan] .info-cover .info-avatar{max-height:min(38dvh,320px);object-fit:contain}
.jar-native.info-popup[data-source=saucepan] .info-section{padding:18px 20px;border-color:var(--cp-line);background:var(--lumiverse-bg-elevated,var(--cp-panel))}
.jar-native.info-popup[data-source=saucepan] .info-section>.page-content{max-width:76ch;margin-inline:auto;font-size:calc(15px * var(--lumiverse-font-scale,1));line-height:1.75}
@container cardreader (width > 600px){
  .jar-native.info-popup[data-source=saucepan] .info-page:not([data-without-cover]){grid-template-columns:minmax(0,28%) minmax(0,1fr)}
}
@container cardreader (max-width:600px){
  .jar-native.info-popup[data-source=saucepan] .info-page{padding:10px;gap:12px}
  .jar-native.info-popup[data-source=saucepan] .info-cover{max-width:100%;width:fit-content;justify-self:center}
  .jar-native.info-popup[data-source=saucepan] .info-cover .info-avatar{width:auto;max-width:100%;max-height:min(36dvh,240px)}
  .jar-native.info-popup[data-source=saucepan] .info-heading h2{font-size:22px}
  .jar-native.info-popup[data-source=saucepan] .info-section{padding:12px 0;border:0;background:transparent}
}
`;
