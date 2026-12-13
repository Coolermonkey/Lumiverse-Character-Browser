// Format 1 also covers saved comparisons from the earlier two-mode benchmark.
type BenchmarkMode = 'efficiency' | 'performance';

export type BenchmarkSamples={count:number;medianMs:number;p95Ms:number};
export type BenchmarkResources={
  samples:number;memoryKind:'private-bytes'|'rss';peakMemoryBytes:number;idleMemoryBytes:number|null;
  cpuMs:number;averageCpuPercent:number;activeCpuPercent:number|null;peakProcesses:number;unavailableSamples:number;
};
export type BenchmarkModeResult={
  mode:BenchmarkMode;startupMs:number;warm:BenchmarkSamples;duringScan:BenchmarkSamples;
  cancelAndReopenMs:number;scanResumes:number;peakTabs:number;idleClosed:boolean;idleCloseMs:number|null;
  resources:BenchmarkResources|null;
};
export type BrowserBenchmarkReport={
  format:1;fixtureVersion:1;version:string;browserBuild:string;startedAt:string;elapsedMs:number;
  environment:{platform:string;arch:string;logicalCpus:number;totalMemoryBytes:number};
  runOrder:BenchmarkMode[];modes:BenchmarkModeResult[];otherActivityDetected:boolean;
};
export function isCurrentBenchmarkReport(report:unknown):report is BrowserBenchmarkReport {
  const value=report as Partial<BrowserBenchmarkReport>|undefined;
  return value?.format===1 && value.fixtureVersion===1 && Array.isArray(value.modes) &&
    value.modes.length===1 && value.modes[0]?.mode==='performance' &&
    Array.isArray(value.runOrder) && value.runOrder.length===1 && value.runOrder[0]==='performance';
}
export function isSavedBenchmarkReport(report:unknown):report is BrowserBenchmarkReport {
  if(isCurrentBenchmarkReport(report))return true;
  const value=report as Partial<BrowserBenchmarkReport>|undefined;
  return value?.format===1 && value.fixtureVersion===1 && Array.isArray(value.modes) &&
    value.modes.length===2 && value.modes.some(row=>row?.mode==='performance') && value.modes.some(row=>row?.mode==='efficiency');
}
export type BrowserBenchmarkState={
  status:'idle'|'running'|'canceling'|'complete'|'canceled'|'failed';
  progress:number;phase:string;error?:string;report?:BrowserBenchmarkReport;
};
export const benchmarkActive=(state:BrowserBenchmarkState)=>state.status==='running'||state.status==='canceling';
export function benchmarkSamples(values:number[]):BenchmarkSamples{
  if(!values.length||values.some(value=>!Number.isFinite(value)||value<0))throw Error('Invalid benchmark timings.');
  const sorted=[...values].sort((a,b)=>a-b),middle=Math.floor(sorted.length/2);
  return {count:sorted.length,medianMs:Math.round(sorted.length%2?sorted[middle]:(sorted[middle-1]+sorted[middle])/2),p95Ms:Math.round(sorted[Math.ceil(sorted.length*.95)-1])};
}
