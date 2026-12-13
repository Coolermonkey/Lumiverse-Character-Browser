import {test,expect,afterEach} from 'bun:test';
import browser from '../shared/vendor/browser.js';
import {mkdtempSync,writeFileSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const previous=process.env.CARD_PULLS_BROWSER;
afterEach(()=>{if(previous===undefined)delete process.env.CARD_PULLS_BROWSER;else process.env.CARD_PULLS_BROWSER=previous;});
test('Camoufox is the sole engine and obsolete or misspelled settings fail clearly',()=>{
 delete process.env.CARD_PULLS_BROWSER;expect(browser.browserChoice()).toBe('camoufox');expect(browser.profileDirectory('fixture')).toBe(join('fixture','browser-camoufox'));
 process.env.CARD_PULLS_BROWSER='chromium';expect(()=>browser.profileDirectory('fixture')).toThrow('Camoufox only');
 process.env.CARD_PULLS_BROWSER='typo';expect(()=>browser.profileDirectory('fixture')).toThrow('No browser');
});
test('Camoufox identity survives relaunch without reading or copying credentials',()=>{
 const dir=mkdtempSync(join(tmpdir(),'card-identity-'));let calls=0;
 const generate=()=>{calls++;return {navigator:{platform:'Win32'},screen:{width:1920}};};
 const first=browser.savedPreset(dir,generate);expect(browser.savedPreset(dir,generate)).toEqual(first);expect(calls).toBe(1);
 const file=join(dir,'card-pulls-identity.json');writeFileSync(file,'corrupt');expect(()=>browser.savedPreset(dir,generate)).toThrow('unreadable');expect(readFileSync(file,'utf8')).toBe('corrupt');
});
test('failed interception closes the check tab and rejects before a source navigation',async()=>{
 let closed=false,removed=false;
 await expect(browser.verifyInterception({newPage:async()=>({goto:async()=>{throw Error('DNS failure');},close:async()=>{closed=true;}}),route:async()=>{},unroute:async()=>{removed=true;}})).rejects.toThrow('before contacting the source site');
 expect(closed).toBe(true);expect(removed).toBe(true);
});
test('a missing Camoufox network guard fails startup even if HTTP interception works',async()=>{
 process.env.CARD_PULLS_BROWSER='camoufox';let closed=false;
 const page={goto:async(url:string)=>({text:async()=>url.split('/').at(-1)}),locator:()=>({getAttribute:async()=>null}),close:async()=>{closed=true;}};
 await expect(browser.verifyInterception({newPage:async()=>page,route:async()=>{},unroute:async()=>{}})).rejects.toThrow('startup check');expect(closed).toBe(true);
});
