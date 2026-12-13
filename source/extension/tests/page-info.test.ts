import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {appendPageContent,pageUrl,createPageInfo} from '../src/page-info';
import {presentationValue} from '../src/page-presentation';
import {janitorPageInfo,pageGreetingInfo,pageTags,pageStats} from '../shared/page-info';

test('long Janitor descriptions retain later chart markup within the reader budget',()=>{
  const url='https://janitorai.com/characters/example';
  const paragraph='<p>'+('x'.repeat(990))+'</p>\n';
  const ending='<div role="img" aria-label="Final chart"></div>';
  const info=(copies:number)=>janitorPageInfo({name:'Charts',description:paragraph.repeat(copies)+ending},url,[]);
  const full=info(250),limited=info(1100);
  expect(full.descriptionHtml).toContain(ending);
  expect(full.notice).toBeUndefined();
  expect(limited.descriptionHtml.length).toBeLessThanOrEqual(1_000_000);
  expect(limited.notice).toContain('preview size limit');
});
import {createChubSource} from '../shared/chub';
import {SourceAccess} from '../shared/source-access';

test('Janitor description recovers a complete repeated news strip when its animation metadata is missing',()=>{
  const w=new Window(),old=globalThis.document;(globalThis as any).document=w.document;
  try{
    const line='SCREENING QUEUE 04 SUBJECTS　 ///　 NULLIFICATION GRID ONLINE　 ///　 ANOMALY DETECTIONS: 01 PENDING REVIEW　 ///　 AUXILIARY ROTATION 0340　 ///　 HEADGEAR DEVIATIONS LOGGED THIS CYCLE: 11　 ///　 SCENARIO INTROS 06 FILED　 ///　 18TH DIVISION CBRN // CONTAINMENT ADVISORY IN EFFECT　 ///';
    const show=(html:string,site='janitor',kind:'description'|'greeting'='description')=>{
      const field=document.createElement('div');
      appendPageContent(field,html,'https://janitorai.com/characters/sample',site,kind);
      return field;
    };
    for(const strip of [Array(3).fill(line).join(' '),('<span>'+line+'</span>').repeat(3)]){
      const field=show('<article><p>Credit <a href="https://example.test/artist">Artist</a></p><div>'+strip+'</div><div>REC</div></article>');
      expect(field.querySelectorAll('.cp-ticker')).toHaveLength(1);
      expect(field.querySelector('.cp-ticker-copy')!.textContent!.split('SCREENING QUEUE')).toHaveLength(2);
      expect(field.querySelector('.cp-ticker-copy')!.textContent).toContain('CONTAINMENT ADVISORY IN EFFECT');
      expect(field.querySelector('a')!.textContent).toBe('Artist');
      expect(field.lastElementChild!.lastElementChild!.textContent).toBe('REC');
    }
    const repeated=line.repeat(3);
    for(const field of [
      show('<p>'+line+' EXTRA FIELD /// '+line+'</p>'),
      show('<p>'+repeated+'Unique ending</p>'),
      show('<p><a href="https://example.test">'+line+'</a>'+line+'</p>'),
      show('<a href="https://example.test"><span>'+repeated+'</span></a>'),
      show('<pre><span>'+repeated+'</span></pre>'),
      show('<div><p>Long repeated prose without delimiters.</p><p>Long repeated prose without delimiters.</p></div>'),
      show('<p>'+repeated+'</p>','janitor','greeting'),show('<p>'+repeated+'</p>','chub'),
    ])expect(field.querySelector('.cp-ticker')).toBeNull();
  }finally{(globalThis as any).document=old;void w.happyDOM.close();}
});

