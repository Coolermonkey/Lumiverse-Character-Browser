import { expect, test } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { NativeExtractor, contextBlock, contextLore, promptRecoveryEvidence } from '../src/services/card-pulls/engine';
import { parseCatalog } from '../src/services/card-pulls/catalog';
import { janitorPageInfo } from '../src/services/card-pulls/page-info';
import { context } from '../src/services/card-pulls/download-context';
import data from '../src/services/card-pulls/vendor/character-data.js';
import publicLore from '../src/services/card-pulls/vendor/publiclore.js';
import separator from '../src/services/card-pulls/vendor/separate.js';
import waiterModule from '../src/services/card-pulls/vendor/captureWaiter.js';

const id = '11111111-1111-1111-1111-111111111111', url = 'https://janitorai.com/characters/' + id;
const flags = { is_public: true, is_code_public: true };
const ref = (id: string) => ({ ...flags, type: 'lorebook', id, title: id });
const card = { id, name: 'West Gate', showdefinition: true, personality: 'A gatekeeper.', first_message: 'Hello.',
  description: 'Cast:\n- Talarin: Keeper of the West Gate.\n\nTalarin returns to the gate. A guard greets Talarin.', scripts: [ref('keepers')] };
type Response = { status: number; body?: any };
const script = (id: string, body?: any, status = 200): Response => ({ status, body: body === undefined ? undefined : { ...flags, id, script: body } });
// Prompts JanitorAI would assemble for this card: one with the definition hidden from
// the metadata, one with it public, each with a single opening message.
const system = (definition: string, extra = '') => `<West Gate's Persona>${definition}</West Gate's Persona><Scenario>A gate scenario.</Scenario>${extra}`;
const hiddenPrompt = { messages: [{ role: 'system', content: system('A hidden definition.') }, { role: 'assistant', content: 'Hello.' }] };
const publicPrompt = { messages: [{ role: 'system', content: "<West Gate's Persona>A gatekeeper.</West Gate's Persona>" }, { role: 'assistant', content: 'Hello.' }] };

async function fixture(meta: any, responses: Record<string, Response>, run: (engine: NativeExtractor, calls: string[], dir: string) => Promise<void>) {
  const dir=await mkdtemp(join(tmpdir(),'public-janitor-')), calls:string[]=[];
  const page={goto:async()=>({status:()=>200}),evaluate:async (_fn:unknown,{u}:{u:string})=>{
    calls.push(u);
    if(u.startsWith('https://janitorai.com/scripts/'))return {status:200,body:''};
    const prefix='https://janitorai.com/hampter/script/';
    if(!u.startsWith(prefix))throw Error('Unexpected request');
    const response=responses[u.slice(prefix.length)];
    if(!response)throw Error('Unexpected book');
    return {status:response.status,body:JSON.stringify(response.body??null)};
  }};
  class Browser {
    async withBrowser(fn:any){return fn({pages:()=>[page]});}
  }
  const engine=new NativeExtractor(dir, {data,publicLore,
    capture:{BrowserManager:Browser,requireLogin:async()=>{},getAvatarUrl:async()=>''},
    trigger:{fetchCharacter:async()=>{calls.push('metadata');return meta;}},
  });
  try {await run(engine,calls,dir);} finally {await rm(dir,{recursive:true,force:true});}
}
// A card that needs the prompt capture. The fake browser can send chat messages;
// each send is answered with the next prompt unless sendError is set.
async function captureFixture(meta: any, responses: Record<string, Response>, prompts: any[],
  run: (engine: NativeExtractor, calls: string[], dir: string, sent: string[]) => Promise<void>, sendError = false) {
  const dir=await mkdtemp(join(tmpdir(),'public-janitor-')), calls:string[]=[], sent:string[]=[];
  let onCapture:(record:any)=>void=()=>{};
  const page={url:()=>url,goto:async()=>({status:()=>200}),waitForTimeout:async()=>{},evaluate:async (_fn:unknown,arg:any)=>{
    // The chat page is checked for a rendered editor before anything is sent.
    if(!arg)return {title:'Chat',body:'rendered',editors:1};
    calls.push(arg.u);
    if(arg.u.startsWith('https://janitorai.com/scripts/'))return {status:200,body:''};
    const prefix='https://janitorai.com/hampter/script/';
    if(!arg.u.startsWith(prefix))throw Error('Unexpected request');
    const response=responses[arg.u.slice(prefix.length)];
    if(!response)throw Error('Unexpected book');
    return {status:response.status,body:JSON.stringify(response.body??null)};
  }};
  class Browser {
    constructor(opts:any){onCapture=opts.onCapture;}
    async withBrowser(fn:any){return fn({pages:()=>[page],newPage:async()=>page});}
    setPersonaOverride(){}
  }
  const engine=new NativeExtractor(dir, {data,publicLore,separator,waiterModule,
    capture:{BrowserManager:Browser,requireLogin:async()=>{},getAvatarUrl:async()=>''},
    trigger:{fetchCharacter:async()=>{calls.push('metadata');return meta;},
      createChat:async()=>{calls.push('createChat');return 'chat';},
      getCaptureChat:async()=>({id:'chat',greeting:{id:'first',text:'Hello.'}}),
      sendMessage:async(_page:unknown,text:string)=>{sent.push(text);if(sendError)throw Error('Send failed');const prompt=prompts[sent.length-1];onCapture({payload:typeof prompt==='function'?prompt(text):prompt});},
      deleteChat:async()=>{calls.push('deleteChat');return true;}},
    profiles:{setRecoveryPath(){},enterExtractionMode:async()=>({dummyServerId:'dummy'}),
      getApiSettings:async()=>({settings:{selected_proxy_config_id:'dummy',source:'proxy',generation_settings:{context_length:0}}}),
      restoreProfile:async()=>{calls.push('restore');}},
    personas:{createPersona:async()=>({id:'persona',name:'{{user}}'}),deletePersona:async()=>{calls.push('deletePersona');return true;}},
  });
  try {await run(engine,calls,dir,sent);} finally {await rm(dir,{recursive:true,force:true});}
}
const extract=(engine:NativeExtractor)=>engine.extract(url,()=>{},true);
const keepsAccountTidy=(calls:string[])=>{for(const step of ['createChat','deleteChat','deletePersona','restore'])expect(calls).toContain(step);};

