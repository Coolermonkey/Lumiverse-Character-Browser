import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {createBrowseSetup} from '../src/browse-setup';
test('browse setup never downloads automatically, opens setup and gates Janitor until sign-in',async()=>{
 const w=new Window(),root=w.document.createElement('section');let installs=0,opens=0,logins=0;
 const panel=createBrowseSetup(root as any,async command=>{if(command==='helper-setup-browser')installs++;return {connected:true,browserReady:false};},{setup:()=>{opens++;},login:async()=>{logins++;},changed:()=>{}});
 try{
  panel.activate();panel.activate();await panel.refresh();expect(installs).toBe(0);expect(panel.blocked()).toBe(true);
  [...root.querySelectorAll('button')].find(b=>b.textContent==='Open Settings')!.click();expect(opens).toBe(1);expect(installs).toBe(0);
  panel.update({connected:true,browserReady:true});expect(panel.blocked()).toBe(true);
  [...root.querySelectorAll('button')].find(b=>b.textContent==='Sign in to JanitorAI')!.click();expect(logins).toBe(1);
  panel.account('signed_in');expect(panel.blocked()).toBe(false);expect(root.hidden).toBe(true);
  panel.account('expired');expect(panel.blocked()).toBe(true);panel.select('chub');expect(root.hidden).toBe(true);
 }finally{panel.dispose();await w.happyDOM.close();}
});
test('permission and failed installs remain actionable without automatic retries',async()=>{
 const w=new Window(),root=w.document.createElement('section');let installs=0;
 const panel=createBrowseSetup(root as any,async command=>{if(command==='helper-setup-browser')installs++;return {connected:true,browserReady:false,browserSetup:{status:'failed',error:'Download unavailable'}};},{changed:()=>{},login:async()=>{}});
 try{
  panel.update({connected:false,error:'Enable native execution'});expect(root.textContent).toContain('Enable native execution');
  panel.activate();await panel.refresh();expect(installs).toBe(0);expect(root.textContent).toContain('Download unavailable');expect(root.textContent).toContain('Open Settings');
 }finally{panel.dispose();await w.happyDOM.close();}
});
