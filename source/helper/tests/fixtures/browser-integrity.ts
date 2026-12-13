import {expect} from 'bun:test';
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {join,relative,isAbsolute,resolve} from 'node:path';
globalThis.fetch=async()=>{throw Error('Network forbidden');};
const {installVersioned}=await import('camoufox/dist/multiversion.js');
const {INSTALL_DIR}=await import('camoufox/dist/paths.js');
const rel=relative(resolve(process.env.INTEGRITY_FIXTURE_ROOT!),INSTALL_DIR);
if(rel.startsWith('..')||isAbsolute(rel))throw Error('Fixture cache escaped its temporary directory');
const AdmZip=(await import('adm-zip')).default;
const archive=new AdmZip();archive.addFile('fixture.txt',Buffer.from('browser fixture'));
const bytes=archive.toBuffer(),digest=createHash('sha256').update(bytes).digest('hex');
class FixtureFetcher{
 githubRepo='daijro/camoufox';version='0.0.1';build='fixture';verstr='0.0.1-fixture';url='https://invalid.test/fixture.zip';
 installedSha256=digest;installedInterface=1;
 get installedSha8(){return this.installedSha256.slice(0,8);}
 static async downloadFile(stream:any,_url:string){stream.write(bytes);}
}
const corrupt=new FixtureFetcher();corrupt.installedSha256='a'.repeat(64);
await expect(installVersioned(corrupt as any)).rejects.toThrow('Checksum mismatch');
const rejected=readdirSync(join(INSTALL_DIR,'browsers'),{recursive:true}).map(String);
expect(rejected.some(name=>name.endsWith('version.json')||name.endsWith('fixture.txt'))).toBe(false);
expect(await installVersioned(new FixtureFetcher() as any)).toBe(true);
const files=readdirSync(join(INSTALL_DIR,'browsers'),{recursive:true}).map(String);
const manifest=files.find(name=>name.endsWith('version.json'))!;expect(manifest).toBeDefined();
expect(JSON.parse(readFileSync(join(INSTALL_DIR,'browsers',manifest),'utf8')).sha256).toBe(digest);
expect(files.filter(name=>name.endsWith('fixture.txt'))).toHaveLength(1);
process.stdout.write('integrity fixture passed');
