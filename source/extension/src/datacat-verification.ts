import type {SpindleFrontendContext} from 'lumiverse-spindle-types';
import {datacatAccount} from './datacat-account';

export function createDatacatVerification(ctx:SpindleFrontendContext,actions:{request:(action:string,args?:Record<string,unknown>)=>Promise<any>;refresh:()=>Promise<void>;retry:()=>Promise<void>;closed:()=>void}){
  const modal=ctx.ui.showModal({title:'Datacat verification required',width:520,maxHeight:760,persistent:true});
  const body=document.createElement('div');body.className='jar-native verification-panel';modal.root.append(body);
  const explanation=document.createElement('p');explanation.textContent='Datacat needs a security check before this card can be extracted. Press Verify downloads, complete the check in the new tab, then return here. This card will retry automatically and save directly to Lumiverse with its retrieved lorebooks when the download succeeds.';body.append(explanation);
  let closed=false,retrying=false,verified=false;
  const controls=document.createElement('div');body.append(controls);
  const message=document.createElement('p');message.setAttribute('role','status');body.append(message);
  const retry=document.createElement('button');retry.type='button';retry.textContent='Retry extraction';retry.hidden=true;body.append(retry);
  async function resume(){
    if(closed||retrying||!verified)return;
    retrying=true;retry.disabled=true;message.textContent='Verified. Retrying this card…';
    try{await actions.retry();if(!closed)modal.dismiss();}
    catch(error){if(!closed){message.textContent=(error as Error).message;retry.hidden=false;}}
    finally{retrying=false;retry.disabled=false;}
  }
  const panel=datacatAccount(controls,actions.request,actions.refresh,{verificationOnly:true,onVerified:()=>{verified=true;controls.hidden=true;void resume();}});
  panel.show({configured:true,linked:false,official:true});
  retry.onclick=()=>void resume();
  const close=document.createElement('button');close.type='button';close.textContent='Close';close.onclick=()=>modal.dismiss();body.append(close);
  modal.onDismiss(()=>{if(closed)return;closed=true;panel.dispose();actions.closed();});
  // Restores an approval already opened before a panel refresh, without
  // opening a browser tab or starting a new verification on the user's behalf.
  void actions.request('settings').then(state=>{if(!closed)panel.show(state);}).catch(()=>{});
  return {dismiss:()=>modal.dismiss()};
}
