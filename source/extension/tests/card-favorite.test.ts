import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {SourceAccess,allowedSourcePath} from '../../helper/src/services/card-pulls/source-access';
import {favoriteRequest,saucepanFavoriteState} from '../shared/card-favorite';
import {createCardFavorite} from '../src/card-favorite';
import {createPageInfo} from '../src/page-info';
import {createExtension} from '../src/helper-backend';
const id='11111111-1111-1111-1111-111111111111';
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));

test('Saucepan likes use authenticated fixed endpoints, verify readback, and never widen browsing permissions',async()=>{
  let liked=false,count=5;const calls:any[]=[];
  const access=new SourceAccess('unused',{get:async()=>JSON.stringify({token:'fixture-token'}),put:async()=>{throw Error('Unexpected credential write');},fetch:async(url,options)=>{
    calls.push({url,...options});
    expect(options.headers.Authorization).toBe('Bearer fixture-token');
    expect(options.allowedOrigins).toEqual(['https://saucepan.ai']);
    if(options.method!=='GET'){
      expect(url).toBe('https://saucepan.ai/api/v1/companions/favorite');
      expect(JSON.parse(options.body)).toEqual({companion_id:id});
      liked=options.method==='POST';count=liked?6:5;
      return new Response(null,{status:204});
    }
    expect(url).toBe('https://saucepan.ai/api/v2/companions/'+id);
    return Response.json({companion:{id,is_favorited:liked,favorite_count:count}});
  }});
  expect(await access.saucepanFavorite(id)).toEqual({available:true,liked:false,count:5});
  expect(await access.saucepanFavorite(id,true)).toEqual({available:true,liked:true,count:6});
  expect(await access.saucepanFavorite(id,false)).toEqual({available:true,liked:false,count:5});
  expect(calls.map(c=>c.method)).toEqual(['GET','POST','GET','DELETE','GET']);
  for(const method of ['POST','DELETE'])expect(allowedSourcePath('saucepan','/api/v1/companions/favorite',method)).toBe(false);
});

test('invalid input, other sites and signed-out users cannot submit likes',async()=>{
  let calls=0;
  const access=new SourceAccess('unused',{get:async()=>null,put:async()=>{},fetch:async()=>{calls++;throw Error('Unexpected request');}});
  expect(await access.saucepanFavorite(id)).toMatchObject({available:false,liked:null});
  await expect(access.saucepanFavorite(id,true)).rejects.toThrow('Sign in');
  await expect(access.saucepanFavorite('../users/me',true)).rejects.toThrow();
  await expect(access.saucepanFavorite(id,'true')).rejects.toThrow();
  for(const source of ['chub','datacat','https://example.com'])expect(()=>favoriteRequest(source,id,true)).toThrow();
  expect(calls).toBe(0);
});

test('missing, mismatched or malformed upstream states never turn into an unliked state',()=>{
  for(const companion of [{id},{id,is_favorited:'false'},{id:'22222222-2222-2222-2222-222222222222',is_favorited:true}]){
    expect(()=>saucepanFavoriteState({companion},id)).toThrow('confirm');
  }
  expect(saucepanFavoriteState({companion:{id,is_favorited:true,favorite_count:-1}},id).count).toBeNull();
});

test('expired sessions, verification, rate limits and uncertain writes fail without replaying mutations',async()=>{
  for(const status of [401,403,429,500]){
    const reports:any[]=[];let calls=0;
    const access=new SourceAccess('unused',{get:async()=>JSON.stringify({token:'fixture'}),put:async()=>{},accountChanged:s=>reports.push(s),fetch:async()=>{calls++;return Response.json({}, {status});}});
    await expect(access.saucepanFavorite(id,true)).rejects.toThrow();expect(calls).toBe(1);
    expect(reports.map(s=>s.state)).toEqual(status===401?['expired']:[]);
  }
  for(const result of ['timeout','mismatch','unreadable','rejected']){
    const methods:string[]=[];
    const access=new SourceAccess('unused',{get:async()=>JSON.stringify({token:'fixture'}),put:async()=>{},fetch:async(_url,o)=>{
      methods.push(o.method);
      if(o.method==='POST')return Response.json(result==='rejected'?{success:false}:{});
      if(result==='timeout')throw Error('Read timed out');
      return result==='unreadable'?new Response('bad JSON'):Response.json({companion:{id,is_favorited:false}});
    }});
    await expect(access.saucepanFavorite(id,true)).rejects.toThrow();
    expect(methods).toEqual(result==='rejected'?['POST']:['POST','GET']);
  }
});

