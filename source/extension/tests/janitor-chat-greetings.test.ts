import {expect,spyOn,test} from 'bun:test';
import {Window} from 'happy-dom';
import {chatOpeningSlots,readChatGreetings,type GreetingReceipts} from '../shared/janitor-chat-greetings';
import {createPageInfo} from '../src/page-info';
import {readChatCarousel} from '../shared/janitor-chat-carousel';
import {createExtension} from '../src/helper-backend';
import {NativeExtractor} from '../shared/basic-engine';
import browserRuntime from '../shared/vendor/browser.js';
import {fixtureModal} from './modal-fixture';
import {runReadWork} from '../shared/read-work';
import {loadJanitorGreetings} from '../src/automatic-greetings';

const cardId='11111111-1111-1111-1111-111111111111',chatId='101',url='https://janitorai.com/characters/'+cardId;
const choices=['First from chat','Second','Third',''];
const row=(message:string,is_main:boolean)=>({message,is_bot:true,is_main,chat_id:chatId});
const snapshot=(messages:any[])=>({chat:{id:101,character_id:cardId},chatMessages:messages});
const meta={id:cardId,name:'Four choices',first_messages:[null,...choices.slice(1)]};

test('fresh chat options retain repeated and blank positions, including a last blank scenario',()=>{
  expect(chatOpeningSlots(snapshot(choices.map((s,i)=>row(s,i===0))),cardId,chatId,{})).toEqual(choices);
  expect(chatOpeningSlots(snapshot([row(choices[0],true)]),cardId,chatId,meta)).toEqual(choices);
  expect(chatOpeningSlots(snapshot([row(choices[0],true)]),cardId,chatId,{first_messages:choices.slice(1)})).toEqual(choices);
  const options=['First','Same','Same','Write your own scenario.'];
  const chat={...snapshot([row('First',true)]),character:{id:cardId,first_messages:options}};
  expect(chatOpeningSlots(chat,cardId,chatId,{})).toEqual(options);
  for(const changed of [
    {...chat,chat:{id:'other'}},{...chat,chat:{id:101,character_id:'other'}},
    snapshot([row('first',true),{message:'A conversation reply',is_bot:false}]),
    snapshot([row('first',true),row('another main',true)]),
    snapshot([{...row('first',true),chat_id:'other'}]),
  ])expect(()=>chatOpeningSlots(changed,cardId,chatId,{})).toThrow();
});

test('reads the signed-in chat carousel in order, including an unlabeled arrow and a blank slide',async()=>{
  const chatUrl='https://janitorai.com/chats/'+chatId;
  const w=new Window({url:chatUrl}),d=w.document;
  try{
    d.body.innerHTML='<button aria-label="Next">Unrelated</button><div class="markdown-body"></div><div><span id="counter"></span><button type="button"><svg></svg></button></div>';
    const message=d.querySelector<HTMLElement>('.markdown-body')!,counter=d.querySelector('#counter')!,buttons=d.querySelectorAll('button');
    const slides=['This is the selected original greeting.','Same <text>.','Same <text>.',''];
    let at=0,unrelated=0;
    Object.defineProperty(w.Element.prototype,'getClientRects',{value:()=>[{}]});
    const render=()=>{message.textContent=slides[at];counter.textContent=(at+1)+' / 4';};
    buttons[0].onclick=()=>{unrelated++;};buttons[1].onclick=()=>{at++;render();};render();
    const page={
      goto:async(target:string)=>{expect(target).toBe(chatUrl);},
      getByText:(pattern:RegExp)=>({first:()=>({waitFor:async()=>{expect(pattern.test(counter.textContent!)).toBe(true);}})}),
      // Execute the function after serialization, like a real Playwright page.
      evaluate:async(fn:Function,step:any)=>w.eval('('+fn.toString()+')')(step),
    };
    expect(await readChatCarousel(page,chatId,slides[0])).toEqual({texts:slides,total:4});
    expect(unrelated).toBe(0);expect(at).toBe(3);
  }finally{await w.happyDOM.close();}
});

