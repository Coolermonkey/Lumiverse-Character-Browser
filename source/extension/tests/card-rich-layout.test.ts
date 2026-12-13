import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {appendPageContent} from '../src/page-info';
import {gridPlacement,layoutValue} from '../src/card-layout';
import {pageInfoCss} from '../src/page-info-style';

test('grid artwork keeps numeric spans and coordinates beyond twelve columns',()=>{
  const w=new Window(),previous=globalThis.document;(globalThis as any).document=w.document;
  try{
    const root=document.createElement('div');
    appendPageContent(root,`<div style="display:grid;grid-template-columns:repeat(37,1fr)">
      <span style="grid-row-start:5;grid-column-start:27;grid-row-end:span 1;grid-column-end:span 7;justify-self:center">Pixel</span>
      <span style="grid-row-start:1;grid-column-start:1;grid-row-end:2;grid-column-end:3">Overlay</span>
      <span style="grid-column-start:2;grid-column-end:4">One axis</span>
      <span style="grid-row-start:1;grid-column-start:64;grid-row-end:span 1;grid-column-end:span 20">Outside budget</span>
    </div>`,'https://example.test','janitor');
    const grid=root.firstElementChild as HTMLElement,items=grid.querySelectorAll('span');
    expect(grid.style.gridTemplateColumns).toBe('repeat(37, minmax(0, 1fr))');
    expect(items[0].style.gridRow).toBe('5 / span 1');
    expect(items[0].style.gridColumn).toBe('27 / span 7');
    expect(items[0].style.justifySelf).toBe('center');
    expect(items[1].style.gridColumn).toBe('1 / 3');
    expect(items[2].style.gridColumn).toBe('2 / 4');
    expect(items[3].style.gridColumn).toBe('');
  }finally{globalThis.document=previous;void w.happyDOM.close();}
});

test('grid bounds reject excessive tracks, implicit spans and named host lines',()=>{
  for(const value of ['repeat(65,1fr)','repeat(9999,1fr)','repeat(33,1fr 1fr)'])expect(layoutValue('grid-template-columns',value)).toBeNull();
  for(const [start,end] of [['64','span 2'],['65','auto'],['66','auto'],['1','66'],['-1','auto'],['host','host-end'],['5','4']])expect(gridPlacement(start,end)).toBeNull();
  expect(gridPlacement('64','65')).toBe('64 / 65');
  expect(gridPlacement('2','auto')).toBe('2');
});

test('container-relative typography and geometry keep pixel caps and readable text',()=>{
  expect(layoutValue('font-size','3.252cqw')).toBe('clamp(9px, 3.252cqw, 64px)');
  expect(layoutValue('width','10.912cqw')).toBe('min(1200px, 10.912cqw)');
  expect(layoutValue('height','1.073cqw')).toBe('min(96px, 1.073cqw)');
  expect(layoutValue('padding','1cqw 4px')).toBe('min(64px, 1cqw) 4px');
  for(const [p,v] of [['width','101cqw'],['height','100cqw'],['font-size','17cqw'],['margin','-2cqw'],['padding','var(--host)cqw'],['padding','1cqw 1cqw 1cqw 1cqw 1cqw']])expect(layoutValue(p,v)).toBeNull();
  expect(layoutValue('font-size','clamp(9px,3cqw,20px)')).toBe('clamp(9px, 3cqw, 20px)');
  // The reading surface supplies a local container even without an authored one.
  expect(pageInfoCss).toMatch(/\.page-content\{[^}]*container-type:inline-size/);
});
