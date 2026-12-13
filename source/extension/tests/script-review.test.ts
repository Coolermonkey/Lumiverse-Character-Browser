import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {createCardReview} from '../src/card-review';
import {scriptFilename} from '../src/script-review';

async function fixture(scripts:any,run:(f:any)=>void|Promise<void>){
 const w=new Window(),old=globalThis.document;(globalThis as any).document=w.document;
 const card:any={id:'scripts-fixture',source:'janitor-native',ready:true,character:{name:'Harbor',firstMessage:'Welcome.'},books:[],notices:[],...(scripts===undefined?{}:{scripts})};
 const original=JSON.stringify(card);
 try{const root=document.createElement('div');document.body.append(root);const view=createCardReview(root,card),tab=root.querySelector<HTMLButtonElement>('[role=tab]:last-child')!;tab.click();const panel=root.querySelector<HTMLElement>('#'+tab.getAttribute('aria-controls'))!;await run({w,root,view,panel,card,tab});expect(JSON.stringify(card)).toBe(original);view.dispose();}
 finally{(globalThis as any).document=old;await w.happyDOM.close();}
}
const stored=(source:string,title='Harbor weather')=>({id:'weather',title,state:'retrieved',sourceKind:'janitor-download',sourceUrl:'https://example.invalid/script',source:{text:source,sha256:'a'.repeat(64),bytes:new TextEncoder().encode(source).length,characters:source.length,language:'javascript'}});
const expand=(panel:HTMLElement,w:any)=>{const detail=panel.querySelector<HTMLDetailsElement>('.review-script-source')!;detail.open=true;detail.dispatchEvent(new w.Event('toggle'));return detail;};

test('Scripts review preserves old name-only attachments and absent/empty attachment states',async()=>{
 await fixture([{id:'old',title:'Legacy script'}],({panel,tab,view}:any)=>{
  expect(tab.getAttribute('aria-label')).toBe('Scripts · 1');expect(panel.textContent).toContain('0 of 1 source available');
  expect(panel.textContent).toContain('Source not captured');expect(panel.textContent).toContain('attachment name only');
  expect(panel.querySelector('.review-script-download')).toBeNull();expect(panel.querySelector('.review-script-source')).toBeNull();expect([...view.selected]).toEqual([]);
 });
 await fixture([],({panel}:any)=>expect(panel.textContent).toContain('No scripts attached'));
 await fixture(undefined,({panel}:any)=>expect(panel.textContent).toContain('Script details unavailable'));
});

test('script source, title and diagnostic messages render as inert text without changing save selections',()=>{
 const source='\uFEFF// Café 🦊\r\nwindow.__scriptExecuted = true;\r\nconst html = "</code></pre><script>bad()</script><img src=x onerror=bad()>";\r\n';
 return fixture([stored(source,'<svg onload=bad()>'),{id:'missing',title:'Missing',state:'unavailable',reason:'<img src=x onerror=bad()>',httpStatus:403}],({w,root,panel,view}:any)=>{
  expect(panel.textContent).toContain('1 of 2 sources available');expect(panel.textContent).toContain('stored with this extraction');expect(panel.textContent).toContain('not included in the saved Lumiverse card');
  expect(panel.textContent).toContain('never executed here');expect(panel.querySelector('.review-script-source').open).toBe(false);expect(panel.querySelector('pre')).toBeNull();
  const detail=expand(panel,w),code=detail.querySelector('code');expect(code.textContent).toBe(source);expect(panel.querySelectorAll('img,script,svg,iframe,a')).toHaveLength(0);
  expect(w.__scriptExecuted).toBeUndefined();expect(detail.textContent).toContain('SHA-256: '+'a'.repeat(64));expect(panel.textContent).toContain('HTTP 403');
  detail.open=false;detail.dispatchEvent(new w.Event('toggle'));detail.open=true;detail.dispatchEvent(new w.Event('toggle'));expect(detail.querySelectorAll('pre')).toHaveLength(1);
  expect(root.querySelectorAll('input[type=checkbox]')).toHaveLength(0);expect([...view.selected]).toEqual([]);view.lock(true);expect(panel.querySelector('.review-script-download').disabled).toBe(false);
 });
});

