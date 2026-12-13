import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {saucepanImage} from '../shared/saucepan';
import {datacatImage} from '../shared/datacat';
import {sourceImageUrl} from '../src/source-images';
import {appendPageContent} from '../src/page-info';
const id='11111111-1111-1111-1111-111111111111';
test('source images select CDN thumbnails for browsing and larger variants for card images',()=>{
  expect(saucepanImage({id},'card')).toBe('https://saucepan.ai/cdn/'+id+'/card');expect(saucepanImage({id})).toEndWith('/highres');
  const card='https://media.datacat.run/prod-media/variants/avatar/card.webp',hero='https://media.datacat.run/prod-media/variants/avatar/hero.webp';
  const meta={avatarDisplayUrl:card,avatarVariantUrls:{card,hero}};expect(datacatImage(meta,'card')).toBe(card);expect(datacatImage(meta)).toBe(hero);
  expect(datacatImage({avatar_display_url:card})).toBe(card);expect(datacatImage({avatarDisplayUrl:'https://evil.example/x',avatar:card})).toBe(card);
  for(const avatar of ['https://media.datacat.run.evil.example/x','https://user:pass@media.datacat.run/x','http://127.0.0.1/x','//127.0.0.1/x','http://media.datacat.run/x'])expect(datacatImage({avatar})).toBeNull();
});
test('Saucepan and Datacat use the existing image proxy without changing other sources or carrying credentials',()=>{
  for(const [source,url]of [['saucepan','https://saucepan.ai/cdn/'+id+'/card'],['datacat','https://media.datacat.run/avatars/card.webp']]){
    const proxied=sourceImageUrl(url,source);expect(proxied.startsWith('/api/v1/images/remote?url=')).toBe(true);expect(new URL(proxied,'https://lumiverse.example').searchParams.get('url')).toBe(url);
  }
  expect(sourceImageUrl('https://avatars.chub.ai/image.webp','chub')).toBe('/api/v1/images/remote?url='+encodeURIComponent('https://avatars.chub.ai/image.webp'));
  expect(sourceImageUrl('https://images.example/image.webp','saucepan')).toBe('/api/v1/images/remote?url='+encodeURIComponent('https://images.example/image.webp'));
});
test('source images embedded in the Info description also use the proxy while markup stays inert',async()=>{
  const window=new Window(),original=globalThis.document;(globalThis as any).document=window.document;
  try{const root=document.createElement('div');appendPageContent(root,'<img src="https://saucepan.ai/cdn/'+id+'/highres" onerror="bad()"><script>bad()</script>','https://saucepan.ai','saucepan');expect(root.querySelector('img')!.getAttribute('src')).toStartWith('/api/v1/images/remote?url=');expect(root.querySelector('img')!.getAttribute('onerror')).toBeNull();expect(root.querySelector('script')).toBeNull();}finally{(globalThis as any).document=original;await window.happyDOM.close();}
});
