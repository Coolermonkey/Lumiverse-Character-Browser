import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {datacatAccount} from '../src/datacat-account';
const id='12345678-1234-4234-8123-123456789abc';
test('the Character Browser account control links out to Datacat and shows a confirmed result on return',async()=>{
  const w=new Window(),old=globalThis.document;(globalThis as any).document=w.document;
  let refreshed=0,accessChanged=0;const seen:string[]=[];
  try{
    const root=document.createElement('div');
    const panel=datacatAccount(root,async action=>{seen.push(action);return action==='account'?{id,url:'https://datacat.run/client-link?login=1',interval:5}:action==='disconnect'?{configured:true,linked:false}:{account:{state:'signed_in'}};},async()=>{refreshed++;},{onAccessChanged:()=>accessChanged++});
    panel.show({configured:true,linked:false});
    [...root.querySelectorAll('button')].find(el=>el.textContent==='Link Datacat account')!.click();
    await new Promise(r=>setTimeout(r,1));
    const link=root.querySelector('a[href*="client-link"]') as HTMLAnchorElement;
    expect(link.target).toBe('_blank');expect(link.rel).toContain('noopener');
    w.document.dispatchEvent(new w.Event('visibilitychange'));
    await new Promise(r=>setTimeout(r,25));
    expect(seen).toEqual(['account','poll']);expect(refreshed).toBe(1);expect(accessChanged).toBe(1);expect(root.textContent).toContain('Account linked.');
    panel.show({configured:true,linked:true});
    [...root.querySelectorAll('button')].find(el=>el.textContent==='Disconnect account')!.click();await new Promise(r=>setTimeout(r,10));
    expect(accessChanged).toBe(2);expect(root.textContent).toContain('Account disconnected.');
    panel.dispose();
  }finally{(globalThis as any).document=old;await w.happyDOM.close();}
});
