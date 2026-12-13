import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {createBrowserOnboarding} from '../src/browser-onboarding';
const idle={connected:true,browserReady:false,browserSetup:{status:'idle'}};
function fixture(answer?:(command:string)=>Promise<any>|any){
 const w=new Window(),parent=w.document.body,drawer=w.document.createElement('main'),workspace=w.document.createElement('div'),settings=w.document.createElement('section');
 parent.append(drawer);drawer.append(workspace);workspace.append(settings);
 const calls:string[]=[];
 const view=createBrowserOnboarding(workspace as any,settings as any,async c=>{calls.push(c);return await answer?.(c)??(c==='helper-status'?idle:{});},()=>{});
 const click=async(text:string)=>{const b=[...parent.querySelectorAll('button')].find(b=>b.textContent===text)!;expect(b).toBeDefined();await b.onclick!({} as any);};
 return {w,parent,workspace,settings,calls,view,click,close:async()=>{view.dispose();await w.happyDOM.close();}};
}
test('first open never downloads; skipping persists and Settings reopens welcome without installing',async()=>{
 let dismissed=false;
 const f=fixture(c=>c==='browser-welcome'?{dismissed}:c==='browser-welcome-dismiss'?(dismissed=true,{}):undefined);
 try{
  await f.view.activate();await f.view.activate();expect(f.calls).not.toContain('helper-setup-browser');expect(f.workspace.inert).toBe(true);
  expect(f.parent.querySelector('.browser-onboarding')!.parentElement).toBe(f.w.document.body);
  await f.click('Maybe later');expect(dismissed).toBe(true);expect(f.workspace.inert).toBe(false);
  await f.view.activate();expect(f.parent.querySelector('.browser-onboarding')!.hidden).toBe(true);
  await f.click('Set up browser');expect(f.workspace.inert).toBe(true);expect(f.calls).not.toContain('helper-setup-browser');
 }finally{await f.close();}
});
test('real progress, cancel cleanup, retry, and completed Settings status',async()=>{
 let health:any=idle,finish!:(value:any)=>void;
 const f=fixture(c=>{
  if(c==='helper-status')return health;
  if(c==='helper-setup-browser')return health={...idle,browserSetup:{status:'installing',phase:'downloading',downloaded:25,total:100}};
  if(c==='helper-cancel-browser')return new Promise(resolve=>{finish=resolve;});
 });
 try{
  await f.view.activate();await f.click('Install browser');expect(f.workspace.inert).toBe(true);expect(f.parent.querySelector('progress')!.value).toBe(25);
  const pending=f.click('Cancel download');expect(f.workspace.inert).toBe(true);expect(f.parent.textContent).toContain('Canceling installation');
  finish(health=idle);await pending;expect(f.parent.querySelector('.browser-setup-dialog h2')!.textContent).toBe('Welcome to Character Browser');expect(f.workspace.inert).toBe(true);
  await f.click('Install browser');expect(f.calls.filter(c=>c==='helper-setup-browser')).toHaveLength(2);
  f.view.update(health={...idle,browserReady:true});expect(f.parent.querySelector('progress')!.value).toBe(100);
  await f.click('Continue to Character Browser');expect(f.workspace.inert).toBe(false);
  const s=f.settings.querySelector('.browser-integration')!;expect(s.querySelector('.browser-installed')!.textContent).toBe('Installed');
  expect(s.querySelector('button')!.hidden).toBe(true);expect(s.querySelector('small')!.hidden).toBe(true);
 }finally{await f.close();}
});
test('failed download is retryable and disconnect cannot unlock a running installer',async()=>{
 let health:any=idle,fail=true;
 const f=fixture(c=>{if(c==='helper-status')return health;if(c==='helper-setup-browser'){if(fail)throw Error('Network unavailable');return health={...idle,browserSetup:{status:'installing',phase:'installing'}};}});
 try{
  await f.view.activate();await f.click('Install browser');expect(f.parent.querySelector('[role=alert]')!.textContent).toBe('Network unavailable');
  expect(f.workspace.inert).toBe(true);fail=false;await f.click('Install browser');
  f.view.update({connected:false,error:'Disconnected'});expect(f.workspace.inert).toBe(true);expect(f.parent.querySelector('progress')!.hasAttribute('value')).toBe(false);
  expect(f.parent.querySelector('[role=alert]')!.textContent).toBe('Disconnected');
 }finally{await f.close();}
});
test('a remembered skip and an existing browser both bypass the welcome; ongoing installs resume',async()=>{
 for(const [dismissed,health,visible] of [[true,idle,false],[false,{...idle,browserReady:true},false],[true,{...idle,browserSetup:{status:'installing',phase:'downloading'}},true]] as const){
  const f=fixture(c=>c==='browser-welcome'?{dismissed}:c==='helper-status'?health:{});
  try{await f.view.activate();expect(f.workspace.inert).toBe(visible);expect(f.calls).not.toContain('helper-setup-browser');}finally{await f.close();}
 }
});
test('dismissal failure stays visible and unmount releases the workspace',async()=>{
 const f=fixture(c=>{if(c==='browser-welcome-dismiss')throw Error('Save failed');});
 try{await f.view.activate();await f.click('Maybe later');expect(f.workspace.inert).toBe(true);expect(f.parent.textContent).toContain('Save failed');f.view.dispose();expect(f.workspace.inert).toBe(false);}finally{await f.close();}
});
