import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {originalSvgImage} from '../src/original-svg';
import {mountOriginalCard} from '../src/original-card';
const svg=(body:string)=>'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 180" preserveAspectRatio="xMidYMid slice">'+body+'</svg>');
const art='<defs><radialGradient id="glow" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#a77bff" stop-opacity=".8"/><stop offset="100%" stop-color="#a77bff" stop-opacity="0"/></radialGradient></defs><ellipse cx="200" cy="90" rx="80" ry="35" fill="url(#glow)"><animate attributeName="opacity" values=".2;.9;.2" dur="3s" repeatCount="indefinite"/><animateTransform attributeName="transform" type="translate" from="0 18" to="16 -82" dur="4s" repeatCount="indefinite"/></ellipse><rect x="2" y="2" width="396" height="176" fill="none" stroke="#fff" stroke-dasharray="150 950" stroke-dashoffset="0" vector-effect="non-scaling-stroke"><animate attributeName="stroke-dashoffset" from="0" to="-1100" dur="4s" repeatCount="indefinite"/></rect>';
test('original SVG images preserve local gradients, proportions and numeric animation',()=>{
 const w=new Window();try{
   const result=decodeURIComponent(originalSvgImage(svg(art),w.document as any)!);
   for(const part of ['viewBox="0 0 400 180"','preserveAspectRatio="xMidYMid slice"','radialGradient','url(#paint-0)','stroke-dasharray="150 950"','animateTransform','attributeName="opacity"','attributeName="stroke-dashoffset"'])expect(result).toContain(part);
   const still=decodeURIComponent(originalSvgImage(svg(art),w.document as any,false)!);
   expect(still).not.toContain('<animate');expect(still).toContain('radialGradient');expect(still).toContain('ellipse');
 }finally{void w.happyDOM.close();}
});
test('SVG images rebuild geometry without executable content, remote resources or event-driven animation',()=>{
 const w=new Window();try{
   const input=svg('<script>alert(1)</script><foreignObject><img src="https://evil.test/x" onerror="alert(1)"></foreignObject><image href="https://evil.test/x"/><use href="https://evil.test/x#id"/><style>@import "https://evil.test/x";</style><rect width="100" height="100" onclick="alert(1)" style="fill:url(https://evil.test/x)" fill="url(https://evil.test/x)"><animate attributeName="href" values="javascript:alert(1)" dur="1s"/><animate attributeName="opacity" values="0;1" begin="click" dur="1s"/><set attributeName="onload" to="alert(1)"/></rect>');
   const result=decodeURIComponent(originalSvgImage(input,w.document as any)??'');
   for(const part of ['script','foreignObject','image','<use','<style','evil.test','onclick','href=','<animate','<set'])expect(result.replace('data:image/svg+xml,','')).not.toContain(part);
   const geometry=decodeURIComponent(originalSvgImage(svg('<rect width="100" height="100" onclick="alert(1)" fill="url(https://evil.test/x)"/>'),w.document as any)!);
   expect(geometry).toContain('<rect');expect(geometry).not.toContain('evil.test');expect(geometry).not.toContain('onclick');
   expect(originalSvgImage('data:image/svg+xml,'+encodeURIComponent('<!DOCTYPE svg>'+art),w.document as any)).toBeNull();
   expect(originalSvgImage(svg('<rect/>'.repeat(300)),w.document as any)).toBeNull();
 }finally{void w.happyDOM.close();}
});
test('SVG images reject nonnumeric motion and out-of-bounds timings and transforms',()=>{
 const w=new Window();try{
   for(const attrs of ['attributeName="opacity" values="0;2" dur="1s"','attributeName="opacity" values="0;1" dur="0.001s"','attributeName="opacity" values="0;1" dur="1s" begin="other.end"','attributeName="transform" type="scale" values="1;10000" dur="1s"']){
     const type=attrs.includes('transform')?'animateTransform':'animate';
     const result=decodeURIComponent(originalSvgImage(svg('<g><'+type+' '+attrs+'/><rect width="10" height="10"/></g>'),w.document as any)!);
     expect(result).not.toContain('<animate');
   }
 }finally{void w.happyDOM.close();}
});
test('original cards include Janitor motion definitions and update SVGs when reduced motion changes',()=>{
 const w=new Window();let reduced=false,listener:()=>void=()=>{},removed=false;
 (w as any).matchMedia=()=>({get matches(){return reduced;},addEventListener:(_name:string,fn:()=>void)=>{listener=fn;},removeEventListener:()=>{removed=true;}});
 const cleanups:Array<()=>void>=[];
 try{
   const root=w.document.createElement('div');
   const imageSvg=svg('<rect width="100" height="100"><animate attributeName="opacity" values=".2;.8;.2" dur="2s" repeatCount="indefinite"/></rect>');
   const html='<div style="padding:1px"><span style="animation:dot 2s infinite">Dot</span><div style="width:400px;height:180px;background-image:url(&quot;'+imageSvg+'&quot;)"></div></div>';
   expect(mountOriginalCard(root as any,html,'https://janitorai.com/characters/example','janitor',fn=>cleanups.push(fn))).toBe(true);
   const shadow=root.querySelector('.cp-original-card')!.shadowRoot!;
   expect(shadow.querySelector('style')!.textContent).toContain('@keyframes shine');
   const image=shadow.querySelector('[style*="background-image"]')!;
   expect(decodeURIComponent(image.getAttribute('style')!)).toContain('<animate');
   reduced=true;listener();expect(decodeURIComponent(image.getAttribute('style')!)).not.toContain('<animate');
   reduced=false;listener();expect(decodeURIComponent(image.getAttribute('style')!)).toContain('<animate');
   cleanups.forEach(fn=>fn());expect(removed).toBe(true);
 }finally{void w.happyDOM.close();}
});
