import {test,expect} from 'bun:test';
import {createBrowserBenchmark} from '../src/browser-benchmark';
import {createResourceSampler,processTree,cpuTimeMs} from '../src/benchmark-resources';
import {benchmarkFixture} from '../src/browser-benchmark-runner';
import {benchmarkSamples,isCurrentBenchmarkReport,isSavedBenchmarkReport,type BrowserBenchmarkReport} from '../../extension/shared/browser-benchmark';
const tick=()=>new Promise(r=>setTimeout(r,5));
async function until(check:()=>boolean){for(let i=0;i<100&&!check();i++)await tick();expect(check()).toBe(true);}
const report=():BrowserBenchmarkReport=>({format:1,fixtureVersion:1,version:'test',browserBuild:'test',startedAt:new Date().toISOString(),elapsedMs:10,environment:{platform:'test',arch:'test',logicalCpus:4,totalMemoryBytes:8e9},runOrder:['performance'],modes:[{
 mode:'performance',startupMs:20,warm:benchmarkSamples([2,3]),duringScan:benchmarkSamples([1,2]),cancelAndReopenMs:5,scanResumes:0,peakTabs:2,idleClosed:true,idleCloseMs:60000,resources:null
}],otherActivityDetected:false});

test('one completed run is valid for the worker while an old comparison is still readable from storage',()=>{
 const current=report();expect(isCurrentBenchmarkReport(current)).toBe(true);expect(isSavedBenchmarkReport(current)).toBe(true);
 const old=report();old.runOrder.push('efficiency');old.modes.push({...old.modes[0],mode:'efficiency'});
 expect(isCurrentBenchmarkReport(old)).toBe(false);expect(isSavedBenchmarkReport(old)).toBe(true);
 old.modes.reverse();expect(isSavedBenchmarkReport(old)).toBe(true);
 old.modes.pop();expect(isSavedBenchmarkReport(old)).toBe(false);
 expect(isSavedBenchmarkReport({...current,modes:[]})).toBe(false);
 expect(isSavedBenchmarkReport({...current,runOrder:['efficiency','performance']})).toBe(false);
});

