import {expect,test} from 'bun:test';
import {Window} from 'happy-dom';
import {appendPageContent,createPageInfo} from '../src/page-info';
import {layoutValue,cardPolygon} from '../src/card-layout';
import {staticSvgTile} from '../src/card-ornament';
import {pixelShadowCount} from '../src/pixel-shadows';

test('ordinary named accordions stay native and each rendering has an independent group',()=>{
  const w=new Window(),previous=globalThis.document;(globalThis as any).document=w.document;
  try{
    const field=document.createElement('div');
    const disclosures='<details name="choices"><summary>Forest</summary>A</details><details name="choices" open><summary>Coast</summary>B</details>';
    for(const style of ['display:block','display:grid']){
      appendPageContent(field,'<section style="'+style+'">'+disclosures+'</section>','https://example.test/card','chub');
    }
    const items=Array.from(field.querySelectorAll('details'));
    expect(items).toHaveLength(4);expect(field.querySelector('[role=tablist]')).toBeNull();
    const groups=items.map(el=>el.getAttribute('name'));
    expect(groups[0]).toBe(groups[1]);expect(groups[2]).toBe(groups[3]);
    expect(groups[0]).not.toBe('choices');expect(groups[0]).not.toBe(groups[2]);
  }finally{(globalThis as any).document=previous;void w.happyDOM.close();}
});

test('creator grids support seven tabs and bound total repeated tracks',()=>{
  expect(layoutValue('grid-template-columns','repeat(7, 1fr)')).toBeTruthy();
  expect(layoutValue('grid-template-columns','repeat(12, 1fr)')).toBeTruthy();
  expect(layoutValue('grid-template-columns','repeat(33, 1fr 1fr)')).toBeNull();
});

test('responsive artwork accepts bounded title and grid sizes and local polygon points',()=>{
  const columns='repeat(auto-fill, minmax(min(100%, 12rem), 2fr))';
  expect(layoutValue('grid-template-columns',columns)).toBe(columns);
  expect(layoutValue('grid-template-columns',columns.replace('12rem','0.1rem'))).toBeNull();
  expect(layoutValue('font-size','clamp(1.25rem, 5vw, 2.5rem)')).toBe('clamp(1.25rem, 5vw, 2.5rem)');
  expect(layoutValue('height','clamp(20px, 9vw, 700px)')).toBeNull();
  const outline='polygon(0 0, 100% 0, 100% calc(100% - 8px), 50% 100%)';
  expect(cardPolygon(outline)).toBe(outline);
  for(const bad of [outline.replace('8px','800px'),outline.replace('50%','125%'),'polygon(0 0,0 1px)','polygon(0 0,1px 1px 1px,0 4px)'])
    expect(cardPolygon(bad)).toBeNull();
});

test('CSS tiles are rebuilt from static geometry and retain their natural repeat size',()=>{
  const w=new Window();
  try{
    const tile=(body:string)=>'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="16">'+body+'</svg>');
    const cleaned=decodeURIComponent(staticSvgTile(tile('<rect width="8" height="7" fill="#abc"/>'),w.document as unknown as Document)!);
    expect(cleaned).toContain('viewBox="0 0 24 16"');expect(cleaned).toContain('fill="#abc"');
    expect(staticSvgTile(tile('<metadata>notes</metadata>'),w.document as unknown as Document)).toBeNull();
  }finally{void w.happyDOM.close();}
});

test('preview footer exposes the source link directly without layout debug actions',async()=>{
  const w=new Window(),previous=globalThis.document;(globalThis as any).document=w.document;
  try{
    const root=document.createElement('div');
    const url='https://janitorai.com/characters/11111111-1111-1111-1111-111111111111';
    const view=createPageInfo({ui:{showModal:()=>({root,onDismiss(){}})}} as any,{name:'Sample',url},'janitor',{
      closed(){},async retry(){},async extract(){}
    });
    view.show({descriptionHtml:'<p>Author layout</p>'});
    const footer=root.querySelector('.info-footer')!;
    expect(footer.firstElementChild?.textContent).toBe('Open on JanitorAI ↗');
    expect(footer.querySelector('a')?.getAttribute('href')).toBe(url);
    expect(footer.querySelector('details')).toBeNull();
    expect(Array.from(footer.querySelectorAll('button')).filter(b=>!b.hidden).map(b=>b.textContent)).toEqual(['Close','Extract']);
    expect(root.textContent).not.toContain('Save layout sample');
    expect(root.textContent).not.toContain('Use readable layout');
  }finally{(globalThis as any).document=previous;void w.happyDOM.close();}
});

test('large pixel sprites accept only small offsets and sharp local pixels',()=>{
  expect(pixelShadowCount('-2px 3px #321, rgb(1, 2, 3) 10px 4px 0 0')).toBe(2);
  for(const value of ['999px 1px red','1px 3px 9px blue','1px 2px 0 2px red','inset 1px 2px',
    '0 3px url(https://example.test/art)','1vw 0 red',Array(257).fill('1px 2px red').join(',')]){
    expect(pixelShadowCount(value)).toBe(0);
  }
});

test('checklists keep author defaults and label associations within the card',()=>{
  const w=new Window(),previous=globalThis.document;(globalThis as any).document=w.document;
  try{
    const field=document.createElement('div');
    appendPageContent(field,'<label for="item">Packed</label><input id="item" type="checkbox" checked name="shared" value="custom" form="other" onchange="handler()"><label><input type="checkbox" disabled>Waiting</label><form><input type="checkbox"></form><input type="password">',
      'https://example.test/catalog','janitor');
    const boxes=Array.from(field.querySelectorAll('input'));
    expect(boxes.map(box=>[box.type,box.defaultChecked,box.disabled])).toEqual([['checkbox',true,false],['checkbox',false,true]]);
    expect(field.querySelector('label')!.htmlFor).toBe(boxes[0].id);expect(boxes[0].id).not.toBe('item');
    expect(field.querySelector('[value],[name],[form],[onchange],form')).toBeNull();
  }finally{(globalThis as any).document=previous;void w.happyDOM.close();}
});
