import {test,expect} from 'bun:test';
import {mkdtempSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createPairing} from '../src/pairing';
test('pairing is single-use, persists only token hashes, and survives restart',()=>{
 const dir=mkdtempSync(join(tmpdir(),'card-pulls-pair-')),auth=createPairing(dir);const code=auth.code();const pair=auth.pair({identity:'installation:user',code});
 expect(auth.authenticate(pair.token)).toBe(pair.account);expect(readFileSync(join(dir,'pairings.json'),'utf8')).not.toContain(pair.token);
 expect(createPairing(dir).authenticate(pair.token)).toBe(pair.account);
 expect(()=>auth.pair({identity:'installation:user',code})).toThrow();auth.revoke(pair.token);expect(auth.authenticate(pair.token)).toBeNull();
});
test('expired codes and unpaired identities do not gain access',()=>{
 let now=1;const auth=createPairing(mkdtempSync(join(tmpdir(),'card-pulls-pair-')),()=>now);now=600002;
 expect(()=>auth.pair({identity:'test',code:auth.code()})).toThrow('expired');expect(auth.authenticate('x'.repeat(64))).toBeNull();
});