test('Browse lists a private definition. Preview identifies it; Extract reads the public books and captures the definition in a temporary chat.',async()=>{
  const privateCard={...card,showdefinition:false};
  const blob=JSON.stringify({ catalog:{pageSize:3,characters:[privateCard,{...card,id:id.replaceAll('1','2')}]} });
  const html='<script>window.mbxM.push(JSON.parse('+JSON.stringify(blob)+'))</script>';
  expect(parseCatalog(html,1).cards.map(c=>c.publicDefinition)).toEqual([false,true]);
  const preview=janitorPageInfo(privateCard,url,[]);
  expect(preview.definitionPublic).toBe(false);expect(preview.definitionHtml).toBe('');
  const entry={key:['Gate'],content:'At dawn.',order:3};
  await captureFixture(privateCard,{keepers:script('keepers',[entry])},[hiddenPrompt,hiddenPrompt],async(engine,calls,_,sent)=>{
    const result=await extract(engine);
    expect(result.captured).toBe(true);expect(result.ready).toBe(true);
    expect(result.character).toMatchObject({name:'West Gate',description:'A hidden definition.',scenario:'A gate scenario.',definitionSource:'reconstructed',firstMessage:'Hello.'});
    expect(result.books.map((b:any)=>b.id)).toEqual(['public:keepers']);
    expect(result.books[0].worldInfo.entries[0]).toMatchObject(entry);
    expect(sent).toEqual(['.','West Gate\n\nA hidden definition.\n\nA gate scenario.\n\nHello.']);
    keepsAccountTidy(calls);
  });
});

test('an unconfirmed or empty definition is captured too; a definition the metadata carries is taken as is, and a different character is refused',async()=>{
  for(const patch of [{showdefinition:undefined},{personality:''}] as const)
    await captureFixture({...card,...patch},{keepers:script('keepers',[])},[hiddenPrompt,hiddenPrompt],async engine=>{
      const result=await extract(engine);expect(result.captured).toBe(true);expect(result.character.definitionSource).toBe('reconstructed');
    });
  // An unlisted card still hands its definition to the signed-in account.
  await fixture({...card,is_public:false},{keepers:script('keepers',[])},async engine=>{
    const result=await extract(engine);expect(result.captured).toBe(false);
    expect(result.character).toMatchObject({description:'A gatekeeper.',definitionSource:'janitor'});
  });
  await fixture({...card,id:id.replaceAll('1','2')},{},async(engine,calls)=>{
    await expect(extract(engine)).rejects.toThrow('different character');expect(calls).toEqual(['metadata']);
  });
});

