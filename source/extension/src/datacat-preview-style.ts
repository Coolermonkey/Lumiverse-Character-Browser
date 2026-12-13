// Datacat keeps the shared preview controls and section ordering.
export const datacatPreviewCss=`
.jar-native.info-popup[data-source=datacat] .info-page{gap:14px 24px;border-color:var(--cp-line);background:var(--lumiverse-bg-opaque,var(--cp-panel));color:var(--cp-text)}
.jar-native.info-popup[data-source=datacat] .info-heading h2{font-size:clamp(22px,3cqi,30px);line-height:1.2;letter-spacing:-.015em;color:var(--cp-text)}
.jar-native.info-popup[data-source=datacat] .info-cover{background:var(--lumiverse-card-image-bg,var(--cp-fill))}
.jar-native.info-popup[data-source=datacat] .info-cover .info-avatar{max-height:min(38dvh,320px);object-fit:contain}
.jar-native.info-popup[data-source=datacat] .info-tags{margin:10px 0;gap:6px}
.jar-native.info-popup[data-source=datacat] .info-tags span{line-height:1.4;background:var(--cp-fill);border-color:var(--cp-line);color:var(--cp-muted)}
.jar-native.info-popup[data-source=datacat] .info-facts{margin:12px 0 0;gap:8px 22px;padding-top:12px;border-top:1px solid var(--cp-line)}
.jar-native.info-popup[data-source=datacat] .info-facts dt{color:var(--cp-muted);opacity:1}
.jar-native.info-popup[data-source=datacat] .info-section{background:var(--lumiverse-bg-elevated,var(--cp-panel))}
.jar-native.info-popup[data-source=datacat] .info-section>.page-content:not(:has(>.cp-original-card)){max-width:76ch;margin-inline:auto;line-height:1.75;font-size:calc(15px * var(--lumiverse-font-scale,1))}
.jar-native.info-popup[data-source=datacat] .info-section:has(>.page-content>.cp-original-card){padding:0;border:0;background:transparent}
.jar-native.info-popup[data-source=datacat] .page-content img{margin:1em auto;border-radius:8px}
@container cardreader (width > 600px){
 .jar-native.info-popup[data-source=datacat] .info-page:not([data-without-cover]){grid-template-columns:minmax(0,28%) minmax(0,1fr)}
}
@container cardreader (max-width:600px){
 .jar-native.info-popup[data-source=datacat] .info-page{padding:10px;gap:12px}
 .jar-native.info-popup[data-source=datacat] .info-cover{width:fit-content;max-width:100%;justify-self:center}
 .jar-native.info-popup[data-source=datacat] .info-cover .info-avatar{width:auto;max-width:100%;max-height:min(36dvh,240px)}
 .jar-native.info-popup[data-source=datacat] .info-heading h2{font-size:22px}
 .jar-native.info-popup[data-source=datacat] .info-section{padding:12px 0;border:0;background:transparent}
}
`;
