import {captureDisplayName} from './model';
import {downloadedCardKey} from './downloaded-cards';
import * as fs from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';

type Summary={downloadKey?:string;id:string;name:string;ts:number;source?:string;sourceUrl?:string;corrupt?:boolean;noticeCount?:number;downloadTicket?:string;queuedAt?:number};
export type ExtractionOutcome={id:string;name:string;source:string;ts:number;status:'canceled'|'download-failed';captureId?:string;downloadTicket?:string};
export function captureSummary(id:string,capture:any):Summary{
  const source=['chub','saucepan','datacat'].includes(capture.source)?capture.source:'janitor';
  const downloadKey=capture.ready===true?downloadedCardKey(source,{sourceId:capture.sourceId,chubPath:capture.chubPath,sourceUrl:capture.sourceUrl}):null;
  return {...(downloadKey?{downloadKey}:{}),id,name:captureDisplayName(capture),ts:capture.createdAt||0,source,noticeCount:Array.isArray(capture.notices)?capture.notices.length:0,...(capture.sourceUrl!==undefined&&{sourceUrl:capture.sourceUrl}),...(capture.downloadTicket!==undefined&&{downloadTicket:capture.downloadTicket}),...(capture.queuedAt!==undefined&&{queuedAt:capture.queuedAt})};
}
export function newestCapture(a:Summary,b:Summary){return b.ts-a.ts||(a.id<b.id?-1:a.id>b.id?1:0);}
export function withReceipt(value:Summary,receipt:any){
  const status=receipt?.status||'ready';
  return {...value,status,ts:status==='done'&&Number.isFinite(receipt.finishedAt)?receipt.finishedAt:value.ts};
}

export function extractionTimeline(captures:(Summary&{status?:string})[],outcomes:ExtractionOutcome[],activeIds:Set<string>){
  const canceled=new Map(outcomes.filter(row=>row.captureId).map(row=>[row.captureId,row]));
  const rows=captures.map(card=>{
    const outcome=canceled.get(card.id);
    return outcome&&card.status==='ready'?{...card,status:'canceled',ts:outcome.ts}:card;
  });
  const present=new Set(captures.map(card=>card.id));
  return [...rows,...outcomes.filter(row=>row.captureId?!present.has(row.captureId):!activeIds.has(row.id)).map(row=>({...row,id:row.captureId||row.id,reviewable:false}))].sort((a,b)=>b.ts-a.ts);
}
// Retain only small list fields, never definitions, greetings or base64 avatars.
// Async reads avoid blocking the chat server on a large extraction archive.
export function createCaptureListing(io=fs){
  type Cached={stamp:string;version?:number;summary:Summary};
  const pending=new Map<string,Promise<(Summary&{status?:string})[]>>();
  async function summary(directory:string,id:string,index:Record<string,Cached>):Promise<Summary>{
    const path=join(directory,'captures',id+'.json');
    try{
      const stat=await io.stat(path,{bigint:true});
      const stamp=stat.mtimeNs+':'+stat.ctimeNs+':'+stat.size;
      const saved=index[id];
      if(saved?.version===3&&saved.stamp===stamp&&saved.summary?.id===id&&typeof saved.summary.name==='string')return saved.summary;
      const capture=JSON.parse(await io.readFile(path,'utf8'));
      const value=captureSummary(id,capture);
      index[id]={stamp,version:3,summary:value};
      return value;
    }catch{return {id,name:'Unreadable capture',ts:0,corrupt:true};}
  }
  async function list(directory:string){
    let files:string[];
    try{files=await io.readdir(join(directory,'captures'));}
    catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return [];throw e;}
    const ids=files.filter(file=>/^[a-zA-Z0-9_-]+\.json$/.test(file)).map(file=>file.slice(0,-5));
    const indexFile=join(directory,'history-index-v1.json');
    let index:Record<string,Cached>=Object.create(null);
    let before='';
    try{before=await io.readFile(indexFile,'utf8');index=Object.assign(Object.create(null),JSON.parse(before));}catch{/* Rebuild a missing or interrupted index from the captures. */}
    const live=new Set(ids);for(const id of Object.keys(index))if(!live.has(id))delete index[id];
    const result:(Summary&{status?:string})[]=[];
    // Bound parallel reads of captures containing large embedded images.
    for(let offset=0;offset<ids.length;offset+=2){
      const batch=await Promise.all(ids.slice(offset,offset+2).map(async id=>{
        const value=await summary(directory,id,index);if(value.corrupt)return {...value};
        try{return withReceipt(value,JSON.parse(await io.readFile(join(directory,'imports',id+'.json'),'utf8')));}
        catch(e){return {...value,status:(e as NodeJS.ErrnoException).code==='ENOENT'?'ready':'review'};}
      }));
      result.push(...batch);
    }
    const next=JSON.stringify(index);
    if(next!==before){
      const tmp=indexFile+'.'+randomUUID()+'.tmp';
      try{await io.writeFile(tmp,next);await io.rename(tmp,indexFile);}catch{await io.unlink(tmp).catch(()=>{});}
    }
    return result.sort(newestCapture);
  }
  return (directory:string)=>{
    const existing=pending.get(directory);if(existing)return existing;
    const task=list(directory).finally(()=>pending.delete(directory));
    pending.set(directory,task);return task;
  };
}
