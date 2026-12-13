import {expect,test} from 'bun:test';
import {Window} from 'happy-dom';
import {historyCard} from '../src/history-card';
import {setup} from './frontend-fixture';

const id='abcdef01-2345-6789-abcd-ef0123456789';
const sources=[
  {source:'janitor',url:'https://janitorai.com/characters/'+id},
  {source:'chub',url:'https://chub.ai/characters/Author/My-Card',path:'Author/My-Card'},
  {source:'saucepan',url:'https://saucepan.ai/companion/'+id,path:id},
  {source:'datacat',url:'https://datacat.run/characters/recent/'+id,path:id},
];

test('history resolves saved source addresses, including older Janitor links',()=>{
  const janitor=historyCard({name:'Test',source:'janitor-native',sourceUrl:'https://www.janitorai.com/characters/'+id+'_title?from=history'});
  expect(janitor).toEqual({source:'janitor',name:'Test',id,url:sources[0].url});
  expect(historyCard({name:'Test',sourceUrl:sources[1].url+'/?ref=home'})?.path).toBe('Author/My-Card');
  for(const url of [undefined,'not a link','https://chub.ai.example/characters/a/b','https://example.org/characters/a/b','https://chub.ai/users/a','https://user@chub.ai/characters/a/b','https://chub.ai/characters/a%2Fb/c','https://saucepan.ai/companion/missing']){
    expect(historyCard({name:'Test',sourceUrl:url})).toBeNull();
  }
  expect(historyCard({name:'Test',source:'janitor',sourceUrl:sources[1].url})).toBeNull();
});

for(const showDatacat of [false,true])test('History keeps local details for hidden sources and opens available cards in place (Datacat '+(showDatacat?'enabled':'hidden')+')',async()=>{
  const win=new Window({url:'http://localhost:7860'}),oldDoc=globalThis.document,oldFetch=globalThis.fetch;
  (globalThis as any).document=win.document;
  const root=document.createElement('div');document.body.append(root);
  const calls:{command:string;args:any}[]=[],jobs=new Map<string,any>(),titles:string[]=[];
  const captures=[...sources.map(s=>({id:'local-'+s.source,source:s.source,sourceUrl:s.url,name:'Saved '+s.source,status:'done'})),
    {id:'old',source:'janitor',name:'Saved legacy',status:'done'},{id:'pending',source:'janitor',name:'Saved pending',sourceUrl:sources[0].url,status:'ready'}];
  globalThis.fetch=(async(_url:any,init:any)=>{
    const call=JSON.parse(init.body),{command,args}=call;calls.push(call);
    let data:any={};
    if(command==='list')data={captures};
    if(command==='start'){
      const key='job'+jobs.size;data={id:key};
      jobs.set(key,{status:'done',info:{name:'Source card',url:args.url,descriptionHtml:'<p>Original description</p>'}});
    }
    if(command==='job')data=jobs.get(args.id);
    if(command==='preview')data={id:args.id,character:{name:'Local capture'},books:[],notices:[],ready:true,
      receipt:args.id==='old'?{status:'done',name:'Local capture',bookIds:[]}:null};
    return Response.json({data});
  }) as any;
  const cleanup=setup({ui:{registerDrawerTab:()=>({root,onActivate:()=>()=>{},destroy(){}}),showModal:({title}:any)=>{
    titles.push(title);const node=document.createElement('div');document.body.append(node);let closed=()=>{};
    return {root:node,onDismiss:(fn:any)=>{closed=fn;},dismiss(){node.remove();closed();}};
  }},dom:{addStyle:()=>()=>{}}} as any,showDatacat);
  const history=root.querySelector<HTMLButtonElement>('#pulls-tab-recent')!;
  const action=(row:string,key:string)=>root.querySelector<HTMLButtonElement>('[data-capture-id="'+row+'"] button[data-action="'+key+'"]')!;
  const next=()=>new Promise<void>(r=>setTimeout(r,15));
  const close=(selector:string)=>[...document.querySelectorAll<HTMLButtonElement>(selector+' button')].find(b=>b.textContent==='Close')!.click();
  try{
    history.click();await next();
    const search=root.querySelector<HTMLInputElement>('[aria-label="Search download history"]')!;search.value='Saved';search.dispatchEvent(new win.Event('input') as any);
    for(const card of sources){
      if(!showDatacat&&card.source==='datacat'){
        expect(action('local-datacat','details').textContent).toBe('Saved details');
        continue;
      }
      action('local-'+card.source,'details').click();
      if(card.source==='chub'){
        expect(titles.at(-1)).toBe('Chub.ai content warning');
        const before=calls.filter(c=>c.command==='start').length;
        const back=[...document.querySelectorAll<HTMLButtonElement>('.chub-content-warning button')].find(b=>b.textContent==='Go back')!;
        back.click();await next();expect(document.querySelector('.info-popup')).toBeNull();
        expect(calls.filter(c=>c.command==='start')).toHaveLength(before);
        action('local-chub','details').click();document.querySelector<HTMLButtonElement>('.chub-warning-proceed')!.click();
      }
      expect(titles.at(-1)).toBe('Card preview');await next();
      expect(document.querySelector('.info-popup')?.textContent).toContain('Original description');
      const start=calls.filter(c=>c.command==='start').at(-1)!.args;
      expect(start.operation).toBe(card.source+'-info');expect(start.transient).toBe(true);
      expect(start.url).toBe(card.url);expect(start.path).toBe(card.path);
      close('.info-popup');expect(history.getAttribute('aria-selected')).toBe('true');expect(search.value).toBe('Saved');
    }
    expect(calls.filter(c=>c.command==='start')).toHaveLength(showDatacat?4:3);
    expect(calls.some(c=>['preview','import','enqueue-download'].includes(c.command))).toBe(false);
    if(!showDatacat){
      action('local-datacat','details').click();await next();expect(titles.at(-1)).toBe('Review extraction');close('.review-popup');
      expect(calls.some(c=>c.args?.operation==='datacat-info')).toBe(false);
    }
    expect(action('old','details').textContent).toBe('Saved details');
    action('old','details').click();await next();expect(titles.at(-1)).toBe('Review extraction');close('.review-popup');
    action('pending','review').click();await next();expect(titles.at(-1)).toBe('Review extraction');
    expect(calls.filter(c=>c.command==='preview').map(c=>c.args.id)).toEqual(showDatacat?['old','pending']:['local-datacat','old','pending']);
  }finally{cleanup();globalThis.fetch=oldFetch;(globalThis as any).document=oldDoc;await win.happyDOM.close();}
});