test('Chub waits for details, offers its formatted public listing after a 403 and upgrades it after a retry',async()=>{
  const win=new Window(),old=globalThis.document;(globalThis as any).document=win.document;
  const node={name:'Example',fullPath:'artist/example',tagline:'Public tagline',topics:['Adventure'],avatar_url:'https://avatars.chub.ai/example.webp',
    description:'<p>Published <strong>overview</strong></p><script>removed()</script>'};
  let blocked=true,detailRequests=0,downloads=0;
  const access=new SourceAccess('',{get:async()=>null,put:async()=>{throw Error('Unexpected credential change');},fetch:async url=>{
    if(new URL(url).pathname==='/search')return Response.json({data:{nodes:[node]}});
    detailRequests++;
    return blocked?new Response('Blocked',{status:403}):Response.json({node:{...node,description:'Updated overview',definition:{first_mes:'Welcome'}}});
  }});
  try{
    const chub=createChubSource({json:url=>access.chubJson(url),avatar:async()=>null});
    const {cards:[card]}=await chub.browse({});
    const root=document.createElement('div');document.body.append(root);
    const ctx:any={ui:{showModal:({title}:{title:string})=>{expect(title).toBe('Card preview');return {root,onDismiss(){},dismiss(){}};}}};
    const load=async()=>{try{view.show(await chub.info(card.path));}catch(e){view.error((e as Error).message);}};
    const view=createPageInfo(ctx,card,'chub',{extract:async()=>{downloads++;},retry:load,closed(){}});
    const download=root.querySelector<HTMLButtonElement>('.info-footer button.primary')!;
    const link=root.querySelector<HTMLAnchorElement>('.info-footer > a')!;
    expect(detailRequests).toBe(0);expect(link.href).toBe(card.url);expect(link.hidden).toBe(false);
    expect(root.querySelector('.info-loading')!.hasAttribute('hidden')).toBe(false);
    expect(root.querySelector('.info-scroll')!.getAttribute('aria-busy')).toBe('true');
    expect(root.querySelector('.info-teaser, .page-content')).toBeNull();
    await load();expect(detailRequests).toBe(1);
    expect(root.querySelector('.info-loading')!.hasAttribute('hidden')).toBe(true);
    expect(root.querySelector('.info-tags')!.textContent).toBe('Adventure');
    expect(root.querySelector('.info-teaser')!.textContent).toBe('Public tagline');
    const overview=root.querySelector('.page-content strong')!;
    expect(overview.textContent).toBe('overview');expect(root.querySelector('script')).toBeNull();
    expect(root.querySelector('.status.error')!.textContent).toContain('full details (403)');
    expect(download.disabled).toBe(true);expect(download.hidden).toBe(true);download.click();expect(downloads).toBe(0);
    expect(root.textContent).not.toContain('Greetings');expect(link.href).toBe(card.url);
    blocked=false;
    const retry=[...root.querySelectorAll('button')].find(b=>b.textContent==='Retry')!;
    await retry.onclick!(new win.MouseEvent('click') as any);
    expect(detailRequests).toBe(2);expect(root.textContent).toContain('Updated overview');
    expect(root.textContent).toContain('Greetings');expect(download.hidden).toBe(false);expect(download.disabled).toBe(false);
    view.show({name:'Example',definitionPublic:false});expect(download.hidden).toBe(true);expect(download.disabled).toBe(true);
    expect(root.querySelector('.page-content strong')!.textContent).toBe('overview');
  }finally{await access.close();(globalThis as any).document=old;await win.happyDOM.close();}
});

test('rich card images use proxied candidates and preserve picture fallbacks and formatting',async()=>{
  const w=new Window(),old=globalThis.document;(globalThis as any).document=w.document;
  try{
    const root=document.createElement('div'),base='https://chub.ai/characters/a/b';
    appendPageContent(root,`
      <section><details open><summary>Credits</summary><dl><dt>Art</dt><dd><mark>Studio</mark></dd></dl></details></section>
      <picture><source media="(max-width: 600px)" type="image/webp" data-srcset="/img/resize,small.webp 1x, /large.webp 2x">
      <img src="/fallback.gif" alt="Cover"></picture>
      <img data-original="/divider.gif" src="/placeholder.png" alt="Divider">
      <img srcset="/small.gif 320w, /large.gif 800w" sizes="50vw" alt="Sizes">
      <picture><source srcset="/only.gif"><img alt="No fallback"></picture>
      <source srcset="/outside.gif"><img srcset="http://localhost/x 1x, data:image/png;base64,AAAA 2x, /bad.gif extra" alt="Invalid">
    `,base,'chub');
    const proxy=(path:string)=>'/api/v1/images/remote?url='+encodeURIComponent(new URL(path,base).href);
    const source=root.querySelector('picture source')!;
    expect(source.getAttribute('srcset')).toBe(proxy('/img/resize,small.webp')+' 1x, '+proxy('/large.webp')+' 2x');
    expect(source.getAttribute('media')).toBe('(max-width: 600px)');expect(source.getAttribute('type')).toBe('image/webp');
    expect(root.querySelector('section details[open] dd mark')!.textContent).toBe('Studio');
    expect(root.querySelector('[alt="Cover"]')!.getAttribute('src')).toBe(proxy('/fallback.gif'));
    expect(root.querySelector('[alt="Divider"]')!.getAttribute('src')).toBe(proxy('/divider.gif'));
    const sizes=root.querySelector('[alt="Sizes"]')!;
    expect(sizes.getAttribute('srcset')).toBe(proxy('/small.gif')+' 320w, '+proxy('/large.gif')+' 800w');
    expect(sizes.getAttribute('sizes')).toBe('50vw');
    expect(root.querySelector('picture [alt="No fallback"]')).not.toBeNull();
    expect(root.querySelector('div > source, [alt="Invalid"], [data-original], [data-srcset]')).toBeNull();
  }finally{(globalThis as any).document=old;await w.happyDOM.close();}
});

