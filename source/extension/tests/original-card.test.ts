import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {hasOriginalCard,mountOriginalCard,originalCssValue,originalCssText} from '../src/original-card';
import {createPageInfo,appendPageContent} from '../src/page-info';
import {isPlaceholderImageUrl} from '../src/source-images';

const artwork=`<div style="display:grid;grid-template-columns:repeat(37,1fr);height:220px;overflow:hidden">
<span style="grid-area:1/1;transform:rotate(-45deg);opacity:.136;filter:blur(.5px);width:10ch">Art</span>
<details style="grid-area:2/1;margin-top:-12px"><summary style="padding:0;min-height:0">Details</summary>Text</details></div>`;

test('resource-bearing CSS cannot keep escaped URLs or alternate string image sources',()=>{
  const proxy=(v:string)=>v.startsWith('https://good.test/')?'/proxy?url='+encodeURIComponent(v):null;
  expect(originalCssValue('linear-gradient(red,blue), url("https://good.test/a.png")',proxy)).toContain('/proxy?url=');
  for(const value of ['url(https://bad.test/a)','image-set("https://bad.test/a" 1x)','image("https://bad.test/a")','u\\72l(https://bad.test/a)','url(/*x*/https://bad.test/a)','url("unterminated)','expression(bad())'])expect(originalCssValue(value,proxy)).toBeNull();
  expect(originalCssValue('scale(tan(atan2(min(100cqw,940px),940px)))',proxy)).toBe('scale(tan(atan2(min(100cqw,940px),940px)))');
  expect(hasOriginalCard('<style>div{position:fixed}</style>'+artwork)).toBe(false);
});

test('a rejected image declaration preserves safe panel styles and sanitizes remaining resource fallbacks',()=>{
 const proxy=(v:string)=>v.startsWith('https://good.test/')?'/proxy?url='+encodeURIComponent(v):null;
 const css=originalCssText('background-color:#111;border:1px solid #333;padding:12px;border-radius:8px;background-image:url("https://bad.test/a;b.png");--art:url("https://good.test/a.png");color:var(--ink,red)',proxy);
 for(const style of ['background-color:#111','border:1px solid #333','padding:12px','border-radius:8px','color:var(--ink,red)','/proxy?url='])expect(css).toContain(style);
 expect(css).not.toContain('bad.test');expect(css).not.toContain('background-image:');
 expect(originalCssText('color:red;background:image-set("https://bad.test/a" 1x);padding:8px',proxy)).toBe('color:red;padding:8px');
 expect(originalCssText('background:var(--art,url("https://bad.test/a"));padding:8px',proxy)).toBe('padding:8px');
 expect(originalCssText('content:"x;y";background:url("https://bad.test/a");padding:8px',proxy)).toBe('content:"x;y";padding:8px');
});

test('original layout ignores empty and fragment-only image sources instead of requesting the page',()=>{
 const w=new Window();try{
  const root=w.document.createElement('div');
  mountOriginalCard(root as any,artwork+'<img><img src=" "><img src="#spacer"><img src="https://good.test/map.png">','https://janitorai.com/scripts/book','janitor');
  const images=root.querySelector('.cp-original-card')!.shadowRoot!.querySelectorAll('img');expect(images).toHaveLength(1);
  expect(images[0].getAttribute('src')).toBe('/api/v1/images/remote?url=https%3A%2F%2Fgood.test%2Fmap.png');
 }finally{void w.happyDOM.close();}
});

test('unfilled image URL tokens are removed in both original and readable layouts without removing real filenames',()=>{
 const placeholders=['[DIVIDER_URL]','[IMAGE_URL]','https://images.example/%5BDIVIDER_URL%5D','./saved_files/[DIVIDER_URL]'];
 for(const value of placeholders)expect(isPlaceholderImageUrl(value)).toBe(true);
 for(const value of ['https://images.example/[DIVIDER_URL].png','https://images.example/map.png?label=[DIVIDER_URL]','https://images.example/[artwork].png','data:image/png;base64,AAAA'])expect(isPlaceholderImageUrl(value)).toBe(false);
 const w=new Window(),previous=globalThis.document;globalThis.document=w.document as any;
 try{
  const html=artwork+placeholders.map(src=>'<img src="'+src+'">').join('')+'<img src="https://images.example/[artwork].png">';
  for(const original of [true,false]){
   const root=document.createElement('div');
   if(original)mountOriginalCard(root,html,'https://janitorai.com/scripts/book','janitor');else appendPageContent(root,html,'https://janitorai.com/scripts/book','janitor');
   const content=original?root.querySelector('.cp-original-card')!.shadowRoot!:root;
   const images=content.querySelectorAll('img');expect(images).toHaveLength(1);expect(images[0].getAttribute('src')).toContain('artwork');
  }
 }finally{globalThis.document=previous;void w.happyDOM.close();}
});

test('Janitor descriptions retain authored layout and use automatic fallback for plain text',()=>{
  const w=new Window(),previous=globalThis.document;(globalThis as any).document=w.document;
  try{
    const root=document.createElement('div');document.body.append(root);
    const view=createPageInfo({ui:{showModal:()=>({root,onDismiss:()=>{},dismiss:()=>{}})}} as any,{name:'Fixture',url:'https://janitorai.com/characters/example'},'janitor',{extract:async()=>{},retry:async()=>{},closed:()=>{}});
    view.show({descriptionHtml:artwork});
    expect(root.querySelector('.cp-original-card')?.shadowRoot).toBeTruthy();
    expect(root.querySelector('.cp-original-card')?.shadowRoot?.querySelector('details')).toBeTruthy();
    expect(Array.from(root.querySelectorAll('button')).some(b=>b.textContent==='Use readable layout')).toBe(false);
    view.show({descriptionHtml:'<p>Plain description</p>'});
    expect(root.querySelector('.cp-original-card')).toBeNull();expect(root.querySelector('.page-content')?.textContent).toBe('Plain description');
  }finally{globalThis.document=previous;void w.happyDOM.close();}
});
