import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {datacatAccount} from '../src/datacat-account';
const id='12345678-1234-4234-8123-123456789abc';
for(const scenario of ['opens','blocked','invalid'] as const)test('phone sign-in new tab: '+scenario,async()=>{
  const main=new Window(),child=new Window();
  const oldWindow=globalThis.window,oldDocument=globalThis.document;
  const events:string[]=[];let closeCount=0,resolve!: (value:any)=>void;
  const popup={opener:{},document:child.document,closed:false,location:{replace:(url:string)=>events.push('navigate:'+url)},close:()=>closeCount++};
  (globalThis as any).window={open:(url:string,target:string)=>{expect(url).toBe('about:blank');expect(target).toBe('_blank');events.push('open');return scenario==='blocked'?null:popup;}};
  (globalThis as any).document=main.document;
  let panel:ReturnType<typeof datacatAccount>|undefined;
  try{
    const root=document.createElement('div');
    panel=datacatAccount(root,async action=>{events.push(action);return new Promise(r=>resolve=r);},async()=>{});
    panel.show({configured:true,linked:false,official:true});
    [...root.querySelectorAll('button')].find(b=>b.textContent==='Link Datacat account')!.click();
    expect(events).toEqual(['open','account']);
    if(scenario!=='blocked')expect(popup.opener).toBeNull();
    const url=scenario==='invalid'?'https://untrusted.example/client-link':'https://datacat.run/client-link?login=1';
    resolve({id,flow:'account',url,interval:60000});await new Promise(r=>setTimeout(r,5));
    if(scenario==='opens'){
      expect(events.at(-1)).toBe('navigate:'+url);expect(closeCount).toBe(0);expect(root.textContent).toContain('new browser tab');
    }else if(scenario==='blocked'){
      expect(root.textContent).toContain('did not open');expect(root.querySelector('.datacat-open')!.getAttribute('href')).toBe(url);
    }else{
      expect(events).toEqual(['open','account']);expect(closeCount).toBe(1);expect(root.textContent).toContain('Invalid Datacat link');
    }
  }finally{panel?.dispose();(globalThis as any).window=oldWindow;(globalThis as any).document=oldDocument;await main.happyDOM.close();await child.happyDOM.close();}
});
