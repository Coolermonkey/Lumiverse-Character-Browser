import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {mountLorebookEntries} from '../src/lorebook-entries';

async function check(raw:string,fn:(p:HTMLElement)=>void){
 const w=new Window();
 try{const panel=w.document.createElement('section') as unknown as HTMLElement;mountLorebookEntries(panel,raw);fn(panel);}
 finally{await w.happyDOM.close();}
}
test('formatted entries preserve literal content, keys, flags, original JSON and open rows',async()=>{
 const raw=JSON.stringify([{comment:'Port',keysRaw:'quay, river',keysecondary:['dusk'],content:'  <img src=x>\n{{user}}',probability:0,useProbability:true,group:'Places'},{name:'Empty watch',enabled:false,text:'Closed'}],null,3);
 await check(raw,p=>{
  const rows=p.querySelectorAll('details');expect(rows.length).toBe(2);expect(rows[0].open).toBe(true);
  expect(p.querySelector('.lb-entry-prose')!.textContent).toBe('  <img src=x>\n{{user}}');expect(p.querySelector('img')).toBeNull();
  expect([...p.querySelectorAll('.lb-entry-key')].map(n=>n.textContent)).toEqual(['quay','river','dusk']);expect(p.textContent).toContain('Chance 0%');expect(rows[1].textContent).toContain('Disabled');
  rows[1].open=true;const [entries,json]=p.querySelectorAll('button');json.click();expect(p.querySelector('pre')!.textContent).toBe(raw);expect(p.querySelector<HTMLElement>('.lb-entry-list')!.hidden).toBe(true);entries.click();expect(rows[1].open).toBe(true);
 });
});
test('large books initially mount a batch and render more on demand',async()=>{
 await check(JSON.stringify(Array.from({length:95},(_,i)=>({content:'Body '+i}))),p=>{
  expect(p.querySelectorAll('details')).toHaveLength(40);expect(p.querySelectorAll('.lb-entry-prose')).toHaveLength(1);
  p.querySelector<HTMLButtonElement>('.lb-entry-list button')!.click();expect(p.querySelectorAll('details')).toHaveLength(80);
  p.querySelector<HTMLButtonElement>('.lb-entry-list button')!.click();expect(p.querySelectorAll('details')).toHaveLength(95);expect(p.querySelector('.lb-entry-list button')).toBeNull();
 });
});
test('empty, keyed, unrecognized and malformed exports remain inspectable',async()=>{
 await check('[]',p=>expect(p.textContent).toContain('This lorebook has no entries.'));
 await check('{"entries":{"some-id":{"text":"River","key":["Some key"]}}}',p=>expect(p.querySelector('summary')?.textContent).toContain('Some key'));
 for(const raw of ['not JSON <script>','[{"content":"one"},{"x":2}]'])await check(raw,p=>{expect(p.querySelector('pre')!.textContent).toBe(raw);expect(p.querySelector('details,script')).toBeNull();});
});
