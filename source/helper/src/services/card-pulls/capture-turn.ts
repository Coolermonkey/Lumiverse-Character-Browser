/** Abort signals invalidate late page replacements as well as bounding the wait.
 * The caller must keep account restoration separate from retiring the sender. */
export async function finishCaptureRetirement(stop:(signal:AbortSignal)=>Promise<void>,timeoutMs=5000){
  const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined;
  try{
    await Promise.race([
      Promise.resolve().then(()=>stop(controller.signal)),
      new Promise<never>((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Object.assign(Error('Timed out retiring the capture page. Account cleanup will still be attempted.'),{code:'CAPTURE_RETIRE_TIMEOUT'}));},timeoutMs);}),
    ]);
  }finally{clearTimeout(timer);controller.abort();}
}

/** Keep the deadline active until both the browser send and its capture finish.
 * A captured response alone does not prove that the sender's browser actions
 * have settled. On failure, retire that page before account cleanup continues.
 */
export async function runCaptureTurn<T>(options: {
  send: () => Promise<void>;
  capture: Promise<T>;
  cancelCapture: (error: unknown) => void;
  stopSend: (signal:AbortSignal) => Promise<void>;
  assertActive: () => void;
  timeoutMs: number;
  pollMs?: number;
  retirementMs?: number;
}): Promise<T> {
  // Cancellation can fail before Promise.all is installed. Handle the capture
  // immediately so cancelCapture cannot produce an unhandled rejection.
  options.capture.catch(() => {});
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let poll: ReturnType<typeof setInterval> | undefined;
  let started = false, stopped = false;
  const clear = () => { clearTimeout(timeout); clearInterval(poll); };
  try {
    options.assertActive();
    const deadline = new Promise<never>((_resolve, reject) => {
      timeout = setTimeout(() => reject(Object.assign(
        Error('Timed out completing the JanitorAI message send and prompt capture.'),
        {code: 'CAPTURE_TURN_TIMEOUT'},
      )), options.timeoutMs);
      poll = setInterval(() => {
        try { options.assertActive(); } catch (error) { reject(error); }
      }, options.pollMs ?? 250);
    });
    const sender = Promise.resolve().then(() => {
      if (stopped) throw Error('Capture turn stopped before sending.');
      options.assertActive();
      started = true;
      return options.send();
    });
    const [, record] = await Promise.race([
      Promise.all([sender, options.capture]), deadline,
    ]);
    options.assertActive();
    return record;
  } catch (error) {
    stopped = true;
    clear();
    try { options.cancelCapture(error); } catch { /* Preserve the turn error. */ }
    // Even a settled click can leave a request in flight. Retire its page on
    // every failed started turn, so a late response cannot reach a later waiter.
    if (started) {
      try { await finishCaptureRetirement(options.stopSend,options.retirementMs); }
      catch (retirement:any) {
        if(retirement?.code==='CAPTURE_RETIRE_TIMEOUT')throw Object.assign(retirement,{cause:error});
        // Normal account cleanup retries other page errors separately.
      }
    }
    throw error;
  } finally {
    clear();
  }
}
