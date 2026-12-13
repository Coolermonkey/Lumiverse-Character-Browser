import {captureDisplayName} from './model';
import {createCaptureCache} from './capture-cache';
import {captureSummary,createCaptureListing,newestCapture,withReceipt,type ExtractionOutcome} from './capture-list';
import {existsSync,readFileSync,mkdirSync,renameSync,writeFileSync,unlinkSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {env} from '../../env';
export function safeId(value:unknown){if(typeof value!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(value))throw Error('Invalid identifier.');return value;}
export function userDirectory(user:string){return join(env.dataDir,'users',safeId(user),'card-pulls');}
function filePath(user:string,file:string){if(!/^(?:captures|imports)\/[a-zA-Z0-9_-]{1,128}\.json$/.test(file)&&!['state.json','config.json','recovery-assist.json','browser-filters.json','browser-benchmark.json','greeting-chats.json','accounts.json','media-badges.json','extraction-history.json','deleted-history.json','native-interruption.json'].includes(file))throw Error('Invalid storage path.');return join(userDirectory(user),file);}
export function readJson<T>(user:string,file:string,fallback:T):T{const path=filePath(user,file);if(!existsSync(path))return fallback;return JSON.parse(readFileSync(path,'utf8'));}
export function writeJson(user:string,file:string,value:unknown){
  const path=filePath(user,file);mkdirSync(dirname(path),{recursive:true});const temporary=path+'.'+randomUUID()+'.tmp';writeFileSync(temporary,JSON.stringify(value));renameSync(temporary,path);
  const match=/^(captures|imports)\/(.+)\.json$/.exec(file);
  if(match)updateListing(user,match[2],match[1]==='captures',value);
  else if(file==='extraction-history.json'||file==='deleted-history.json')bumpHistory(user);
}
const listCaptures=createCaptureListing();
const historyEpoch=randomUUID(),historyRevisions=new Map<string,number>();
const captureCache=createCaptureCache(async(user:string)=>{const result=await listCaptures(userDirectory(user));historyRevisions.set(user,(historyRevisions.get(user)||0)+1);return result;});
export function historyVersion(user:string){return historyEpoch+':'+user+':'+(historyRevisions.get(user)||0);}
function bumpHistory(user:string){historyRevisions.set(user,(historyRevisions.get(user)||0)+1);}
export function invalidateHistory(user:string){bumpHistory(user);captureCache.invalidate(user);}
function updateListing(user:string,id:string,isCapture:boolean,value:any){
  bumpHistory(user);
  captureCache.update(user,rows=>{
    try{
      const previous=rows.find(row=>row.id===id);
      if(!isCapture&&!previous)return rows; // Receipt arrived before its capture.
      let summary=isCapture?captureSummary(id,value):previous!;
      if(summary.corrupt)return undefined;
      const receipt=isCapture?readJson(user,'imports/'+id+'.json',null):value;
      if(!isCapture&&previous?.status==='done'&&!(receipt?.status==='done'&&Number.isFinite(receipt.finishedAt))){
        summary=captureSummary(id,readJson(user,'captures/'+id+'.json',null));
      }
      const next=withReceipt(summary,receipt);
      const updated=previous?rows.map(row=>row===previous?next:row):[...rows,next];
      return updated.sort(newestCapture);
    }catch{return undefined;} // An unreadable file is reconciled by the disk listing.
  });
}
export function captures(user:string,force=false){if(force)invalidateHistory(user);return captureCache.get(user);}
export function extractionOutcomes(user:string){return readJson<ExtractionOutcome[]>(user,'extraction-history.json',[]);}
export function recordOutcome(user:string,row:Omit<ExtractionOutcome,'ts'>){
  const rows=extractionOutcomes(user),existing=rows.find(item=>item.id===row.id);
  if(existing)return existing;
  const saved={...row,ts:Date.now()};
  writeJson(user,'extraction-history.json',[saved,...rows]);return saved;
}
export function discardCapture(user:string,id:string){
  id=safeId(id);
  // Even an unreadable receipt may describe saved library items. Never discard it.
  if(existsSync(filePath(user,'imports/'+id+'.json')))throw Error('This card already has a save record. Refresh Recent Extractions to see its status.');
  const previous=extractionOutcomes(user).find(row=>row.captureId===id&&row.status==='canceled');
  const capture=readJson<any>(user,'captures/'+id+'.json',null);
  if(!capture&&!previous)throw Error('This extraction is no longer available.');
  const state=readJson<Record<string,any>>(user,'state.json',{});
  if(state.captureId===id){delete state.captureId;writeJson(user,'state.json',state);}
  if(capture){
    // The capture JSON owns the downloaded definition, greetings, embedded
    // portrait and lore. Do not report cancellation until this file is gone.
    // Persist cancellation first so a crash between these writes cannot resume it.
    const outcome=recordOutcome(user,{id:'capture-'+id,captureId:id,downloadTicket:capture.downloadTicket,name:captureDisplayName(capture),source:capture.source==='janitor-native'?'janitor':capture.source,status:'canceled'});
    unlinkSync(filePath(user,'captures/'+id+'.json'));bumpHistory(user);captureCache.update(user,rows=>rows.filter(row=>row.id!==id));
    return outcome;
  }
  return previous!;
}