test('creator credit stays in the fixed preview header while details and sections change',async()=>{
  const w=new Window(),old=globalThis.document;(globalThis as any).document=w.document;
  try{
    for(const source of ['janitor','chub','saucepan','datacat']){
      const root=document.createElement('div'),titles:string[]=[];
      const ctx:any={ui:{showModal:({title}:{title:string})=>{
        titles.push(title);return {root,setTitle:(value:string)=>titles.push(value),onDismiss(){}};
      }}};
      const card={name:'First title',creator:source==='datacat'?'':'@ListingName',avatar:'https://images.example/portrait.jpg',description:'First&nbsp;paragraph'};
      const view=createPageInfo(ctx,card,source,{extract:async()=>{},retry:async()=>{},closed(){}});
      const image=root.querySelector<HTMLImageElement>('.info-avatar')!;
      const byline=()=>root.querySelector('.info-preview-bar .info-credit:not([hidden])')?.textContent;
      expect(titles[0]).toBe('Card preview');
      expect(root.querySelector('.info-preview-bar h3')?.textContent).toBe('Card preview');
      expect(byline()).toBe(card.creator||undefined);
      expect(root.querySelector('.info-teaser')).toBeNull();
      view.show({name:'Full title',creator:'  Detail Author  ',avatar:card.avatar,descriptionHtml:'<p>Public overview</p>',greetings:['Hello']});
      expect(byline()).toBe('@Detail Author');
      expect(root.querySelector('.info-avatar')).toBe(image);
      expect(image.alt).toBe('Full title portrait');
      root.querySelector<HTMLButtonElement>('[role=tab]:nth-child(2)')!.click();
      expect(byline()).toBe('@Detail Author');
      expect(root.querySelector('.info-scroll')!.textContent).not.toContain('Detail Author');
      view.show({creator:' '});
      expect(byline()).toBe(card.creator||undefined);
      image.dispatchEvent(new w.Event('error') as any);
      expect(root.querySelector('.info-page')!.hasAttribute('data-without-cover')).toBe(true);
    }
  }finally{(globalThis as any).document=old;await w.happyDOM.close();}
});

test('Desktop opens the active source URL once and offers the address if the launcher fails',async()=>{
  const w=new Window(),old=globalThis.document;
  (globalThis as any).document=w.document;
  const calls:unknown[]=[];
  let rejectLaunch=true;
  (w as any).__TAURI_INTERNALS__={invoke:async(command:string,args:{url:string})=>{
    calls.push([command,args.url]);
    if(rejectLaunch)throw Error('Launcher unavailable');
  }};
  try{
    const root=document.createElement('div');
    document.body.append(root);
    const listing='https://chub.ai/characters/creator/listing';
    const detail='https://chub.ai/characters/creator/detail';
    const view=createPageInfo({ui:{showModal:()=>({root,onDismiss:()=>{},dismiss:()=>{}})}} as any,
      {url:listing},'chub',{extract:async()=>{},retry:async()=>{},closed:()=>{}});
    const link=root.querySelector<HTMLAnchorElement>('.info-source-link')!;
    const click=()=>link.dispatchEvent(new w.MouseEvent('click',{bubbles:true,cancelable:true}) as any);
    expect(click()).toBe(false);
    await Promise.resolve();
    expect(root.querySelector<HTMLInputElement>('input[readonly]')?.value).toBe(listing);
    rejectLaunch=false;
    view.show({url:detail});
    expect(click()).toBe(false);
    expect(root.querySelector('input[readonly]')).toBeNull();
    view.show({url:'https://elsewhere.example/card'});
    expect(click()).toBe(false);
    expect(calls).toEqual([['open_external_url',listing],['open_external_url',detail],['open_external_url',listing]]);
    const invalid=createPageInfo({ui:{showModal:()=>({root,onDismiss:()=>{},dismiss:()=>{}})}} as any,
      {url:'javascript:void(0)'},'chub',{extract:async()=>{},retry:async()=>{},closed:()=>{}});
    invalid.show({url:'https://chub.ai.example/card'});
    const last=root.querySelectorAll<HTMLAnchorElement>('.info-source-link')[1];
    expect(last.hidden).toBe(true);
    expect(last.hasAttribute('href')).toBe(false);
  }finally{(globalThis as any).document=old;await w.happyDOM.close();}
});