test('heart waits for confirmation, blocks duplicate clicks, and rechecks after an uncertain write',async()=>{
  const w=new Window();const parent=w.document.createElement('div'),notice=w.document.createElement('p');
  let liked=false,reads=0,writes=0,resolve:(value:any)=>void=()=>{};
  const control=createCardFavorite(parent as any,notice as any,'Saucepan',{
    read:async()=>{reads++;return {available:true,liked,count:5};},
    set:async desired=>{writes++;liked=desired;return new Promise(done=>{resolve=done;});},
  });
  try{
    await tick();expect(control.button.getAttribute('aria-pressed')).toBe('false');
    control.button.click();control.button.click();expect(writes).toBe(1);expect(control.button.disabled).toBe(true);
    expect(control.button.dataset.liked).toBe('false');
    resolve({available:true,liked:true,count:6});await tick();expect(control.button.dataset.liked).toBe('true');
    expect(notice.textContent).toContain('Liked on Saucepan');
  }finally{control.dispose();await w.happyDOM.close();}
  const w2=new Window();let attempted=0,readCount=0;
  const c=createCardFavorite(w2.document.createElement('div') as any,w2.document.createElement('p') as any,'Saucepan',{
    read:async()=>({available:true,liked:readCount++>0,count:5}),
    set:async()=>{attempted++;throw Error('Connection interrupted');},
  });
  try{
    await tick();c.button.click();await tick();expect(c.button.dataset.liked).toBe('unknown');
    c.button.click();await tick();expect(attempted).toBe(1);expect(c.button.dataset.liked).toBe('true');expect(readCount).toBe(2);
  }finally{c.dispose();await w2.happyDOM.close();}
});

test('closing a preview ignores late state responses; Janitor heart never sends a request',async()=>{
  const w=new Window();let resolve:(value:any)=>void=()=>{},updates=0;
  const parent=w.document.createElement('div'),notice=w.document.createElement('p');
  const c=createCardFavorite(parent as any,notice as any,'Saucepan',{read:()=>new Promise(done=>{resolve=done;}),set:async()=>{throw Error('Unexpected write');}},()=>updates++);
  c.dispose();resolve({available:true,liked:true,count:8});await tick();expect(updates).toBe(0);
  const janitor=createCardFavorite(parent as any,notice as any,'JanitorAI');
  janitor.button.click();expect(notice.textContent).toContain('aren’t available');expect(janitor.button.dataset.liked).toBe('unknown');
  janitor.dispose();await w.happyDOM.close();
});

test('preview heart sits before the creator outside scrolling content and updates the displayed count',async()=>{
  const w=new Window(),previous=globalThis.document;(globalThis as any).document=w.document;
  const root=document.createElement('div');document.body.append(root);let dismiss=()=>{};
  const ctx:any={ui:{showModal:()=>({root,onDismiss:(fn:any)=>{dismiss=fn;},dismiss:()=>dismiss()})}};
  const preview=createPageInfo(ctx,{id,name:'Fixture',creator:'A very long creator name',url:'https://saucepan.ai/companion/'+id},'saucepan',{
    favorite:{read:async()=>({available:true,liked:true,count:7}),set:async()=>({available:true,liked:false,count:6})},
    extract:async()=>{},retry:async()=>{},closed:()=>{},
  });
  try{
    preview.show({name:'Fixture',creator:'A very long creator name',stats:[{label:'Favorites',value:2}],descriptionHtml:'<p>Description</p>'});await tick();
    const heart=root.querySelector<HTMLButtonElement>('.info-favorite')!,creator=root.querySelector('.info-credit')!;
    expect(heart.closest('.info-preview-bar')).not.toBeNull();expect(heart.closest('.info-scroll')).toBeNull();
    expect(heart.compareDocumentPosition(creator)&4).toBe(4);
    expect(root.querySelector('[data-favorite-count]')?.textContent).toBe('7');
    heart.click();await tick();expect(root.querySelector('[data-favorite-count]')?.textContent).toBe('6');
  }finally{preview.dismiss();globalThis.document=previous;await w.happyDOM.close();}
});

test('Spindle routes favorite requests through the paired user and strips arbitrary payload fields',async()=>{
  const calls:any[]=[];let receive:(m:any,u:string,s:string)=>void=()=>{};const replies:any[]=[];
  const app=createExtension({userStorage:{getJson:async()=>({endpoint:'http://localhost:43127'})},enclave:{get:async(_key:string,user:string)=>'paired-'+user},
    onFrontendMessage:(fn:any)=>{receive=fn;return()=>{};},sendToFrontend:(...args:any[])=>replies.push(args),cors:async(url:string,o:any)=>{
      calls.push({url,...o});return {status:200,body:JSON.stringify({data:{available:true,liked:true,count:1}})};
    }});
  try{
    receive({channel:'card-pulls-v1',requestId:'like-1',command:'card-favorite',args:{source:'saucepan',id,liked:true,userId:'other-user',url:'https://evil.test'}},'owner','session');
    await tick();expect(calls).toHaveLength(1);expect(calls[0].headers.Authorization).toBe('Bearer paired-owner');
    expect(JSON.parse(calls[0].body)).toEqual({path:'/card-favorite',body:{source:'saucepan',id,liked:true}});
    expect(replies[0][1]).toBe('owner');expect(replies[0][2]).toEqual({frontendSessionId:'session'});
    await expect(app.dispatch('owner','card-favorite',{source:'datacat',id,liked:true})).rejects.toThrow();
    expect(calls).toHaveLength(1);
  }finally{app.dispose();}
});
