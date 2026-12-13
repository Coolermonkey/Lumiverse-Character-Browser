import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {createPageInfo} from '../src/page-info';
import {createLorebookPreview} from '../src/lorebook-preview';
import {readJanitorLorebookPreview} from '../shared/lorebook-preview';

const tick=()=>new Promise(resolve=>setTimeout(resolve,10));
function deferred<T>(){let resolve!:(value:T)=>void;const promise=new Promise<T>(yes=>{resolve=yes;});return {promise,resolve};}
const book={id:'11111111-1111-4111-8111-111111111111',title:'North Quay',description:'The port and its guilds.',url:'https://janitorai.com/lorebooks/11111111-1111-4111-8111-111111111111',kind:'lorebook' as const,visibility:'public' as const};
const second={...book,id:'22222222-2222-4222-8222-222222222222',title:'River Watch'};
const info={name:'Card title',creator:'Author',descriptionHtml:'<p>Card description.</p>',greetings:['First greeting'],lorebooks:[book,second]};
const detail=(changes:any={})=>({source:'janitor',id:book.id,title:book.title,url:book.url,visibility:'public',pageAvailable:true,descriptionHtml:'<h2>The port</h2><p>A long history.</p>',rawJson:'{"entries":[{"content":"Exact source body."}]}',entryCount:1,...changes});

async function fixture(run:(f:any)=>Promise<void>,load:(id:string,signal?:AbortSignal)=>Promise<any>=async()=>detail()){
 const win=new Window({url:'https://app.example/'}),oldDoc=globalThis.document;(globalThis as any).document=win.document;
 const root=document.createElement('div');document.body.append(root);const requests:string[]=[],opens:any[]=[];let modalCount=0,closed=0,extracted=0,dismiss=()=>{};
 win.open=((...args:any[])=>{opens.push(args);return null;}) as any;
 const ctx:any={ui:{showModal:()=>{modalCount++;return {root,onDismiss:(fn:()=>void)=>{dismiss=fn;},dismiss:()=>{closed++;dismiss();root.remove();}};}}};
 const view=createPageInfo(ctx,{name:info.name,url:'https://janitorai.com/characters/card',creator:info.creator},'janitor',{
  loadLorebook:async (id,_kind,signal)=>{requests.push(id);return load(id,signal);},extract:async()=>{extracted++;},retry:async()=>{},closed(){},
 });
 const button=(parent:ParentNode,label:string)=>[...parent.querySelectorAll<HTMLButtonElement>('button')].find(node=>node.textContent===label);
 const loreTab=()=>button(root.querySelector('.info-card-surface')!,'Lorebooks & scripts')!;
 try{
  view.show(info);await tick();
  await run({root,view,win,requests,opens,button,loreTab,get modalCount(){return modalCount;},get closed(){return closed;},get extracted(){return extracted;},
   open:async(index=0)=>{loreTab().click();root.querySelectorAll<HTMLButtonElement>('.info-lorebook-card')[index].click();await tick();},
   get page(){return root.querySelector<HTMLElement>('.info-lorebook-view')!;},back:()=>root.querySelector<HTMLButtonElement>('[aria-label="Back to card preview"]')!.click(),
  });
 }finally{if(!closed)view.dismiss();(globalThis as any).document=oldDoc;await win.happyDOM.close();}
}

