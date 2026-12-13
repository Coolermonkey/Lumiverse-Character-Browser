import {writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {buildExtension} from './build-extension';
const results=await buildExtension();
writeFileSync(resolve(import.meta.dir,'../../checks/build-result.json'),JSON.stringify(results,null,2));
console.log(JSON.stringify(results));
