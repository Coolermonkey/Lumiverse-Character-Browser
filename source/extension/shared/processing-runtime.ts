import {WorkQueue, currentReadWork, runReadWork, canceledRead, deferredRead} from './read-work';
import {processingPolicy} from './processing-policy';

/** Request limits and expiring activity, isolated by authenticated user. */
export class ProcessingRuntime {
  private pools = new Map<string, WorkQueue>();
  private activity = new Map<string, {user: string; source: string; until: number; expires: number; revision: number}>();
  private backgrounds = new Set<{user: string; source: string; controller: AbortController}>();
  private reads = new Map<string, AbortController>();
  private canceled = new Map<string, number>();
  constructor(private now = Date.now) {}
  private sweep() {
    for (const [key, value] of this.activity) if (value.expires <= this.now()) this.activity.delete(key);
    for (const [key, until] of this.canceled) if (until <= this.now()) this.canceled.delete(key);
  }
  paused(user: string, source: string) {
    this.sweep(); return [...this.activity.values()].some(row => row.user === user && row.source === source && row.until > this.now());
  }
  interaction(user: string, client: string, source: string, active: boolean, revision: number) {
    if (!client || client.length > 200 || !['janitor','chub','saucepan','datacat'].includes(source) || !Number.isSafeInteger(revision) || revision < 0) throw Error('Invalid preview activity.');
    this.sweep(); const key = JSON.stringify([user, client]), previous = this.activity.get(key);
    if (previous && previous.revision > revision) return {active: previous.until > this.now()};
    if (!previous && this.activity.size >= 64) throw Error('Too many connected previews.');
    // Retain an inactive revision briefly too, so an older open cannot revive it.
    this.activity.set(key, {user, source, revision, until: active?this.now()+20000:0, expires:this.now()+30000});
    // An open preview is not a resource reservation. The page/request queues
    // yield only when actual foreground work needs their capacity.
    return {active};
  }
  async background<T>(user: string, source: string, action: () => Promise<T>, caller?: AbortSignal) {
    const task = {user, source, controller: new AbortController()}; this.backgrounds.add(task);
    const signal=caller?AbortSignal.any([task.controller.signal,caller]):task.controller.signal;
    try {
      signal.throwIfAborted();
      const result = await runReadWork({priority:'background',yieldable:true,signal},action);
      signal.throwIfAborted();
      return result;
    }
    finally { this.backgrounds.delete(task); }
  }
  private readKey(user: string, client: unknown, key: unknown) {
    if (typeof client !== 'string' || !client || client.length > 200 || typeof key !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(key)) throw Error('Invalid read handle.');
    return JSON.stringify([user, client, key]);
  }
  begin(user: string, client: unknown, key: unknown) {
    this.sweep(); const id = this.readKey(user, client, key);
    if (this.reads.has(id)) throw Error('This read is already running.');
    if (this.reads.size >= 64) throw Error('Too many active reads.');
    const controller = new AbortController(); this.reads.set(id, controller);
    if (this.canceled.has(id)) controller.abort(canceledRead());
    return {signal: controller.signal, close: () => {if (this.reads.get(id) === controller) this.reads.delete(id);}};
  }
  cancel(user: string, client: unknown, key: unknown) {
    this.sweep(); const id = this.readKey(user, client, key);
    this.reads.get(id)?.abort(canceledRead()); this.canceled.set(id, this.now() + 120000);
    while (this.canceled.size > 128) this.canceled.delete(this.canceled.keys().next().value!);
    return {canceled: true};
  }
  network<T>(user: string, action: () => Promise<T>) {
    let pool = this.pools.get(user);
    if (!pool) {pool = new WorkQueue(() => processingPolicy.requests); this.pools.set(user, pool);}
    const work=currentReadWork();
    return pool.run(action, work, {deferWhenBusy:work.priority==='background'});
  }
  stop() {for (const controller of this.reads.values()) controller.abort(canceledRead()); for (const task of this.backgrounds) task.controller.abort(deferredRead()); this.activity.clear();}
}
