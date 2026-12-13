import {join} from 'node:path';
import {writeFileSync} from 'node:fs';
import {buildExtension} from '../extension/scripts/build-extension';
const results=await buildExtension();
writeFileSync(join(import.meta.dir,'build-result.json'),JSON.stringify(results,null,2));
console.log(JSON.stringify(results));
