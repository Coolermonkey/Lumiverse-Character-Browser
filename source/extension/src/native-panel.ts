import {JANITOR_EXTRACTION_PROFILE} from '../shared/extraction-profile';
import {displayVersion} from '../package.json';

export function createNativePanel(root:HTMLElement,request:(command:string,args?:any)=>Promise<any>,connected:()=>void,onStatus?:(value:any)=>void){
 const add=<K extends keyof HTMLElementTagNameMap>(tag:K,text='')=>{const node=document.createElement(tag);node.textContent=text;root.append(node);return node;};
 add('h2',displayVersion+' · Basic extractor');
 add('p','Downloads character definitions, greetings, scripts, and directly available lorebooks.');
 add('p',JANITOR_EXTRACTION_PROFILE.allowHiddenDefinition?'This build also supports hidden character definitions.':'This build supports publicly available character definitions.');
 add('p','Lore recovery, recovery tests, and model assistance are not included.').className='muted';
 add('p','Character Browser runs in Lumiverse without a separate helper or pairing code.');
 const state=add('p','Checking extractor…');state.setAttribute('role','status');
 const detail=add('p');const check=add('button','Check extractor');check.type='button';
 let timer:ReturnType<typeof setTimeout>|undefined;
 function update(result:any){
   if(!result)return;
   state.textContent=result.connected?'Ready · '+result.version:'Extractor needs attention';
   detail.textContent=result.connected?'Use the account menu in Browse to sign in to each site.':result.error||'Check the Native execution permission in Lumiverse Extensions.';
 }
 async function refresh(){
  clearTimeout(timer);check.disabled=true;
  try{
   const result=await request('helper-status'),installing=result.browserSetup?.status==='installing';
   update(result);onStatus?.(result);
   if(installing)timer=setTimeout(()=>{if(root.isConnected)void refresh();},1500);
   return result.connected&&result.browserReady;
  }catch(error:any){state.textContent='Unable to check extractor';detail.textContent=error.message;return false;}
  finally{check.disabled=false;}
 }
 check.onclick=async()=>{if(await refresh())connected();};void refresh();return {refresh,update};
}
