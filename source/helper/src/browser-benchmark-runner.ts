import {cpus,totalmem} from 'node:os';
import {join} from 'node:path';
import {deflateSync} from 'node:zlib';
import {NativeExtractor} from './services/card-pulls/basic-engine';
import capture from './services/card-pulls/vendor/capture.js';
import {runReadWork,canceledRead} from './services/card-pulls/read-work';
import {processingPolicy} from './services/card-pulls/processing-policy';
import {benchmarkSamples,type BrowserBenchmarkReport,type BenchmarkModeResult} from '../../extension/shared/browser-benchmark';
import {createResourceSampler} from './benchmark-resources';
import {VERIFIED_BROWSER_BUILD} from './browser-integrity';
import {version} from '../package.json';

export type BenchmarkEvent={progress:number;phase:string}|{report:BrowserBenchmarkReport};
export function benchmarkFixture(){
  // Distinct, deterministic PNGs exercise decoding without source-site images.
  const crc=(bytes:Buffer)=>{let crc=0xffffffff;for(const value of bytes){crc^=value;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;};
  const chunk=(name:string,bytes:Buffer)=>{const body=Buffer.concat([Buffer.from(name),bytes]),out=Buffer.alloc(body.length+8);out.writeUInt32BE(bytes.length);body.copy(out,4);out.writeUInt32BE(crc(body),out.length-4);return out;};
  const images=Array.from({length:24},(_,index)=>{
    const width=256,height=320,raw=Buffer.alloc(height*(width*3+1)),header=Buffer.alloc(13);header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;header[9]=2;
    for(let y=0;y<height;y++){
      raw[y*(width*3+1)]=1; // PNG Sub filter keeps the local fixture small.
      for(let x=0;x<width;x++){
        const offset=y*(width*3+1)+1+x*3;
        raw[offset]=((x+index*17)%256-(x?(x-1+index*17)%256:0))&255;
        raw[offset+1]=x?0:(y+index*23)%256;
        raw[offset+2]=((x+y+index*7)%256-(x?(x-1+y+index*7)%256:0))&255;
      }
    }
    return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]).toString('base64');
  });
  return '<!doctype html><html><meta charset="utf-8"><title>Character Browser benchmark fixture</title><style>body{font:16px sans-serif;background:#17121f;color:#eee;margin:24px}main{display:grid;grid-template-columns:repeat(4,1fr);gap:16px}article{padding:12px;background:#292334;border-radius:12px}img{width:100%;height:180px;object-fit:cover}</style><h1>Local test cards</h1><main>'+images.map((png,i)=>`<article><img alt="Test artwork ${i+1}" src="data:image/png;base64,${png}"><h2>Test card ${i+1}</h2><p>Generated benchmark content. No account data.</p></article>`).join('')+'</main></html>';
}
const wait=(ms:number,signal:AbortSignal)=>new Promise<void>((resolve,reject)=>{
  signal.throwIfAborted();const abort=()=>{clearTimeout(timer);reject(signal.reason);};
  const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve();},ms);signal.addEventListener('abort',abort,{once:true});
});
const gate=()=>{let resolve!:()=>void;const promise=new Promise<void>(r=>{resolve=r;});return {promise,resolve};};
export async function runBrowserBenchmark(directory:string,signal:AbortSignal,emit:(event:BenchmarkEvent)=>void):Promise<BrowserBenchmarkReport>{
  const started=performance.now(),startedAt=new Date().toISOString(),fixture=benchmarkFixture();
  const mode='performance';
  let result:BenchmarkModeResult;
  signal.throwIfAborted();
  const progress=(value:number,phase:string)=>emit({progress:Math.round(value),phase});
  progress(0,'Starting a fresh test browser');
  let context:any,closed=false,peakTabs=0,scanResumes=0;
  class FixtureManager extends capture.BrowserManager{
    async ensureStarted(browserMode:string){
      const ctx=await super.ensureStarted(browserMode);
      if(context!==ctx){
        context=ctx;closed=false;ctx.on('close',()=>{closed=true;});
        // Last route wins. Every page request is fulfilled locally or blocked.
        await ctx.route('**/*',(route:any)=>route.request().resourceType()==='document'&&route.request().method()==='GET'
          ?route.fulfill({contentType:'text/html',body:fixture}):route.abort());
      }
      return ctx;
    }
  }
  const sampler=createResourceSampler();await sampler.start();
  const engine=new NativeExtractor(join(directory,mode),{capture:{...capture,BrowserManager:FixtureManager}},processingPolicy.browserIdleMs,undefined,undefined,false,'benchmark');
  const read=(lane:'info'|'browse',action:(page:any)=>Promise<any>,override?:AbortSignal,yieldable=false)=>
    runReadWork({priority:lane==='info'?'interactive':'browse',signal:override?AbortSignal.any([signal,override]):signal,yieldable},()=>
      (engine as any).readPage('https://janitorai.com/',()=>{},async(page:any)=>{peakTabs=Math.max(peakTabs,context.pages().length);return action(page);},false,false,lane));
  const render=async(page:any)=>{
    const count=await page.evaluate(async()=>{await Promise.all([...document.images].map(image=>image.decode()));await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));return document.querySelectorAll('article').length;});
    if(count!==24)throw Error('The benchmark page did not load correctly.');
  };
  try{
    const cold=performance.now();await read('browse',render);const startupMs=Math.round(performance.now()-cold);
    progress(12,'Measuring repeat loads');const warm:number[]=[],duringScan:number[]=[];
    for(let i=0;i<7;i++){const at=performance.now();await read('info',render);warm.push(performance.now()-at);progress(12+(i+1)*3,'Repeat load '+(i+1)+' of 7');}
    for(let i=0;i<5;i++){
      progress(35+i*5,'Preview during a scan '+(i+1)+' of 5');const entered=gate();let attempts=0;
      const scan=read('browse',async page=>{attempts++;entered.resolve();await page.evaluate(()=>new Promise(resolve=>setTimeout(resolve,1200)));},undefined,true);
      // Handle either outcome immediately, including cancellation before entry.
      const settled=scan.then(()=>({ok:true as const}),error=>({ok:false as const,error}));
      await Promise.race([entered.promise,settled.then(result=>{if(!result.ok)throw result.error;})]);
      const at=performance.now();await read('info',render);duringScan.push(performance.now()-at);
      const outcome=await settled;if(!outcome.ok)throw outcome.error;scanResumes+=Math.max(0,attempts-1);
    }
    progress(62,'Canceling and reopening a preview');
    const cancellation=new AbortController(),entered=gate();
    const obsolete=read('info',async page=>{entered.resolve();await page.evaluate(()=>new Promise(resolve=>setTimeout(resolve,20000)));},cancellation.signal).then(()=>null,error=>error);
    await Promise.race([entered.promise,obsolete.then(error=>{if(error)throw error;})]);
    const at=performance.now();cancellation.abort(canceledRead());
    const error=await obsolete;if(error?.code!=='READ_CANCELED')throw Error('Preview cancellation did not complete.');
    await read('info',render);const cancelAndReopenMs=Math.round(performance.now()-at);
    const idleAt=performance.now(),idleLimit=processingPolicy.browserIdleMs;
    await sampler.beginIdle();
    while(!closed&&performance.now()-idleAt<idleLimit+8000){
      progress(66+Math.min(30,(performance.now()-idleAt)/idleLimit*30),'Checking idle cleanup · '+Math.ceil(Math.max(0,idleLimit-(performance.now()-idleAt))/1000)+'s');
      await wait(500,signal);
    }
    const idleClosed=closed,idleCloseMs=closed?Math.round(performance.now()-idleAt):null;
    await engine.closeBrowse();
    const resources=await sampler.stop();if(resources&&!idleClosed)resources.idleMemoryBytes=null;
    result={mode,startupMs,warm:benchmarkSamples(warm),duringScan:benchmarkSamples(duringScan),cancelAndReopenMs,scanResumes,peakTabs,idleClosed,idleCloseMs,resources};
  }finally{await engine.closeBrowse();await sampler.stop();}
  signal.throwIfAborted();
  const report:BrowserBenchmarkReport={format:1,fixtureVersion:1,version,browserBuild:VERIFIED_BROWSER_BUILD,startedAt,elapsedMs:Math.round(performance.now()-started),environment:{platform:process.platform,arch:process.arch,logicalCpus:cpus().length,totalMemoryBytes:totalmem()},runOrder:[mode],modes:[result],otherActivityDetected:false};
  progress(100,'Complete');
  emit({report});return report;
}

export async function benchmarkWorker(directory:string){
  const controller=new AbortController();
  const stop=()=>controller.abort(canceledRead());
  process.stdin.resume();process.stdin.on('data',stop);process.stdin.once('end',stop);process.once('SIGTERM',stop);
  const report=(value:unknown)=>process.stdout.write('CARD_PULLS_BENCHMARK '+JSON.stringify(value)+'\n');
  try{await runBrowserBenchmark(directory,controller.signal,report);}
  catch(error:any){report(controller.signal.aborted?{canceled:true}:{error:String(error?.message||'Benchmark failed.').slice(0,400)});process.exitCode=controller.signal.aborted?0:1;}
  finally{process.stdin.removeListener('data',stop);process.stdin.removeListener('end',stop);process.removeListener('SIGTERM',stop);process.stdin.pause();}
}
