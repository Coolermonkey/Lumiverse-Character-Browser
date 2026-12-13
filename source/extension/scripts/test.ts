import {resolve} from 'node:path';

const root=resolve(import.meta.dir,'../..');
// Keep the normal package command aligned with release validation. One legacy
// test needs a separately supplied private fixture and is run explicitly.
const testArgs=[
  'test','--preload',resolve(root,'checks/offline.ts'),
  '--test-name-pattern','^(?!supplied Axiom source roundtrips exactly through a saved response without execution$)',
  resolve(root,'extension/tests'),resolve(root,'helper/tests'),...process.argv.slice(2),
];
const child=Bun.spawn([process.execPath,...testArgs],{cwd:root,stdin:'inherit',stdout:'inherit',stderr:'inherit'});
process.exitCode=await child.exited;
