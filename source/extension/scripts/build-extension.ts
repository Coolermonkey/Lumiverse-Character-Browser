import {join,resolve} from 'node:path';
import {mkdirSync,cpSync,readFileSync,writeFileSync} from 'node:fs';
import {checkSharedMirrors} from './shared-mirrors';

const root=resolve(import.meta.dir,'../..');

/** Package builds and release checks share the same complete build. */
export async function buildExtension(out=join(root,'extension/dist')){
  // Bun 1.4 emits source markers relative to cwd even with an explicit root.
  // Normalize it so package/release builds match and retired-code checks agree.
  out=resolve(out);
  const previousDirectory=process.cwd();
  process.chdir(root);
  try{
  checkSharedMirrors(root);
  mkdirSync(out,{recursive:true});
  const jobs=[
    {name:'backend.js',entry:'extension/src/backend.ts',target:'bun'},
    {name:'frontend.js',entry:'extension/src/frontend.ts',target:'browser'},
    {name:'native-service.js',entry:'helper/src/native-service.ts',target:'bun'},
    {name:'native-runner.mjs',entry:'helper/src/native-entry.ts',target:'bun'},
    {name:'native-browser-worker.mjs',entry:'helper/src/native-browser-worker.ts',target:'bun'},
  ] as const;
  const results=[];
  for(const job of jobs){
    const result=await Bun.build({root,entrypoints:[join(root,job.entry)],outdir:out,target:job.target,format:'esm',naming:job.name,external:['camoufox','playwright','playwright-core','./native-service.js']});
    if(!result.success)throw new AggregateError(result.logs,'Build failed: '+job.name);
    results.push({name:job.name,success:true,logs:result.logs.map(String),bytes:result.outputs.reduce((n,v)=>n+v.size,0)});
  }
  cpSync(join(root,'helper/src/services/card-pulls/vendor/retrieval-guard'),join(out,'native-assets/retrieval-guard'),{recursive:true});
  // Bun's CommonJS __dirname shim otherwise embeds the source checkout path.
  const servicePath=join(out,'native-service.js'),service=readFileSync(servicePath,'utf8');
  const vendorPaths=[...service.matchAll(/var __dirname = ("(?:[^"\\]|\\.)*");/g)].filter(match=>JSON.parse(match[1]).replace(/\\/g,'/').endsWith('/services/card-pulls/vendor'));
  if(vendorPaths.length!==1)throw Error('Review native-service browser guard packaging: expected one vendor path.');
  const portable=service.replace(vendorPaths[0][0],'var __dirname = import.meta.dir + "/native-assets";');
  if(/"[A-Z]:\\\\/.test(portable))throw Error('Unexpected absolute source path remains in native-service.');
  writeFileSync(servicePath,portable);
  // Historical source/tests remain; retired implementations must not ship.
  const forbidden=[
    'datacat-connector.js','DATACAT_CLIENT_ID =','spindle:datacat_client_v1:',
    '// helper/src/services/card-pulls/engine.ts','// extension/shared/engine.ts',
    'function planRecoveryFollowUp(','function planRecoveryThirdPass(',
    'function planEvidenceRecovery(','function createAssistBroker(',
    'function createRecoveryAssistHost(','function createRecoveryAssistPanel(',
    'function createLoreRecoveryPanel(','function prepareCrossPassageAssist(',
    'function assistCrossPassageRecovery(','function extractKeywords(',
  ];
  for(const job of jobs){
    const bundled=readFileSync(join(out,job.name),'utf8');
    for(const marker of forbidden)if(bundled.includes(marker))throw Error('Retired extraction implementation remains in '+job.name+': '+marker);
  }
  results.find(result=>result.name==='native-service.js')!.bytes=Buffer.byteLength(portable);
  return results;
  }finally{process.chdir(previousDirectory);}
}