test('the normal download preserves primary text, ordering, settings and intentionally empty books',async()=>{
  const entry={key:['Gate'],content:'  At dawn.\n',disable:true,order:77};
  await fixture({...card,scripts:[ref('keepers'),ref('empty')]},{
    keepers:{status:200,body:{...flags,id:'keepers',script:[entry]}},empty:{status:200,body:{...flags,id:'empty',script:[]}}
  },async engine=>{
    const result=await extract(engine);
    expect(result.ready).toBe(true);expect(result.character.firstMessage).toBe('Hello.');
    expect(result.books.map((b:any)=>b.id)).toEqual(['public:keepers','public:empty']);
    expect(result.books[0].worldInfo.entries[0]).toMatchObject(entry);
    expect(result.books[1].worldInfo.entries).toEqual({});expect(result.notices).toEqual([]);
  });
});

test('a confirmed public 404 recovers only same-book verbatim matches from this user’s saved capture',async()=>{
  await captureFixture(card,{keepers:{status:404}},[publicPrompt],async(engine,_,dir)=>{
    const entry={key:['Talarin'],content:'  An original line.\n',disable:true,order:77};
    await mkdir(join(dir,'captures'));
    await writeFile(join(dir,'captures','edition.json'),JSON.stringify({source:'janitor-native',books:[
      {id:'public:keepers',kind:'public',worldInfo:{entries:[entry,{key:['Other'],content:'Mentions Talarin.'}]}},
      {id:'public:other',kind:'public',worldInfo:{entries:[{...entry,content:'Wrong book.'}]}},
    ]}));
    const result=await extract(engine);
    expect(result.books).toHaveLength(1);const book=result.books[0];
    expect(Object.values(book.worldInfo.entries)).toEqual([entry]);expect(book.kind).toBe('public-partial');
    expect(book.recovery).toMatchObject({captureId:'edition',matchedKeys:['Talarin']});
    expect(result.notices.join(' ')).toContain('completeness unknown');
  });
});

test('a missing public book is offered to the prompt capture and the good sibling is kept',async()=>{
  await captureFixture({...card,scripts:[ref('keepers'),ref('empty')]},{keepers:{status:404},empty:script('empty',[])},[publicPrompt],async(engine,calls,dir,sent)=>{
    const result=await extract(engine);
    expect(result.books.map((b:any)=>b.id)).toEqual(['public:empty']);expect(result.captured).toBe(true);
    // One turn carries the card text and the keywords ranked from the card.
    expect(sent).toHaveLength(1);expect(sent[0].startsWith('West Gate\n\nA gatekeeper.\n\nHello.')).toBe(true);expect(sent[0]).toContain('Talarin');
    expect(result.notices.join(' ')).toContain('keepers: full entries were unavailable (HTTP 404). Prompt recovery was attempted');
    expect(result.notices.join(' ')).toContain('No additional lore text was recovered');
    expect(result.notices.join(' ')).not.toContain('was omitted');
  });
});

test('a partial public response keeps the readable current rows and no drafts',async()=>{
  const entry={key:['Other'],content:'  Readable.\n',order:5};
  await fixture(card,{keepers:{status:200,body:{...flags,id:'keepers',script:[entry,{content:''}]}}},async engine=>{
    const result=await engine.extract(url,()=>{});expect(result.books[0].kind).toBe('public-partial');
    expect(result.books[0].worldInfo.entries[0]).toMatchObject(entry);
    expect(Object.keys(result.books[0].worldInfo.entries)).toHaveLength(1);
  });
});

test('private attachment flags allow the lookup; unavailable content still needs manual recovery and rate limits stop the job',async()=>{
  await captureFixture({...card,scripts:[ref('keepers'),{...ref('keepers'),is_code_public:false}]},{keepers:{status:403}},[publicPrompt],async(engine,calls,dir,sent)=>{
    const result=await extract(engine);
    expect(result.books).toEqual([]);expect(result.captured).toBe(true);expect(sent).toHaveLength(1);
    expect(calls).toContain('https://janitorai.com/hampter/script/keepers');
    expect(result.notices.join(' ')).toContain('keepers: full entries were unavailable (HTTP 403). Prompt recovery was attempted');
  });
  await fixture(card,{keepers:{status:429}},async engine=>{
    await expect(context.run({source:'janitor',canceled:()=>false,active:true,pending:[]},()=>extract(engine))).rejects.toMatchObject({status:429});
  });
});