test('the paired extension only forwards the card URL and stable request ID for this action',async()=>{
  let listener:any,reply!:(value:any)=>void;
  const requestId='22222222-2222-4222-8222-222222222222';
  const result=new Promise(resolve=>{reply=resolve;});
  const calls:any[]=[];
  const app=createExtension({
    userStorage:{getJson:async()=>({endpoint:'http://localhost:43127'})},enclave:{get:async()=>'fixture'},
    onFrontendMessage:(fn:Function)=>{listener=fn;return()=>{};},sendToFrontend:reply,
    cors:async(_:string,opts:any)=>{calls.push(JSON.parse(opts.body));return {status:200,body:'{"data":{"greetingCount":4}}'};},
  });
  try{
    listener({channel:'card-pulls-v1',command:'janitor-chat-greetings',requestId:'rpc-1',args:{url,requestId,chatId:'unrelated'}},'user','session');
    expect(await result).toMatchObject({requestId:'rpc-1',data:{greetingCount:4}});
    expect(calls).toEqual([{path:'/janitor-chat-greetings',body:{url,requestId}}]);
  }finally{app.dispose();}
});

test('the greeting session stops before contacting the site when its browser guard fails',async()=>{
  let closed=false;
  const context={close:async()=>{closed=true;}};
  const launch=spyOn(browserRuntime,'launchJanitorBrowser').mockResolvedValue(context);
  const verify=spyOn(browserRuntime,'verifyInterception').mockRejectedValue(Error('Guard failed'));
  try{
    const e=new NativeExtractor('fixture');
    await expect(e.chatGreetings(url,'fixture',{read:()=>[],write(){}})).rejects.toThrow('Guard failed');
    expect(verify).toHaveBeenCalledWith(context);expect(closed).toBe(true);
  }finally{verify.mockRestore();launch.mockRestore();}
});

function reader(){
  let creations=0,reads=0,failRead=false,uncertain=false;
  let rules:(r:any)=>any=()=>{};
  const receive=(url:string,method='GET',body?:any)=>rules({request:()=>({url:()=>url,method:()=>method,postDataJSON:()=>body,resourceType:()=>'fetch'}),continue:()=>true,abort:()=>false});
  let saved:ReturnType<GreetingReceipts['read']>=[];
  const receipts={read:()=>structuredClone(saved),write:(rows:typeof saved)=>{saved=structuredClone(rows);}};
  const context={route:async(_:string,fn:typeof rules)=>{rules=fn;},newPage:async()=>({goto:async()=>{}})};
  const modules={capture:{requireLogin:async()=>{}},trigger:{
    fetchCharacter:async()=>meta,
    createChat:async(_:any,id:string)=>{
      const endpoint='https://janitorai.com/hampter/chats';
      expect(receive(endpoint,'POST',{character_id:'wrong'})).toBe(false);
      expect(receive(endpoint,'POST',{character_id:id})).toBe(true);
      expect(receive(endpoint,'POST',{character_id:id})).toBe(false);
      creations++;if(uncertain)throw Error('lost response');return chatId;
    },
    authedFetch:async(_:any,target:string)=>{
      expect(target).toBe('https://janitorai.com/hampter/chats/'+chatId);
      expect(receive(target)).toBe(true);expect(receive(target+'2')).toBe(false);
      expect(receive('https://janitorai.com/generateAlpha','POST')).toBe(false);
      expect(receive(target,'DELETE')).toBe(false);
      reads++;return failRead?{status:503}:{status:200,body:JSON.stringify(snapshot([row(choices[0],true)]))};
    },
  }};
  return {load:()=>readChatGreetings(context,{id:cardId,url},'preview-1',receipts,modules),
    failRead:(value:boolean)=>{failRead=value;},loseCreation:()=>{uncertain=true;},counts:()=>({creations,reads})};
}
test('retry reads the same created chat, and uncertain creation cannot be replayed',async()=>{
  const r=reader();r.failRead(true);await expect(r.load()).rejects.toThrow('503');
  r.failRead(false);const result=await r.load();
  expect(result.greetingCount).toBe(4);expect(result.greetingItems[0].html).toContain(choices[0]);
  expect(result.greetingItems[3].html.trim()).toBe('');expect(r.counts()).toEqual({creations:1,reads:2});
  const lost=reader();lost.loseCreation();await expect(lost.load()).rejects.toThrow('could not be confirmed');
  await expect(lost.load()).rejects.toThrow('may already have created');expect(lost.counts()).toEqual({creations:1,reads:0});
});

