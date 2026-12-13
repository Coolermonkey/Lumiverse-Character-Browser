import {expect,test} from 'bun:test';
import {fileURLToPath} from 'node:url';

test('safe fetch binds validated addresses and preserves TLS identity on Bun',()=>{
 const fixture=fileURLToPath(new URL('./fixtures/safe-fetch-addresses.ts',import.meta.url));
 const certificate=fileURLToPath(new URL('./fixtures/safe-fetch-test-cert.pem',import.meta.url));
 const result=Bun.spawnSync([process.execPath,fixture],{env:{...process.env,NODE_EXTRA_CA_CERTS:certificate},timeout:20000,stdout:'pipe',stderr:'pipe'});
 expect({exitCode:result.exitCode,stderr:result.stderr.toString()}).toEqual({exitCode:0,stderr:''});
 expect(result.stdout.toString()).toContain('TLS SNI and certificate rejection passed');
},25000);
