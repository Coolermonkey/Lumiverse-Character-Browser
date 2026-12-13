import {expect,test} from 'bun:test';
import {Window} from 'happy-dom';
import {createVisibleGalleryBadges} from '../src/visible-gallery-badges';

test('busy deferrals do not exhaust badge checks, while genuine failures still have a bounded retry budget',async()=>{
  const w=new Window(),root=w.document.createElement('div'),tile=w.document.createElement('article');w.document.body.append(root);root.append(tile);
  let observe:(entries:any[])=>void=()=>{};
  (w as any).IntersectionObserver=class{constructor(fn:any){observe=fn;}observe(){}unobserve(){}disconnect(){}};
  const originalSet=globalThis.setTimeout,originalClear=globalThis.clearTimeout,originalNow=Date.now;
  let now=100000,sequence=0,busy=true,calls=0,found=0,failures=0;
  const timers=new Map<number,{run:()=>void;at:number}>();
  globalThis.setTimeout=((run:()=>void,delay:number)=>{const id=++sequence;timers.set(id,{run,at:now+delay});return id;}) as any;
  globalThis.clearTimeout=((id:number)=>{timers.delete(id);}) as any;Date.now=()=>now;
  const badges=createVisibleGalleryBadges(root as unknown as HTMLElement,1);
  async function advance(){
    const entry=[...timers].sort((a,b)=>a[1].at-b[1].at)[0];expect(entry).toBeDefined();
    const [id,timer]=entry;timers.delete(id);now=timer.at;timer.run();await Promise.resolve();await Promise.resolve();
  }
  try{
    badges.watch(tile as unknown as HTMLElement,async()=>{calls++;return busy?undefined:++failures<3?null:2;},media=>{found=media;});
    observe([{target:tile,isIntersecting:true}]);
    for(let i=0;i<70;i++)await advance(); // More than the old one-minute exhaustion window.
    expect(calls).toBe(70);expect(found).toBe(0);
    busy=false;const released=now;badges.wake();
    expect([...timers.values()][0].at-released).toBe(60);
    await advance();
    const failureRetry=[...timers.values()][0].at;badges.wake();expect([...timers.values()][0].at).toBe(failureRetry);
    await advance();await advance();expect(found).toBe(2);expect(timers.size).toBe(0);
    let failedCalls=0;
    badges.watch(tile as unknown as HTMLElement,async()=>{failedCalls++;return null;},()=>{});observe([{target:tile,isIntersecting:true}]);
    await advance();await advance();await advance();expect(failedCalls).toBe(3);expect(timers.size).toBe(0);
  }finally{badges.dispose();globalThis.setTimeout=originalSet;globalThis.clearTimeout=originalClear;Date.now=originalNow;await w.happyDOM.close();}
});