test('missing Janitor greetings load after the description, retain the selected section, and retry only on request',async()=>{
  const w=new Window(),previous=globalThis.document;(globalThis as any).document=w.document;
  try{
    for(const source of ['chub','datacat','saucepan','janitor']){
      const modal=fixtureModal(),root=modal.root;
      let calls=0,finish!:(value:any)=>void,fail!:(error:Error)=>void;
      const popup=createPageInfo({ui:{showModal:()=>modal}} as any,{url,name:'Fixture'},source,{
        loadGreetings:()=>{calls++;return new Promise((resolve,reject)=>{finish=resolve;fail=reject;});},
        closed(){},extract:async()=>{},retry:async()=>{},
      });
      popup.show({name:'Fixture',url,descriptionHtml:'Description first',greetings:['','Already visible']});
      const findLoad=()=>Array.from(root.querySelectorAll('button')).find(b=>b.textContent==='Retry loading greetings');
      expect(calls).toBe(0);
      await new Promise(resolve=>setTimeout(resolve,10));
      if(source!=='janitor'){expect(calls).toBe(0);expect(findLoad()).toBeUndefined();popup.dismiss();continue;}
      expect(calls).toBe(1);
      expect(root.querySelector('[role=tab][aria-selected=true]')?.textContent).toBe('Description');
      expect(root.querySelector<HTMLElement>('.info-scroll')!.inert).toBe(false);
      const tab=Array.from(root.querySelectorAll<HTMLButtonElement>('[role=tab]')).find(b=>b.textContent?.startsWith('Greetings'))!;
      tab.click();const button=findLoad()!;expect(button.hidden).toBe(true);
      root.querySelector<HTMLButtonElement>('[aria-label="Next greeting"]')!.click();
      fail(Error('Could not read the new chat.'));await new Promise(resolve=>setTimeout(resolve,0));
      expect(root.querySelector('.greeting-slide')?.textContent).toContain('Already visible');
      expect(root.textContent).toContain('Could not read the new chat.');expect(button.disabled).toBe(false);
      button.click();button.click();expect(calls).toBe(2);
      finish({greetingCount:4,greetingItems:choices.map((text,i)=>({title:i?'Alternate '+i:'First greeting',html:text,locked:false}))});
      await new Promise(resolve=>setTimeout(resolve,0));
      expect(tab.textContent).toBe('Greetings · 4');expect(tab.getAttribute('aria-selected')).toBe('true');
      expect(root.querySelector('.greeting-slide')?.textContent).toContain(choices[1]);
      const next=root.querySelector<HTMLButtonElement>('[aria-label="Next greeting"]')!;
      next.click();next.click();expect(root.querySelector('.greeting-slide')?.getAttribute('aria-label')).toContain('4 of 4');
      expect(button.hidden).toBe(true);
      popup.dismiss();
    }
  }finally{(globalThis as any).document=previous;await w.happyDOM.close();}
});

test('complete or locked openings need no automatic chat, including intentionally blank final scenarios',async()=>{
  const w=new Window(),old=globalThis.document;(globalThis as any).document=w.document;
  try{
    for(const greetings of [[{html:'Provided'}, {html:''}], [{html:'',locked:true}]]){
      const modal=fixtureModal();let calls=0;
      const popup=createPageInfo({ui:{showModal:()=>modal}} as any,{url},'janitor',{
        loadGreetings:async()=>{calls++;throw Error('Must not load');},closed(){},extract:async()=>{},retry:async()=>{},
      });
      popup.show({url,greetingItems:greetings});await new Promise(resolve=>setTimeout(resolve,10));
      expect(calls).toBe(0);popup.dismiss();
    }
  }finally{(globalThis as any).document=old;await w.happyDOM.close();}
});

