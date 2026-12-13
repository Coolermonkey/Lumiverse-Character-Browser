import {test,expect} from 'bun:test';
import trigger from '../shared/vendor/autotrigger.js';

// Fake Playwright scopes: `present` maps selector -> 'visible' | 'hidden'.
function scopeWith(tag:string,present:Record<string,'visible'|'hidden'>){
  const locator=(sel:string)=>({tag,sel,last:()=>locator(sel),count:async()=>present[sel]?1:0,isVisible:async()=>present[sel]==='visible'});
  return {tag,locator};
}
function pageWith({main,frames=[]}:{main:any,frames?:any[]}){
  return {main,frames:()=>[main,...frames],waitForTimeout:async()=>{},locator:main.locator};
}

test('findInput matches a role=textbox composer after a JanitorAI DOM change',async()=>{
  const page=pageWith({main:scopeWith('main',{'[role="textbox"]':'visible'})});
  const found=await trigger.findInput(page,undefined,50);
  expect(found?.sel).toBe('[role="textbox"]');expect(found?.loc.tag).toBe('main');
});
test('findInput searches editor iframes when the top document has no composer',async()=>{
  const page=pageWith({main:scopeWith('main',{}),frames:[scopeWith('frame',{'form textarea':'visible'})]});
  const found=await trigger.findInput(page,undefined,50);
  expect(found?.sel).toBe('form textarea');expect(found?.loc.tag).toBe('frame');
});
test('findInput skips hidden textareas and keeps the candidate order',async()=>{
  const main=scopeWith('main',{'textarea':'hidden','[contenteditable="plaintext-only"]':'visible'});
  const found=await trigger.findInput(pageWith({main}),undefined,50);
  expect(found?.sel).toBe('[contenteditable="plaintext-only"]');
});
test('findInput returns null when nothing becomes visible',async()=>{
  expect(await trigger.findInput(pageWith({main:scopeWith('main',{'textarea':'hidden'})}),undefined,50)).toBeNull();
});

// Full-page fake for sendMessage: evaluate() runs the real functions against
// happy-dom globals installed by withBlankDocument below.
function sendMessagePage(present:()=>Record<string,boolean>){
  const fills:string[]=[];
  const page:any={
    frames:()=>[page],
    waitForTimeout:async()=>{},
    evaluate:async(fn:any)=>fn(),
    reload:async()=>{page.reloaded=true;},
    locator:(sel:string)=>{
      const live=()=>!!present()[sel];
      const self:any={last:()=>self,count:async()=>live()?1:0,isVisible:async()=>live(),
        scrollIntoViewIfNeeded:async()=>{},click:async()=>{},fill:async(v:string)=>{fills.push(v);},
        press:async()=>{},evaluate:async()=>true,first:()=>self};
      return self;
    },
    reloaded:false,fills,
  };
  return page;
}
async function withBlankDocument<T>(fn:(window:any)=>Promise<T>):Promise<T>{
  const {Window}=await import('happy-dom');
  const window=new Window();
  const previousDocument=Object.getOwnPropertyDescriptor(globalThis,'document');
  const previousLocation=Object.getOwnPropertyDescriptor(globalThis,'location');
  Object.defineProperty(globalThis,'document',{value:window.document,writable:true,configurable:true});
  Object.defineProperty(globalThis,'location',{value:window.location,writable:true,configurable:true});
  try{return await fn(window);}
  finally{
    if(previousDocument)Object.defineProperty(globalThis,'document',previousDocument);
    else delete (globalThis as any).document;
    if(previousLocation)Object.defineProperty(globalThis,'location',previousLocation);
    else delete (globalThis as any).location;
    await window.happyDOM.close();
  }
}

// findInput/dismissModals poll on Date.now(); advance a fake clock so the
// multi-second scan windows run in milliseconds inside tests.
async function withFastClock<T>(fn:()=>Promise<T>):Promise<T>{
  const realNow=Date.now;let fake=realNow();
  Date.now=()=>(fake+=500);
  try{return await fn();}
  finally{Date.now=realNow;}
}

test('sendMessage reloads once when the chat page renders as a blank shell',async()=>{
  await withBlankDocument(async()=>{
    let composer=false;
    const page=sendMessagePage(()=>composer?{'textarea[placeholder]':true}:{});
    page.reload=async()=>{page.reloaded=true;composer=true;};
    await withFastClock(()=>trigger.sendMessage(page,'.',{}));
    expect(page.reloaded).toBe(true);expect(page.fills).toEqual(['.']);
  });
});
test('sendMessage does not reload a page that rendered content',async()=>{
  await withBlankDocument(async()=>{
    const page=sendMessagePage(()=>({'[role="textbox"]':true}));
    await withFastClock(()=>trigger.sendMessage(page,'.',{}));
    expect(page.reloaded).toBe(false);
  });
});

