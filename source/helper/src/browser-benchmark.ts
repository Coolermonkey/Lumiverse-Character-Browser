import {spawn} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve,relative,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {acquireNativeLock} from './native-lock';
import {benchmarkActive,isCurrentBenchmarkReport,type BrowserBenchmarkState,type BrowserBenchmarkReport} from '../../extension/shared/browser-benchmark';
import type {BenchmarkEvent} from './browser-benchmark-runner';

export async function runBenchmarkProcess(root:string,signal:AbortSignal,progress:(event:BenchmarkEvent)=>void):Promise<BrowserBenchmarkReport>{
  signal.throwIfAborted();
  const base=resolve(root,'benchmarks');mkdirSync(base,{recursive:true});const directory=mkdtempSync(join(base,'run-'));
  try{return await new Promise((done,reject)=>{
    const child=spawn(process.execPath,[fileURLToPath(new URL('./native-runner.mjs',import.meta.url)),'--card-pulls-benchmark',directory],{
      windowsHide:true,detached:process.platform!=='win32',stdio:['pipe','pipe','pipe'],
      env:{...process.env,CARD_PULLS_RUNTIME_ROOT:directory,CARD_PULLS_DATA_DIR:join(directory,'data')},
    });
    let buffered='',result:BrowserBenchmarkReport|undefined,failure='',expired=false,forced:ReturnType<typeof setTimeout>|undefined;
    const force=()=>{
      if(!child.pid)return;
      if(process.platform==='win32'){
        // Only the process tree we just started; never the live extractor.
        const kill=spawn('taskkill.exe',['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});kill.on('error',()=>{child.kill('SIGKILL');});
      }else{try{process.kill(-child.pid,'SIGKILL');}catch{child.kill('SIGKILL');}}
    };
    const abort=()=>{if(forced)return;child.stdin.write('cancel\n');forced=setTimeout(force,10000);};
    child.stdin.on('error',()=>{});
    const deadline=setTimeout(()=>{expired=true;abort();},4*60*1000);
    signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();
    const finish=()=>{clearTimeout(deadline);clearTimeout(forced);signal.removeEventListener('abort',abort);};
    child.stdout.on('data',chunk=>{
      buffered+=String(chunk);let end:number;
      while((end=buffered.indexOf('\n'))>=0){
        const line=buffered.slice(0,end);buffered=buffered.slice(end+1);if(!line.startsWith('CARD_PULLS_BENCHMARK '))continue;
        try{const value=JSON.parse(line.slice('CARD_PULLS_BENCHMARK '.length));
          if(isCurrentBenchmarkReport(value.report))result=value.report;
          else if(typeof value.error==='string')failure=value.error.slice(0,400);
          else if(Number.isFinite(value.progress)&&typeof value.phase==='string')progress({progress:Math.max(0,Math.min(100,value.progress)),phase:value.phase.slice(0,160)});
        }catch{}
      }
      if(buffered.length>64000)buffered='';
    });
    child.stderr.on('data',()=>{});
    child.once('error',error=>{finish();reject(error);});
    child.once('close',code=>{
      finish();if(signal.aborted)reject(signal.reason??Error('Benchmark canceled.'));
      else if(expired)reject(Error('Benchmark timed out. Its test browser was stopped.'));
      else if(code!==0||!result)reject(Error(failure||'Benchmark did not finish. Retry after closing other applications.'));
      else done(result);
    });
  });}finally{
    const path=resolve(directory),rel=relative(base,path);
    if(rel&&!rel.startsWith('..')&&!isAbsolute(rel))rmSync(path,{recursive:true,force:true,maxRetries:5,retryDelay:150});
  }
}
type Dependencies={
  available:()=>Promise<boolean>;busy:()=>boolean;load:()=>BrowserBenchmarkReport|undefined;save:(report:BrowserBenchmarkReport)=>void;
  run?:(signal:AbortSignal,progress:(event:BenchmarkEvent)=>void)=>Promise<BrowserBenchmarkReport>;lock?:()=>()=>void;
};
export function createBrowserBenchmark(root:string,sessionId:string,deps:Dependencies){
  let state:BrowserBenchmarkState={status:'idle',progress:0,phase:'Ready',report:deps.load()},pending:Promise<void>|undefined,controller:AbortController|undefined,stopped=false;
  const snapshot=()=>structuredClone(state);
  function start(){
    if(stopped)throw Error('Native extractor is stopping.');
    if(pending)return snapshot();
    if(deps.busy())throw Error('Finish current Character Browser actions before starting the benchmark.');
    state={status:'running',progress:0,phase:'Preparing local benchmark',report:state.report};controller=new AbortController();const signal=controller.signal;
    pending=(async()=>{
      let release:(()=>void)|undefined,otherActivity=false;
      try{
        if(!await deps.available())throw Error('Install browser integration in Character Browser settings before benchmarking.');
        signal.throwIfAborted();
        try{release=deps.lock?deps.lock():acquireNativeLock(root,'browser-benchmark',sessionId);}
        catch(error:any){if(error?.code==='NATIVE_PROFILE_BUSY')throw Error('Another browser benchmark is running on this server. Try again when it finishes.');throw error;}
        const report=await (deps.run??((signal,progress)=>runBenchmarkProcess(root,signal,progress)))(signal,event=>{
          otherActivity||=deps.busy();if(signal.aborted)return;
          if('progress'in event){state.progress=event.progress;state.phase=event.phase;}
        });
        signal.throwIfAborted();report.otherActivityDetected||=otherActivity||deps.busy();deps.save(report);
        state={status:'complete',progress:100,phase:'Benchmark complete',report};
      }catch(error:any){state={...state,status:signal.aborted?'canceled':'failed',phase:signal.aborted?'Benchmark canceled':'Benchmark failed',error:signal.aborted?undefined:String(error?.message||error).slice(0,400)};}
      finally{release?.();}
    })().finally(()=>{pending=undefined;});
    return snapshot();
  }
  return {start,status:snapshot,busy:()=>!!pending,cancel(){if(benchmarkActive(state)){state.status='canceling';state.phase='Stopping the test browser…';controller?.abort(Error('Benchmark canceled.'));}return snapshot();},async stop(){stopped=true;this.cancel();await pending;}};
}