test('a closed lorebook on a public card receives the card text and its keywords, and activated text is kept as partial lore',async()=>{
  const lore='Talarin keeps the west gate at night.';
  await captureFixture({...card,scripts:[{...ref('keepers'),is_public:false},ref('empty')]},{keepers:{status:403},empty:script('empty',[])},
    [{messages:[{role:'system',content:"<West Gate's Persona>A gatekeeper.</West Gate's Persona>\n"+lore},{role:'assistant',content:'Hello.'}]}],
    async(engine,calls,_,sent)=>{
      const result=await extract(engine);
      expect(result.books.map((b:any)=>[b.id,b.kind])).toEqual([['public:empty','public'],['raw','raw']]);
      expect(result.books[1].worldInfo.entries[0].content).toBe(lore);
      expect(result.character).toMatchObject({description:'A gatekeeper.',definitionSource:'janitor'});
      expect(sent).toHaveLength(1);expect(sent[0].startsWith('West Gate\n\nA gatekeeper.\n\nHello.\n\n')).toBe(true);expect(sent[0]).toContain('Talarin');
      expect(result.notices.join(' ')).toContain("keywords from the combined card details were offered to the lorebooks.");
      expect(result.notices.join(' ')).not.toContain('was omitted');
      keepsAccountTidy(calls);
    });
});

test('a hidden definition is collected before compiling recovery keywords',async()=>{
  const closed={...ref('keepers'),is_public:false};
  await captureFixture({...card,showdefinition:false,scripts:[closed]},{keepers:{status:403}},[hiddenPrompt,
    {messages:[{role:'system',content:system('A hidden definition.','\nTalarin keeps the west gate at night.')},{role:'assistant',content:'Hello.'}]}],
    async(engine,calls,_,sent)=>{
      const result=await extract(engine);
      expect(result.character).toMatchObject({description:'A hidden definition.',definitionSource:'reconstructed'});
      expect(result.books.map((b:any)=>b.id)).toEqual(['raw']);
      // The first turn collects the definition; the second adds compiled keywords.
      expect(sent).toHaveLength(2);expect(sent[0]).toBe('.');expect(sent[1]).toContain('Talarin');
      expect(sent[1].startsWith('West Gate\n\nA hidden definition.\n\nA gate scenario.\n\nHello.')).toBe(true);
      expect(result.notices.join(' ')).toContain("keywords from the combined card details were offered to the lorebooks");
      keepsAccountTidy(calls);
    });
});

test('a failed capture keeps a public card with its downloaded books',async()=>{
  await captureFixture({...card,scripts:[{...ref('keepers'),is_public:false}]},{keepers:{status:403}},[],async(engine,calls)=>{
    const result=await extract(engine);
    expect(result.captured).toBe(false);expect(result.ready).toBe(true);expect(result.character.description).toBe('A gatekeeper.');
    expect(result.notices.join(' ')).toContain('Prompt recovery could not run. Send failed');
    expect(result.notices.join(' ')).toContain('keepers was omitted. Access was denied.');
    keepsAccountTidy(calls);
  },true);
});

test('a failed capture of a hidden definition fails the extraction and still restores the account',async()=>{
  await captureFixture({...card,showdefinition:false,scripts:[]},{},[],async(engine,calls)=>{
    await expect(extract(engine)).rejects.toThrow('Send failed');
    keepsAccountTidy(calls);
  },true);
});

// JanitorAI no longer puts activated lorebook entries in the system message. It
// folds them into the latest user message, ahead of the earlier turn and the
// text just sent, inside a <context> block.
const publicEntry='The public entry describes the west gate at dawn.',privateEntry='The hidden order of the lantern meets below the keep.';
const withContext=(prompt:any,sent:string)=>({messages:[...prompt.messages,{role:'user',content:`<context>\n${publicEntry}\n\n${privateEntry}\n</context>\n\n{{{user}}}: ${sent}`}]});
const closedAndOpen=[{...ref('keepers'),is_public:false},ref('open')],openBook={keepers:{status:403},open:script('open',[{key:['gate'],content:publicEntry}])};