test('lorebook boxes open an internal page and Back restores the exact card section, scroll and focus',()=>fixture(async f=>{
 const surface=f.root.querySelector('.info-card-surface'),scroll=surface.querySelector('.info-scroll'),portrait=surface.querySelector('.info-page');
 const select=surface.querySelector('.section-picker select') as HTMLSelectElement;
 const index=[...select.options].findIndex(option=>option.textContent==='Lorebooks & scripts');expect(index).toBeGreaterThanOrEqual(0);
 select.selectedIndex=index;select.dispatchEvent(new f.win.Event('change'));expect(f.loreTab().getAttribute('aria-selected')).toBe('true');
 const boxes=surface.querySelectorAll('.info-lorebook-card');expect(boxes).toHaveLength(2);expect(!!boxes[0].querySelector('a,button,input')).toBe(false);
 scroll.scrollTop=387;boxes[0].focus();boxes[0].click();await tick();
 expect(f.modalCount).toBe(1);expect(f.opens).toHaveLength(0);expect(f.requests).toEqual([book.id]);expect(surface.hidden).toBe(true);expect(surface.inert).toBe(true);
 expect(f.page.hidden).toBe(false);expect(f.page.querySelector('.lorebook-heading h2').textContent).toBe(book.title);
 expect(!!f.page.querySelector('.info-credit,.info-footer,.info-favorite')).toBe(false);expect(document.activeElement===f.page.querySelector('.lorebook-heading h2')).toBe(true);
 surface.querySelector('.primary').click();expect(f.extracted).toBe(0);
 f.button(f.page,'Lorebook data').click();expect(f.page.querySelector('.lb-entry-prose').textContent).toBe('Exact source body.');f.button(f.page,'Raw JSON').click();expect(f.page.querySelector('pre').textContent).toBe(detail().rawJson);
 f.back();expect(surface.hidden).toBe(false);expect(surface.inert).toBe(false);expect(f.page.hidden).toBe(true);expect(f.loreTab().getAttribute('aria-selected')).toBe('true');
 expect(select.selectedIndex).toBe(index);expect(scroll.scrollTop).toBe(387);expect(document.activeElement===boxes[0]).toBe(true);expect(surface.querySelector('.info-page')===portrait).toBe(true);
}));

test('Back, Close and a new card render invalidate pending lorebook responses',async()=>{
 for(const end of ['back','close','show']){
  const pending=deferred<any>();
  await fixture(async f=>{
   await f.open();expect(f.page.querySelector('.lorebook-reader').getAttribute('aria-busy')).toBe('true');
   if(end==='back')f.back();else if(end==='close')f.page.querySelector('[aria-label="Close card preview"]').click();else f.view.show({...info,name:'Updated card'});
   pending.resolve(detail({title:'Late result'}));await tick();
   expect(f.page.hidden).toBe(true);expect(f.page.textContent).not.toContain('Late result');expect(f.modalCount).toBe(1);expect(f.closed).toBe(end==='close'?1:0);
   if(end!=='close')expect(f.root.querySelector('.info-card-surface').hidden).toBe(false);
  },()=>pending.promise);
 }
});

test('listing descriptions paint synchronously and an in-flight reopen shares the read',async()=>{
 const pending=deferred<any>();await fixture(async f=>{
 const rawText='Harbor <i>forecast</i>';f.view.show({...info,lorebooks:[{...book,description:rawText}]});await tick();f.loreTab().click();
 const box=f.root.querySelector('.info-lorebook-card');box.click();
 expect(f.page.querySelector('.lorebook-summary').textContent).toBe(rawText);expect(f.page.querySelector('.lorebook-summary i')).toBeNull();
 expect(f.page.querySelector('.lorebook-reader').getAttribute('aria-busy')).toBe('true');
 f.back();box.click();await tick();expect(f.requests).toEqual([book.id]);
 pending.resolve(detail());await tick();expect(f.page.querySelector('.page-content').textContent).toContain('A long history');
 expect(f.page.querySelector('.lorebook-summary')).toBeNull();
 },()=>pending.promise);
});
test('a fast attachment switch cancels the first read and starts the latest immediately',async()=>{
 const pending=deferred<any>();let firstSignal:AbortSignal|undefined;
 await fixture(async f=>{
  await f.open();f.back();await f.open(1);
  expect(f.requests).toEqual([book.id,second.id]);expect(firstSignal?.aborted).toBe(true);expect(f.page.querySelector('h2').textContent).toBe(second.title);
  pending.resolve(detail());await tick();
  expect(f.requests).toEqual([book.id,second.id]);expect(f.page.querySelector('.page-content').textContent).toBe('Second book');
  f.back();await f.open(1);expect(f.requests).toEqual([book.id,second.id,second.id]);
 },(id,signal)=>{if(id===book.id){firstSignal=signal;return pending.promise;}return Promise.resolve(detail({id:second.id,title:second.title,descriptionHtml:'<p>Second book</p>'}));});
});

test('a slow first lorebook cannot replace a newer internal page',async()=>{
 const first=deferred<any>(),next=deferred<any>();
 await fixture(async f=>{
  await f.open();f.back();await f.open(1);first.resolve(detail({title:'Wrong old page'}));await tick();expect(f.page.textContent).not.toContain('Wrong old page');
  next.resolve(detail({id:second.id,title:second.title}));await tick();expect(f.page.querySelector('h2').textContent).toBe(second.title);
 },id=>id===book.id?first.promise:next.promise);
});

