import {existsSync,mkdirSync,renameSync,unlinkSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';

/** Each attempt owns a separate immutable metadata report, including failed attempts. */
export function writeExtractionDiagnostics(directory:string,report:{runId:string;[key:string]:unknown}){
  if(!/^[a-zA-Z0-9_-]{1,128}$/.test(report.runId))throw Error('Invalid diagnostic run identifier.');
  const folder=join(directory,'extraction-diagnostics'),path=join(folder,report.runId+'.json');
  mkdirSync(folder,{recursive:true});
  if(existsSync(path))throw Error('This diagnostic run was already recorded.');
  const temporary=join(folder,report.runId+'.'+randomUUID()+'.tmp');
  try{
    writeFileSync(temporary,JSON.stringify(report),{flag:'wx',mode:0o600});
    if(existsSync(path))throw Error('This diagnostic run was already recorded.');
    renameSync(temporary,path);
  }finally{if(existsSync(temporary))unlinkSync(temporary);}
}
