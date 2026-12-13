import {test,expect} from 'bun:test';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {checkSharedMirrors,sharedMirrors} from '../scripts/shared-mirrors';

test('build guard detects divergent and missing copies; explicit sync preserves runtime exceptions',()=>{
  const root=mkdtempSync(join(tmpdir(),'card-pulls-mirrors-'));
  const source=join(root,'extension/shared'),target=join(root,'helper/src/services/card-pulls');
  mkdirSync(source,{recursive:true});mkdirSync(target,{recursive:true});
  try{
    writeFileSync(join(source,'common.ts'),'export const version=2;');
    writeFileSync(join(target,'common.ts'),'export const version=1;');
    writeFileSync(join(source,'new.ts'),'export const value=true;');
    writeFileSync(join(source,'store.ts'),'extension storage');
    writeFileSync(join(target,'store.ts'),'native storage');
    mkdirSync(join(source,'lore-tagger'));writeFileSync(join(source,'lore-tagger/tagger.ts'),'historical extension-only code');
    expect(()=>checkSharedMirrors(root)).toThrow('common.ts, new.ts');
    expect(sharedMirrors(root,true)).toEqual({checked:2,drift:['common.ts','new.ts']});
    expect(checkSharedMirrors(root)).toEqual({checked:2,drift:[]});
    expect(readFileSync(join(target,'store.ts'),'utf8')).toBe('native storage');
    expect(readFileSync(join(target,'common.ts'),'utf8')).toBe('export const version=2;');
  }finally{rmSync(root,{recursive:true,force:true});}
});