test('detail errors retry in place; mismatched source identity is rejected',async()=>{
 let attempt=0;
 await fixture(async f=>{
  await f.open();expect(f.page.textContent).toContain('Temporarily unavailable');expect(f.page.querySelector('.lorebook-reader').getAttribute('aria-busy')).toBe('false');
  f.button(f.page,'Retry lorebook').click();await tick();expect(f.page.textContent).toContain('different lorebook');expect(!!f.page.querySelector('.page-content')).toBe(false);
  f.button(f.page,'Retry lorebook').click();await tick();expect(f.page.querySelector('.page-content').textContent).toContain('A long history');
  expect(f.requests).toEqual([book.id,book.id,book.id]);expect(f.modalCount).toBe(1);expect(f.extracted).toBe(0);
 },async()=>{if(++attempt===1)throw Error('Temporarily unavailable');return attempt===2?detail({id:second.id,descriptionHtml:'WRONG'}):detail();});
});

test('a renderer failure leaves a connected error and retry control',async()=>{
 const win=new Window(),old=globalThis.document;(globalThis as any).document=win.document;let draws=0;
 const root=document.createElement('div');document.body.append(root);
 const view=createLorebookPreview(root,{load:async()=>detail(),back(){},close(){},baseUrl:()=>book.url,render(field){if(++draws===1)throw Error('Fixture render failure');field.textContent='Readable on retry';return new Map();}});
 try{
  view.open(book);await tick();expect(root.querySelector('.status.error')?.textContent).toBe('Fixture render failure');
  [...root.querySelectorAll('button')].find(button=>button.textContent==='Retry lorebook')!.click();await tick();expect(root.textContent).toContain('Readable on retry');expect(root.querySelector('.lorebook-reader')?.getAttribute('aria-busy')).toBe('false');
 }finally{view.dispose();(globalThis as any).document=old;await win.happyDOM.close();}
});

test('desktop tabs and mobile picker explain private code without redundant export errors',async()=>{
 for(const navigation of ['tabs','picker'])for(const status of [403,404])for(const codePublic of [false,undefined]){
  await fixture(async f=>{
   await f.open();expect(f.page.querySelector('.page-content').textContent).toContain('Published description.');
   if(navigation==='tabs')f.button(f.page,'Lorebook data').click();
   else{
    const picker=f.page.querySelector('.section-picker select');picker.selectedIndex=1;picker.dispatchEvent(new f.win.Event('change'));
   }
   const panel=f.page.querySelector('[role=tabpanel]:not([hidden])');
   expect(panel.textContent).toContain(codePublic===false?'The creator has kept this lorebook’s code private.':'Raw lorebook data was not available from the source.');
   const notice=f.page.querySelector('.lorebook-reader > .status');
   if(codePublic===false)expect(notice).toBeNull();
   else expect(notice?.textContent).toContain('HTTP '+status);
   expect(f.requests).toEqual([book.id]);
  },()=>{
   const store={page:{script:{id:book.id,type:'lorebook',is_public:true,...(codePublic!==undefined?{is_code_public:codePublic}:{})},scriptPublishedContent:{content:'<p>Published description.</p>'}}};
   const html='window.mbxM.push(JSON.parse('+JSON.stringify(JSON.stringify(store))+'));';
   return readJanitorLorebookPreview(book,async url=>url.includes('/hampter/')?{status,body:''}:{status:200,body:html});
  });
 }
});

test('private About remains readable without raw data, and raw-only books select the source JSON',async()=>{
 await fixture(async f=>{
  await f.open();expect(f.page.querySelector('.page-content').textContent).toContain('Published story');
  f.button(f.page,'Lorebook data').click();expect(f.page.textContent).toContain('Raw lorebook data was not available');expect(!!f.page.querySelector('pre')).toBe(false);
 },async()=>detail({visibility:'private',descriptionHtml:'<p>Published story</p>',rawJson:undefined}));
 await fixture(async f=>{
  await f.open();expect(f.button(f.page,'Lorebook data').getAttribute('aria-selected')).toBe('true');expect(f.button(f.page,'Entries').getAttribute('aria-pressed')).toBe('true');f.button(f.page,'Raw JSON').click();expect(f.page.querySelector('pre').textContent).toBe(detail().rawJson);expect(f.page.textContent).toContain('About content is unavailable');
 },async()=>detail({pageAvailable:false,descriptionHtml:''}));
});