test('only retrieved source text exposes export across every unsuccessful status',()=>fixture([
 ...['unavailable','invalid','too-large','timeout','skipped','not-script','canceled'].map(state=>({id:state,title:state,state,reason:state+' detail',source:{text:'must not export'}})),
 {id:'broken',title:'Missing text',state:'retrieved',source:{sha256:'hash'}},stored('')
],({panel}:any)=>{
 expect(panel.textContent).toContain('1 of 9 sources available');expect(panel.querySelectorAll('.review-script-download')).toHaveLength(1);
 expect(panel.querySelectorAll('.review-script-source')).toHaveLength(1);expect(panel.textContent).toContain('stored source text is missing');
 for(const reason of ['Source unavailable','Invalid source','Source too large','Source request timed out','Source not requested','Not a script','Source request canceled'])expect(panel.textContent).toContain(reason);
}));

test('download exports original UTF-8 bytes with BOM, CRLF and Unicode and revokes its object URL',async()=>{
 const source='\uFEFF// Ω café 🦊\r\nconst marker = "<img src=x onerror=bad()>";\r\n';
 await fixture([stored(source,'../Sky: weather.js')],async({w,panel}:any)=>{
  const create=URL.createObjectURL,revoke=URL.revokeObjectURL,click=w.HTMLAnchorElement.prototype.click,timer=w.setTimeout;
  let blob:Blob|undefined,download:any;const revoked:string[]=[],pending:Function[]=[];
  URL.createObjectURL=(value:Blob)=>{blob=value;return 'blob:offline-script';};URL.revokeObjectURL=value=>revoked.push(value);
  w.HTMLAnchorElement.prototype.click=function(){download={href:this.href,filename:this.download,connected:this.isConnected};};
  w.setTimeout=((fn:Function)=>{pending.push(fn);return 1;}) as any;
  try{
   panel.querySelector<HTMLButtonElement>('.review-script-download')!.click();expect(download).toEqual({href:'blob:offline-script',filename:'..-Sky- weather.js',connected:true});
   expect(blob!.type).toBe('text/javascript;charset=utf-8');expect(new Uint8Array(await blob!.arrayBuffer())).toEqual(new TextEncoder().encode(source));
   expect(w.document.querySelector('a')).toBeNull();expect(revoked).toEqual([]);expect(pending).toHaveLength(1);pending[0]();expect(revoked).toEqual(['blob:offline-script']);
   expect(panel.querySelector('.review-script-download-status').textContent).toContain('Download requested');expect(panel.querySelector('.review-script-download-status').hidden).toBe(false);
  }finally{URL.createObjectURL=create;URL.revokeObjectURL=revoke;w.HTMLAnchorElement.prototype.click=click;w.setTimeout=timer;}
 });
});

test('a blocked browser export reports failure without losing source or changing the extraction',()=>fixture([stored('const safe = true;')],({w,panel}:any)=>{
 const create=URL.createObjectURL,revoke=URL.revokeObjectURL,click=w.HTMLAnchorElement.prototype.click;const revoked:string[]=[];
 URL.createObjectURL=()=> 'blob:blocked-script';URL.revokeObjectURL=value=>revoked.push(value);w.HTMLAnchorElement.prototype.click=()=>{throw Error('blocked');};
 try{panel.querySelector<HTMLButtonElement>('.review-script-download')!.click();expect(revoked).toEqual(['blob:blocked-script']);expect(w.document.querySelector('a')).toBeNull();expect(panel.textContent).toContain('could not start the download');expand(panel,w);expect(panel.querySelector('code').textContent).toBe('const safe = true;');}
 finally{URL.createObjectURL=create;URL.revokeObjectURL=revoke;w.HTMLAnchorElement.prototype.click=click;}
}));

test('download names remain portable without altering meaningful Unicode titles',()=>{
 expect(scriptFilename('CON')).toBe('script-CON.js');expect(scriptFilename('NUL.txt')).toBe('script-NUL.txt.js');expect(scriptFilename('  Café 🦊.js  ')).toBe('Café 🦊.js');
 expect(scriptFilename('a/b\\c:d?e*')).toBe('a-b-c-d-e-.js');expect(scriptFilename('')).toBe('script.js');expect(scriptFilename('x'.repeat(200))).toHaveLength(103);
});
