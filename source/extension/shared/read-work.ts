import {AsyncLocalStorage} from 'node:async_hooks';

export type WorkPriority = 'interactive' | 'browse' | 'download' | 'background';
export type ReadWork = {signal?: AbortSignal; priority: WorkPriority; yieldable?: boolean};
const context = new AsyncLocalStorage<ReadWork>();
export const currentReadWork = (): ReadWork => context.getStore() ?? {priority: 'browse'};
export const runReadWork = <T>(work: ReadWork, action: () => Promise<T>) => context.run(work, action);
export const canceledRead = () => Object.assign(Error('This read was canceled.'), {name: 'AbortError', code: 'READ_CANCELED'});
export const deferredRead = () => Object.assign(Error('Background work is paused.'), {code: 'READ_DEFERRED'});
export function assertReadActive() { currentReadWork().signal?.throwIfAborted(); }
export function isDeferredRead(error: any) { return error?.code === 'READ_DEFERRED' || error?.code === 'READ_CANCELED' || error?.name === 'AbortError'; }

const rank: Record<WorkPriority, number> = {interactive: 0, download: 1, browse: 2, background: 3};
type Ticket = {work: ReadWork; key?: string; exclusive: boolean; deferWhenBusy?: boolean; controller?: AbortController; action: () => Promise<any>; resolve: (value: any) => void; reject: (error: any) => void; off: () => void};
/** Only explicitly yieldable reads may restart an unfinished step. Writes and
 * ordinary tasks are never replayed; a permit is held until cleanup settles. */
export class WorkQueue {
  private waiting: Ticket[] = [];
  private active = new Set<Ticket>();
  constructor(private limit: () => number, private maxQueued = 32) {}
  run<T>(action: () => Promise<T>, work = currentReadWork(), options: {key?: string; exclusive?: boolean; deferWhenBusy?: boolean} = {}): Promise<T> {
    if (work.signal?.aborted) return Promise.reject(work.signal.reason ?? canceledRead());
    if (this.waiting.length >= this.maxQueued) return Promise.reject(Error('Too many requests are waiting. Try again shortly.'));
    return new Promise<T>((resolve, reject) => {
      const ticket: Ticket = {work, action, resolve, reject, key: options.key, exclusive: !!options.exclusive, deferWhenBusy: options.deferWhenBusy, off: () => {}};
      const abort = () => {
        const index = this.waiting.indexOf(ticket);
        if (index < 0) return;
        this.waiting.splice(index, 1); ticket.off(); reject(work.signal?.reason ?? canceledRead()); this.wake();
      };
      work.signal?.addEventListener('abort', abort, {once: true});
      ticket.off = () => work.signal?.removeEventListener('abort', abort);
      this.waiting.push(ticket); this.wake();
      // Decorative/background RPCs already have a resumable caller. Return a
      // deferral rather than spending their transport timeout in a queue.
      if(ticket.deferWhenBusy&&this.waiting.includes(ticket)){
        this.waiting.splice(this.waiting.indexOf(ticket),1);ticket.off();reject(deferredRead());
      }
    });
  }
  wake() {
    this.waiting.sort((a, b) => rank[a.work.priority] - rank[b.work.priority]);
    while (this.active.size < Math.max(1, this.limit())) {
      if ([...this.active].some(row => row.exclusive)) return;
      const firstExclusive = this.waiting.findIndex(row => row.exclusive);
      const index = this.waiting.findIndex((row, i) =>
        (firstExclusive < 0 || i <= firstExclusive) &&
        (!row.exclusive || !this.active.size) &&
        (!row.key || ![...this.active].some(active => active.key === row.key)) &&
        // One automatic request at a time; foreground demand can reclaim its
        // slot, so spare capacity needn't sit unused beside a running preview.
        (row.work.priority !== 'background' || ![...this.active].some(active => active.work.priority === 'background')));
      if (index < 0) {this.yieldForWaiting();return;}
      const ticket = this.waiting.splice(index, 1)[0]; this.active.add(ticket);
      const controller=ticket.work.yieldable?new AbortController():undefined;
      ticket.controller=controller;
      const signal=controller?(ticket.work.signal?AbortSignal.any([ticket.work.signal,controller.signal]):controller.signal):ticket.work.signal;
      let resume=false;
      void runReadWork({...ticket.work,signal}, async () => {
        signal?.throwIfAborted(); return ticket.action();
      }).then(ticket.resolve, error=>{
        // Our own scheduling interruption is resumable. Cancellation by the
        // caller (including an outer queue) always wins over resumption.
        if(controller?.signal.aborted&&!ticket.work.signal?.aborted&&!ticket.deferWhenBusy)resume=true;
        else ticket.reject(error);
      }).finally(() => {
        this.active.delete(ticket);ticket.controller=undefined;
        if(resume){
          if(ticket.work.signal?.aborted){ticket.off();ticket.reject(ticket.work.signal.reason??canceledRead());}
          else this.waiting.push(ticket);
        }else ticket.off();
        this.wake();
      });
    }
    this.yieldForWaiting();
  }
  private yieldForWaiting(){
    const next=this.waiting[0];if(!next)return;
    const occupied=[...this.active];
    const sameLane=next.key?occupied.filter(row=>row.key===next.key):[];
    const candidates=sameLane.length&&!next.exclusive?sameLane:occupied;
    if(!next.exclusive&&candidates.some(row=>row.controller?.signal.aborted))return;
    const conflicts=candidates.filter(row=>row.controller&&!row.controller.signal.aborted&&rank[row.work.priority]>rank[next.work.priority]&&
      (next.exclusive||row.exclusive||next.key&&row.key===next.key||this.active.size>=Math.max(1,this.limit())));
    // One released slot is enough unless an exclusive operation needs all.
    for(const row of (next.exclusive?conflicts:conflicts.slice(0,1)))row.controller!.abort(deferredRead());
  }
  get busy() { return this.active.size + this.waiting.length; }
}

