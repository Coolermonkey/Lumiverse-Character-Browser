import {benchmarkActive,type BrowserBenchmarkState,type BrowserBenchmarkReport} from '../shared/browser-benchmark';

export const developerSettingsCss=`
.jar-native .developer-settings{min-width:0}
.jar-native .developer-settings .benchmark-actions{display:flex;flex-wrap:wrap;gap:8px;margin:16px 0}
.jar-native .developer-settings progress{display:block;width:100%;height:12px;accent-color:var(--cp-accent,#b997eb);margin:12px 0}
.jar-native .benchmark-status{overflow-wrap:anywhere}.jar-native .benchmark-results{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr));gap:12px;margin:16px 0}
.jar-native .benchmark-mode{min-width:0;padding:14px;background:var(--cp-fill,#ffffff08);border:1px solid var(--cp-line,#ffffff25);border-radius:10px}
.jar-native .benchmark-mode:only-child{max-width:48rem}.jar-native .benchmark-mode:only-child dl>div:first-child{border-top:0}
.jar-native .benchmark-mode h4{margin:0 0 10px;font-size:16px}.jar-native .benchmark-mode dl{margin:0}.jar-native .benchmark-mode dl>div{display:flex;justify-content:space-between;align-items:baseline;gap:14px;padding:8px 0;border-top:1px solid var(--cp-line,#ffffff20)}
.jar-native .benchmark-mode dt{font-size:13px;min-width:0}.jar-native .benchmark-mode dd{margin:0;text-align:right;flex:none;font-variant-numeric:tabular-nums;font-size:14px}
.jar-native .benchmark-mode dd small{display:block;font-size:11px;color:var(--cp-muted,#aaa5b7)}
.jar-native .benchmark-report{max-height:240px;overflow:auto;font:12px monospace;white-space:pre-wrap;overflow-wrap:anywhere;user-select:text}
@container pulls (max-width:480px){.jar-native .section-switcher[aria-label="Settings sections"]{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}}
`;

