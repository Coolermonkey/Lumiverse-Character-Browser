// A tile can be replaced by a new search, filtered out, or scrolled away while
// its check is running. Keep the result attached to the original tile only.
export function createVisibleGalleryBadges(root:HTMLElement,concurrency=2){
  // Busy checks back off. Cold browsers wait for actual work. Only a failed lookup consumes an attempt.
  type Tile={check:()=>Promise<number|null|undefined|'idle'>;found:(media:number)=>void;visible:boolean;checking:boolean;attempts:number;retryAt:number;deferred:boolean;delay:number};
  const tiles=new Map<HTMLElement,Tile>();
  const doc=root.ownerDocument;
  const view=doc.defaultView;
  let active=true,disposed=false,running=0,browserRevision=0;
  let timer:ReturnType<typeof setTimeout>|undefined;
  const observer=view?.IntersectionObserver?new view.IntersectionObserver(entries=>{
    for(const entry of entries){
      const tile=tiles.get(entry.target as HTMLElement);
      if(tile)tile.visible=entry.isIntersecting;
    }
    schedule();
  }):null;

  // Older webviews can measure the currently displayed part of the drawer.
  function measure(){
    if(!observer&&view){
      const bounds=root.getBoundingClientRect();
      const top=Math.max(0,bounds.top),bottom=Math.min(view.innerHeight,bounds.bottom);
      for(const [element,tile] of tiles){
        const box=element.getBoundingClientRect();
        tile.visible=box.height>0&&box.top<bottom&&box.bottom>top;
      }
    }
  }
  function schedule(){
    if(timer!==undefined){clearTimeout(timer);timer=undefined;}
    if(!active||disposed||doc.hidden||running>=concurrency||!tiles.size)return;
    if(!observer)measure();
    let earliest=Infinity;
    for(const tile of tiles.values())if(tile.visible&&!tile.checking)earliest=Math.min(earliest,tile.retryAt);
    if(!Number.isFinite(earliest))return;
    timer=setTimeout(()=>{
      timer=undefined;
      if(!active||disposed||doc.hidden)return;
      measure();
      for(const [element,tile] of tiles){
        if(running>=concurrency)break;
        if(tile.visible&&!tile.checking&&tile.retryAt<=Date.now())void inspect(element,tile);
      }
    },Math.max(60,earliest-Date.now()));
  }
  function forget(element:HTMLElement){
    observer?.unobserve(element);tiles.delete(element);
  }
  async function inspect(element:HTMLElement,tile:Tile){
    running++;tile.checking=true;
    const revision=browserRevision;
    let found:number|null|undefined|'idle'=null;
    try{found=await tile.check();}catch{/* Keep transient failures eligible for another check. */}
    running--;tile.checking=false;
    if(tiles.get(element)===tile){
      tile.deferred=found===undefined;
      if(found==='idle')tile.retryAt=revision===browserRevision?Infinity:0;
      else if(found===undefined){tile.retryAt=Date.now()+tile.delay;tile.delay=Math.min(tile.delay*2,6000);}
      else if(found===null&&++tile.attempts<3){tile.retryAt=Date.now()+20_000*tile.attempts;}
      else{
        forget(element);
        if(found)tile.found(found);
      }
    }
    schedule();
  }
  if(!observer){root.addEventListener('scroll',schedule,{passive:true});view?.addEventListener('resize',schedule);}
  doc.addEventListener('visibilitychange',schedule);
  return {
    watch(element:HTMLElement,check:Tile['check'],found:Tile['found']){
      tiles.set(element,{check,found,visible:false,checking:false,attempts:0,retryAt:0,deferred:false,delay:1500});
      observer?.observe(element);if(!observer)queueMicrotask(schedule);
    },
    forget,
    clear(){observer?.disconnect();tiles.clear();if(timer!==undefined){clearTimeout(timer);timer=undefined;}},
    setActive(value:boolean){active=value;if(value)schedule();},
    browserReady(){
      browserRevision++;
      for(const tile of tiles.values())if(tile.retryAt===Infinity){tile.retryAt=0;tile.delay=1500;}
      schedule();
    },
    wake(){for(const tile of tiles.values())if(tile.deferred&&!tile.checking){tile.retryAt=0;tile.delay=1500;}schedule();},
    dispose(){
      disposed=true;this.clear();
      root.removeEventListener('scroll',schedule);view?.removeEventListener('resize',schedule);
      doc.removeEventListener('visibilitychange',schedule);
    }
  };
}
