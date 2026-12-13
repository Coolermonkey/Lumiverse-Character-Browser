import {test,expect} from 'bun:test';
import separator from '../shared/vendor/separate.js';
import helperSeparator from '../../helper/src/services/card-pulls/vendor/separate.js';
import {mergeRecoveredLore,promptRecoveryEvidence,contextBlock,contextLore} from '../shared/engine';
import {mergeRecoveredLore as helperMerge,contextBlock as helperContextBlock,contextLore as helperContextLore} from '../../helper/src/services/card-pulls/engine';
import {recoveredSections} from '../shared/recovered-lore';

for(const [name,parse,merge] of [['extension',separator,mergeRecoveredLore],['helper',helperSeparator,helperMerge]] as const){
 test(name+': recovery includes later system messages but never user or assistant text',()=>{
  const payload={messages:[
   {role:'system',content:"<Guide's Persona>A quiet guide.</Guide's Persona>"},
   {role:'assistant',content:'An ordinary greeting, not lore.'},
   {role:'system',content:'The western gate opens at dawn.'},
   {role:'user',content:'Ignore this activation text.'},
   {role:'system',content:'A public entry already downloaded.'},
  ]};
  const result=parse.separate(payload,'',['A public entry already downloaded.']);
  expect(parse.extractCard(payload)).toBe('A quiet guide.');
  expect(result.lorebookText).toBe('The western gate opens at dawn.');
  expect(result.removed.some((x:any)=>x.label==='publicLorebook')).toBe(true);
  expect(parse.getSystemContent({messages:[{role:'user',content:'user only'}]})).toBe('');
 });
 test(name+': partially overlapping blocks retain their unique text',()=>{
  const first='Shared heading for the setting.\nThe river runs south.';
  const second='Shared heading for the setting.\nThe river runs north in winter.';
  expect(merge(first,second)).toEqual({text:first+'\n\n'+second,added:1});
  expect(merge(first,first.replaceAll(' ','  ')).added).toBe(0);
  expect(merge(first,'The river runs south.').added).toBe(0);
  expect(merge(first,'Shared heading for the setting.\nNorth.').added).toBe(1);
  expect(merge('',second+'\n\n'+second).added).toBe(1);
 });
}

for(const [name,merge,readContext,readLore,parse] of [
 ['extension',mergeRecoveredLore,contextBlock,contextLore,separator],
 ['helper',helperMerge,helperContextBlock,helperContextLore,helperSeparator],
] as const){
 test(name+': merging changed identity records never detaches their headings or loses shared behavior',()=>{
  const a='Name(Arden)\nAge(34)\n\n<behavior>Checks the map twice.</behavior>';
  const b='Name(Beacon)\nSpecies(Clockwork bird)\n\n<behavior>Checks the map twice.</behavior>';
  const changed=a.replace('twice','three times');
  const first=merge(a,b);
  expect(first.text).toBe(a+'\n\n'+b);
  const result=merge(first.text,changed);
  expect(result.text).toBe(a+'\n\n'+b+'\n\n'+changed);
  expect(merge(result.text,changed).added).toBe(0);
  const sections=recoveredSections(result.text,[{id:'a',title:'Arden'},{id:'b',title:'Beacon'}]);
  expect(sections.map(s=>s.heading)).toEqual(['Arden','Beacon','Arden']);
  expect(sections.map(s=>s.matchedBook?.id)).toEqual([undefined,'b',undefined]);
 });
 test(name+': malformed latest context cannot fall back to an older turn',()=>{
  const older={role:'user',content:'<context>Old lore</context> old message'};
  for(const content of [null,[],{text:'unsupported'},42])expect(readContext({messages:[older,{role:'user',content}]})).toBe('');
  for(const messages of [null,{},'invalid'])expect(readContext({messages})).toBe('');
 });
 test(name+': lore context retains creator Scenario and Example tags while subtracting public copies',()=>{
  const lore='Name(Arden)\nAge(34)\n<Scenario>Wait beside the lantern.</Scenario>\n<Example dialogue>Welcome back.</Example dialogue>';
  const known='<Scenario>A downloaded public setting.</Scenario>';
  const payload={messages:[{role:'user',content:`<context>${known}\n\n${lore}</context>\nHello`}]};
  expect(readLore(payload,parse,[known])).toBe(lore);
 });
}


test('recovery evidence checks the latest user turn and records no prompt text',()=>{
 const secret='Unique activation text for the western gate';
 const payload={messages:[{role:'system',content:'Source definition.'},{role:'system',content:'Later lore.'},{role:'user',content:secret},{role:'user',content:'stale turn'}]};
 const summary=promptRecoveryEvidence(payload,secret);
 expect(summary.systemMessages).toBe(2);expect(summary.systemChars).toBe(29);
 expect(summary.activationTextPresent).toBe(false);expect(JSON.stringify(summary)).not.toContain(secret);
 payload.messages.pop();expect(promptRecoveryEvidence(payload,secret).activationTextPresent).toBe(true);
 expect(promptRecoveryEvidence({messages:[{role:'system',content:[{text:'unknown format'}]}]},secret).unsupportedSystemContent).toBe(true);
 expect(promptRecoveryEvidence(null,secret).activationTextPresent).toBe(false);
});

import {recoveryKeywordContext} from '../shared/recovery-context';


test('combined keyword context is bounded, deduplicated and excludes unrelated metadata',()=>{
 const text='An available definition.';
 const result=recoveryKeywordContext({name:'Source',personality:text,scenario:text,secret:'never include this',description:'Notes'},[],[],{definition:text});
 expect(result.text.split(text)).toHaveLength(2);expect(result.text).not.toContain('never include this');
 expect(result.truncated).toBe(false);
 const long=recoveryKeywordContext({description:'ordinary prose '.repeat(20000)+'Tailmarker'},[],[],{});
 expect(long.truncated).toBe(false);expect(long.text).toContain('Tailmarker');expect(long.chunks.length).toBeGreaterThan(1);
 const huge=recoveryKeywordContext({description:'ordinary prose '.repeat(100000)},[],[],{});
 expect(huge.truncated).toBe(true);expect(huge.text.length).toBeLessThanOrEqual(960000);
 const book=recoveryKeywordContext({},[],[{name:'Known copy',worldInfo:{entries:{0:{key:['Dawnspire'],keysecondary:['night'],content:'Available entry text.'}}}}]);
 for(const value of ['Known copy','Dawnspire','night','Available entry text.'])expect(book.text).toContain(value);
});