test('attachment boxes show only page visibility regardless of code status',()=>fixture(async f=>{
 const books=[false,true,undefined].map((codePublic,index)=>({...book,id:String(index),codePublic}));
 f.view.show({...info,lorebooks:books,scripts:books.map(item=>({...item,kind:'script'}))});await tick();f.loreTab().click();
 const boxes=[...f.root.querySelectorAll('.info-lorebook-card')];expect(boxes).toHaveLength(6);
 expect(boxes.map((box:any)=>box.querySelector('.info-lorebook-visibility').textContent)).toEqual([
  'Page public','Page public','Page public',
  'Page public','Page public','Page public',
 ]);
 expect(boxes.every((box:any)=>box.tagName==='BUTTON')).toBe(true);
}));

test('opening an attachment keeps code status in the detail view and page-only labels on Back',async()=>{
 for(const flag of [false,true,undefined])await fixture(async f=>{
  const labels=()=>[...f.root.querySelectorAll('.info-lorebook-visibility')].map((node:any)=>node.textContent);
  expect(labels()[0]).toBe('Page public');expect(f.requests).toHaveLength(0);
  await f.open();f.back();
  expect(labels()[0]).toBe('Page public');
  expect(labels()[1]).toBe('Page public');expect(f.requests).toEqual([book.id]);
 },async()=>detail({codePublic:flag}));
 const pending=deferred<any>();await fixture(async f=>{
  await f.open();f.back();pending.resolve(detail({codePublic:false}));await tick();
  expect(f.root.querySelector('.info-lorebook-visibility').textContent).toBe('Page public');
 },()=>pending.promise);
});

test('a public About page never labels private code as public, including when detail flags are omitted',async()=>{
 for(const access of [{codePublic:false},{}, {codePublic:true}])await fixture(async f=>{
  f.view.show({...info,lorebooks:[{...book,codePublic:false}]});await tick();await f.open();
  expect(f.page.querySelector('.lorebook-metadata').textContent).toBe('Page public · Code private');
  expect(f.page.querySelector('.page-content').textContent).toContain('A long history');
  f.button(f.page,'Lorebook data').click();expect(f.page.textContent).toContain('code private');
  expect(f.page.querySelector('pre')).toBeNull();
 },async()=>detail({...access,rawJson:undefined,entryCount:undefined}));
 await fixture(async f=>{
  await f.open();expect(f.page.querySelector('.lorebook-metadata').textContent).toContain('Code visibility unknown');
 },async()=>detail({codePublic:undefined}));
});

test('rich lorebook HTML uses safe reconstruction, proxied images and a separate literal JSON view',()=>fixture(async f=>{
 await f.open();const field=f.page.querySelector('.page-content');
 expect(field.querySelector('h2').textContent).toBe('Port history');expect(field.querySelector('table td').textContent).toBe('Canal');expect(field.querySelector('details summary').textContent).toBe('Story');
 expect(!!field.querySelector('script,iframe,form,object,embed,[onclick],[onerror]')).toBe(false);expect(field.querySelector('a').hasAttribute('href')).toBe(false);
 expect(field.querySelector('img').getAttribute('src')).toBe('/api/v1/images/remote?url='+encodeURIComponent('https://images.example/port.png'));
 expect(field.querySelector('img').getAttribute('role')).toBe('button');expect(f.opens).toHaveLength(0);expect((f.win as any).unsafe).toBeUndefined();
 f.button(f.page,'Lorebook data').click();expect(f.page.querySelector('pre').textContent).toContain('<script>unsafe()</script>');expect(!!f.page.querySelector('pre script')).toBe(false);
},async()=>detail({descriptionHtml:'<h2>Port history</h2><p onclick="unsafe()">Story</p><table><tr><td>Canal</td></tr></table><details><summary>Story</summary>A long tale</details><img src="https://images.example/port.png" onerror="unsafe()" alt="Port"><a href="javascript:unsafe()">Bad link</a><script>window.unsafe=true</script><iframe src="https://evil.example/"></iframe><form><input name="secret"></form>',rawJson:'{"content":"<script>unsafe()</script>"}'})));

