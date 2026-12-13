import {expect,test} from 'bun:test';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname,basename,resolve} from 'node:path';
test('real legacy vault migration removes only confirmed site entries and native writes stay out of the vault',()=>{
 const root=mkdtempSync(join(tmpdir(),'card-pulls-credential-vault-'));
 try{
  const result=spawnSync(process.execPath,[resolve(import.meta.dir,'fixtures/credential-vault.ts')],{encoding:'utf8',timeout:15000,env:{...process.env,CARD_PULLS_DATA_DIR:root}});
  expect(result.error).toBeUndefined();expect(result.status,result.stderr).toBe(0);expect(result.stdout).toBe('vault migration passed');
 }finally{if(dirname(root)!==resolve(tmpdir())||!basename(root).startsWith('card-pulls-credential-vault-'))throw Error('Unexpected fixture directory');rmSync(root,{recursive:true,force:true});}
});