const retiringPages = new WeakMap<object, {closing: Set<any>; anchor?: Promise<any>}>();
/** Firefox cannot create another tab after its last window is closed. Keep a
 * neutral replacement available when canceling the final owned read page. */
export async function closeReadPage(page:any) {
  const browserContext=page.context?.();
  if(!browserContext){await page.close().catch(()=>{});return;}
  let state=retiringPages.get(browserContext);
  if(!state){state={closing:new Set()};retiringPages.set(browserContext,state);}
  state.closing.add(page);
  try{
    if(!browserContext.pages().some((other:any)=>!other.isClosed()&&!state!.closing.has(other))) {
      state.anchor??=browserContext.newPage();
      await state.anchor.catch(()=>{});
    }
    await page.close().catch(()=>{});
  }finally{state.closing.delete(page);if(!state.closing.size)state.anchor=undefined;}
}

/** Closing a uniquely owned read page aborts navigation and page-side fetches too. */
export async function withReadPage<T>(page: any, action: () => Promise<T>): Promise<T> {
  const signal = currentReadWork().signal;
  let closing:Promise<void>|undefined;
  const abort = () => { closing??=closeReadPage(page); };
  signal?.addEventListener('abort', abort, {once: true});
  try {
    if(signal?.aborted){abort();signal.throwIfAborted();}
    const value = await action(); signal?.throwIfAborted(); return value;
  } catch (error) { if (signal?.aborted) throw signal.reason ?? canceledRead(); throw error; }
  finally { signal?.removeEventListener('abort', abort); await closing; }
}

/** Cancel waiting for a shared lifecycle event without interrupting its owner. */
export function waitForRead<T>(promise:Promise<T>,signal?:AbortSignal):Promise<T>{
  if(!signal)return promise;
  if(signal.aborted)return Promise.reject(signal.reason??canceledRead());
  return new Promise((resolve,reject)=>{
    const abort=()=>{signal.removeEventListener('abort',abort);reject(signal.reason??canceledRead());};
    signal.addEventListener('abort',abort,{once:true});
    promise.then(value=>{signal.removeEventListener('abort',abort);resolve(value);},error=>{signal.removeEventListener('abort',abort);reject(error);});
  });
}
