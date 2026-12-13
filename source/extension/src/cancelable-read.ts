type Request=(command:string,args:any,timeout?:number,signal?:AbortSignal)=>Promise<any>;

/** Only side-effect-free RPCs use this lifetime. Cancellation is scoped by the
 * authenticated frontend session on the host, never by caller-supplied identity. */
export async function cancelableRead(request:Request,uuid:()=>string,command:'gallery'|'tag-options'|'card-favorite'|'catalog-lorebooks',args:any,signal?:AbortSignal){
  if(command==='card-favorite'&&args.liked!==undefined)throw Error('Like changes cannot be sent as preview reads.');
  signal?.throwIfAborted();
  const readKey=uuid();let canceled=false;
  const cancel=()=>{
    if(canceled)return;canceled=true;
    void request('cancel-read',{readKey}).catch(()=>{});
  };
  signal?.addEventListener('abort',cancel,{once:true});
  try{return await request(command,{...args,readKey},undefined,signal);}
  catch(error){cancel();throw error;}
  finally{signal?.removeEventListener('abort',cancel);}
}

// Only the wait before a like is sent is cancelable. The host detaches this
// handle before submitting a single like or unlike. Never retry a write.
export async function setJanitorFavorite(request:Request,uuid:()=>string,id:string,liked:boolean,signal:AbortSignal){
  signal.throwIfAborted();
  const waitKey=uuid();
  const cancel=()=>{void request('cancel-read',{readKey:waitKey}).catch(()=>{});};
  signal.addEventListener('abort',cancel,{once:true});
  try{return await request('card-favorite',{source:'janitor',id,liked,waitKey});}
  catch(error){if(!signal.aborted)cancel();throw error;}
  finally{signal.removeEventListener('abort',cancel);}
}
