import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {createChubWarning} from '../src/chub-warning';
import {fixtureModal} from './modal-fixture';
test('Chub requires Proceed, dismissal is not acceptance, and acceptance survives new instances',async()=>{
 const w=new Window(),previous=globalThis.document;(globalThis as any).document=w.document;
 let proceeds=0;const ctx:any={ui:{showModal:fixtureModal}},gate=createChubWarning(ctx,()=>proceeds++);
 try{
  expect(gate.request()).toBe(false);expect(gate.request()).toBe(false);expect(document.querySelectorAll('.chub-content-warning')).toHaveLength(1);expect(proceeds).toBe(0);
  expect(document.querySelector('.chub-content-warning')!.textContent).toContain('even when Show NSFW cards is off');
  document.querySelector<HTMLButtonElement>('.chub-content-warning button')!.click();expect(gate.accepted()).toBe(false);expect(gate.request()).toBe(false);
  document.querySelector<HTMLButtonElement>('.chub-warning-proceed')!.click();expect(proceeds).toBe(1);expect(gate.request()).toBe(true);expect(document.querySelector('.chub-content-warning')).toBeNull();
  const fresh=createChubWarning(ctx,()=>proceeds++);expect(fresh.accepted()).toBe(true);expect(fresh.request()).toBe(true);fresh.dispose();expect(document.querySelector('.chub-content-warning')).toBeNull();expect(proceeds).toBe(1);
  w.localStorage.clear();const unaccepted=createChubWarning(ctx,()=>proceeds++);expect(unaccepted.request()).toBe(false);unaccepted.dispose();expect(document.querySelector('.chub-content-warning')).toBeNull();expect(proceeds).toBe(1);
 }finally{gate.dispose();(globalThis as any).document=previous;await w.happyDOM.close();}
});
test('Chub keeps the warning open when acknowledgment cannot be saved',async()=>{
 const w=new Window(),previous=globalThis.document;(globalThis as any).document=w.document;
 let proceeds=0;const gate=createChubWarning({ui:{showModal:fixtureModal}} as any,()=>proceeds++);
 const storage=w.localStorage;Object.defineProperty(w,'localStorage',{configurable:true,get:()=>{throw Error('Storage blocked');}});
 try{
  expect(gate.request()).toBe(false);document.querySelector<HTMLButtonElement>('.chub-warning-proceed')!.click();
  expect(gate.accepted()).toBe(false);expect(proceeds).toBe(0);expect(document.querySelector('[role=alert]')!.textContent).toContain('Could not remember');
  Object.defineProperty(w,'localStorage',{configurable:true,value:storage});document.querySelector<HTMLButtonElement>('.chub-warning-proceed')!.click();expect(proceeds).toBe(1);expect(gate.accepted()).toBe(true);
 }finally{gate.dispose();(globalThis as any).document=previous;await w.happyDOM.close();}
});
