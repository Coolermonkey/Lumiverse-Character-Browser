import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {createRecoveryAssistPanel} from '../src/recovery-assist-panel';
test('assistance settings keep first-two-pass modes and explain the optional algorithm-only third pass',async()=>{
 const w=new Window(),old=globalThis.document;(globalThis as any).document=w.document;
 try{const root=document.createElement('div'),calls:any[]=[];let state:any={mode:'off',connectionId:'',available:true,connections:[{id:'fast',name:'Fast model',model:'fixture'}]};
  createRecoveryAssistPanel(root,async(command,args)=>{calls.push({command,args});if(command==='assist-save')state={...state,...args};return state;});
  await new Promise(r=>setTimeout(r,5));const [mode,connection]=Array.from(root.querySelectorAll('select'));
  expect(Array.from(mode.options).map(o=>o.value)).toEqual(['off','initial','both']);expect(connection.disabled).toBe(true);
  expect(mode.options[2].textContent).toBe('First two passes');expect(root.textContent).toContain('optional third pass');expect(root.textContent).toContain('no additional model call');expect(root.textContent).not.toContain('stays at two passes');
  mode.value='both';mode.dispatchEvent(new w.Event('change'));connection.value='fast';connection.dispatchEvent(new w.Event('change'));
  root.querySelector('button')!.click();await new Promise(r=>setTimeout(r,5));
  expect(calls.at(-1)).toEqual({command:'assist-save',args:{mode:'both',connectionId:'fast'}});expect(root.textContent).toContain('settings saved');
 }finally{(globalThis as any).document=old;await w.happyDOM.close();}
});
