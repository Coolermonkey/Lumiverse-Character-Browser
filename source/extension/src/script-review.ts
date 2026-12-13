type ScriptRecord={id?:unknown;title?:unknown;state?:unknown;reason?:unknown;sourceUrl?:unknown;fetchedAt?:unknown;httpStatus?:unknown;source?:{text?:unknown;sha256?:unknown;bytes?:unknown;characters?:unknown;language?:unknown}};
const text=(value:unknown)=>typeof value==='string'?value:'';
const sourceText=(script:ScriptRecord)=>script.state==='retrieved'&&typeof script.source?.text==='string'?script.source.text:null;
const labels:Record<string,string>={unavailable:'Source unavailable',invalid:'Invalid source','too-large':'Source too large',timeout:'Source request timed out',skipped:'Source not requested','not-script':'Not a script',canceled:'Source request canceled'};
const size=(value:number)=>value<1024?`${value} B`:`${(value/1024).toFixed(1)} KB`;

/** Filename changes never affect the exported source text. */
export function scriptFilename(title:unknown){
  const base=(text(title)||'script').normalize('NFKC').replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g,'-').replace(/\s+/g,' ').trim().replace(/\.(?:m?js|cjs)$/i,'').replace(/[. ]+$/g,'').slice(0,100)||'script';
  return (/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(base)?'script-'+base:base)+'.js';
}

/** Script contents are presentation/export data only; they never enter the saved card. */
export function createScriptReview(panel:HTMLElement,scripts:ScriptRecord[]){
  const el=<K extends keyof HTMLElementTagNameMap>(tag:K,value='',parent:HTMLElement=panel)=>{const node=panel.ownerDocument.createElement(tag);node.textContent=value;parent.append(node);return node;};
  const available=scripts.filter(script=>sourceText(script)!==null).length;
  const heading=el('div');heading.className='review-section-title';el('h3','Scripts',heading);
  el('span',`${available} of ${scripts.length} source${scripts.length===1?'':'s'} available`,heading).className='review-selection';
  el('p','Available source is stored with this extraction and can be downloaded separately. Scripts are not included in the saved Lumiverse card or lorebook, and are never executed here.').className='muted';
  for(const script of scripts){
    const title=text(script.title)||'Untitled script',source=sourceText(script),available=source!==null;
    const item=el('article');item.className='review-book review-script-card';
    const content=el('div','',item);content.className='review-script';
    const top=el('div','',content);top.className='review-script-heading';
    const caption=el('div','',top);caption.className='review-script-caption';el('strong',title,caption);
    const status=el('span',available?'Source available':labels[text(script.state)]||'Source not captured',caption);status.className='review-script-status';status.dataset.state=available?'retrieved':text(script.state)||'unknown';
    if(!available){
      const fallback=script.state==='retrieved'?'The stored source text is missing. Extract the card again to retry.':!script.state?'This extraction recorded the attachment name only. Extract the card again to capture its source.':'No JavaScript source is available in this extraction.';
      el('p',text(script.reason)||fallback,content).className='review-script-reason';
      if(typeof script.httpStatus==='number'&&!text(script.reason).includes(String(script.httpStatus)))el('p',`HTTP ${script.httpStatus}`,content).className='review-script-meta';
      continue;
    }
    const download=el('button','Download .js',top);download.type='button';download.className='review-script-download';download.setAttribute('aria-label',`Download ${title} as JavaScript`);
    const downloadStatus=el('p','',content);downloadStatus.className='review-script-download-status';downloadStatus.hidden=true;downloadStatus.setAttribute('role','status');
    download.onclick=()=>{
      let url='';
      try{
        // Transparent line endings and UTF-8 encoding retain BOM, CRLF, and Unicode.
        url=URL.createObjectURL(new Blob([source],{type:'text/javascript;charset=utf-8'}));
        const anchor=panel.ownerDocument.createElement('a');anchor.href=url;anchor.download=scriptFilename(title);anchor.hidden=true;panel.ownerDocument.body.append(anchor);
        try{anchor.click();}finally{anchor.remove();}
        const downloadedUrl=url;panel.ownerDocument.defaultView!.setTimeout(()=>URL.revokeObjectURL(downloadedUrl),30000);
        downloadStatus.textContent='Download requested with the original source text.';downloadStatus.hidden=false;
      }catch{
        if(url)URL.revokeObjectURL(url);
        downloadStatus.textContent='The browser could not start the download. Please try again.';downloadStatus.hidden=false;
      }
    };
    const bytes=new TextEncoder().encode(source).byteLength;
    const details=el('details','',content);details.className='review-script-source';el('summary',`View source · ${size(bytes)}`,details);
    let populated=false;details.ontoggle=()=>{
      if(!details.open||populated)return;populated=true;
      const code=el('pre','',details);code.className='review-script-code';code.tabIndex=0;code.setAttribute('aria-label',`${title} source code`);
      // textContent deliberately bypasses the card's rich-text rendering path.
      el('code',source,code);
      if(text(script.id))el('p',`Script ID: ${text(script.id)}`,details).className='review-script-meta';
      if(text(script.source?.sha256))el('p',`SHA-256: ${text(script.source?.sha256)}`,details).className='review-script-meta';
    };
  }
}
