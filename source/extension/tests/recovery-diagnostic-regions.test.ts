import {expect,test} from 'bun:test';
import {diagnosticLoreRegions as regions} from '../shared/recovery-diagnostic-regions';
const msg=(role:string,content:unknown)=>({role,content});
const payload=(...messages:unknown[])=>({messages});
const texts=(value:ReturnType<typeof regions>)=>value.regions.map(r=>r.text);

test('only latest inserted context is evidence; submitted text, greeting and history are excluded',()=>{
 const result=regions(payload(msg('user','<context>old lore</context> older input'),msg('assistant','greeting body'),msg('user','<context>returned lore</context>\nactivation body')),'activation body');
 expect(texts(result)).toEqual(['returned lore']);expect(result.activationTextPresent).toBe(true);
});
test('literal submitted context cannot masquerade as returned lore',()=>{
 const submitted='<context>echoed entry body</context> activation';
 const result=regions(payload(msg('user',submitted)),submitted);
 expect(result.regions).toEqual([]);expect(result.warnings).toContain('context-echoes-submitted-input');
});
test('context requires submitted input outside the wrapper',()=>{
 const result=regions(payload(msg('user','<context>activation body</context> other')),'activation body');
 expect(result.regions).toEqual([]);expect(result.activationTextPresent).toBe(false);expect(result.warnings).toContain('context-input-unverified');
});
test('ordinary echoed body in user or assistant messages is never a region',()=>{
 expect(regions(payload(msg('user','entire original body'),msg('assistant','entire original body')),'body').regions).toEqual([]);
});
test('context keeps creator Scenario and Example content',()=>{
 const text='<Scenario>A location.</Scenario><Example dialogue>A greeting.</Example dialogue>';
 expect(texts(regions(payload(msg('user',`<context>${text}</context> trigger`)),'trigger'))).toEqual([text]);
});
test('malformed latest context never falls back to an older valid context',()=>{
 for(const latest of ['<context>unfinished trigger','<context broken>text</context> trigger','<context>outer <context>inner</context></context> trigger','<context>one</context><context>two</context> trigger','<context>one</context> trigger </context>']){
  const result=regions(payload(msg('user','<context>old</context> trigger'),msg('user',latest)),'trigger');
  expect(result.regions).toEqual([]);expect(result.warnings.length).toBeGreaterThan(0);
 }
});
test('leading whitespace is tolerated without finding contexts later in ordinary user input',()=>{
 expect(texts(regions(payload(msg('user',' \n<context>new lore</context> trigger')),'trigger'))).toEqual(['new lore']);
 expect(regions(payload(msg('user','ordinary <context>echo</context> trigger')),'trigger').regions).toEqual([]);
});
test('each system message is separate; its adjacent halves cannot create a full body',()=>{
 const result=regions(payload(msg('system','The silver bridge'),msg('system','opens at dawn.')),'');
 expect(texts(result)).toEqual(['The silver bridge','opens at dawn.']);
 expect(result.regions.some(r=>r.text.includes('The silver bridge opens at dawn.'))).toBe(false);
});
test('removing persona, scenario and example scaffolding preserves span barriers',()=>{
 const result=regions(payload(msg('system',"prefix <Guide's Persona>card body</Guide's Persona> middle <Scenario>setting</Scenario> tail <Example dialogs>example</Example dialogs> end")),'');
 expect(texts(result)).toEqual(['prefix','middle','tail','end']);
});
test('nested valid scaffolding is excluded as a whole',()=>{
 expect(texts(regions(payload(msg('system',"before <Guide's Persona>inside <Scenario>also card</Scenario></Guide's Persona> after")),''))).toEqual(['before','after']);
});
test('malformed scaffolding drops its message but not independent valid messages',()=>{
 for(const bad of ["<Guide's Persona>unfinished",'</Scenario>stray','<Scenario>wrong</Example dialogs>','<Scenario missing close','<Example dialogs>unterminated']){
  const result=regions(payload(msg('system',bad),msg('system','independent lore')),'');
  expect(texts(result)).toEqual(['independent lore']);expect(result.warnings).toContain('unmatched-scaffolding');
 }
});
test('normalized full known card blocks cannot count as system lore',()=>{
 const known='Card description goes here.\nA second field follows.';
 const result=regions(payload(msg('system','before Card  description goes here. A second field follows. after')),'',[known]);
 expect(texts(result)).toEqual(['before','after']);expect(result.warnings).toContain('known-card-text-removed');
});
test('known card lines are removed independently and never stitch adjacent lore fragments',()=>{
 const result=regions(payload(msg('system','The bridge\nCard description goes here.\nopens at dawn.')),'',['Card description goes here.\nOther card line.']);
 expect(texts(result)).toEqual(['The bridge','opens at dawn.']);
});
test('known identifiers are not removed from inside a longer identifier',()=>{
 expect(texts(regions(payload(msg('system','NorthAmberstoneRiverSouth')),'',['AmberstoneRiver']))).toEqual(['NorthAmberstoneRiverSouth']);
});
test('unsupported arrays and objects are reported without string coercion or fallback',()=>{
 for(const content of [[{type:'text',text:'secret body'}],{text:'secret body'},null,42]){
  const result=regions(payload(msg('user','<context>old</context> input'),msg('system',content),msg('user',content)),'input');
  expect(result.regions).toEqual([]);expect(result.unsupportedContent).toBe(true);expect(result.warnings).toContain('unsupported-message-content');
 }
});
test('invalid message container remains unknown',()=>{
 for(const p of [null,{}, {messages:'bad'}])expect(regions(p,'input').unsupportedContent).toBe(true);
});
test('message and character budgets are explicit rather than silently truncated',()=>{
 const many=regions({messages:Array.from({length:257},()=>msg('system','body'))},'');
 expect(many.regions).toEqual([]);expect(many.warnings).toContain('diagnostic-message-limit');
 const long=regions(payload(msg('system','x'.repeat(4_000_001))),'');
 expect(long.regions).toEqual([]);expect(long.warnings).toContain('diagnostic-character-limit');
});
test('region limits return no misleading partial evidence',()=>{
 const result=regions(payload(msg('system','lore <Scenario>card</Scenario>'.repeat(2050))),'');
 expect(result.regions).toEqual([]);expect(result.warnings).toContain('diagnostic-region-limit');
});
test('known-card matching limits are explicit and leave independent context evidence intact',()=>{
 const result=regions(payload(msg('system','ambiguous system'),msg('user','<context>trusted lore</context> trigger')),'trigger',['a'.repeat(262_145)]);
 expect(texts(result)).toEqual(['trusted lore']);expect(result.warnings).toContain('diagnostic-known-text-limit');
});
test('literal context syntax within submitted text is not a malformed outer wrapper',()=>{
 const input='Discuss the literal <context> syntax.';
 const result=regions(payload(msg('user',`<context>trusted lore</context> ${input}`)),input);
 expect(texts(result)).toEqual(['trusted lore']);expect(result.warnings).toEqual([]);
});
test('warnings contain static codes without source text',()=>{
 const result=regions(payload(msg('system','<Scenario>Secret marker 987')),'');
 expect(result.warnings.every(code=>/^[a-z]+(?:-[a-z]+)+$/.test(code))).toBe(true);
 expect(result.warnings.join(' ')).not.toContain('Secret');
});
