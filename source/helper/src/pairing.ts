import {version} from '../package.json';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
const digest=(value:string)=>createHash('sha256').update(value).digest('hex');
export function createPairing(directory:string,now=Date.now){
  mkdirSync(directory,{recursive:true,mode:0o700});const path=join(directory,'pairings.json');
  const rows:Record<string,{account:string;identity:string;createdAt:number}>=existsSync(path)?JSON.parse(readFileSync(path,'utf8')):{};
  let code=randomBytes(12).toString('hex'),expires=now()+600000,attempts=0;
  function save(){const tmp=path+'.tmp';writeFileSync(tmp,JSON.stringify(rows),{mode:0o600});renameSync(tmp,path);}
  return {
    code:()=>code,
    pair(input:any){
      if(!input||typeof input.code!=='string'||typeof input.identity!=='string'||!/^[a-zA-Z0-9:_-]{1,220}$/.test(input.identity))throw Error('Invalid pairing request');
      if(now()>expires||attempts>=10)throw Error('Pairing expired. Restart the helper to get a new code.');
      attempts++;
      if(!timingSafeEqual(Buffer.from(digest(input.code.trim())),Buffer.from(digest(code))))throw Error('Incorrect pairing code');
      const old=Object.entries(rows).find(([,row])=>row.identity===input.identity);
      const account=old?.[1].account||randomUUID(),token=randomBytes(32).toString('hex');
      if(old)delete rows[old[0]];
      rows[digest(token)]={account,identity:input.identity,createdAt:now()};save();
      code='';expires=0;return {token,account,protocol:1,version};
    },
    authenticate(token:string){if(!/^[a-f0-9]{64}$/.test(token))return null;return rows[digest(token)]?.account||null;},
    revoke(token:string){delete rows[digest(token)];save();},
  };
}
