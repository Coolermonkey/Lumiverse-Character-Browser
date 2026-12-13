import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {createTagPicker,rankTagOptions} from '../src/tag-picker';
const tag=(label:string)=>({value:label,label});
const wait=()=>new Promise(r=>setTimeout(r,330));

test('search ranks exact, prefix, word-prefix and substring matches before alphabetical or selected status',()=>{
  const rows=['Female','Alpha male','Male POV','Male','Malevolent'].map(tag);
  expect(rankTagOptions(rows,'male',new Set(['Female'])).map(t=>t.label)).toEqual(['Male','Male POV','Malevolent','Alpha male','Female']);
  expect(rankTagOptions(['slow-burn','Slow Burn Romance','A slow burn'].map(tag),'slow burn').map(t=>t.label)).toEqual(['slow-burn','Slow Burn Romance','A slow burn']);
  expect(rankTagOptions(rows,'unmatched')).toEqual([]);
});

async function fixture(run:(f:any)=>Promise<void>,fetch?:any,shadow=false){
  const w=new Window(),host=w.document.createElement('div');w.document.body.append(host);
  const scope=shadow?host.attachShadow({mode:'open'}):host,root=w.document.createElement('div');scope.append(root);
  const chips=w.document.createElement('div'),changes:any[]=[],picker=createTagPicker(root as any,chips as any,'chub',{changed:tags=>changes.push(tags),fetch});
  const input=root.querySelector<HTMLInputElement>('input[type=search]')!,list=root.querySelector<HTMLElement>('.include-tag-options')!;
  const search=(q:string)=>{input.value=q;input.dispatchEvent(new w.Event('input'));};
  try{picker.activate();await run({w,root,scope,chips,changes,picker,input,list,search});}finally{picker.dispose();await w.happyDOM.close();}
}

for(const shadow of [false,true])test(`tag selection clears suggestions without focusing the text box (${shadow?'shadow':'ordinary'} DOM)`,()=>fixture(async({w,root,scope,chips,changes,picker,input,list,search})=>{
  expect(list.hidden).toBe(true);expect(list.children).toHaveLength(0);
  input.focus();search('Female');root.querySelector('input[data-value="Female"]').click();
  expect(changes).toEqual([[tag('Female')]]);expect(input.value).toBe('');expect(list.hidden).toBe(true);
  const focused=shadow?scope.activeElement:w.document.activeElement;
  expect(focused).toBe(chips.querySelector('button'));expect(focused).not.toBe(input);
  search('Female');expect(list.children).toHaveLength(0);search('Fantasy');expect(list.hidden).toBe(false);
  search('');expect(list.hidden).toBe(true);expect(chips.children).toHaveLength(1);
  picker.deactivate();picker.activate();expect(chips.children).toHaveLength(1);expect(list.hidden).toBe(true);
},undefined,shadow));

test('remote tags are queried only while typing and stale replies cannot reopen a cleared picker',()=>{
  const requests:string[]=[],replies:((v:any)=>void)[]=[];
  return fixture(async({root,picker,input,list,search})=>{
    await wait();expect(requests).toEqual([]);
    input.focus();search('Remote');await wait();expect(requests).toEqual(['Remote']);
    root.querySelector('.add-custom-tag').click();expect(input.value).toBe('');
    replies.shift()!({tags:[tag('Remote one')]});await Promise.resolve();await Promise.resolve();
    expect(list.hidden).toBe(true);expect(list.children).toHaveLength(0);expect(input.ownerDocument.activeElement).not.toBe(input);
    search('Later');await wait();picker.deactivate();replies.shift()!({tags:[tag('Later one')]});await Promise.resolve();await Promise.resolve();
    picker.activate();expect(list.hidden).toBe(true);expect(root.textContent).not.toContain('Later one');
  },(q:string)=>{requests.push(q);return new Promise(resolve=>replies.push(resolve));});
});

test('custom tags enforce the limit and keep the failed selection editable',()=>fixture(async({root,chips,changes,picker,input,search})=>{
  picker.restore(Array.from({length:20},(_,i)=>tag('Chosen '+i)));search('Unique campus');
  root.querySelector('.add-custom-tag').click();expect(changes).toHaveLength(0);expect(chips.children).toHaveLength(20);
  expect(root.textContent).toContain('Choose up to 20 tags');expect(input.value).toBe('Unique campus');
  chips.querySelector('button').click();root.querySelector('.add-custom-tag').click();
  expect(changes.at(-1)).toHaveLength(20);expect(changes.at(-1).at(-1)).toEqual(tag('Unique campus'));expect(input.value).toBe('');
}));

test('Escape clears tag text before closing the filter editor and Enter does not submit a search',()=>fixture(async({root,input,list,search})=>{
  let escaped=0,submitted=0;root.addEventListener('keydown',(e:any)=>{if(e.key==='Escape')escaped++;if(e.key==='Enter')submitted++;});
  search('Fantasy');input.dispatchEvent(new input.ownerDocument.defaultView.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));expect(submitted).toBe(0);
  input.dispatchEvent(new input.ownerDocument.defaultView.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
  expect(escaped).toBe(0);expect(input.value).toBe('');expect(list.hidden).toBe(true);
  input.dispatchEvent(new input.ownerDocument.defaultView.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));expect(escaped).toBe(1);
}));