test('page viewer keeps readable formatting and images without source scripts, CSS, forms or frames',()=>{
  const window=new Window(),old=globalThis.document;(globalThis as any).document=window.document;
  try{
    const root=document.createElement('div');
    appendPageContent(root,'<style>body{display:none}</style><script>bad()</script><p style="position:fixed" onclick="bad()">About <b>this card</b></p><img src="https://images.example.test/photo.png" onerror="bad()"><img src="https://127.0.0.1/private"><iframe src="https://example.test"></iframe><form><input></form><a href="javascript:bad()">bad link</a><svg><script>bad()</script></svg>','https://janitorai.com/characters/a');
    expect(root.querySelector('b')!.textContent).toBe('this card');expect(root.querySelectorAll('img')).toHaveLength(1);expect(root.querySelector('img')!.referrerPolicy).toBe('no-referrer');
    expect(root.querySelector('script,style,form,input,iframe,svg,[style],[onclick],[onerror]')).toBeNull();expect(root.querySelector('a')!.hasAttribute('href')).toBe(false);
    for(const bad of ['',null,'javascript:bad()','https://localhost/a','https://127.1/a','https://[::1]/a','https://user:pass@example.test/a'])expect(pageUrl(bad,'https://example.test')).toBeNull();
  }finally{(globalThis as any).document=old;void window.happyDOM.close();}
});
test('page information preserves rich descriptions and visible greetings without extracting private data',async()=>{
  const janitor=janitorPageInfo({name:'Fixture',description:'<h2>Creator introduction</h2>\n\n**Bold**',custom_tags:['tag'],scenario:'Hidden',showdefinition:false},'https://janitorai.com/characters/a',['First','Second']);
  expect(janitor.descriptionHtml).toContain('<h2>');expect(janitor.descriptionHtml).toContain('<strong>Bold</strong>');expect(janitor.scenarioHtml).toBe('');expect(janitor.greetingItems.filter(g=>g.html).map(g=>g.html)).toHaveLength(2);
  const requests:string[]=[];const chub=createChubSource({json:async url=>{requests.push(url);return{node:{name:'Fixture',definition:{description:'Full page description',first_message:'First',alternate_greetings:['Second']},related_lorebooks:[3]}};},avatar:async()=>{throw Error('Info must not download an extraction avatar');}});
  const result=await chub.info('creator/fixture');expect(result.descriptionHtml).toContain('Full page description');expect(result.greetingItems.filter(g=>g.html).map(g=>g.html)).toHaveLength(2);expect(requests).toHaveLength(1);expect((result as any).fingerprint).toBeUndefined();expect((result as any).books).toBeUndefined();
});

test('Chub overview follows the public page while the character definition stays separate',async()=>{
 const calls:string[]=[];
 const source=createChubSource({json:async url=>{calls.push(url);return {node:{name:'Public page title',description:'Current public introduction',tagline:'Short creator tagline',topics:['Fantasy'],nChats:1234,n_favorites:0,definition:{name:'Internal character name',description:'Older mirrored creator notes',personality:'Actual character definition',tavern_personality:'Personality traits',first_message:'',alternate_greetings:['Alternate'],scenario:'Scene'}}};},avatar:async()=>{throw Error('No avatar download during Info')}});
 const info=await source.info('creator/fixture');
 expect(info.name).toBe('Public page title');expect(info.descriptionHtml).toContain('Current public introduction');expect(info.descriptionHtml).not.toContain('Actual character definition');
 expect(info.definitionHtml).toContain('Actual character definition');expect(info.definitionHtml).toContain('Personality traits');expect(info.tagline).toBe('Short creator tagline');
 expect(info.greetingItems.map(g=>g.title)).toEqual(['First greeting','Alternate greeting 1']);expect(info.greetingItems[0].html).toBe('');expect(info.greetingItems[1].html).toContain('Alternate');
 expect(info.stats).toEqual([{label:'Favorites',value:0},{label:'Chats',value:1234}]);expect(calls).toHaveLength(1);
});