test('contextBlock reads only the <context> block at the top of the latest user turn',()=>{
  const payload={messages:[{role:'user',content:'<context>\nAn older turn.\n</context>\n\n{{{user}}}: .'},{role:'assistant',content:'Hello.'},
    {role:'user',content:'<context>\nPublic entry text.\n\nPrivate entry text.\n</context>\n\n{{{user}}}: .\n\ncard'}]};
  expect(contextBlock(payload)).toBe('Public entry text.\n\nPrivate entry text.');
  // A card that merely mentions the tag is not a lore block.
  expect(contextBlock({messages:[{role:'user',content:'The card mentions <context> in passing.'}]})).toBe('');
  expect(contextLore(payload,separator,['Public entry text.'])).toBe('Private entry text.');
});

test('the activation-text check sees through the folded user turn',()=>{
  const payload={messages:[{role:'system',content:'Prompt.'},{role:'user',content:'<context>\nLore entry text.\n</context>\n\n{{{user}}}: .\n\nThe card text that was sent.'}]};
  expect(promptRecoveryEvidence(payload,'The card text that was sent.').activationTextPresent).toBe(true);
  expect(promptRecoveryEvidence(payload,'.').activationTextPresent).toBe(true);
  expect(promptRecoveryEvidence(payload,'Text that was never sent.').activationTextPresent).toBe(false);
});

test('a hidden card recovers lore folded into the user turn, with the public entry subtracted',async()=>{
  // Echo each actual submitted turn, including compiled recovery keywords.
  // A static card-only turn cannot confirm activation of the longer message.
  const folded=(sent:string)=>withContext(hiddenPrompt,sent);
  await captureFixture({...card,showdefinition:false,scripts:closedAndOpen},openBook,[folded,folded],async(engine,calls)=>{
    const result=await extract(engine);
    expect(result.character).toMatchObject({description:'A hidden definition.',definitionSource:'reconstructed'});
    expect(result.books.map((b:any)=>[b.id,b.kind])).toEqual([['public:open','public'],['raw','raw']]);
    expect(result.books[1].worldInfo.entries[0].content).toBe(privateEntry);
    // The check finds the public entry in the block and accounts for the rest.
    expect(result.notices.join(' ')).toContain('Lorebook check — "open": 1 entry. 1 was in the prompt');
    expect(result.notices.join(' ')).toContain(`1 public entry in the prompt matched its public copy; ${privateEntry.length} characters in the prompt match no public entry.`);
    keepsAccountTidy(calls);
  });
});

test('a public card recovers lore folded into the user turn, with the public entry subtracted',async()=>{
  const folded=withContext(publicPrompt,'West Gate\n\nA gatekeeper.\n\nHello.');
  await captureFixture({...card,scripts:closedAndOpen},openBook,[folded],async(engine,calls,_dir,sent)=>{
    const result=await extract(engine);
    expect(sent).toHaveLength(1);expect(result.captured).toBe(true);
    expect(result.books.map((b:any)=>b.kind)).toEqual(['public','raw']);
    expect(result.books[1].worldInfo.entries[0].content).toBe(privateEntry);
    expect(result.character).toMatchObject({description:'A gatekeeper.',definitionSource:'janitor'});
    keepsAccountTidy(calls);
  });
});

test('a card without a <context> block recovers nothing from the user turn',async()=>{
  await captureFixture({...card,showdefinition:false,scripts:[]},{},[hiddenPrompt,hiddenPrompt],async engine=>{
    const result=await extract(engine);
    expect(result.books).toEqual([]);
    expect(result.notices.join(' ')).not.toContain('Recovered lore is partial');
  });
});

test('normal missing lore download returns review data without launching the recovery workflow',async()=>{
 await fixture(card,{keepers:{status:404}},async(engine,calls)=>{
  const result=await engine.extract(url,()=>{});expect(result.ready).toBe(true);expect(result.captured).toBe(false);expect(result.books).toEqual([]);
  expect(result.loreRetrieval.books).toEqual([{id:'keepers',title:'keepers',state:'missing'}]);expect(result.loreRetrieval.attempted).toBe(false);expect(calls).not.toContain('createChat');
 });
});
