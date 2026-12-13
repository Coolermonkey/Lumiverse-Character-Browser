import {janitorDownloadUrl} from '../shared/download-safety';
import {sourceHosts,sourceIds} from './sources';

const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

// History IDs identify local captures. The original site URL identifies the card.
export function historyCard(row:{name:string;source?:string;sourceUrl?:string}){
  if(typeof row.sourceUrl!=='string')return null;
  try{
    const url=new URL(row.sourceUrl);
    if(url.protocol!=='https:'||url.port||url.username||url.password)return null;
    const source=sourceIds.find(site=>sourceHosts[site]===url.hostname.replace(/^www\./,''));
    if(!source||row.source&&row.source!==source&&!(source==='janitor'&&row.source==='janitor-native'))return null;
    const origin='https://'+sourceHosts[source];
    if(source==='janitor'){
      const target=janitorDownloadUrl(origin+url.pathname);
      const id=target.slice(target.lastIndexOf('/')+1);
      return uuid.test(id)?{source,id,url:target,name:row.name}:null;
    }
    const prefix=source==='chub'?'/characters/':source==='saucepan'?'/companion/':'/characters/recent/';
    if(!url.pathname.startsWith(prefix))return null;
    const path=url.pathname.slice(prefix.length).replace(/\/$/,'');
    if(source==='chub'?!/^[\w.-]{1,150}\/[\w.-]{1,250}$/.test(path):!uuid.test(path))return null;
    return {source,path,id:path,name:row.name,url:origin+prefix+path};
  }catch{return null;}
}