test('preview metadata keeps tag labels, greeting positions and honest preview limits',()=>{
 expect(pageTags([{id:1,name:'Limited',slug:'sfw'}],[],['slow_burn','Fantasy','fantasy'],[{name:'Slow burn'}])).toEqual(['Limited','slow_burn','Fantasy']);
 const long=pageGreetingInfo(Array.from({length:34},(_,i)=>({text:'Greeting '+i})));expect(long.greetingItems).toHaveLength(30);expect(long.greetingCount).toBe(34);
 const locked=pageGreetingInfo([{text:'Never exposed',title:'Restricted beginning',locked:true},{text:'',title:'Empty beginning'},{text:'Public',title:'The meeting'}]);
 expect(locked.greetingItems[0].html).toBe('');expect(locked.greetingItems[2].title).toBe('The meeting');expect(locked.greetingItems.filter(g=>g.html).map(g=>g.html)).toHaveLength(1);
 expect(pageStats({Chats:0,Missing:null,Invalid:-1,Unknown:'10',Bad:Infinity})).toEqual([{label:'Chats',value:0}]);
});

test('Janitor only shows definition fields when enabled and combines built-in and custom tags',()=>{
 const meta={name:'Fixture',description:'Public overview',personality:'Character definition',scenario:'Setting',tags:[{name:'Female'}],custom_tags:['Fantasy']};
 const hidden=janitorPageInfo({...meta,showdefinition:false},'https://janitorai.com/characters/a',['Hello']);
 expect(hidden.definitionHtml).toBe('');expect(hidden.scenarioHtml).toBe('');expect(hidden.tags).toEqual(['Female','Fantasy']);
 expect(janitorPageInfo({...meta,showdefinition:true},hidden.url,['Hello']).definitionHtml).toContain('Character definition');
});

test('Info shows named and locked scenarios without relabeling an alternate as the primary',async()=>{
 const w=new Window(),old=globalThis.document;(globalThis as any).document=w.document;
 const root=document.createElement('div');document.body.append(root);
 try{
  const view=createPageInfo({ui:{showModal:()=>({root,onDismiss:()=>{},dismiss:()=>{}})}} as any,{url:'https://saucepan.ai/companion/fixture'},'saucepan',{extract:async()=>{},retry:async()=>{},closed:()=>{}});
  view.show({name:'Fixture',tagline:'Public teaser',descriptionHtml:'Overview',tags:['slice_of_life'],stats:[{label:'Chats',value:1234}],definitionHtml:'Definition',...pageGreetingInfo([{text:'private',title:'Original start',locked:true},{text:'Public alternate',title:'Another meeting'}],3)});
  expect(root.textContent).toContain('Public teaser');expect(root.textContent).toContain('Slice Of Life');expect(root.textContent).toContain('1,234');expect(root.textContent).toContain('Starting scenarios · 3');expect(root.textContent).toContain('Showing 2 of 3');
  expect(root.querySelectorAll('.info-greeting')).toHaveLength(1);expect(root.querySelector('.greeting-title')!.textContent).toBe('Original start · Locked');expect(root.textContent).not.toContain('Public alternate');
  root.querySelector<HTMLButtonElement>('[aria-label="Next greeting"]')!.click();expect(root.querySelector('.greeting-title')!.textContent).toBe('Another meeting');expect(root.textContent).toContain('Public alternate');expect(root.textContent).not.toContain('private');expect(root.textContent).toContain('Character definition');
 }finally{(globalThis as any).document=old;await w.happyDOM.close();}
});

test('creator presentation preserves colors, alignment, borders, image sizing and local CSS without leaking selectors',()=>{
 const w=new Window(),old=globalThis.document;(globalThis as any).document=w.document;
 try{const root=document.createElement('div');document.body.append(root);
  appendPageContent(root,'<style>.intro {color: #bada55; text-align:center; padding:16px; position:fixed} #hello {border:2px solid pink} body {display:none} @import url(https://bad.example/font.css);</style><div class="intro" id="hello" style="background:linear-gradient(90deg, #102030, #304050);border-radius:12px"><font color="#ffcc00">Welcome</font><center>Centered</center><img src="https://images.example/cover.png" width="280"></div>','https://chub.ai/characters/creator/card');
  const intro=root.firstElementChild as HTMLElement;expect(intro.style.color).not.toBe('');expect(intro.style.textAlign).toBe('center');expect(intro.style.padding).toBe('16px');expect(intro.style.backgroundImage).toContain('gradient');expect(intro.style.borderRadius).toBe('12px');expect(intro.style.position).toBe('');
  expect(intro.style.borderTopWidth).toBe('2px');expect(root.querySelector('style,[id],[class]')).toBeNull();expect((intro.querySelector('span') as HTMLElement).style.color).not.toBe('');expect((intro.querySelector('div') as HTMLElement).style.textAlign).toBe('center');expect((intro.querySelector('img') as HTMLElement).style.width).toBe('280px');expect(document.body.style.display).toBe('');
 }finally{(globalThis as any).document=old;void w.happyDOM.close();}
});

