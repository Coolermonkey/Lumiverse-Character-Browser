import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {createLoreCleanup} from '../src/lore-cleanup';
import {cleanupModel,type CleanupPlan} from '../shared/lore-cleanup';

type Row={name:string;content:string;keys?:string[];reviewed?:boolean};
const person:Row={name:'Mira Vale',content:'## Mira Vale\nMira Vale is a healer.\nMira Vale is also known as Ash.'};
const uncertain:Row={name:'Sealed Archive',content:'## Sealed Archive\nThe old record bears a faded seal.'};

async function fixture(rows:Row[],run:(root:HTMLElement,view:ReturnType<typeof createLoreCleanup>)=>void,version:CleanupPlan['version']=9,draft=true){
  const card:any={id:'annotation-fixture',books:[{id:'raw',name:'Recovered',kind:'raw',worldInfo:{entries:Object.fromEntries(rows.map((row,index)=>[index,{content:row.content}]))}}]};
  const model=cleanupModel(card,version);
  expect(model.plan.groups).toHaveLength(rows.length);
  for(const [index,group]of model.plan.groups.entries())Object.assign(group,{name:rows[index].name,keys:rows[index].keys||[rows[index].name],reviewed:rows[index].reviewed||false});
  if(draft)card.reviewDraft={plan:model.plan,selected:model.plan.groups.map(group=>group.id)};
  const window=new Window({url:'https://example.test'}),previous=globalThis.document;
  (globalThis as any).document=window.document;
  const root=document.createElement('div');document.body.append(root);
  const view=createLoreCleanup(root,card,new Set(),()=>{});
  try{run(root,view);}finally{view.dispose();(globalThis as any).document=previous;await window.happyDOM.close();}
}
function click(root:HTMLElement,label:string){
  const button=[...root.querySelectorAll<HTMLButtonElement>('button')].find(button=>button.textContent===label);
  if(!button)throw Error('Missing button '+label);
  button.click();
}
function open(root:HTMLElement,name:string){
  const button=[...root.querySelectorAll<HTMLButtonElement>('.cleanup-toggle')].find(button=>button.querySelector('strong')?.textContent===name);
  if(!button)throw Error('Missing entry '+name);
  button.click();
}
function inputs(root:HTMLElement){return [...root.querySelectorAll<HTMLInputElement>('.cleanup-fields input')];}

test('accepted and uncertain types are advisory and do not move usable entries to Needs review',()=>fixture([person,uncertain],(root,view)=>{
  expect([...root.querySelectorAll('.cleanup-annotation-type')].map(node=>node.textContent)).toEqual(['Character','Type uncertain']);
  expect(root.querySelector('.cleanup-view')?.textContent).toContain('Organized entries (2)');
  expect(root.querySelector('.cleanup-view')?.textContent).toContain('Needs review (0)');
  expect(view.plan().groups.map(group=>group.activation)).toEqual(['auto','auto']);
}));

test('adding an explicit alias preserves existing keys and uncommitted edits',()=>fixture([person],(root,view)=>{
  open(root,'Mira Vale');
  const [name,keys]=inputs(root);name.value='My chosen display name';keys.value='Mira Vale, Custom key';
  click(root,'Add key: Ash');click(root,'Add key: Ash');
  expect(name.value).toBe('My chosen display name');
  expect(keys.value).toBe('Mira Vale, Custom key, Ash');
  const plan=view.plan();
  expect(plan.groups[0].name).toBe('My chosen display name');
  expect(plan.groups[0].keys).toEqual(['Mira Vale','Custom key','Ash']);
  expect(root.querySelector('.cleanup-original')?.textContent).toBe(person.content);
}));

test('legacy reviews retain their version and show no tagger annotations',()=>fixture([person],(root,view)=>{
  expect(root.querySelector('.cleanup-annotation-type')).toBeNull();
  open(root,'Mira Vale');
  expect(root.querySelector('.cleanup-annotations')).toBeNull();
  expect(view.plan().version).toBe(7);
},7));

test('alias actions respect the save lock',()=>fixture([person],(root,view)=>{
  open(root,'Mira Vale');
  const keys=inputs(root)[1];keys.value='Mira Vale, My edit';
  const add=[...root.querySelectorAll<HTMLButtonElement>('button')].find(button=>button.textContent==='Add key: Ash')!;
  view.lock(true);expect(add.disabled).toBe(true);add.click();
  expect(keys.value).toBe('Mira Vale, My edit');
  view.lock(false);expect(add.disabled).toBe(false);add.click();
  expect(keys.value).toBe('Mira Vale, My edit, Ash');
}));

test('new reviews use version nine without changing the suggested name automatically',()=>fixture([person],(root,view)=>{
  expect(view.plan().version).toBe(9);
  expect(root.querySelector('.cleanup-annotation-type')?.textContent).toBe('Character');
},9,false));

test('a generic entry name changes only when the suggested-name action is chosen',()=>fixture([
  {name:'Unsorted lore',keys:['Northreach'],reviewed:true,content:'Northreach is a city on the coast.'},
],(root,view)=>{
  open(root,'Unsorted lore');
  expect(inputs(root)[0].value).toBe('Unsorted lore');
  expect(root.querySelector('.cleanup-annotations')?.textContent).toContain('Inferred subject: Northreach');
  const keys=inputs(root)[1];keys.value='Northreach, Custom key';
  click(root,'Use suggested name');
  expect(inputs(root)[0].value).toBe('Northreach');
  expect(keys.value).toBe('Northreach, Custom key');
  expect(view.plan().groups[0].name).toBe('Northreach');
}));

test('references show entry names and ambiguity is identified as reference uncertainty',()=>fixture([
  person,
  {name:'Neris Alder',content:'## Neris Alder\nNeris Alder is a knight.\nNeris Alder is also known as Ash.'},
  {name:'Road Report',content:'## Road Report\nMira Vale practices magic.\nAsh uses magical charms.'},
],(root)=>{
  open(root,'Road Report');
  const details=root.querySelector('.cleanup-annotations')!.textContent!;
  expect(details).toContain('References: Mira Vale (mentioned)');
  expect(details).toContain('Reference uncertainty: ash matches more than one entry.');
  expect(details).toContain('Topics: magic');
  expect(details).not.toContain('cleanup-0');
  expect(root.querySelector('.cleanup-review-reason')).toBeNull();
}));

test('annotation text is rendered as text rather than interpreted markup',()=>fixture([
  {...person,name:'Mira <img src=x onerror=alert(1)> Vale',reviewed:true},
  {name:'Road Report',content:'## Road Report\nMira Vale arrived.'},
],root=>{
  open(root,'Road Report');
  expect(root.querySelector('img')).toBeNull();
  expect(root.querySelector('.cleanup-annotations')?.textContent).toContain('References: Mira <img src=x onerror=alert(1)> Vale (mentioned)');
}));
