import {test,expect} from 'bun:test';
import {mkdtempSync,readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {writeExtractionDiagnostics} from '../shared/extraction-diagnostic-store';

test('diagnostic files are independent, immutable and leave no intermediate files',()=>{
 const dir=mkdtempSync(join(tmpdir(),'diagnostic-store-test-'));
 writeExtractionDiagnostics(dir,{runId:'one',outcome:'failed'});writeExtractionDiagnostics(dir,{runId:'two',outcome:'completed'});
 expect(()=>writeExtractionDiagnostics(dir,{runId:'one',outcome:'completed'})).toThrow('already recorded');
 expect(JSON.parse(readFileSync(join(dir,'extraction-diagnostics','one.json'),'utf8')).outcome).toBe('failed');
 expect(readdirSync(join(dir,'extraction-diagnostics')).sort()).toEqual(['one.json','two.json']);
});
test('diagnostic identifiers cannot escape the per-user archive directory',()=>{
 const dir=mkdtempSync(join(tmpdir(),'diagnostic-store-test-'));
 for(const runId of ['../other','..\\other','C:\\temp\\other','a/b','', 'x'.repeat(129)])expect(()=>writeExtractionDiagnostics(dir,{runId})).toThrow('Invalid diagnostic run');
 expect(readdirSync(dir)).toEqual([]);
});
