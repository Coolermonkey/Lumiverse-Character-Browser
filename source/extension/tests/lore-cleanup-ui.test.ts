import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {createCardReview} from '../src/card-review';
import {applyCleanup,cleanupModel} from '../shared/lore-cleanup';
import {cleanupCapture} from './lore-cleanup.test';

async function fixture(run:(root:HTMLElement,view:ReturnType<typeof createCardReview>,w:Window)=>void,card:any=cleanupCapture){
 const w=new Window({url:'https://example.test'}),old=globalThis.document;(globalThis as any).document=w.document;
 const root=document.createElement('div');document.body.append(root);
 const view=createCardReview(root,card);
 try{run(root,view,w);}finally{view.dispose();(globalThis as any).document=old;await w.happyDOM.close();}
}
const click=(root:HTMLElement,label:string)=>{const target=[...root.querySelectorAll('button')].find(b=>b.textContent===label);if(!target)throw Error('Missing button '+label);target.click();};
const tab=(root:HTMLElement,label:string)=>{const target=[...root.querySelectorAll<HTMLButtonElement>('.cleanup-view button')].find(b=>b.textContent?.startsWith(label));if(!target)throw Error('Missing tab '+label);target.click();};
const unsorted=(root:HTMLElement)=>{tab(root,'Needs review');root.querySelector<HTMLButtonElement>('.cleanup-toggle')!.click();};

test('approving an entry moves it to organized without losing selection and can be undone',()=>fixture((root,view)=>{
 unsorted(root);
 const selection=[...view.selected].sort();
 click(root,'Mark reviewed');
 expect(root.querySelectorAll('.cleanup-book')).toHaveLength(3);
 expect(view.cleanupPlan()!.groups[2].reviewed).toBe(true);
 expect([...view.selected].sort()).toEqual(selection);
 expect(applyCleanup(cleanupCapture,view.cleanupPlan()).books[3].worldInfo.entries[0].disable).toBe(false);
 click(root,'Undo');
 expect(view.cleanupPlan()!.groups[2].reviewed).toBe(false);
 expect(root.querySelectorAll('.cleanup-book')).toHaveLength(1);
}));

test('cleanup review assigns a passage, renames, compares originals and undoes edits',()=>fixture((root,view)=>{
 expect(root.querySelectorAll('.cleanup-book')).toHaveLength(2);
 expect(view.selected.size).toBe(4);
 unsorted(root);
 const select=root.querySelector<HTMLSelectElement>('.cleanup-passage select')!;select.value='cleanup-0';
 click(root,'Apply changes');expect(root.querySelectorAll('.cleanup-book')).toHaveLength(1);expect(view.selected.size).toBe(3);
 const names=root.querySelectorAll<HTMLInputElement>('.cleanup-fields input');names[0].value='The Cartographer';names[1].value='Arden, Arden, Atlas keeper';
 // Save Card reads current edits even without clicking Apply first.
 const plan=view.cleanupPlan()!;expect(plan.groups[0].name).toBe('The Cartographer');expect(plan.groups[0].keys).toEqual(['Arden','Atlas keeper']);
 const result=applyCleanup(cleanupCapture,plan);expect(result.books[1].worldInfo.entries[0].content).toContain('ON THE ROAD');
 expect(root.querySelector('.cleanup-original')?.textContent).toContain('THE CARTOGRAPHER');
 click(root,'Undo');expect(view.cleanupPlan()!.groups[0].name).toBe('Arden Vale');
 click(root,'Undo');expect(view.cleanupPlan()!.groups).toHaveLength(3);expect(view.selected.size).toBe(4);
}));

test('cleanup controls lock during saving and can give an unsorted passage its own name',()=>fixture((root,view)=>{
 unsorted(root);
 const inputs=root.querySelectorAll<HTMLInputElement>('.cleanup-fields input');inputs[0].value='On The Road';inputs[1].value='road, lantern';
 view.lock(true);expect([...root.querySelectorAll<HTMLInputElement>('.review-cleanup input,.review-cleanup button,.review-cleanup select')].every(c=>c.disabled)).toBe(true);
 const plan=view.cleanupPlan()!;expect(plan.groups[2]).toMatchObject({name:'On The Road',keys:['road','lantern']});
 view.lock(false);expect(root.querySelector<HTMLInputElement>('.cleanup-fields input')?.disabled).toBe(false);
}));

test('new separate groups preserve every passage and expose the new save selection',()=>fixture((root,view)=>{
 unsorted(root);
 root.querySelector<HTMLSelectElement>('.cleanup-passage select')!.value='new';
 // The selected set must be read after committing the form, as the real save handler does.
 const plan=view.cleanupPlan()!,selected=[...view.selected];
 expect(plan.groups).toHaveLength(3);expect(plan.groups.some(g=>g.id.startsWith('cleanup-new-'))).toBe(true);
 for(const group of plan.groups)expect(selected).toContain(group.id);
 expect(selected).not.toContain('cleanup-2');expect(selected).toContain('public');
}));

test('legacy failed save retains the selected source books in suggested groups',()=>fixture((root,view)=>{
 expect([...view.selected].sort()).toEqual(['cleanup-0','cleanup-1','cleanup-2']);
 expect(root.querySelectorAll('.cleanup-book input:checked')).toHaveLength(2);
 tab(root,'Needs review');expect(root.querySelectorAll('.cleanup-book input:checked')).toHaveLength(1);
},{...cleanupCapture,receipt:{status:'failed',selectedBooks:['raw']}}));

test('invalid edits survive an unsuccessful save for correction',()=>fixture((root,view)=>{
 unsorted(root);
 const inputs=root.querySelectorAll<HTMLInputElement>('.cleanup-fields input');inputs[0].value='';inputs[1].value='lantern';
 view.lock(true);expect(()=>view.cleanupPlan()).toThrow('Give each cleanup entry');view.lock(false);
 expect(root.querySelectorAll<HTMLInputElement>('.cleanup-fields input')[1].value).toBe('lantern');
 inputs[0].value='Travel notes';expect(view.cleanupPlan()!.groups[2].keys).toEqual(['lantern']);
}));

test('failed version-one review uses its original passage references and manual edits',async()=>{
 const card=structuredClone(cleanupCapture),text='Iris Rowan (captain). 22, fourth-year. She trains.  Otto Gray (center). 20, second-year. He jumps.';
 card.books[1].worldInfo.entries[0].content=text;
 const {plan}=cleanupModel(card,1);plan.groups[0].name='My original grouping';
 await fixture((root,view)=>{
  tab(root,'Needs review');
  expect(root.querySelectorAll('.cleanup-book')).toHaveLength(1);
  expect(view.cleanupPlan()!.version).toBe(1);expect(view.cleanupPlan()!.groups[0].name).toBe('My original grouping');
  expect(applyCleanup(card,view.cleanupPlan()).books[1].worldInfo.entries[0].content).toBe(text);
 },{...card,receipt:{status:'failed',selectedBooks:['cleanup-0'],loreCleanup:plan}});
});
