import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {previewArtwork} from '../src/preview-media';
import {previewLoading} from '../src/preview-loading';
import {createPreviewImageViewer} from '../src/preview-image-viewer';

function fixture(){
  const win=new Window({url:'http://localhost:7860'});
  const stage=win.document.createElement('div'),reader=win.document.createElement('div');stage.append(reader);win.document.body.append(stage);
  const host=win.document.createElement('div');host.className='cp-original-card';reader.append(host);
  const shadow=host.attachShadow({mode:'open'});
  return {win,stage,reader,shadow};
}

test('first-screen artwork decoding includes owned shadow images and leaves offscreen artwork lazy',async()=>{
  const {win,stage,reader,shadow}=fixture();
  const box={left:0,top:0,right:300,bottom:400,width:300,height:400};
  (reader as any).getBoundingClientRect=()=>box;
  const image=win.document.createElement('img'),below=win.document.createElement('img');image.src='/first';below.src='/below';image.loading=below.loading='lazy';shadow.append(image,below);
  (image as any).getClientRects=()=>[{...box,bottom:100}];(below as any).getClientRects=()=>[{...box,top:800,bottom:900}];
  let resolve!:()=>void,decoded=0;
  (image as any).decode=()=>{decoded++;return new Promise<void>(done=>{resolve=done;});};
  (below as any).decode=()=>{throw Error('Offscreen image decoded eagerly');};
  const popup=win.document.createElement('span'),hidden=win.document.createElement('img');
  popup.setAttribute('data-cp-popup-bound','');popup.setAttribute('inert','');popup.append(hidden);shadow.append(popup);
  hidden.src='/closed-popup';(hidden as any).getClientRects=()=>[box];
  (hidden as any).decode=()=>{throw Error('Closed popup image decoded eagerly');};
  const cover=win.document.createElement('img');
  const loading=previewLoading({} as any,stage as any,reader as any);
  try{
    const ready=loading.ready(cover as any);expect(decoded).toBe(1);expect(reader.inert).toBe(true);
    expect(reader.style.opacity).toBe('0');
    expect(image.loading).toBe('eager');expect(below.loading).toBe('lazy');
    resolve();await ready;expect(reader.inert).toBe(false);
    expect(reader.getAttribute('aria-busy')).toBe('false');
    expect(reader.style.opacity).toBe('');
  }finally{loading.finish();await win.happyDOM.close();}
});

test('stale shadow-image completion cannot reveal a replacement preview',async()=>{
  const {win,stage,reader,shadow}=fixture();
  const box={left:0,top:0,right:300,bottom:400,width:300,height:400};(reader as any).getBoundingClientRect=()=>box;
  const image=win.document.createElement('img');shadow.append(image);image.src='/first';(image as any).getClientRects=()=>[box];
  let resolve!:()=>void;(image as any).decode=()=>new Promise<void>(done=>{resolve=done;});
  const loading=previewLoading({} as any,stage as any,reader as any);
  try{
    const ready=loading.ready(win.document.createElement('img') as any);loading.begin();resolve();await ready;
    expect(reader.inert).toBe(true);expect(reader.style.visibility).toBe('hidden');
  }finally{loading.finish();await win.happyDOM.close();}
});

test('media traversal excludes unrelated shadow roots',async()=>{
  const {win,reader,shadow}=fixture();shadow.innerHTML='<img src="/owned">';
  const foreign=win.document.createElement('div');reader.append(foreign);foreign.attachShadow({mode:'open'}).innerHTML='<img src="/foreign">';
  expect(previewArtwork(reader as any).length).toBe(1);await win.happyDOM.close();
});

test('image zoom supports shadow keyboard activation, errors, retry, focus and local control preservation',async()=>{
  const {win,stage,reader,shadow}=fixture();
  shadow.innerHTML='<details open><summary>Details</summary><img src="/api/v1/images/remote?url=x" alt="Map"></details><a href="https://example.test"><img src="/linked"></a>';
  const image=shadow.querySelector('img')!,linked=shadow.querySelector('a img')!;
  const viewer=createPreviewImageViewer(stage as any,reader as any);viewer.bind(reader as any);
  const panel=stage.querySelector<HTMLDialogElement>('.cp-photo-gallery')!,large=panel.querySelector('img')!;
  try{
    expect(image.getAttribute('role')).toBe('button');expect(linked.getAttribute('role')).toBe('button');
    image.dispatchEvent(new win.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
    expect(panel.open).toBe(true);expect(reader.inert).toBe(false);
    large.dispatchEvent(new win.Event('error'));expect(panel.textContent).toContain('Couldn’t load');
    const retry=Array.from(panel.querySelectorAll('button')).find(b=>b.textContent==='Retry photo')!;expect(retry.hidden).toBe(false);retry.click();
    expect(retry.hidden).toBe(true);
    const stale=large.onload;
    panel.dispatchEvent(new win.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
    expect(panel.open).toBe(false);expect(reader.inert).toBe(false);expect(shadow.querySelector('details')!.open).toBe(true);
    expect(shadow.activeElement===image).toBe(true);
    stale?.call(large,new win.Event('load') as any);await Promise.resolve();expect(panel.open).toBe(false);
  }finally{viewer.dispose();await win.happyDOM.close();}
});
