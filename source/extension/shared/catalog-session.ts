import {WorkQueue, currentReadWork, isDeferredRead, waitForRead, deferredRead} from './read-work';
import {processingPolicy} from './processing-policy';

/** One owner per persistent profile. Read pages have separate navigation lanes. */
export class CatalogSession<Context> {
  private reads = new Set<Promise<any>>();
  private scans = new Set<AbortController>();
  private extraction: ReadWindow<Context> | null = null;
  private queue = new WorkQueue(() => processingPolicy.readTabs);
  private assigned = new Set<string>();
  // A null lane is an interactive read that can use either physical tab.
  // Named lanes still serialize scans and other callers that require ordering.
  read<T>(standalone: (slot:string) => Promise<T>, existing: (context: Context) => Promise<T>, lane: string | null = 'browse'): Promise<T> {
    const window = this.extraction, parent = currentReadWork();
    const controller=parent.yieldable?new AbortController():undefined;
    const work=controller?{...parent,signal:parent.signal?AbortSignal.any([parent.signal,controller.signal]):controller.signal}:parent;
    if(controller)this.scans.add(controller);
    const result = (async () => {
      // Wait outside the page queue: extraction startup is draining earlier reads.
      const context = window ? await waitForRead(window.ready, work.signal) : null;
      work.signal?.throwIfAborted();
      return this.queue.run(async () => {
        if (window && context && !window.closing) {
          const release = window.borrow();
          try { return await existing(context); }
          catch (error) { if (!window.closing || isDeferredRead(error) || work.signal?.aborted) throw error; }
          finally { release(); }
        }
        if (window) await waitForRead(window.done,work.signal);
        work.signal?.throwIfAborted();
        // Reserve before browser startup. On resumption the scan can take
        // whichever page became free, even if its original tab is still busy.
        const preferred=lane??'info';
        const slot=this.assigned.has(preferred)?(preferred==='info'?'browse':'info'):preferred;
        this.assigned.add(slot);
        try{return await standalone(slot);}
        finally{this.assigned.delete(slot);}
      }, work, {key: lane??undefined,deferWhenBusy:work.priority==='background'});
    })();
    this.reads.add(result);
    void result.finally(() => {this.reads.delete(result);if(controller)this.scans.delete(controller);}).catch(() => {});
    return result;
  }
  async extract<T>(run: (window: ReadWindow<Context>) => Promise<T>): Promise<T> {
    if (this.extraction?.closing) await this.extraction.done;
    if (this.extraction) throw Error('An extraction is already running.');
    const previousReads = [...this.reads], window = new ReadWindow<Context>();
    this.extraction = window;
    // Profile handoff cannot keep a scan's page alive. Return its unfinished
    // read to the caller; catalog cursors and completed discoveries stay intact.
    for(const scan of this.scans)scan.abort(deferredRead());
    try { await Promise.allSettled(previousReads); return await run(window); }
    finally {
      window.close();
      void window.finish().finally(() => { if (this.extraction === window) this.extraction = null; });
    }
  }
}

export class ReadWindow<Context> {
  publish!: (context: Context | null) => void;
  private finished!: () => void;
  readonly ready = new Promise<Context | null>(resolve => { this.publish = resolve; });
  readonly done = new Promise<void>(resolve => { this.finished = resolve; });
  closing = false;
  private readers = 0;
  private idle: (() => void)[] = [];
  private retirement: (() => Promise<void>) | undefined;
  private finishing?: Promise<void>;
  borrow() {
    if (this.closing) throw Error('The browser is retiring.');
    this.readers++; let released = false;
    return () => { if (released) return; released = true; if (!--this.readers) this.idle.splice(0).forEach(resolve => resolve()); };
  }
  retire(close: () => Promise<void>) { this.retirement = close; }
  close() { this.closing = true; this.publish(null); }
  finish(): Promise<void> {
    return this.finishing ??= (async () => {
      try {
        if (this.readers) await new Promise<void>(resolve => this.idle.push(resolve));
        await this.retirement?.();
      } finally { this.finished(); }
    })().catch(() => {});
  }
}
