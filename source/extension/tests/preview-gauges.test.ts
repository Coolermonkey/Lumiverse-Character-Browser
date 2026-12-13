import {expect,test} from 'bun:test';
import {Window} from 'happy-dom';
import {appendPageContent} from '../src/page-info';
import {presentationValue} from '../src/page-presentation';

test('numeric controls use the source values and keep their label associations local to each preview',()=>{
  const w=new Window(),old=globalThis.document;(globalThis as any).document=w.document;
  try{
    const show=(source:string)=>{
      const field=document.createElement('div');document.body.append(field);
      appendPageContent(field,'<label for="level">Wind speed</label><input id="level" type="range" min="-10" max="25" step=".5" value="4.5" name="wind" form="other" autofocus>' +
        '<meter min="0" max="12" low="3" high="9" optimum="6" value="8">Eight</meter><progress max="7" value="3"></progress><progress></progress>' +
        '<form><input type="range"></form><input type="text"><input type="range" disabled step="any"><button>Apply</button>',
        'https://example.test/card',source);
      return field;
    };
    const one=show('janitor'),two=show('chub');
    for(const field of [one,two]){
      const label=field.querySelector('label')!, slider=field.querySelector('input')!;
      expect(slider.id).not.toBe('level');expect(label.htmlFor).toBe(slider.id);expect(slider.id).toBeTruthy();
      expect([slider.min,slider.max,slider.step,slider.value]).toEqual(['-10','25','.5','4.5']);
      expect(field.querySelector('form,button,[name],[form],[autofocus],input[type=text]')).toBeNull();
      expect(field.querySelectorAll('input').length).toBe(2);expect(field.querySelector<HTMLInputElement>('input[disabled]')!.step).toBe('any');
      const meter=field.querySelector('meter')!;
      expect(['min','max','low','high','optimum','value'].map(k=>meter.getAttribute(k))).toEqual(['0','12','3','9','6','8']);
      expect(field.querySelector('progress')!.getAttribute('value')).toBe('3');
      expect(field.querySelectorAll('progress')[1].hasAttribute('value')).toBe(false);
    }
    expect(one.querySelector('label')!.htmlFor).not.toBe(two.querySelector('label')!.htmlFor);
  } finally{(globalThis as any).document=old;void w.happyDOM.close();}
});

test('preview supports mixed responsive grid tracks while retaining size and repetition limits',()=>{
  const columns=(v:string)=>presentationValue('grid-template-columns',v);
  expect(columns('1fr 44px auto')).toBe('minmax(0, 1fr) minmax(0, 44px) minmax(0, auto)');
  expect(columns('minmax(0, 2fr) 24% 3ch')).toBeTruthy();
  expect(columns('minmax(4em, .5fr) 2rem')).toBeTruthy();
  for(const value of ['repeat(65, 1fr)','2fr 99999px','1fr 101%','repeat(auto-fit, minmax(0, 1fr))','2fr bogus(5px)'])expect(columns(value)).toBeNull();
});

test('decorative track geometry stays inside its box and content keeps its natural height',()=>{
  const w=new Window(),old=globalThis.document;(globalThis as any).document=w.document;
  try{
    const field=document.createElement('div');
    appendPageContent(field,'<div style="height:8px"><span style="position:absolute;left:0;top:0;width:42%;height:100%"></span></div>'+
      '<div style="height:4px"><span>Readable caption</span><i style="position:absolute;top:0;height:100%"></i></div>'+
      '<div style="height:100%"></div>','https://example.test/card','datacat');
    const [track,prose,orphan]=Array.from(field.children) as HTMLElement[];
    expect(track.style.height).toBe('8px');expect(track.style.overflow).toBe('hidden');
    const fill=track.firstElementChild as HTMLElement;
    expect(fill.style.position).toBe('absolute');expect(fill.style.height).toBe('100%');expect(fill.style.width).toBe('42%');
    expect(prose.style.height).toBe('');expect((prose.lastElementChild as HTMLElement).style.position).toBe('');
    expect(orphan.style.height).toBe('');
  }finally{(globalThis as any).document=old;void w.happyDOM.close();}
});
