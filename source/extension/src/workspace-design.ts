let instance=0;

export function enableTabKeys(group:HTMLElement){
  group.onkeydown=event=>{
    if(event.defaultPrevented||event.isComposing||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
    const tabs=Array.from(group.querySelectorAll<HTMLButtonElement>('[role=tab]'));
    let index=tabs.indexOf(event.target as HTMLButtonElement);
    if(index<0)return;
    const vertical=group.getAttribute('aria-orientation')==='vertical';
    switch(event.key){
      case 'Home':index=0;break;
      case 'End':index=tabs.length-1;break;
      case 'ArrowLeft':index=(index+tabs.length-1)%tabs.length;break;
      case 'ArrowRight':index=(index+1)%tabs.length;break;
      case 'ArrowUp':if(!vertical)return;index=(index+tabs.length-1)%tabs.length;break;
      case 'ArrowDown':if(!vertical)return;index=(index+1)%tabs.length;break;
      default:return;
    }
    event.preventDefault();tabs[index].click();tabs[index].focus({preventScroll:true});
  };
}

export function sectionSwitcher(parent:HTMLElement,label:string,sections:[string,HTMLElement][]){
  const doc=parent.ownerDocument,group=doc.createElement('div'),id='pulls-view-'+(++instance);
  group.className='section-switcher';group.setAttribute('role','tablist');group.setAttribute('aria-label',label);parent.append(group);
  const buttons=sections.map(([name,panel],i)=>{
    const tab=doc.createElement('button');tab.type='button';tab.textContent=name;tab.id=id+'-tab-'+i;
    panel.id=id+'-panel-'+i;panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',tab.id);
    tab.setAttribute('role','tab');tab.setAttribute('aria-controls',panel.id);group.append(tab);parent.append(panel);
    tab.onclick=()=>select(i);
    return tab;
  });
  function select(index:number){sections.forEach(([,panel],i)=>{panel.hidden=i!==index;buttons[i].tabIndex=i===index?0:-1;buttons[i].setAttribute('aria-selected',String(i===index));});}
  enableTabKeys(group);select(0);return select;
}

export function compactSectionPicker(nav:HTMLElement,label:string,buttons:HTMLButtonElement[],select:(index:number)=>void){
  const doc=nav.ownerDocument,field=doc.createElement('label'),picker=doc.createElement('select');
  field.className='section-picker';field.append(label,picker);nav.before(field);
  buttons.forEach(tab=>{const opt=doc.createElement('option');opt.textContent=tab.getAttribute('aria-label')||tab.textContent;picker.append(opt);});
  enableTabKeys(nav);picker.onchange=()=>select(picker.selectedIndex);return picker;
}

export const workspaceCss=`
.jar-native {
  --cp-text:var(--lumiverse-text,#f0eef5); --cp-muted:var(--lumiverse-text-muted,#aaa5b7);
  --cp-line:var(--lumiverse-border,#373341); --cp-panel:var(--lumiverse-bg-deep,#15131b);
  --cp-raised:var(--lumiverse-bg-elevated,#23202c); --cp-fill:var(--lumiverse-fill-subtle,#ffffff08);
  --cp-accent:var(--lumiverse-primary,#b997eb); --cp-tint:var(--lumiverse-primary-light,#b997eb19);
  --cp-action:color-mix(in srgb,var(--cp-text) 62%,var(--cp-accent));
  --cp-warning:color-mix(in srgb,var(--cp-text) 65%,var(--lumiverse-warning,#f2ac52));
  --cp-error:color-mix(in srgb,var(--cp-text) 65%,var(--lumiverse-danger,#ed776f));
  --cp-success:color-mix(in srgb,var(--cp-text) 60%,var(--lumiverse-success,#43c991));
  --bg-primary:var(--cp-panel); --bg-secondary:var(--cp-raised); --text-secondary:var(--cp-muted);
  color:var(--cp-text);accent-color:var(--cp-accent);
}
.jar-native .muted,.jar-native .review-creator,.jar-native .review-eyebrow{color:var(--cp-muted);opacity:1}
.jar-native button,.jar-native select,.jar-native input:not([type=checkbox]),.jar-native summary{border-color:var(--cp-line);border-radius:8px}
.jar-native button:hover:not(:disabled),.jar-native summary:hover{background:var(--cp-tint)}
.jar-native button.primary,.jar-native .info-footer .primary,.jar-native .review-actions .primary,.jar-native .datacat-open,.jar-native .manager-tools .manager-review{
  border:1px solid color-mix(in srgb,var(--cp-accent) 62%,var(--cp-line));background:color-mix(in srgb,var(--cp-accent) 17%,var(--cp-panel));color:var(--cp-action);font-weight:650
}
.jar-native button.primary:hover:not(:disabled),.jar-native .manager-tools .manager-review:hover:not(:disabled){background:color-mix(in srgb,var(--cp-accent) 28%,var(--cp-panel));color:var(--cp-text)}
.jar-native .error,.jar-native.login-view .login-status[data-error=true]{color:var(--cp-error)}
.jar-native input::placeholder{color:var(--cp-muted);opacity:1}
.jar-native :focus-visible{outline:2px solid var(--cp-accent);outline-offset:1px}
.jar-native.pulls-workspace {container:pulls / inline-size}
.jar-native .pulls-top{padding:6px 10px;background:var(--cp-panel);border-color:var(--cp-line)}
.jar-native .workspace-tabs,.jar-native .section-switcher{display:flex;align-items:center;gap:4px;min-width:0}
.jar-native .workspace-tabs button,.jar-native .section-switcher button{
  min-width:0;min-height:44px;line-height:1.2;padding:8px 14px;border:1px solid transparent;background:transparent;color:var(--cp-muted);font-size:14px;font-weight:600
}
.jar-native .workspace-tabs button[aria-selected=true],.jar-native .section-switcher button[aria-selected=true]{
  color:var(--cp-text);background:color-mix(in srgb,var(--cp-accent) 28%,var(--cp-panel));border-color:var(--cp-accent);box-shadow:inset 0 -3px var(--cp-accent);font-weight:700
}
.jar-native .workspace-tabs .filter-tab{margin-inline-start:auto;position:relative}
.jar-native .workspace-tabs button.filter-tab{flex:0 0 48px;padding:0;display:grid;place-items:center;font:normal 22px/1 system-ui}
.jar-native .browse-controls{display:block;position:relative;z-index:3;--browse-control-height:46px;--browse-control-radius:10px;--browse-action-width:8.5rem}
.jar-native .status{border-inline-start:2px solid var(--cp-accent);border-radius:5px;padding:8px 10px;font-size:13px}
.jar-native .status.error{border-color:#e49082}
.jar-native .queue-jump{display:block;width:100%;min-height:44px;padding:6px 8px;text-align:start;color:var(--cp-accent);background:transparent;font-size:13px;overflow-wrap:anywhere}
.jar-native #pulls-browser{display:flex;flex:1;flex-direction:column;min-height:0}
.jar-native .browse-pages{position:relative;display:flex;flex:1;flex-direction:column;min-height:0}
.jar-native .account-dropdown{
  position:absolute;z-index:5;inset-block-start:0;inset-inline:0;box-sizing:border-box;
  max-height:calc(100% - 4px);overflow:auto;overscroll-behavior:contain;
  padding:12px;border:1px solid var(--cp-line);border-radius:10px;background:linear-gradient(var(--cp-raised),var(--cp-raised)),#23202c;box-shadow:0 8px 24px #0005
}
.jar-native .dropdown-account-heading{display:grid;gap:3px;overflow-wrap:anywhere}
.jar-native .account-dropdown .account-card{margin:8px 0 0;padding:8px 0 0;gap:6px}
.jar-native .account-dropdown .account-card>button{align-self:stretch;min-height:44px;margin:0}
.jar-native .source-account-status,.jar-native .account-dropdown :is(button,summary,a){touch-action:manipulation}
.jar-native .account-dropdown summary{min-height:44px;display:flex;align-items:center;cursor:pointer;padding:8px 0;box-sizing:border-box}
.jar-native .account-dropdown .account-token-link{display:flex;align-items:center;min-height:44px;padding:8px 12px;border:1px solid var(--cp-line);border-radius:8px;box-sizing:border-box;margin:8px 0}
.jar-native .account-login:disabled{background:var(--cp-fill);color:var(--cp-muted);opacity:.78;cursor:default}
.jar-native .account-dropdown .account-card>p{margin:0}
.jar-native .account-dropdown .account-card>p:empty{display:none}
.jar-native .site-switcher{display:flex;align-items:center;gap:8px;padding:6px 12px;border-bottom:1px solid var(--cp-line)}
.jar-native .source-tabs{flex:1;gap:4px}
.jar-native .source-tabs button{flex:0 1 auto;min-width:0;padding:6px 12px;border:0;border-radius:7px;font-size:13px;color:var(--cp-muted)}
.jar-native .source-tabs button[aria-selected=true]{background:color-mix(in srgb,var(--cp-accent) 28%,var(--cp-panel));color:var(--cp-text);box-shadow:inset 0 -3px var(--cp-accent);font-weight:700}
.jar-native .site-select{display:none}
.jar-native .source-account-status{
  --account-color:var(--cp-muted);margin-inline-start:auto;min-height:32px;padding:5px 10px;
  border:1px solid var(--account-color);border-radius:7px;color:var(--cp-text);
  background:color-mix(in srgb,var(--account-color) 13%,var(--cp-panel));font-size:13px;font-weight:600;line-height:1.25
}
.jar-native button.source-account-status:hover:not(:disabled){background:color-mix(in srgb,var(--account-color) 23%,var(--cp-panel))}
.jar-native .source-account-status::after{content:'';display:inline-block;width:.42em;height:.42em;margin-inline-start:.55em;vertical-align:.2em;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(45deg)}
.jar-native .source-account-status[aria-expanded=true]::after{transform:rotate(225deg);vertical-align:0}
.jar-native .source-account-status[data-tone=success]{--account-color:var(--lumiverse-success,#32af72)}
.jar-native .source-account-status[data-tone=warning]{--account-color:var(--lumiverse-warning,#e9ac40)}
.jar-native .source-account-status[data-tone=danger]{--account-color:var(--lumiverse-danger,#e76e74)}
@media (pointer:coarse){.jar-native .source-account-status{min-height:44px}}
.jar-native .source-account-status[data-tone=warning]{animation:card-pulls-account-pulse 3.2s ease-in-out infinite}
@keyframes card-pulls-account-pulse{0%,100%{box-shadow:0 0 0 0 transparent}50%{box-shadow:0 0 0 3px color-mix(in srgb,var(--account-color) 22%,transparent)}}
.jar-native .source-panel{padding:12px 14px;scrollbar-gutter:auto}
.jar-native .search-row{display:flex;flex-wrap:nowrap;gap:6px;margin:0 0 8px}
.jar-native .search-row .search-field{min-width:0}
.jar-native .search-row input[type=search]{min-height:44px}
.jar-native .search-error{margin:4px 0 10px;color:var(--lumiverse-danger,#e76e74);font-size:13px;overflow-wrap:anywhere}
.jar-native .browse-toolbar{position:relative;gap:4px 6px;align-items:center}
.jar-native .browse-toolbar .sort-select{min-width:0;max-width:100%;font-size:13px}
.jar-native .browse-toolbar .feed-options{gap:3px}
.jar-native .datacat-token-filter{display:flex;align-items:center;flex-wrap:wrap;gap:6px 12px}
.jar-native .datacat-token-filter input[type=checkbox]{width:18px;height:18px}
.jar-native .datacat-token-filter input[type=number]{width:7em;min-height:44px}
.jar-native.compact-browse .browse-toolbar .datacat-token-filter{grid-column:1/-1;justify-content:space-between}
.jar-native.compact-browse .datacat-token-filter label{min-height:44px}
.jar-native.compact-browse .datacat-token-filter input[type=number]{font-size:16px}
.jar-native .feed-options button{padding:6px 9px;font-size:13px}
.jar-native .included-tags:empty{display:none}
.jar-native .results-header{margin-top:10px}.jar-native .results-header h3{font-size:15px}
.jar-native .results-header+.muted{margin:3px 0 8px;font-size:12px}
.jar-native .catalog{gap:12px;margin:8px 0 12px}
.jar-native .catalog-card{border-color:var(--cp-line);background:var(--cp-fill);padding:8px;border-radius:10px}
.jar-native .catalog-art{cursor:pointer}
.jar-native .catalog-card img{border-radius:6px}
.jar-native .catalog-card h3{margin:5px 0 0}
.jar-native .catalog-card .open-card{min-height:44px;border:0;background:transparent;padding:4px 0;text-align:start;font:inherit;font-weight:650;line-height:1.25}
.jar-native .catalog-card p{margin:6px 0;-webkit-line-clamp:2}
.jar-native .card-actions{display:block;padding-top:8px}
.jar-native .catalog-card .card-actions button{width:100%}
.jar-native .section-switcher{margin:0 0 16px;border-bottom:1px solid var(--cp-line)}
.jar-native #pulls-panel-filters{--settings-width:760px}
.jar-native #pulls-panel-filters>:is(section,.section-switcher){max-width:var(--settings-width);margin-inline:auto}
.jar-native #pulls-panel-filters .section-switcher{padding-block-end:6px}
.jar-native #pulls-panel-filters .section-switcher button{flex:1}
.jar-native #pulls-panel-filters h2,.jar-native #pulls-panel-recent>.results-header h2{font-size:20px;line-height:1.3;margin:0}
.jar-native #pulls-panel-filters :is(h2,h3)+p{margin:6px 0 14px;font-size:14px;color:var(--cp-muted)}
.jar-native #pulls-panel-filters p:empty{display:none}
.jar-native #pulls-panel-filters p[role=status]{font-size:13px;overflow-wrap:anywhere}
.jar-native #pulls-panel-filters .filter-controls{width:100%;max-width:none;min-width:0;margin:0}
.jar-native #pulls-panel-filters .check{min-height:44px;cursor:pointer}
.jar-native #pulls-panel-filters .check input{width:22px;height:22px;flex:none}
.jar-native #pulls-panel-filters .check span{font-weight:600}
.jar-native #pulls-panel-filters .filter-controls h3{border-top:1px solid var(--cp-line);padding-top:14px}
.jar-native #pulls-panel-recent .history-head h2{font-size:16px}
.jar-native #pulls-panel-recent .history-item p{color:var(--cp-muted);line-height:1.5;margin:4px 0}
.jar-native #pulls-panel-recent .history-item h3{margin:0}
.jar-native #pulls-panel-recent .history-item [data-action=discard]{color:var(--cp-error)}
.jar-native .account-dropdown .results-header{margin:0}
.jar-native .account-dropdown .results-header button{flex:none}
.jar-native .account-state{font-size:12px;color:var(--cp-muted);overflow-wrap:anywhere}
.jar-native .account-card{display:flex;flex-direction:column;align-items:stretch;margin:0 12px;padding:8px 0 12px;border:0;border-top:1px solid var(--cp-line);border-radius:0;background:transparent}
.jar-native .datacat-connect{padding-top:6px}.jar-native .datacat-handoff{border-color:var(--cp-accent);background:var(--cp-tint)}
.jar-native .filter-controls{max-width:720px;padding:12px;border:1px solid var(--cp-line);background:var(--cp-fill);border-radius:10px}
.jar-native .filter-controls legend{padding-inline:5px}.jar-native .check.content-setting{margin-block:0}
.jar-native #pulls-panel-recent>.results-header{margin:0 0 6px}
.jar-native #pulls-panel-recent>section{margin-block:18px 20px}
.jar-native .history-head{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.jar-native .history-head h2{flex:1;margin:0;font-size:18px}
.jar-native .history-filter-summary{flex-basis:100%;margin:0;font-size:12px}
.jar-native .history-head button{font-size:13px}
.jar-native #pulls-panel-recent .history-filters{border:1px solid var(--cp-line);background:var(--cp-fill);border-radius:8px;padding:6px 10px}
.jar-native #pulls-panel-recent .history-item{padding:9px 0;gap:5px;align-items:center;border-color:var(--cp-line)}
.jar-native #pulls-panel-recent .history-item>div{flex:1 1 90px;min-width:0}
.jar-native .history-item h3{font-size:14px}.jar-native .history-item p{font-size:12px}
.jar-native .history-item button{font-size:13px;padding:6px 10px}
.jar-native .detail-options>summary{list-style:none;display:grid;place-items:center;min-height:44px;min-width:44px;border:1px solid var(--cp-line);padding:6px 10px}
.jar-native .detail-options>summary::-webkit-details-marker{display:none}
.jar-native .history-item .remove-history{display:grid;place-items:center;min-width:44px;min-height:44px;padding:0;border-color:transparent;background:transparent;color:var(--cp-error);font-size:24px;line-height:1}
.jar-native .remove-history:hover:not(:disabled){background:var(--lumiverse-danger-015,#e65a641c)}
.jar-native.info-popup,.jar-native.review-popup{container:cardreader / inline-size;--info-accent:var(--cp-accent);--info-tint:var(--cp-tint)}
.jar-native .review-header,.jar-native .review-tabs,.jar-native .info-section-tabs,.jar-native .info-footer,.jar-native.review-popup>.review-footer{border-color:var(--cp-line)}
.jar-native .review-eyebrow,.jar-native .review-selection{color:var(--cp-accent)}
.jar-native .review-tabs button[aria-selected=true],.jar-native .info-section-tabs button[aria-selected=true]{color:var(--cp-accent);border-color:var(--cp-accent);background:var(--cp-tint)}
.jar-native .review-book,.jar-native .review-counts span,.jar-native .review-portrait{border-color:var(--cp-line);background:var(--cp-fill)}
.jar-native .review-portrait{border-radius:9px}
.jar-native .review-actions,.jar-native .info-footer{align-items:center;padding-bottom:max(2px,env(safe-area-inset-bottom,0px))}
.jar-native .info-footer{position:relative;gap:6px;justify-content:flex-end}
.jar-native .detail-options{margin-right:auto;border:0}
.jar-native .detail-options>div{position:absolute;z-index:3;inset:auto auto 100% 0;display:grid;gap:4px;max-width:100%;padding:6px;border:1px solid var(--cp-line);border-radius:9px;background:var(--cp-raised)}
.jar-native .detail-options .info-source-link{margin:0;padding:8px}
.jar-native .section-picker{display:none}
.jar-native .info-greeting-anchor{position:relative;top:-54px;height:0}
.jar-native .review-status.status{border:0}
.jar-native.verification-panel{display:grid;gap:8px}
.jar-native.verification-panel>p{margin:0}.jar-native.verification-panel>button{justify-self:end}
@container pulls (width > 560px) {
  .jar-native .browse-pages>.account-dropdown{inset-inline:auto 12px;width:min(25rem,calc(100% - 24px));max-width:calc(100% - 24px)}
}
@container pulls (max-width:560px) {
  .jar-native .workspace-tabs button{flex:1;padding:8px 4px;font-size:13px}
  .jar-native .site-switcher{padding:4px 8px}
  .jar-native .site-switcher .source-tabs{display:none}
  .jar-native .site-select{display:flex;gap:8px;align-items:center;min-width:0;margin:0;color:var(--cp-muted);font-size:13px}
  .jar-native .site-select select{min-width:0;width:auto;max-width:100%;padding:6px 8px;min-height:44px;color:var(--cp-text)}
  .jar-native .source-panel{padding:10px}
  .jar-native .catalog{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
  .jar-native .catalog-card{padding:7px}.jar-native .catalog-card .muted{font-size:12px}
}
@container cardreader (max-width:600px) {
  .jar-native .info-section-tabs,.jar-native .review-tabs{display:none}
  .jar-native .section-picker{position:sticky;top:0;z-index:1;display:flex;align-items:center;gap:12px;min-width:0;margin:8px 0;padding:4px 0;background:var(--cp-panel);color:var(--cp-muted);font-size:13px}
  .jar-native .section-picker select{width:auto;flex:1;min-width:0;min-height:44px;padding:6px;color:var(--cp-text)}
}
.jar-native.compact-browse .pulls-top{padding:0 8px}
.jar-native.compact-browse .browse-pages>.source-panel{padding:0 10px 12px;overflow-anchor:none}
.jar-native.compact-browse .browse-controls{display:block;position:sticky;top:0;z-index:3;margin-inline:-10px;padding:0 10px 7px;background:var(--cp-panel);border-bottom:1px solid var(--cp-line);transition:transform .16s ease-out}
.jar-native.compact-browse .browse-controls.tucked{transform:translateY(calc(-100% - 1px));pointer-events:none}
.jar-native.compact-browse .browse-controls.tucked:focus-within:has(:focus-visible){transform:none;pointer-events:auto}
.jar-native.compact-browse .site-switcher{position:relative;padding:4px 0 8px;border:0;gap:8px}
.jar-native.compact-browse .site-select{flex:1;display:flex;font-size:0;gap:0}
.jar-native.compact-browse .site-select select{width:100%;font-size:14px}
.jar-native.compact-browse .source-account-status{min-height:44px}
.jar-native.compact-browse .site-switcher .account-dropdown{top:100%;max-height:min(53dvh,440px)}
.jar-native.compact-browse .feed-title{display:none}
.jar-native .browse-controls .search-row,.jar-native.compact-browse .site-switcher{display:grid;grid-template-columns:minmax(0,1fr) var(--browse-action-width);gap:8px;align-items:stretch;margin:0}
.jar-native .browse-controls .search-row>.primary{display:none}
.jar-native .browse-controls .search-field{width:100%;min-width:0;display:block;position:relative}
.jar-native .browse-controls .search-row input[type=search],.jar-native .browse-controls :is(.compact-options,.desktop-tags),.jar-native.compact-browse .site-select select,.jar-native .source-account-status{
  box-sizing:border-box;width:100%;height:var(--browse-control-height,46px);min-height:var(--browse-control-height,46px);border-width:1px;border-style:solid;border-radius:var(--browse-control-radius,10px);padding:0 12px;margin:0;font-size:14px;line-height:1.25
}
.jar-native .source-account-status{width:auto;white-space:nowrap}
.jar-native.compact-browse .source-account-status{width:100%;font-size:13px;white-space:normal;overflow-wrap:anywhere}
.jar-native .browse-controls .search-row input[type=search]{font-size:16px;padding-right:36px}
.jar-native .browse-controls :is(.compact-options,.desktop-tags){display:flex;justify-content:center;align-items:center;gap:8px;max-width:none;color:var(--cp-accent);background:var(--cp-tint)}
.jar-native :is(.compact-options,.desktop-tags)::after{content:'';flex:none;width:6px;height:6px;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:translateY(-1px) rotate(45deg)}
.jar-native :is(.compact-options,.desktop-tags)[aria-expanded=true]::after{transform:translateY(2px) rotate(225deg)}
.jar-native .browse-controls .browse-toolbar{
  display:none;position:absolute;z-index:4;inset-inline:auto 0;top:calc(100% + 8px);width:min(460px,100%);max-height:min(var(--filter-available-height,72dvh),640px);padding:0;overflow:hidden;gap:0;
  background:linear-gradient(var(--cp-raised),var(--cp-raised)),#23202c;border:1px solid var(--cp-line);border-radius:12px;box-shadow:0 8px 24px #0005
}
.jar-native .browse-controls.options-open .browse-toolbar{display:flex;flex-direction:column;align-items:stretch;flex-wrap:nowrap}
.jar-native.compact-browse .browse-controls .browse-toolbar{inset-inline:10px;width:auto;top:0;height:var(--filter-available-height,72dvh);max-height:var(--filter-available-height,72dvh)}
.jar-native.compact-browse .filter-body{flex:1}
.jar-native .filter-heading,.jar-native .filter-footer{display:flex;flex:none;align-items:center;justify-content:space-between;gap:8px;padding:10px 14px}
.jar-native .filter-heading{border-bottom:1px solid var(--cp-line)}
.jar-native .filter-heading strong{font-size:15px}
.jar-native .filter-heading .filter-close{border:0;background:transparent;padding:0;min-height:44px;min-width:44px;font-size:24px;color:var(--cp-muted)}
.jar-native .filter-footer{border-top:1px solid var(--cp-line)}
.jar-native .filter-draft-status{font-size:12px;color:var(--cp-muted)}
.jar-native .compact-options-done{display:block;min-height:46px;padding:10px 16px;font-size:14px;white-space:nowrap}
.jar-native .filter-body{min-height:0;overflow:auto;overflow-anchor:none;overscroll-behavior:contain;padding:12px 14px;scroll-padding:8px}
.jar-native .filter-sort-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px;margin-bottom:8px}
.jar-native .filter-sort-row.single-sort{grid-template-columns:1fr}
.jar-native .browse-toolbar .sort-field{display:flex;flex-direction:column;align-items:stretch;gap:6px;font-size:12px;color:var(--cp-muted)}
.jar-native .browse-toolbar .sort-select{width:100%;max-width:none;min-width:0;height:46px;padding:0 10px;font-size:14px;border-radius:10px;color:var(--cp-text)}
.jar-native .browse-toolbar .feed-options{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:0}
.jar-native .compact-period-label{display:block;grid-column:1/-1;font-size:12px;color:var(--cp-muted)}
.jar-native .feed-options button{min-height:46px;min-width:0;padding:6px;font-size:14px;border-radius:10px}
.jar-native .browse-toolbar .lorebook-filter{min-height:44px;gap:10px;font-size:13px}
.jar-native .browse-toolbar .include-tag-picker{position:static;min-width:0;pointer-events:auto;margin-top:8px;padding-top:6px;border:0;border-top:1px solid var(--cp-line)}
.jar-native .tag-menu-actions{display:flex;align-items:center;justify-content:space-between;gap:6px;min-height:44px}
.jar-native .tag-menu-actions strong{font-size:14px}
.jar-native .tag-selection-count{font-size:12px;font-weight:400;color:var(--cp-muted)}
.jar-native .tag-menu-actions button{min-height:44px;padding:6px;border:0;background:transparent;color:var(--cp-accent);font-size:13px}
.jar-native .include-tag-picker .included-tags{gap:6px;margin:4px 0}
.jar-native .include-tag-picker .tag-chip{min-height:44px;padding:6px 10px;border:1px solid var(--cp-line);border-radius:8px;color:var(--cp-accent);background:var(--cp-tint);font-size:13px;overflow-wrap:anywhere;max-width:100%}
.jar-native .include-tag-picker .tag-match-hint,.jar-native .include-tag-picker .tag-search-status{font-size:12px;margin:6px 0 8px}
.jar-native .browse-toolbar .tag-search-field{display:block;width:100%;margin:0}
.jar-native .tag-search-field input[type=search]{box-sizing:border-box;width:100%;height:46px;min-height:46px;border-radius:10px;padding:0 10px;font-size:16px}
.jar-native .include-tag-picker .include-tag-options{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2px 8px;min-height:0;max-height:184px;overflow:auto;overflow-anchor:none;overscroll-behavior:contain;touch-action:pan-y}
.jar-native .include-tag-picker .include-tag-options .check{min-width:0;min-height:44px;display:flex;align-items:center;gap:8px;margin:0;padding:6px 4px;font-size:13px;cursor:pointer}
.jar-native .include-tag-options .check span{overflow-wrap:anywhere}
.jar-native .include-tag-options input[type=checkbox]{width:20px;height:20px;flex:none;margin:0}
.jar-native .add-custom-tag{min-height:44px;max-width:100%;overflow-wrap:anywhere}
/* Wide desktop drawers share the same picker, sort field and draft as mobile. */
.jar-native .split-browse{--desktop-action:clamp(94px,11cqi,114px)}
.jar-native .split-browse .search-row{grid-template-columns:minmax(0,1fr) auto repeat(2,var(--desktop-action))}
.jar-native .split-browse .filter-sort-row{display:flex;align-items:center;gap:8px;margin:0}
.jar-native .split-browse .sort-field{display:flex;width:232px;align-items:center;gap:8px;white-space:nowrap;min-width:0;margin:0;padding-inline-start:12px;height:var(--browse-control-height);box-sizing:border-box;border:1px solid var(--cp-line);border-radius:var(--browse-control-radius);background:var(--cp-raised);color:var(--cp-muted);font-size:13px}
.jar-native .split-browse .sort-field:focus-within{outline:2px solid var(--cp-accent);outline-offset:1px}
.jar-native .split-browse .sort-select{flex:1;min-width:0;margin:0 8px 0 0;padding:0;height:100%;min-height:0;border:0;outline:0;color:var(--cp-text);background:transparent;font-size:14px;cursor:pointer}
.jar-native .split-browse .sort-select option{color:var(--cp-text);background:var(--cp-raised)}
.jar-native .split-browse .search-row button[aria-expanded=true]{border-color:var(--cp-accent);color:var(--cp-text);background:color-mix(in srgb,var(--cp-accent) 23%,var(--cp-panel))}
.jar-native .browse-controls.split-browse .browse-toolbar{width:340px}
.jar-native .split-browse:not(.tags-open) .include-tag-picker,.jar-native .split-browse.tags-open .filter-body>:not(.include-tag-picker){display:none}
.jar-native .browse-controls.split-browse.tags-open .browse-toolbar{inset-inline-end:calc(var(--desktop-action) + 8px);width:min(420px,calc(100% - var(--desktop-action) - 8px))}
.jar-native .split-browse .filter-heading .tag-menu-actions{flex:1;min-width:0}
.jar-native .split-browse .browse-toolbar .include-tag-picker{border:0;margin:0;padding:0}
.jar-native .split-browse .tag-match-hint{margin-top:0}
@container pulls (max-width:360px){
  .jar-native .browse-controls{--browse-action-width:6rem}
  .jar-native.compact-browse .source-account-status{padding-inline:5px;display:flex;align-items:center;justify-content:center}
  .jar-native.compact-browse .source-account-status::after{flex:none;margin-inline-start:5px}
  .jar-native .browse-controls .search-row input[type=search]:placeholder-shown{padding-right:8px}
  .jar-native .filter-body{padding:10px}.jar-native .filter-sort-row{gap:8px}.jar-native .filter-heading,.jar-native .filter-footer{padding:8px 10px}
}
.jar-native.compact-browse .feed-title+.muted{margin:6px 0}
@media(prefers-reduced-motion:reduce){
  .jar-native.compact-browse .browse-controls{transition:none}
  /* Keep the active download ring moving. Only suppress decorative pulses and flashes. */
  .jar-native .source-account-status[data-tone=warning],.jar-native .download-manager .manager-toggle[data-signal]{animation:none}
}
`;
