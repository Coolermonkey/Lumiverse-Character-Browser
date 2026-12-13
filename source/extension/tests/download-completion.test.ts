import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {setup} from './frontend-fixture';
import {createDownloadSafety} from '../shared/download-safety';

const wait=(ms=20)=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(check:()=>boolean,timeout=2800){
  const end=Date.now()+timeout;
  while(!check()&&Date.now()<end)await wait();
  expect(check()).toBe(true);
}
function gate(){let release!:()=>void;const promise=new Promise<void>(resolve=>{release=resolve;});return {promise,release};}

async function fixture(block:'none'|'state'|'chub',failAckOnce=false){
  const window=new Window({url:'http://localhost:7860'}),oldDoc=globalThis.document,oldFetch=globalThis.fetch;
  (globalThis as any).document=window.document;
  const root=document.createElement('div');document.body.append(root);
  const held=gate(),jobs=new Map<string,any>([['janitor-job',{status:'running',operation:'inspect'}]]);
  const downloads:any={janitor:{id:'janitor-job',source:'janitor',name:'Janitor card',ticket:'janitor-ticket'}};
  if(block==='chub'){jobs.set('chub-job',{status:'running',operation:'chub-inspect'});downloads.chub={id:'chub-job',source:'chub',name:'Chub card',ticket:'chub-ticket'};}
  const calls:string[]=[],acks:string[]=[];
  let stateCalls=0,blocked=false,staleState:any,returnStale=false,activate=()=>{};
  const safety=createDownloadSafety(()=>null,()=>{});safety.configure(false);
  const snapshot=()=>({downloads:structuredClone(downloads),queue:{revision:1,waiting:[]}});
  globalThis.fetch=(async(_url:any,init:any)=>{
    const {command,args}=JSON.parse(init.body);calls.push(command+(args.id?':'+args.id:''));let data:any={};
    if(command==='state'){
      const state=snapshot();stateCalls++;
      if(block==='state'&&stateCalls===2){staleState=state;blocked=true;await held.promise;}
      data=returnStale?staleState:state;
    }else if(command==='safety')data=safety.view();
    else if(command==='accounts')data={accounts:[{source:'janitor',state:'signed_in'}]};
    else if(command==='list')data={captures:[...jobs].filter(([,job])=>job.captureId).map(([id,job])=>({id:job.captureId,name:id,status:'ready',source:id.startsWith('janitor')?'janitor':'chub'})),active:Object.values(downloads).filter((row:any)=>jobs.get(row.id)?.status==='running')};
    else if(command==='job'){
      if(block==='chub'&&args.id==='chub-job'){blocked=true;await held.promise;}
      data=jobs.get(args.id);
    }else if(command==='ack-job'){
      if(failAckOnce){failAckOnce=false;throw Error('Temporary acknowledgement failure');}
      acks.push(args.id);for(const source of Object.keys(downloads))if(downloads[source].id===args.id)delete downloads[source];
    }else if(command==='start')throw Error('Completion checks must not start source requests');
    return Response.json({data});
  }) as any;
  const cleanup=setup({dom:{addStyle:()=>()=>{}},ui:{registerDrawerTab:()=>({root,onActivate:(fn:any)=>{activate=fn;return()=>{};},destroy:()=>root.remove()})}} as any);
  await until(()=>calls.includes('list')&&stateCalls>=2);
  return {root,calls,acks,get blocked(){return blocked;},
    finish(status='done'){Object.assign(jobs.get('janitor-job'),{status,...(status==='done'?{captureId:'janitor-card'}:{})});},
    releaseStale(empty=false){if(empty)staleState={downloads:{},queue:{revision:0,waiting:[]}};returnStale=true;held.release();},
    activate(){activate();},
    async close(){cleanup();held.release();await wait();globalThis.fetch=oldFetch;(globalThis as any).document=oldDoc;await window.happyDOM.close();},
  };
}

test('Janitor completion updates without another click or download',async()=>{
  const app=await fixture('none');
  try{app.finish();await until(()=>app.acks.includes('janitor-job'));await until(()=>app.root.querySelector('.manager-review')?.textContent==='Review (1)');expect(app.acks).toEqual(['janitor-job']);}
  finally{await app.close();}
});

test('Janitor completion bypasses a stalled state read and ignores its stale active job',async()=>{
  const app=await fixture('state');
  try{
    expect(app.blocked).toBe(true);app.finish();
    await until(()=>app.acks.includes('janitor-job'));
    await until(()=>app.root.querySelector('.manager-review')?.textContent==='Review (1)');
    app.releaseStale();await wait(1700);
    expect(app.acks).toEqual(['janitor-job']);
    expect(app.root.querySelector('.manager-toggle')!.hasAttribute('data-spinning')).toBe(false);
    expect(app.calls.some(call=>call==='start')).toBe(false);
  }finally{await app.close();}
});

test('a stalled Chub status response cannot delay completed Janitor downloads',async()=>{
  const app=await fixture('chub');
  try{await until(()=>app.blocked);app.finish();await until(()=>app.acks.includes('janitor-job'));await until(()=>app.root.querySelector('.manager-review')?.textContent==='Review (1)');expect(app.acks).toEqual(['janitor-job']);}
  finally{await app.close();}
});

test('a state snapshot from before queueing cannot stop an active completion watcher',async()=>{
  const app=await fixture('state');
  try{app.releaseStale(true);await wait();app.finish();await until(()=>app.acks.includes('janitor-job'));expect(app.acks).toEqual(['janitor-job']);}
  finally{await app.close();}
});

test('completion acknowledgement retries without downloading the card again',async()=>{
  const app=await fixture('none',true);
  try{app.finish();await until(()=>app.acks.includes('janitor-job'),4000);expect(app.acks).toEqual(['janitor-job']);expect(app.calls.filter(call=>call==='ack-job:janitor-job')).toHaveLength(2);expect(app.calls).not.toContain('start');}
  finally{await app.close();}
});

test('canceled downloads stop being active even when the general state read is stalled',async()=>{
  const app=await fixture('state');
  try{app.finish('canceled');await until(()=>app.acks.includes('janitor-job'));await until(()=>!app.root.querySelector('.manager-toggle')!.hasAttribute('data-spinning'));expect(app.root.querySelector('.manager-review')?.textContent).toBe('Review');}
  finally{await app.close();}
});

test('closing the frontend cancels completion timers and discards late status replies',async()=>{
  const app=await fixture('chub');
  await until(()=>app.blocked);await app.close();const calls=app.calls.length;
  await wait(1700);expect(app.calls.length).toBe(calls);expect(app.acks).toEqual([]);
});
