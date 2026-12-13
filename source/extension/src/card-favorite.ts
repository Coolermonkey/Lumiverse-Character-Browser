import type {CardFavoriteState} from '../shared/card-favorite';

type Actions={read:()=>Promise<CardFavoriteState>;set:(liked:boolean)=>Promise<CardFavoriteState>};
export function createCardFavorite(parent:HTMLElement,notice:HTMLElement,source:string,actions?:Actions,onState?:(state:CardFavoriteState)=>void){
  const button=parent.ownerDocument.createElement('button');
  button.type='button';button.className='info-favorite';
  const icon=parent.ownerDocument.createElementNS('http://www.w3.org/2000/svg','svg');
  icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('aria-hidden','true');
  const path=parent.ownerDocument.createElementNS(icon.namespaceURI,'path');
  path.setAttribute('d','M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z');
  icon.append(path);button.append(icon);parent.append(button);
  let disposed=false,busy=false,state:CardFavoriteState={available:false,liked:null,count:null};
  const unavailable=source+' likes aren’t available in Character Browser yet.';
  const announce=(message:string,error=false)=>{
    notice.hidden=!message;notice.textContent=message;notice.classList.toggle('error',error);
  };
  function render(){
    button.disabled=busy;button.setAttribute('aria-busy',String(busy));
    button.dataset.liked=state.liked===null?'unknown':String(state.liked);
    if(typeof state.liked==='boolean')button.setAttribute('aria-pressed',String(state.liked));else button.removeAttribute('aria-pressed');
    const label=busy?'Checking like status on '+source:!actions?unavailable:state.liked===null?'Check like status on '+source:(state.liked?'Unlike':'Like')+' this card on '+source;
    button.setAttribute('aria-label',label);button.title=label+(state.count!==null?' · '+state.count.toLocaleString()+' favorites':'');
  }
  function accept(next:CardFavoriteState){
    if(!next||typeof next.available!=='boolean'||(next.liked!==null&&typeof next.liked!=='boolean')||(next.available&&typeof next.liked!=='boolean'))throw Error('The site did not confirm your like status.');
    state=next;onState?.(state);
  }
  async function run(write:boolean,announceResult:boolean){
    if(disposed||busy)return;
    if(!actions){announce(unavailable);return;}
    busy=true;announce('');render();
    try{
      const next=write?await actions.set(!state.liked):await actions.read();
      if(disposed)return;
      accept(next);
      if(announceResult)announce(state.message||(write?(state.liked?'Liked on ':'Like removed on ')+source+'.':'Like status checked on '+source+'.'));
    }catch(error){
      if(disposed)return;
      // A timed-out write may have succeeded. Only re-read on the next click;
      // never repeat the write or retain an unconfirmed filled heart.
      state={available:false,liked:null,count:null};
      announce((error as Error).message||'Could not check the like status.',true);
    }finally{busy=false;if(!disposed)render();}
  }
  button.onclick=()=>void run(state.available&&typeof state.liked==='boolean',true);
  render();if(actions)void run(false,false);
  return {button,dispose(){disposed=true;button.onclick=null;}};
}
