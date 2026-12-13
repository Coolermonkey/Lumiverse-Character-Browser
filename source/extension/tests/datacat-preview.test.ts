import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {createPageInfo} from '../src/page-info';

const rich=`<article style="padding:16px;border:1px solid #729f99;border-radius:12px">
<h3 style="margin:0;color:#89bdb1">A quiet afternoon</h3>
<p style="line-height:1.7">Description text and authored formatting.</p>
<img src="https://images.example.test/one" alt="First photo" style="width:100%;border-radius:12px">
<a href="https://images.example.test/two"><img src="https://images.example.test/two" alt="Linked photo" style="width:100%"></a>
<details style="padding:8px"><summary>More about the card</summary><p>Hidden detail</p></details></article>`;

async function fixture(run:(root:HTMLElement,view:ReturnType<typeof createPageInfo>,w:Window)=>Promise<void>|void,source='datacat'){
 const w=new Window(),before=globalThis.document;(globalThis as any).document=w.document;
 const root=document.createElement('div');document.body.append(root);let dismiss=()=>{};
 const view=createPageInfo({ui:{showModal:()=>({root,onDismiss:(fn:()=>void)=>dismiss=fn,dismiss:()=>dismiss()})}} as any,{name:'Card',creator:'Creator',url:'https://datacat.run/characters/recent/f6a24b70-5c81-431d-860c-f1436e94e02d'},source,{extract:async()=>{},retry:async()=>{},closed:()=>{}});
 try{await run(root,view,w);}finally{dismiss();globalThis.document=before;await w.happyDOM.close();}
}

test('Datacat rich descriptions preserve authored layout and gallery interaction',()=>fixture(async(root,view,w)=>{
 view.show({descriptionHtml:rich,tags:['One','Two'],stats:[{label:'Chats',value:45}],greetings:['<p>Greeting</p>']});
 await Promise.resolve();await Promise.resolve();
 const host=root.querySelector('.cp-original-card')!,shadow=host.shadowRoot!;
 expect(shadow).toBeTruthy();expect(shadow.querySelector('p')!.style.lineHeight).toBe('1.7');
 const images=shadow.querySelectorAll<HTMLImageElement>('img');expect(images).toHaveLength(2);
 expect(images[0].getAttribute('src')).toBe('/api/v1/images/remote?url='+encodeURIComponent('https://images.example.test/one'));
 images[1].click();const dialog=root.querySelector<HTMLDialogElement>('.cp-photo-gallery')!;
 expect(dialog.open).toBe(true);expect(dialog.querySelector('footer span')!.textContent).toBe('Photo 2 of 2');
 expect(root.querySelector('.detail-options')).toBeNull();
 expect(shadow.querySelector('details')).toBeTruthy();
 expect(root.querySelector('.info-footer>.info-source-link')?.textContent).toBe('Open on Datacat ↗');
 expect(root.querySelector('.info-preview-actions .info-credit')?.textContent).toBe('@Creator');
 expect(root.querySelectorAll('.info-tags span')).toHaveLength(2);
 expect(Array.from(root.querySelectorAll('.info-footer>button')).filter(b=>!(b as HTMLButtonElement).hidden).map(b=>b.textContent)).toEqual(['Close','Download']);
}));

test('plain, stylesheet and replacement Datacat descriptions use the standard fallback; restrictions remain visible',()=>fixture((root,view)=>{
 view.show({descriptionHtml:rich});
 for(const html of ['<p>Plain description</p>','<style>p{color:red}</style>'+rich]){
   view.show({descriptionHtml:html,definitionPublic:false,notice:'Downloads are disabled for this card.'});
   expect(root.querySelector('.cp-original-card')).toBeNull();
   expect(root.querySelector<HTMLButtonElement>('.info-footer .primary')!.disabled).toBe(true);
   expect(root.textContent).toContain('Downloads are disabled for this card.');
 }
}));

test('Saucepan does not acquire Datacat original-layout controls',()=>fixture((root,view)=>{
 view.show({descriptionHtml:rich});expect(root.querySelector('.cp-original-card')).toBeNull();
 expect(Array.from(root.querySelectorAll('button')).some(b=>b.textContent==='Use readable layout')).toBe(false);
},'saucepan'));


