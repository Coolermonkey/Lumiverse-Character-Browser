export type ConnectionState='connected'|'reconnecting'|'failed';
export function connectionInterrupted(error:any){
  return error?.code==='CONNECTION_INTERRUPTED'||error?.code==='HELPER_UNAVAILABLE'||
    /^(?:Connection interrupted|(?:Character Browser|Card\s+Pulls) helper is unavailable|NetworkError|Failed to fetch|Network request failed|Load failed\b)/i.test(error?.message||'');
}

// Probe the saved state. Starting downloads, imports and sign-ins is never part of the probe.
export function createConnectionRecovery<T>(probe:()=>Promise<T>,changed:(state:ConnectionState)=>void,restored:(value:T)=>void){
  let state:ConnectionState='connected',attempt=0,checking=false,disposed=false,silent=false;
  let timer:ReturnType<typeof setTimeout>|undefined;
  const delays=[1000,3000];
  function set(next:ConnectionState){state=next;changed(next);}
  async function check(){
    if(disposed||checking||state==='connected')return;
    clearTimeout(timer);checking=true;
    let value:T;
    try{
      value=await probe();
    }catch{
      if(disposed)return;
      if(silent){silent=false;changed('reconnecting');}
      if(attempt<delays.length)timer=setTimeout(check,delays[attempt++]);
      else set('failed');
      return;
    }finally{checking=false;}
    if(!disposed){silent=false;set('connected');restored(value);}
  }
  function retry(quiet=false){
    if(disposed||checking)return;
    silent=quiet&&state==='connected';
    attempt=0;
    if(silent)state='reconnecting';else set('reconnecting');
    void check();
  }
  return {
    get active(){return state!=='connected';},
    interrupt(){if(state==='connected')retry();},
    retry,
    dispose(){disposed=true;clearTimeout(timer);}
  };
}