export function createDeveloperSettings(parent:HTMLElement,request:(command:string,args?:any)=>Promise<any>){
  const doc=parent.ownerDocument,section=doc.createElement('section');section.className='developer-settings';parent.append(section);
  const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text:string,into:HTMLElement=section)=>{const node=doc.createElement(tag);node.textContent=text;into.append(node);return node;};
  el('h2','Browser benchmark');
  el('p','Measure browser speed and resource use on the computer running Lumiverse. This requires browser integration and takes just over a minute.');
  el('p','Finish other Character Browser tasks first. The test uses a temporary profile and sample cards. Your accounts and downloads stay unchanged.').className='muted';
  const actions=el('div','');actions.className='benchmark-actions';
  const start=el('button','Run benchmark',actions);start.type='button';start.className='primary';start.disabled=true;
  const cancel=el('button','Cancel benchmark',actions);cancel.type='button';cancel.hidden=true;
  const retry=el('button','Check benchmark status',actions);retry.type='button';retry.hidden=true;
  const status=el('p','Checking benchmark status…');status.className='benchmark-status';status.setAttribute('role','status');
  const progress=el('progress','');progress.max=100;progress.value=0;progress.hidden=true;progress.setAttribute('aria-label','Benchmark progress');
  const results=el('section','');results.setAttribute('aria-label','Benchmark results');
  const note=el('p','Measurements cover the test worker and its browser processes only. They exclude the rest of Lumiverse, website delays, extractions and AI models. Results do not establish minimum system requirements.');note.className='muted';
  let dead=false,action=false,checking=false,revision=0,timer:ReturnType<typeof setTimeout>|undefined,state:BrowserBenchmarkState|undefined,rendered:BrowserBenchmarkReport|undefined,downloadUrl:string|undefined;
  const ms=(n:number)=>n>=1000?(n/1000).toFixed(2)+' s':Math.round(n)+' ms';
  const memory=(n:number|null)=>n===null?'Unavailable':(n/(1024*1024)).toFixed(0)+' MiB';
  function revoke(){if(downloadUrl){URL.revokeObjectURL(downloadUrl);downloadUrl=undefined;}}
  function renderReport(report?:BrowserBenchmarkReport){
    if(report===rendered)return;
    if(report&&rendered?.startedAt===report.startedAt)return;
    rendered=report;revoke();results.replaceChildren();if(!report)return;
    const comparison=report.modes.length===2;
    el('h3',comparison?'Previous two-mode comparison':'Last completed benchmark',results);
    el('p',new Date(report.startedAt).toLocaleString()+' · '+report.environment.platform+' '+report.environment.arch+' · '+report.environment.logicalCpus+' logical CPUs · '+(report.environment.totalMemoryBytes/(1024**3)).toFixed(1)+' GiB RAM',results).className='muted';
    if(report.otherActivityDetected)el('p','Other Character Browser work ran during this test. Repeat while idle for more accurate results.',results);
    const grid=el('div','',results);grid.className='benchmark-results';
    for(const mode of ['efficiency','performance']){
      const result=report.modes.find(row=>row.mode===mode);if(!result)continue;
      const card=el('article','',grid);card.className='benchmark-mode';if(comparison)el('h4',mode==='efficiency'?'Efficiency':'Performance',card);
      const list=el('dl','',card);
      const row=(label:string,value:string,detail?:string)=>{const pair=el('div','',list);el('dt',label,pair);const answer=el('dd',value,pair);if(detail)el('small',detail,answer);};
      row('Fresh browser + first load',ms(result.startupMs));
      for(const [label,stats]of [['Repeat load',result.warm],['Preview during scan',result.duringScan]] as const)row(label,ms(stats.medianMs)+' median',ms(stats.p95Ms)+' p95 · '+stats.count+' runs');
      row('Cancel + reopen',ms(result.cancelAndReopenMs));row('Peak test tabs',String(result.peakTabs));
      row('Idle browser closed',result.idleClosed?'Yes · '+ms(result.idleCloseMs!):'Not observed');
      const resources=result.resources;
      if(resources){
        row(resources.memoryKind==='private-bytes'?'Peak private memory':'Peak summed RSS',memory(resources.peakMemoryBytes));
        row('After idle cleanup',memory(resources.idleMemoryBytes));row(resources.activeCpuPercent==null?'Average CPU (whole run)':'Average CPU while testing',(resources.activeCpuPercent??resources.averageCpuPercent).toFixed(1)+'%','100% = one logical CPU');
        el('p',resources.samples+' resource samples'+(resources.unavailableSamples?' · '+resources.unavailableSamples+' unavailable':'')+'. '+(resources.memoryKind==='private-bytes'?'Private memory is committed memory, not physical RAM usage.':'Summed RSS may count shared memory more than once.'),card).className='muted';
      }else el('p','Memory and CPU measurements are unavailable on this system. Timing results are still valid.',card).className='muted';
    }
    el('p','Memory is sampled about once per second, so brief peaks may be missed. With only a few repetitions, p95 is close to the slowest measured run.',results).className='muted';
    const exportRow=el('div','',results);exportRow.className='benchmark-actions';
    const download=el('button','Download results JSON',exportRow);download.type='button';
    const details=el('details','',results);details.className='cp-disclosure';el('summary','View report',details);
    const json=JSON.stringify(report,null,2);el('pre',json,details).className='benchmark-report';
    download.onclick=()=>{
      try{revoke();downloadUrl=URL.createObjectURL(new Blob([json],{type:'application/json'}));const link=el('a','',exportRow);link.href=downloadUrl;link.download='character-browser-benchmark-'+report.startedAt.slice(0,10)+'.json';link.click();link.remove();}
      catch{details.open=true;status.textContent='Download is unavailable in this browser. You can copy the report below.';}
    };
    el('p','The report contains timings, resource measurements, platform, CPU count, total RAM and build versions. It contains no cards, account details or local paths.',results).className='muted';
  }
  function paint(value:BrowserBenchmarkState){
    if(dead)return;if(!value||!['idle','running','canceling','complete','canceled','failed'].includes(value.status))throw Error('Benchmark status is unavailable. Update Character Browser and retry.');
    state=value;const running=benchmarkActive(value);
    start.disabled=action||running;cancel.hidden=!running;cancel.disabled=action||value.status==='canceling';progress.hidden=!running;
    progress.value=Number.isFinite(value.progress)?value.progress:0;
    status.textContent=value.error||value.phase||(running?'Running benchmark…':'');retry.hidden=true;renderReport(value.report);
    clearTimeout(timer);if(running)timer=setTimeout(()=>{void refresh();},1000);
  }
  async function refresh(){
    if(dead||checking||action)return;checking=true;const generation=revision;
    try{const value=await request('browser-benchmark-status');if(generation===revision)paint(value);}
    catch(error:any){if(!dead&&generation===revision){status.textContent=error?.message||'Could not check benchmark status.';retry.hidden=false;start.disabled=true;clearTimeout(timer);if(state&&benchmarkActive(state))timer=setTimeout(()=>{void refresh();},3000);}}
    finally{checking=false;}
  }
  async function perform(command:string){
    if(dead||action)return;action=true;revision++;clearTimeout(timer);start.disabled=true;cancel.disabled=true;retry.hidden=true;
    try{const value=await request(command);action=false;paint(value);}
    catch(error:any){action=false;if(!dead){status.textContent=error?.message||'Could not update benchmark.';retry.hidden=false;start.disabled=true;cancel.disabled=false;}}
  }
  start.onclick=()=>{void perform('browser-benchmark-start');};cancel.onclick=()=>{void perform('browser-benchmark-cancel');};retry.onclick=()=>{void refresh();};
  void refresh();
  return {refresh,dispose(){dead=true;clearTimeout(timer);revoke();section.remove();}};
}
