import type {EventEmitter} from 'node:events';

// An extraction is published only after it finishes, in one synchronous atomic
// write. Closing the host disables publication even while shutdown awaits other
// services. This does not listen to browser-tab visibility or disconnects.
export function createExtractionLifetime(events:Pick<EventEmitter,'on'|'off'>,bundleToken?:string,onStop?:()=>void){
  let stopped=false;
  const interrupt=()=>{if(stopped)return;stopped=true;onStop?.();};
  const message=(value:any)=>{if(bundleToken&&value?.type==='bundle-shutdown'&&value.token===bundleToken)interrupt();};
  events.on('SIGINT',interrupt);events.on('SIGTERM',interrupt);events.on('disconnect',interrupt);
  if(bundleToken)events.on('message',message);
  return {
    interrupt,
    assertActive(){if(stopped)throw Object.assign(Error('Lumiverse is closing. This download will resume after reopening.'),{code:'DOWNLOAD_INTERRUPTED',retryable:true});},
    dispose(){events.off('SIGINT',interrupt);events.off('SIGTERM',interrupt);events.off('disconnect',interrupt);if(bundleToken)events.off('message',message);},
  };
}