test('original-layout lorebook content stays isolated without layout controls',()=>fixture(async f=>{
 await f.open();const field=f.page.querySelector('.page-content'),shadow=field.querySelector('.cp-original-card').shadowRoot;
 expect(shadow.querySelector('strong').textContent).toBe('Authored heading');expect(!!shadow.querySelector('script,iframe,[onclick]')).toBe(false);expect(shadow.querySelector('img').getAttribute('role')).toBe('button');
 expect(Array.from(f.page.querySelectorAll('button')).some((button:any)=>/Use (readable|original) layout/.test(button.textContent))).toBe(false);
},async()=>detail({descriptionHtml:'<section style="padding:10px"><div style="color:pink"><strong style="font-size:22px" onclick="bad()">Authored heading</strong><img src="https://images.example/map.png" alt="Map"></div></section><script>bad()</script><iframe src="https://evil.example/"></iframe>'})));

test('Escape closes the whole internal preview, while an expanded photo consumes Escape first',()=>fixture(async f=>{
 await f.open();const image=f.page.querySelector('.page-content img');image.click();const gallery=f.page.querySelector('dialog');expect(gallery.open).toBe(true);
 gallery.dispatchEvent(new f.win.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));expect(gallery.open).toBe(false);expect(f.closed).toBe(0);expect(document.activeElement===image).toBe(true);
 image.dispatchEvent(new f.win.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));expect(f.closed).toBe(1);
},async()=>detail({descriptionHtml:'<p>A map.</p><img src="https://images.example/map.png" alt="Map">'})));

test('script-only preview stays usable and does not display unconfirmed or private source',async()=>{
 for(const [listing,access]of [[{visibility:'public'},{visibility:'unknown'}],[{visibility:'public'},{visibility:'public',codePublic:false}],[{visibility:'private',canOpen:true},{visibility:'public',codePublic:true}]]){
  await fixture(async f=>{
   f.view.show({...info,lorebooks:[],scripts:[{...book,...listing,kind:'script'}]});await tick();f.loreTab().click();
   expect(f.root.textContent).toContain('No lorebooks are attached');await f.open();
   expect(f.page.textContent).toContain('The port');expect(f.page.textContent).not.toContain('HIDDEN_SCRIPT');expect(f.page.querySelector('pre')).toBeNull();
   f.back();expect(f.root.querySelector('[role=tab][aria-selected=true]')!.textContent).toBe('Lorebooks & scripts');
  },async()=>detail({...access,kind:'script',rawSource:'HIDDEN_SCRIPT'}));
 }
});
test('unlinked attachments remain readable without any mouse or keyboard action',()=>fixture(async f=>{
 const description='Long listing text. '.repeat(30)+'The final sentence.';
 f.view.show({...info,lorebooks:[{...book,visibility:'public',codePublic:false},{...second,visibility:'private',canOpen:false,description}],
  scripts:[{...book,title:'Sound effects',kind:'script',visibility:'private',description},{...second,title:'Unconfirmed',kind:'script',visibility:'unknown'}]});
 await tick();f.loreTab().click();
 const rows=Array.from(f.root.querySelectorAll('article.info-lorebook-card')) as HTMLElement[];
 expect(rows).toHaveLength(3);expect(rows[0].textContent).toContain('The final sentence.');expect(rows[1].textContent).toContain('The final sentence.');
 expect(f.root.querySelectorAll('button.info-lorebook-card')).toHaveLength(1);
 for(const row of rows){expect(row.tabIndex).toBe(-1);expect(row.getAttribute('role')).toBeNull();expect(row.querySelector('a,button,[tabindex]')).toBeNull();row.click();row.dispatchEvent(new f.win.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));}
 await tick();expect(f.requests).toEqual([]);expect(f.page.hidden).toBe(true);
}));
test('Lorebooks lists actual attachments only and distinguishes absent from unavailable metadata',()=>fixture(async f=>{
 f.view.show({...info,lorebooks:[book,book,{...second,kind:'advanced'}]});await tick();expect(f.root.querySelectorAll('.info-lorebook-card')).toHaveLength(1);
 f.view.show({...info,lorebooks:[]});await tick();f.loreTab().click();expect(f.root.textContent).toContain('No lorebooks are attached');
 f.view.show({...info,lorebooks:undefined});await tick();f.loreTab().click();expect(f.root.textContent).toContain('attachment information is unavailable');expect(f.requests).toHaveLength(0);
}));