test('source CSS cannot load resources, escape the popup, hide content or create extreme layouts',()=>{
 for(const [property,value]of [['background','url(https://private.example/)'],['background','u\\72l(https://private.example/)'],['color','var(--private)'],['color','attr(data-secret)'],['position','fixed'],['z-index','99999'],['display','none'],['width','100000%'],['padding','9000px'],['margin','-20px'],['font-size','800px'],['line-height','999'],['background','image-set("https://bad.example/a" 1x)']])expect(presentationValue(property,value)).toBeNull();
 expect(presentationValue('background','linear-gradient(120deg, #123456, #654321)')).not.toBeNull();
});

test('page sections are keyboard accessible, opening Info stays read-only, and creator restrictions remain enforced',async()=>{
 const w=new Window(),old=globalThis.document;(globalThis as any).document=w.document;
 const root=document.createElement('div');document.body.append(root);let extracts=0;
 const ctx:any={ui:{showModal:()=>({root,onDismiss:()=>{},dismiss:()=>{}})}};
 try{const view=createPageInfo(ctx,{name:'Card',tags:['Built-in'],url:'https://saucepan.ai/companion/fixture'},'saucepan',{extract:async()=>{extracts++;},retry:async()=>{},closed:()=>{}});
  view.show({name:'Card',creator:'Author',url:'https://saucepan.ai/companion/fixture',tags:['Custom'],descriptionHtml:'<p>Overview</p>',greetings:['<p>First</p>','<p>Second</p>'],scenarioHtml:'<p>Setting</p>',definitionPublic:false});
  expect(root.textContent).toContain('Built-in');expect(root.textContent).toContain('Custom');expect(root.querySelectorAll('[role=tab]')).toHaveLength(3);
  const tabs=[...root.querySelectorAll<HTMLButtonElement>('[role=tab]')],sections=[...root.querySelectorAll<HTMLElement>('[role=tabpanel]')];
  const press=(node:Element,key:string,options={})=>{
    const event=new w.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...options});
    node.dispatchEvent(event as any);return event.defaultPrevented;
  };
  const number=root.querySelector<HTMLInputElement>('input[aria-label="Greeting number"]')!;
  expect(press(tabs[0],'ArrowRight')).toBe(true);
  expect(sections.map(p=>p.hidden)).toEqual([true,false,true]);
  expect(tabs.map(tab=>tab.tabIndex)).toEqual([-1,0,-1]);
  const slide=root.querySelector('.greeting-slide')!;
  expect(press(slide,'ArrowRight')).toBe(true);expect(number.value).toBe('2');
  expect(document.activeElement).toBe(tabs[1]);expect(sections.map(p=>p.hidden)).toEqual([true,false,true]);
  expect(press(slide,'ArrowRight')).toBe(true);expect(number.value).toBe('1');
  expect(press(number,'ArrowLeft')).toBe(false);
  expect(press(tabs[1],'ArrowLeft',{altKey:true})).toBe(false);expect(number.value).toBe('1');
  expect(press(root.querySelector('.info-scroll')!,'ArrowLeft')).toBe(true);expect(number.value).toBe('2');
  tabs[2].click();expect(press(tabs[2],'ArrowLeft')).toBe(true);expect(sections[1].hidden).toBe(false);expect(number.value).toBe('2');
  const extract=root.querySelector<HTMLButtonElement>('.info-footer .primary')!;expect(extract.disabled).toBe(true);view.error('Try again');expect(extract.disabled).toBe(true);expect(extracts).toBe(0);
  expect(root.querySelector<HTMLAnchorElement>('.info-source-link')!.rel).toBe('noopener noreferrer');view.dismiss();
 }finally{(globalThis as any).document=old;await w.happyDOM.close();}
});