for(const explicitSelectors of [false,true])test('sendMessage stops a previous generation before editing a disabled composer'+(explicitSelectors?' with selector overrides':''),async()=>{
  let generating=true;
  const events:string[]=[],clickTimeouts:number[]=[],fillTimeouts:number[]=[];
  const input=explicitSelectors?'#custom-input':'textarea[placeholder]';
  const stopSelector='button[aria-label*="stop" i], button[aria-label*="cancel" i]';
  const page:any={
    frames:()=>[page],waitForTimeout:async()=>{},
    locator:(selector:string)=>{
      const stop=selector===stopSelector,composer=selector===input,send=selector==='#custom-send';
      const self:any={first:()=>self,last:()=>self,
        count:async()=>stop?Number(generating):Number(composer||send),
        isVisible:async()=>stop?generating:composer||send,
        scrollIntoViewIfNeeded:async()=>{},
        click:async(options:any)=>{
          if(stop){events.push('stop');clickTimeouts.push(options?.timeout);generating=false;return;}
          if(composer&&generating)throw Error('Composer is disabled until Stop is clicked');
          events.push(composer?'focus':'send');
          if(send)expect(options?.timeout).toBeGreaterThan(0);
        },
        fill:async(text:string,options:any)=>{
          if(generating)throw Error('Composer is disabled until Stop is clicked');
          expect(text).toBe('new lore clue');fillTimeouts.push(options?.timeout);events.push('fill');
        },
        evaluate:async()=>{events.push('send');return true;},
      };
      return self;
    },
  };
  await trigger.sendMessage(page,'new lore clue',explicitSelectors?{inputSelector:input,sendSelector:'#custom-send'}:{});
  expect(events).toEqual(['stop','focus','fill','send']);
  expect(clickTimeouts).toHaveLength(1);expect(clickTimeouts[0]).toBeGreaterThan(0);expect(clickTimeouts[0]).toBeLessThanOrEqual(2000);
  expect(fillTimeouts).toEqual([8000]);
});

test('sendMessage bounds each failed Stop click instead of waiting for the Playwright default',async()=>{
  const stopTimeouts:number[]=[],composerTimeouts:number[]=[];
  const stopSelector='button[aria-label*="stop" i], button[aria-label*="cancel" i]';
  const page:any={
    frames:()=>[page],waitForTimeout:async()=>{},
    locator:(selector:string)=>{
      const stop=selector===stopSelector,composer=selector==='textarea[placeholder]';
      const self:any={first:()=>self,last:()=>self,count:async()=>Number(stop||composer),isVisible:async()=>stop||composer,
        scrollIntoViewIfNeeded:async()=>{},click:async(options:any)=>{
          if(stop){stopTimeouts.push(options?.timeout);throw Error('Stop is obstructed');}
          composerTimeouts.push(options?.timeout);throw Error('Composer remains disabled');
        },
      };
      return self;
    },
  };
  await expect(withFastClock(()=>trigger.sendMessage(page,'new lore clue',{}))).rejects.toThrow('Composer remains disabled');
  expect(stopTimeouts.length).toBeGreaterThan(1);
  expect(stopTimeouts.every(timeout=>timeout>0&&timeout<=2000)).toBe(true);
  expect(composerTimeouts).toEqual([8000,8000]);
});

test('collectComposerState reports what the chat page rendered',async()=>{
  await withBlankDocument(async(window:any)=>{
    window.document.title='Chat — JanitorAI';
    window.document.body.innerHTML='<textarea placeholder="Message"></textarea><div data-lexical-editor="true"></div><iframe src="https://challenges.cloudflare.com/cdn-cgi/challenge-platform/x"></iframe>';
    const state=trigger.collectComposerState();
    expect(state.title).toBe('Chat — JanitorAI');
    expect(state.textareas).toBe(1);
    expect(state.editable).toBe(1);
    expect(state.iframes).toBe(1);
    expect(state.iframeSrcs[0]).toContain('challenges.cloudflare.com');
    expect(state.overlay).toBe('none');
    expect(typeof state.readyState).toBe('string');
  });
});

test('describeComposerState maps every live frame for diagnosis',async()=>{
  const frame={url:()=>'https://janitorai.com/_app/',evaluate:async()=>({ready:'complete',textareas:0,editors:1,body:'composer'})};
  const page={evaluate:async(fn:any)=>fn(),frames:()=>[{url:()=>'https://janitorai.com/chats/1',evaluate:async()=>{throw Error('cross-origin');}},frame]};
  await withBlankDocument(async()=>{
    const text=await trigger.describeComposerState(page);
    expect(text).toContain('frames[2]');
    expect(text).toContain('janitorai.com/_app/');
    expect(text).toContain('cross-origin');
  });
});