test('benchmark is explicit, idempotent while running, retains results and releases its lock',async()=>{
 let resolve!:(value:BrowserBenchmarkReport)=>void,runs=0,locks=0,saved:any,busy=false;
 const service=createBrowserBenchmark('unused','session',{available:async()=>true,busy:()=>busy,load:()=>undefined,save:value=>saved=value,lock:()=>{locks++;return()=>{locks--;};},run:async()=>{runs++;return new Promise(r=>resolve=r);}});
 expect(service.status().status).toBe('idle');expect(runs).toBe(0);
 expect(service.start().status).toBe('running');service.start();await until(()=>runs===1);expect(locks).toBe(1);
 busy=true;resolve(report());await until(()=>!service.busy());expect(saved.otherActivityDetected).toBe(true);expect(service.status().status).toBe('complete');expect(locks).toBe(0);
 const copy=service.status();copy.report!.version='mutated';expect(service.status().report!.version).toBe('test');await service.stop();
});
test('cancellation remains canceling until worker cleanup finishes and never saves partial results',async()=>{
 let finish!:()=>void,saved=0,released=0;
 const service=createBrowserBenchmark('unused','session',{available:async()=>true,busy:()=>false,load:()=>undefined,save:()=>saved++,lock:()=>()=>released++,run:signal=>new Promise((_resolve,reject)=>{finish=()=>reject(signal.reason);})});
 service.start();await until(()=>!!finish);expect(service.cancel().status).toBe('canceling');expect(service.busy()).toBe(true);service.start();finish();
 await until(()=>!service.busy());expect(service.status().status).toBe('canceled');expect(saved).toBe(0);expect(released).toBe(1);await service.stop();
});
test('missing browser, busy runtime and lock failures do not launch a benchmark',async()=>{
 let launches=0;
 for(const situation of ['missing','busy','locked']){
  const service=createBrowserBenchmark('unused','session',{available:async()=>situation!=='missing',busy:()=>situation==='busy',load:()=>undefined,save:()=>{},run:async()=>{launches++;return report();},lock:()=>{throw Error('Another benchmark is running.');}});
  if(situation==='busy')expect(()=>service.start()).toThrow('Finish current');else{service.start();await until(()=>!service.busy());expect(service.status().status).toBe('failed');}
  await service.stop();
 }
 expect(launches).toBe(0);
});
test('stopping during preflight cancels before taking a lock or launching',async()=>{
 let ready!:(value:boolean)=>void,launched=false;
 const service=createBrowserBenchmark('unused','session',{available:()=>new Promise(r=>ready=r),busy:()=>false,load:()=>undefined,save:()=>{},run:async()=>{launched=true;return report();},lock:()=>{throw Error('Should not lock');}});
 service.start();const stopping=service.stop();ready(true);await stopping;expect(launched).toBe(false);expect(service.status().status).toBe('canceled');expect(()=>service.start()).toThrow('stopping');
});
test('failed runs preserve the previous completed report',async()=>{
 const last=report();const service=createBrowserBenchmark('unused','session',{available:async()=>true,busy:()=>false,load:()=>last,save:()=>{},lock:()=>()=>{},run:async()=>{throw Error('Browser launch failed');}});
 service.start();await until(()=>!service.busy());expect(service.status().report).toEqual(last);expect(service.status().error).toBe('Browser launch failed');await service.stop();
});
test('process-tree metrics exclude other applications and the sampler subtree',()=>{
 const rows=[{id:1,parent:0},{id:2,parent:1},{id:3,parent:2},{id:4,parent:1},{id:5,parent:4},{id:6,parent:99}].map(row=>({...row,memory:100,cpuMs:20}));
 expect(processTree(rows,1,[4]).map(row=>row.id)).toEqual([1,2,3]);expect(cpuTimeMs('1-02:03:04.50')).toBe(93784500);expect(cpuTimeMs('00:05.2')).toBe(5200);expect(()=>cpuTimeMs('bad')).toThrow();
});
test('resource sampler captures descendants, cumulative CPU, unavailable metrics and idempotent cleanup',async()=>{
 let n=0,now=0;const sampler=createResourceSampler(async()=>{n++;now+=1000;return [{id:process.pid,parent:0,memory:100*n,cpuMs:n*200},...(n>1?[{id:process.pid+1,parent:process.pid,memory:400,cpuMs:100}]:[])];},()=>now);
 await sampler.start();const result=await sampler.stop();expect(result?.peakMemoryBytes).toBe(600);expect(result?.cpuMs).toBe(300);expect(result?.averageCpuPercent).toBe(30);expect(result?.samples).toBe(2);expect(await sampler.stop()).toEqual(result);expect(n).toBe(2);
 const missing=createResourceSampler(async()=>{throw Error('No process permission');});await missing.start();expect(await missing.stop()).toBeNull();
});
test('deterministic fixture contains only generated image data and bounded test cards',()=>{
 const html=benchmarkFixture();expect(html.match(/<article>/g)?.length).toBe(24);expect(html.match(/data:image\/png;base64,/g)?.length).toBe(24);expect(html).not.toMatch(/https?:|<script|<iframe|fetch\(/);expect(html.length).toBeLessThan(2_000_000);
 expect(benchmarkSamples([10,30,20,40])).toEqual({count:4,medianMs:25,p95Ms:40});expect(()=>benchmarkSamples([])).toThrow();
});
test('active CPU average excludes the intentionally different idle waits',async()=>{
 let at=0,cpu=0;const sampler=createResourceSampler(async()=>[{id:process.pid,parent:0,memory:100,cpuMs:cpu}],()=>at);
 await sampler.start();at=1000;cpu=500;await sampler.beginIdle();at=10000;cpu=500;const result=await sampler.stop();expect(result?.activeCpuPercent).toBe(50);expect(result?.averageCpuPercent).toBe(5);
});
