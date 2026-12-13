export const cardReviewCss=`
.jar-native.review-popup{
  display:flex;flex-direction:column;padding:0;min-height:0;max-height:min(82dvh,790px);overflow:hidden;
  color:var(--cp-text);background:var(--cp-panel);--review-pink:#f5b5cf;--review-success:var(--cp-success)
}
@media (min-width:601px) and (hover:hover) and (pointer:fine){
  .jar-native.review-popup{height:min(82dvh,790px);max-height:inherit}
  .jar-native.review-popup>.review-toolbar{flex:none}
}
.jar-native .review-toolbar,.jar-native .review-footer{display:flex;align-items:center;justify-content:space-between;gap:12px;background:var(--cp-raised)}
.jar-native .review-toolbar{position:relative;z-index:4;min-height:49px;padding:2px 16px;border-bottom:1px solid var(--cp-line)}
.jar-native .review-toolbar strong,.jar-native .review-actions .primary{display:inline-flex;align-items:center;gap:8px}
.jar-native .review-toolbar strong{font-size:15px}
.jar-native .review-toolbar svg,.jar-native .review-tabs svg,.jar-native .review-actions svg{width:16px;height:16px;flex:none}
.jar-native .review-toolbar svg{color:var(--cp-accent)}
.jar-native .review-more{border:0}
.jar-native .review-more>summary{display:grid;place-content:center;min-width:44px;min-height:44px;list-style:none;color:var(--cp-muted);letter-spacing:2px}
.jar-native .review-more>summary::-webkit-details-marker,.jar-native .review-book>details>summary::-webkit-details-marker{display:none}
.jar-native .review-menu{position:absolute;right:10px;top:calc(100% - 2px);width:max-content;max-width:calc(100% - 20px);border:1px solid var(--cp-line);border-radius:9px;padding:5px;background:var(--cp-raised);box-shadow:0 6px 20px #0004}
.jar-native .review-menu>div{padding:8px}
.jar-native .review-menu p{margin:4px 0 12px;font-size:13px}
.jar-native .review-menu button{font-size:13px}
.jar-native .review-menu button:last-child,.jar-native .review-menu>button{color:var(--cp-error)}
.jar-native .review-menu>div button+button{margin-inline-start:6px}
.jar-native .review-scroll{flex:1 1 auto;min-height:0;overflow:auto;overscroll-behavior:contain;scroll-behavior:auto;overflow-wrap:anywhere}
.jar-native .review-lore-recovery{margin:10px 0 14px;padding:5px 10px;background:var(--cp-fill);border:1px solid var(--cp-line);border-radius:8px;min-width:0}
.jar-native .review-recovery-row{display:flex;align-items:center;gap:4px 8px;flex-wrap:wrap}
.jar-native .review-recovery-row strong{flex:1 1 130px;min-width:0;color:var(--cp-warning);font-size:13px}
.jar-native .review-lore-recovery[data-state=complete] strong{color:var(--review-success)}
.jar-native .review-lore-recovery p{font-size:13px;color:var(--cp-muted);margin:6px 0 8px;overflow-wrap:anywhere}
.jar-native .review-recovery-details{border-top:1px solid var(--cp-line);margin-top:5px;padding-top:4px}
.jar-native .review-lore-recovery button{min-height:44px;max-width:100%;padding:6px 10px;font-size:13px;white-space:normal}
.jar-native .review-lore-recovery .review-recovery-toggle{background:transparent;border-color:transparent;color:var(--cp-muted);padding-inline:6px}
.jar-native .review-header{position:relative;isolation:isolate;display:grid;align-items:center;min-height:clamp(110px,18dvh,160px);overflow:hidden;background:linear-gradient(110deg,#2f2337,#18131e 80%);border-bottom:1px solid var(--cp-line)}
.jar-native .review-header>img{position:absolute;inset:0;z-index:-2;float:none;margin:0;width:100%;height:100%;max-width:none;max-height:none;object-fit:cover;object-position:50% 37%;border-radius:0}
.jar-native .review-header:after{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(90deg,#211a2af5 0%,#211a2ad9 34%,#211a2a69 67%,#211a2a36)}
.jar-native .review-heading{width:fit-content;max-width:90%;padding:17px clamp(14px,3cqw,28px);color:#fff5fa;text-shadow:0 1px 5px #160e18}
.jar-native .review-heading h2{color:inherit;font:500 clamp(24px,4.2cqw,38px)/1.15 Georgia,serif;letter-spacing:-.025em;margin:4px 0 6px;overflow-wrap:anywhere}
.jar-native .review-heading .review-eyebrow,.jar-native .review-heading .review-creator{color:var(--review-pink);font-size:12px;font-weight:650;margin:0}
.jar-native .review-heading .review-creator{color:#f5d6e3}
.jar-native .review-attention{color:#ffce95;font-size:13px}
.jar-native .review-notices{border:1px solid #cd965d50;background:var(--cp-fill);border-radius:8px;margin:14px clamp(14px,2.5cqw,24px) 0;padding:0 12px;color:var(--cp-text);font-size:13px}
.jar-native .review-notices summary{font-weight:600}.jar-native .review-notices ul{margin:0 0 9px;padding-inline-start:20px}
.jar-native .review-workspace{display:grid;grid-template-columns:clamp(138px,22%,175px) minmax(0,1fr);min-height:min(260px,37dvh)}
.jar-native .review-tabs{position:sticky;top:0;align-self:start;display:grid;gap:4px;padding:14px 8px}
.jar-native .review-reader{min-width:0;border-inline-start:1px solid var(--cp-line)}
.jar-native .review-tabs button{display:flex;align-items:center;text-align:start;gap:8px;border:0;min-height:40px;padding:8px 10px;color:var(--cp-muted);background:transparent;font-size:13px}
.jar-native .review-tabs button[aria-selected=true]{color:var(--cp-text);background:color-mix(in srgb,var(--cp-accent) 19%,var(--cp-panel))}
.jar-native .review-tab-count{margin-inline-start:auto;font-size:12px;font-variant-numeric:tabular-nums}
.jar-native .review-section{min-width:0;padding:18px clamp(14px,2.5cqw,24px)}
.jar-native .review-section>h3,.jar-native .review-section-title h3{font-size:19px;line-height:1.35;letter-spacing:-.02em;margin:0}
.jar-native .review-section-title{display:flex;align-items:baseline;justify-content:space-between;gap:8px;flex-wrap:wrap}
.jar-native .review-selection,.jar-native .review-section>.muted,.jar-native .review-footnote{color:var(--cp-muted);font-size:13px}
.jar-native .review-section>.muted{margin:3px 0 12px}
.jar-native .review-footnote{margin:10px 0 0;font-size:12px}
.jar-native .review-field{margin:16px 0}.jar-native .review-field>h3{font-size:13px;color:var(--cp-accent);margin:0 0 5px}
.jar-native .review-text{white-space:pre-wrap;overflow-wrap:anywhere;font-size:14px;line-height:1.65}
.jar-native .review-additional{margin-top:16px;padding:0;border:0;border-top:1px solid var(--cp-line)}
.jar-native .review-additional>summary{min-height:44px;padding:11px 2px;cursor:pointer;font-weight:600}
.jar-native .review-tags{display:flex;flex-wrap:wrap;gap:6px}.jar-native .review-tags span{background:var(--cp-fill);border:1px solid var(--cp-line);border-radius:6px;padding:3px 8px;font-size:12px}
.jar-native .review-greeting-anchor{height:0}
.jar-native .review-section .greeting-slide{padding:0 12px}
.jar-native .review-book{position:relative;min-width:0;margin:7px 0 0;border:1px solid var(--cp-line);border-radius:8px;background:var(--cp-fill)}
.jar-native .review-script{padding:14px;overflow-wrap:anywhere}
.jar-native .review-script-heading{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.jar-native .review-script-caption{min-width:0;flex:1 1 140px}.jar-native .review-script-caption strong{display:block;font-size:14px}
.jar-native .review-script-status{display:block;margin-top:3px;font-size:12px;color:var(--cp-muted)}
.jar-native .review-script-status[data-state=retrieved]{color:var(--review-success)}
.jar-native .review-script-download{flex:none;font-size:12px;padding:7px 10px;min-height:40px}
.jar-native .review-script-reason,.jar-native .review-script-meta,.jar-native .review-script-download-status{font-size:12px;color:var(--cp-muted);margin:8px 0 0;overflow-wrap:anywhere}
.jar-native .review-script-source{border:0;border-top:1px solid var(--cp-line);margin:12px 0 0;padding:0}
.jar-native .review-script-source>summary{min-height:40px;padding:10px 0;font-size:12px;color:var(--cp-muted);cursor:pointer}
.jar-native .review-script-code{max-width:100%;max-height:360px;overflow:auto;overscroll-behavior:contain;white-space:pre;overflow-wrap:normal;tab-size:2;margin:10px 0 0;padding:12px;border:1px solid var(--cp-line);border-radius:6px;background:var(--cp-panel);font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:12px;line-height:1.6}
.jar-native .review-script-code code{font:inherit;white-space:inherit;color:var(--cp-text)}
.jar-native .review-book-choice{display:flex;align-items:center;gap:10px;min-height:53px;margin:0 44px 0 0;padding:8px 0 8px 12px;cursor:pointer}
.jar-native .review-book-choice input{margin:0;width:17px;height:17px;accent-color:var(--cp-accent)}
.jar-native .review-book-choice strong,.jar-native .review-book-meta{display:block;overflow-wrap:anywhere}
.jar-native .review-book-choice strong{font-size:14px}.jar-native .review-book-meta{font-size:12px;color:var(--cp-muted)}
.jar-native .review-book-meta.recovered{color:var(--cp-warning)}
.jar-native .review-book>details{border:0;margin:0;padding:0}
.jar-native .review-book>details>summary{display:grid;place-content:center;list-style:none;position:absolute;inset:0 0 auto auto;width:44px;height:53px;color:var(--cp-muted)}
.jar-native .review-book>details>summary:after{content:"";width:7px;height:7px;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(45deg)}
.jar-native .review-book>details[open]>summary:after{transform:rotate(225deg)}
.jar-native .review-entry{padding:0 12px;border:0;border-top:1px solid var(--cp-line)}
.jar-native .review-entry summary{font-size:13px}.jar-native .review-entry .review-text{padding-bottom:12px}
.jar-native .review-empty{padding:16px 0}.jar-native .review-empty h3{font-size:15px}
.jar-native.review-popup>.review-footer{position:static;flex:none;flex-wrap:wrap;min-width:0;gap:8px 12px;margin:0;padding:10px 16px max(10px,env(safe-area-inset-bottom,0px));border-top:1px solid var(--cp-line);background:var(--cp-raised)}
.jar-native .review-status.status{flex:1 1 9em;min-width:0;max-height:15dvh;overflow:auto;margin:0;padding:0;border:0;background:transparent;color:var(--cp-muted);font-size:13px}
.jar-native .review-status:is([data-state=ready],[data-state=done]){color:var(--review-success)}
.jar-native .review-status:is([data-state=failed],[data-state=partial],[data-state=interrupted],[data-state=incomplete]){color:var(--cp-warning)}
.jar-native .review-status:before{content:"";display:inline-block;width:6px;height:6px;vertical-align:middle;margin-inline-end:7px;border-radius:50%;background:currentColor}
.jar-native .review-footer>.muted{flex-basis:100%;margin:0;max-height:12dvh;overflow:auto;font-size:12px}
.jar-native .review-actions{display:flex;justify-content:flex-end;flex-wrap:wrap;gap:8px;padding:0;margin-inline-start:auto}
.jar-native .review-actions button{padding:8px 14px;font-size:13px}
.jar-native .review-actions .primary{order:2}
@container cardreader (max-width:600px){
  .jar-native .review-workspace{display:block;min-height:min(230px,35dvh)}
  .jar-native .review-tabs{display:none}
  .jar-native .review-workspace>.section-picker{margin:0;padding:7px 12px;border-bottom:1px solid var(--cp-line);background:var(--cp-raised)}
  .jar-native .review-reader{border:0}
  .jar-native .review-notices{margin-inline:12px}
  .jar-native .review-section{padding:14px 12px}
  .jar-native .review-greeting-anchor{position:relative;top:-58px}
  .jar-native .review-toolbar,.jar-native.review-popup>.review-footer{padding-inline:12px}
  .jar-native .review-actions{gap:5px}.jar-native .review-actions button{padding-inline:10px}
}

.jar-native .review-cleanup{margin:14px 0 18px}
.jar-native .cleanup-heading,.jar-native .cleanup-view,.jar-native .cleanup-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.jar-native .cleanup-heading{justify-content:space-between}.jar-native .cleanup-heading h3{margin:0;font-size:17px}
.jar-native .cleanup-view{margin:12px 0}.jar-native .cleanup-view button{flex:1;font-size:13px}
.jar-native .cleanup-view button[aria-pressed=true]{color:var(--cp-text);background:color-mix(in srgb,var(--cp-accent) 19%,var(--cp-panel))}
.jar-native .cleanup-book-top{display:flex;gap:10px;align-items:center;padding:0 12px}
.jar-native .cleanup-book-top>input{flex:none;width:17px;height:17px;accent-color:var(--cp-accent)}
.jar-native .cleanup-toggle{flex:1;min-width:0;text-align:start;border:0;background:transparent;padding:11px 0;white-space:normal;overflow-wrap:anywhere}
.jar-native .cleanup-toggle strong{display:block;font-size:14px}
.jar-native .cleanup-key-chips{display:flex;gap:5px;flex-wrap:wrap;margin-top:6px}.jar-native .cleanup-key-chip{font-size:11px;line-height:1.4;padding:3px 7px;border-radius:5px;background:var(--cp-fill);color:var(--cp-muted)}
.jar-native .cleanup-key-empty,.jar-native .cleanup-activation-note{display:block;font-size:11px;color:var(--cp-muted);margin-top:5px}
.jar-native .cleanup-review-reason{font-size:12px;color:var(--cp-warning);margin:0;padding:0 12px 10px 39px;overflow-wrap:anywhere}.jar-native .cleanup-review-reasons{font-size:12px;color:var(--cp-muted);padding-left:20px}
.jar-native .cleanup-editor{border-top:1px solid var(--cp-line);padding:12px}
.jar-native .cleanup-fields{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.jar-native .cleanup-editor label{display:flex;flex-direction:column;gap:5px;font-size:12px;color:var(--cp-muted);min-width:0}
.jar-native .cleanup-editor input,.jar-native .cleanup-editor select{width:100%;min-width:0;font-size:14px}
.jar-native .cleanup-passage{padding:0;border:0;border-top:1px solid var(--cp-line);margin-top:12px}
.jar-native .cleanup-passage>summary{min-height:44px;padding:10px 0;font-size:12px;color:var(--cp-muted)}
.jar-native .cleanup-original{background:var(--cp-fill);border-radius:6px;padding:10px;margin:5px 0 12px;font-size:13px}
.jar-native .cleanup-actions{justify-content:flex-end;margin-top:12px}
.jar-native .cleanup-status,.jar-native .cleanup-integrity{font-size:12px;color:var(--cp-muted)}
.jar-native .cleanup-status:empty{display:none}.jar-native .cleanup-integrity{margin:12px 0 0}
@container cardreader (max-width:600px){.jar-native .cleanup-fields{grid-template-columns:1fr}.jar-native .cleanup-editor input,.jar-native .cleanup-editor select{font-size:16px;min-height:44px}}
`;
