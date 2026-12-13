import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import type {BenchmarkResources} from '../../extension/shared/browser-benchmark';
const exec=promisify(execFile);
export type ProcessSample={id:number;parent:number;memory:number;cpuMs:number};

export function processTree(rows:ProcessSample[],root:number,excluded:number[]=[]){
  const omitted=new Set(excluded),ids=new Set([root]);
  for(let changed=true;changed;){changed=false;for(const row of rows)if(omitted.has(row.parent)&&!omitted.has(row.id)){omitted.add(row.id);changed=true;}}
  for(let changed=true;changed;){changed=false;for(const row of rows)if(ids.has(row.parent)&&!ids.has(row.id)&&!omitted.has(row.id)){ids.add(row.id);changed=true;}}
  return rows.filter(row=>ids.has(row.id)&&!omitted.has(row.id));
}
export function cpuTimeMs(text:string){
  const match=/^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)$/.exec(text.trim());
  if(!match)throw Error('Unsupported process CPU time.');
  return ((+(match[1]||0)*86400)+ +(match[2]||0)*3600+ +match[3]*60+ +match[4])*1000;
}
async function sampleTree():Promise<ProcessSample[]>{
  if(process.platform==='win32'){
    // No command lines, usernames or hostnames are collected. Exclude the
    // sampling PowerShell process and its descendants from the measurement.
    const script="$rows=Get-CimInstance Win32_Process; [pscustomobject]@{sampler=$PID; rows=@($rows | ForEach-Object { [pscustomobject]@{id=$_.ProcessId;parent=$_.ParentProcessId;memory=[double]$_.PrivatePageCount;cpuMs=([double]$_.KernelModeTime+[double]$_.UserModeTime)/10000} })} | ConvertTo-Json -Compress -Depth 4";
    const {stdout}=await exec('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{windowsHide:true,timeout:5000,maxBuffer:2_000_000});
    const parsed=JSON.parse(stdout);return processTree(parsed.rows,process.pid,[parsed.sampler]);
  }
  if(!['linux','darwin'].includes(process.platform))throw Error('Process metrics unavailable.');
  const command=exec('ps',['-axo','pid=,ppid=,rss=,time='],{timeout:5000,maxBuffer:2_000_000});
  const {stdout}=await command;
  const rows=stdout.trim().split('\n').map(line=>{
    const [id,parent,rss,cpu]=line.trim().split(/\s+/);return {id:+id,parent:+parent,memory:+rss*1024,cpuMs:cpuTimeMs(cpu)};
  });
  return processTree(rows,process.pid,command.child.pid?[command.child.pid]:[]);
}
export function createResourceSampler(read=sampleTree,now=performance.now.bind(performance)){
  let stopped=false,timer:ReturnType<typeof setTimeout>|undefined,pending:Promise<void>|undefined;
  let samples=0,failures=0,peak=0,last=0,cpu=0,processes=0,firstAt=0,lastAt=0,activeCpuPercent:number|null=null;
  const seen=new Map<number,number>();
  let result:Promise<BenchmarkResources|null>|undefined;
  const take=()=>pending??=(async()=>{
    try{
      const rows=await read();if(!rows.some(row=>row.id===process.pid))throw Error('Missing benchmark process.');
      const at=now();if(!samples)firstAt=at;lastAt=at;
      last=rows.reduce((n,row)=>n+row.memory,0);peak=Math.max(peak,last);processes=Math.max(processes,rows.length);
      for(const row of rows){const previous=seen.get(row.id);cpu+=Math.max(0,row.cpuMs-(previous??(samples?0:row.cpuMs)));seen.set(row.id,row.cpuMs);}
      samples++;
    }catch{failures++;}
  })().finally(()=>{pending=undefined;});
  async function loop(){await take();if(!stopped)timer=setTimeout(loop,1000);}
  return {
    async start(){await take();if(!stopped)timer=setTimeout(loop,1000);},
    async beginIdle(){await take();if(samples>1&&lastAt>firstAt)activeCpuPercent=Math.round(cpu/(lastAt-firstAt)*1000)/10;},
    stop():Promise<BenchmarkResources|null>{return result??=(async()=>{stopped=true;clearTimeout(timer);await pending;await take();
      if(!samples)return null;
      return {samples,memoryKind:process.platform==='win32'?'private-bytes':'rss',peakMemoryBytes:peak,idleMemoryBytes:last,cpuMs:Math.round(cpu),averageCpuPercent:lastAt>firstAt?Math.round(cpu/(lastAt-firstAt)*1000)/10:0,activeCpuPercent,peakProcesses:processes,unavailableSamples:failures};
    })();},
  };
}
