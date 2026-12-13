import type {SpindleFrontendContext,SpindleModalHandle} from 'lumiverse-spindle-types';

const acknowledgmentKey='card-pulls.chub-content-warning-accepted';
export function createChubWarning(ctx:SpindleFrontendContext,proceed:()=>void){
 let accepted=false,dead=false,modal:SpindleModalHandle|null=null;
 const remembered=()=>{try{return document.defaultView?.localStorage.getItem(acknowledgmentKey)==='true';}catch{return false;}};
 accepted=remembered();
 function request(onProceed=proceed){
  if(dead)return false;
  if(accepted||remembered()){accepted=true;return true;}
  if(modal)return false;
  const current=ctx.ui.showModal({title:'Chub.ai content warning',width:560,maxHeight:600,persistent:true});modal=current;
  const body=document.createElement('div');body.className='jar-native chub-content-warning';current.root.append(body);
  const warning=document.createElement('section');warning.className='download-safety-warning';body.append(warning);
  const heading=document.createElement('h3');heading.textContent='NSFW content may still appear';warning.append(heading);
  const explanation=document.createElement('p');explanation.textContent='Chub.ai may show NSFW cards, images or text even when Show NSFW cards is off.';warning.append(explanation);
  const note=document.createElement('p');note.textContent='Choose Proceed to open Chub.ai and skip this warning next time in this browser.';warning.append(note);
  const error=document.createElement('p');error.setAttribute('role','alert');error.hidden=true;warning.append(error);
  const controls=document.createElement('div');controls.style.cssText='display:flex;justify-content:flex-end;gap:10px;margin-top:16px';body.append(controls);
  const back=document.createElement('button');back.type='button';back.textContent='Go back';back.onclick=()=>current.dismiss();controls.append(back);
  const enter=document.createElement('button');enter.type='button';enter.className='primary chub-warning-proceed';enter.textContent='Proceed';enter.onclick=()=>{if(dead||accepted)return;try{const storage=document.defaultView?.localStorage;if(!storage)throw Error('Storage unavailable');storage.setItem(acknowledgmentKey,'true');}catch{error.textContent='Could not remember your choice. Allow browser storage, then try Proceed again.';error.hidden=false;return;}accepted=true;current.dismiss();onProceed();};controls.append(enter);
  current.onDismiss(()=>{if(modal===current)modal=null;});back.focus({preventScroll:true});
  return false;
 }
 return {request,accepted:()=>accepted,dispose(){dead=true;modal?.dismiss();modal=null;}};
}