test('greetings wait for the preview artwork; closing before or after loading cancels only that preview',async()=>{
  const w=new Window({url:'http://localhost:7860'}),old=globalThis.document;(globalThis as any).document=w.document;
  try{
    for(const closeBefore of [true,false]){
      const modal=fixtureModal();let calls=0,signal:AbortSignal|undefined,resolve!:()=>void;
      const popup=createPageInfo({ui:{showModal:()=>modal}} as any,{url},'janitor',{
        loadGreetings:async s=>{calls++;signal=s;return {greetingCount:1,greetingItems:[{html:'Loaded',title:'First',locked:false}]};},
        closed(){},extract:async()=>{},retry:async()=>{},
      });
      const image=modal.root.querySelector<HTMLImageElement>('.info-avatar')!;image.decode=()=>new Promise<void>(done=>{resolve=done;});
      popup.show({url,avatar:'https://example.test/cover.png',greetings:['']});
      await new Promise(resolve=>setTimeout(resolve,10));expect(calls).toBe(0);
      if(closeBefore)popup.dismiss();
      resolve();await new Promise(resolve=>setTimeout(resolve,10));
      expect(calls).toBe(closeBefore?0:1);
      if(!closeBefore){popup.dismiss();expect(signal?.aborted).toBe(true);}
    }
  }finally{(globalThis as any).document=old;await w.happyDOM.close();}
});

test('greeting transport waits for preflight contention but never replays a lost response',async()=>{
  const controller=new AbortController();let attempts=0;const sent:any[]=[];
  const request=async(command:string,args:any)=>{
    sent.push({command,args});
    if(command==='janitor-chat-greetings'&&++attempts===1)throw Object.assign(Error('Busy'),{code:'GREETINGS_BUSY'});
    return {done:true};
  };
  expect(await loadJanitorGreetings(request,()=> 'read-1',url,'same-receipt',controller.signal)).toEqual({done:true});
  expect(sent).toHaveLength(2);expect(sent[0]).toEqual(sent[1]);
  const failed:string[]=[];
  await expect(loadJanitorGreetings(async command=>{failed.push(command);if(command==='janitor-chat-greetings')throw Error('Lost response');},()=> 'read-2',url,'receipt',controller.signal)).rejects.toThrow('Lost response');
  expect(failed).toEqual(['janitor-chat-greetings','cancel-read']);
});

test('closing during a greeting browser wait cancels without starting another attempt',async()=>{
  const controller=new AbortController();const calls:string[]=[];
  const promise=loadJanitorGreetings(async command=>{calls.push(command);if(command==='janitor-chat-greetings')throw Object.assign(Error('Busy'),{code:'GREETINGS_BUSY'});},()=> 'read-3',url,'receipt',controller.signal);
  await Promise.resolve();controller.abort(Error('Closed preview'));
  await expect(promise).rejects.toThrow('Closed preview');
  expect(calls.filter(c=>c==='janitor-chat-greetings')).toHaveLength(1);
  expect(calls).toContain('cancel-read');
});

test('canceling an active greeting request closes its owned browser and never creates a chat',async()=>{
  const controller=new AbortController();let finish!:()=>void,closed=0,creations=0;
  const context={close:async()=>{closed++;finish?.();},route:async()=>{},newPage:async()=>({goto:async()=>{}})};
  const launch=spyOn(browserRuntime,'launchJanitorBrowser').mockResolvedValue(context);
  const verify=spyOn(browserRuntime,'verifyInterception').mockResolvedValue(undefined);
  try{
    const extractor=new NativeExtractor('fixture',{capture:{requireLogin:()=>new Promise<void>(done=>{finish=done;})},trigger:{createChat:async()=>{creations++;return '101';}}});
    const running=runReadWork({priority:'interactive',signal:controller.signal},()=>extractor.chatGreetings(url,'receipt',{read:()=>[],write(){}}));
    for(let i=0;i<30&&!finish;i++)await new Promise(resolve=>setTimeout(resolve,1));
    expect(finish).toBeDefined();controller.abort(Error('Closed preview'));
    await expect(running).rejects.toThrow('Closed preview');expect(closed).toBe(1);expect(creations).toBe(0);
  }finally{verify.mockRestore();launch.mockRestore();}
});
