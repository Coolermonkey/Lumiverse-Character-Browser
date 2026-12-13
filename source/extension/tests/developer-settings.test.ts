import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {createDeveloperSettings} from '../src/developer-settings';
const tick=()=>new Promise(r=>setTimeout(r,10));
test('Developer benchmark never starts automatically and supports progress, cancellation and restoring results',async()=>{
 const w=new Window(),root=w.document.createElement('div');w.document.body.append(root);const calls:string[]=[];
 const view=createDeveloperSettings(root as any,async command=>{calls.push(command);return command.endsWith('start')?{status:'running',progress:12,phase:'Repeat loads'}:command.endsWith('cancel')?{status:'canceling',progress:12,phase:'Stopping the test browser…'}:{status:'idle',progress:0,phase:'Ready'};});
 try{
  await tick();expect(calls).toEqual(['browser-benchmark-status']);const start=[...root.querySelectorAll('button')].find(b=>b.textContent==='Run benchmark')!;start.click();start.click();await tick();expect(calls.filter(c=>c.endsWith('start')).length).toBe(1);expect(root.querySelector('progress')?.value).toBe(12);
  const cancel=[...root.querySelectorAll('button')].find(b=>b.textContent==='Cancel benchmark')!;cancel.click();await tick();expect(cancel.disabled).toBe(true);expect(root.textContent).toContain('Stopping the test browser');expect(calls).not.toContain('save-processing');
 }finally{view.dispose();await w.happyDOM.close();}
});
test('Cancel remains usable during a slow status request and stale replies cannot overwrite it',async()=>{
 const w=new Window(),root=w.document.createElement('div');w.document.body.append(root);let pending:any,checks=0;
 const view=createDeveloperSettings(root as any,async command=>{
  if(command.endsWith('cancel'))return {status:'canceling',progress:10,phase:'Stopping'};
  if(++checks===1)return {status:'running',progress:5,phase:'Testing'};
  return new Promise(r=>pending=r);
 });
 try{await tick();const refresh=view.refresh();await tick();[...root.querySelectorAll('button')].find(b=>b.textContent==='Cancel benchmark')!.click();await tick();pending({status:'running',progress:9,phase:'Old response'});await refresh;expect(root.textContent).toContain('Stopping');expect(root.textContent).not.toContain('Old response');}
 finally{view.dispose();await w.happyDOM.close();}
});
for(const legacy of [false,true])test((legacy?'previous comparisons':'single-run results')+' display available measurements and the original report',async()=>{
 const w=new Window(),root=w.document.createElement('div');w.document.body.append(root);
 const mode={startupMs:1000,warm:{count:7,medianMs:80,p95Ms:100},duringScan:{count:5,medianMs:150,p95Ms:180},cancelAndReopenMs:200,peakTabs:1,idleClosed:true,idleCloseMs:20000,resources:null};
 const report={format:1,fixtureVersion:1,startedAt:'2026-12-11T12:00:00Z',environment:{platform:'linux',arch:'x64',logicalCpus:4,totalMemoryBytes:8*1024**3},modes:[...(legacy?[{...mode,mode:'efficiency'}]:[]),{...mode,mode:'performance',peakTabs:2,idleCloseMs:60000}],otherActivityDetected:true};
 const view=createDeveloperSettings(root as any,async()=>({status:'complete',progress:100,phase:'Benchmark complete',report}));
 try{await tick();expect(root.querySelectorAll('.benchmark-mode').length).toBe(legacy?2:1);
  expect(root.textContent?.includes('Efficiency')).toBe(legacy);
  expect(root.textContent).toContain(legacy?'Previous two-mode comparison':'Last completed benchmark');
  expect(root.textContent).toContain('60.00 s');expect(root.textContent).toContain('unavailable on this system');expect(root.textContent).toContain('Other Character Browser work');expect(JSON.parse(root.querySelector('pre')!.textContent!)).toEqual(report);}
 finally{view.dispose();await w.happyDOM.close();}
});
test('status failures do not silently allow overlapping starts',async()=>{
 const w=new Window(),root=w.document.createElement('div');w.document.body.append(root);let fails=true;
 const view=createDeveloperSettings(root as any,async()=>{if(fails)throw Error('Disconnected');return {status:'idle',progress:0,phase:'Ready'};});
 try{await tick();const start=[...root.querySelectorAll('button')].find(b=>b.textContent==='Run benchmark')!;expect(start.disabled).toBe(true);fails=false;[...root.querySelectorAll('button')].find(b=>b.textContent==='Check benchmark status')!.click();await tick();expect(start.disabled).toBe(false);}
 finally{view.dispose();await w.happyDOM.close();}
});
