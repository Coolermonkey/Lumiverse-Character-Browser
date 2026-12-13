import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {NativeExtractor} from '../../helper/src/services/card-pulls/basic-engine';
import {createBrowserPanel} from '../src/browse-panel';
import {CardMedia} from '../shared/media-types';
const id='11111111-1111-1111-1111-111111111111';

test('Janitor badge reuses an existing browser and reads only confirmed metadata',async()=>{
 let meta:any={id,name:'Fixture',showdefinition:false,personality:'![Hidden](https://example.test/hidden.png)',first_messages:['Hello']},calls=0;
 const engine:any=new NativeExtractor('unused',{trigger:{fetchCharacter:async(_page:any,value:string,limits:any)=>{expect(value).toBe(id);expect(limits.timeoutMs).toBe(3500);calls++;return meta;}},data:{collectGreetings:(m:any)=>m.first_messages}});
 engine.readPage=async(_url:string,_progress:any,read:any,_login:boolean,reuse:boolean)=>{expect(reuse).toBe(true);return read({});};
 expect(await engine.mediaBadge(id)).toBeNull();expect(calls).toBe(0);
 engine.browseBrowser={};
 expect(await engine.mediaBadge(id)).toBe(0);
 meta.first_messages=['![Scene](https://example.test/scene.png)'];expect(await engine.mediaBadge(id)).toBe(CardMedia.Chat);
 meta={...meta,id:'22222222-2222-2222-2222-222222222222'};await expect(engine.mediaBadge(id)).rejects.toThrow('Unconfirmed');
 await expect(engine.mediaBadge('../other')).rejects.toThrow();
});

test('visible Janitor tiles acquire chat badges without opening previews or waiting for portraits',async()=>{
 const w=new Window(),old=globalThis.document;(globalThis as any).document=w.document;
 const observers:any[]=[];
 (w as any).IntersectionObserver=class{nodes=new Set<any>();constructor(public callback:any){observers.push(this);}observe(n:any){this.nodes.add(n);}unobserve(n:any){this.nodes.delete(n);}disconnect(){this.nodes.clear();}};
 const root=document.createElement('div');document.body.append(root);
 const requests:any[]=[];let checks=0,opened=0;
 const panel=createBrowserPanel(root,'janitor',{queue:o=>requests.push(o),info:async()=>{opened++;},inspect:async()=>{},busy:()=>false,fail:()=>{},checkJanitorMedia:async()=>{checks++;return CardMedia.Chat;}});
 try{
  panel.load();panel.show({...requests[0],hasMore:false,cards:[{id,name:'Fixture',avatar:'https://example.test/portrait.png',tags:[],nsfw:false}]});
  const tile=root.querySelector('.catalog-card')!;
  expect(checks).toBe(0);
  // Only notify the badge observer; the portrait remains unloaded/offscreen.
  observers[0].callback([{target:tile,isIntersecting:true}]);await new Promise(r=>setTimeout(r,90));
  expect(checks).toBe(1);expect(opened).toBe(0);
  const badge=tile.querySelector<HTMLButtonElement>('.media-badge')!;
  expect(badge.getAttribute('aria-label')).toBe('Chat images');expect(badge.querySelector('[data-media-icon="chat"]')).not.toBeNull();
  badge.click();expect(badge.getAttribute('aria-expanded')).toBe('true');expect(opened).toBe(0);
  panel.noteMedia(id,CardMedia.Gallery);expect(badge.getAttribute('aria-label')).toBe('Gallery and chat images');expect(badge.querySelectorAll('svg')).toHaveLength(1);
 }finally{panel.dispose();globalThis.document=old;await w.happyDOM.close();}
});
