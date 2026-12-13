import {expect, test} from 'bun:test';
import {runCaptureTurn} from '../shared/capture-turn';

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void, reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return {promise, resolve, reject};
}
const tick = () => new Promise<void>(resolve => setTimeout(resolve, 5));

function fixture(overrides: Record<string, any> = {}) {
  const captured = deferred<string>(), sent = deferred<void>(), calls: string[] = [];
  const options = {
    send: () => { calls.push('send'); return sent.promise; },
    capture: captured.promise,
    cancelCapture: (error: unknown) => { calls.push('cancel'); captured.reject(error); },
    stopSend: async () => { calls.push('stop'); },
    assertActive: () => {}, timeoutMs: 30, pollMs: 2, ...overrides,
  };
  return {captured, sent, calls, options};
}

test('capture turn waits for both halves, in either completion order', async () => {
  for (const captureFirst of [true, false]) {
    const f = fixture({timeoutMs: 500}); let finished = false;
    const result = runCaptureTurn(f.options).then(value => { finished = true; return value; });
    if (captureFirst) f.captured.resolve('record'); else f.sent.resolve();
    await tick(); expect(finished).toBe(false);
    if (captureFirst) f.sent.resolve(); else f.captured.resolve('record');
    expect(await result).toBe('record'); expect(f.calls).toEqual(['send']);
  }
});

test('capturing a response does not disable the sender deadline', async () => {
  const f = fixture(); f.captured.resolve('record');
  await expect(runCaptureTurn(f.options)).rejects.toMatchObject({code: 'CAPTURE_TURN_TIMEOUT'});
  expect(f.calls).toEqual(['send', 'cancel', 'stop']);
});

test('a settled sender still times out and retires a page with an unreturned capture', async () => {
  const f = fixture(); f.sent.resolve();
  await expect(runCaptureTurn(f.options)).rejects.toMatchObject({code: 'CAPTURE_TURN_TIMEOUT'});
  expect(f.calls).toEqual(['send', 'cancel', 'stop']);
});

test('sender failure cancels the capture and preserves the original error', async () => {
  const failure = Error('composer could not send'), f = fixture();
  const result = runCaptureTurn(f.options); f.sent.reject(failure);
  await expect(result).rejects.toBe(failure);
  expect(f.calls).toEqual(['send', 'cancel', 'stop']);
});

test('capture failure stops an outstanding sender before rejection', async () => {
  const failure = Error('capture rejected'), stopped = deferred<void>(), f = fixture();
  f.options.stopSend = () => { f.calls.push('stop'); return stopped.promise; };
  let finished = false;
  const result = runCaptureTurn(f.options).catch(error => { finished = true; return error; });
  await tick(); f.captured.reject(failure); await tick();
  expect(f.calls).toEqual(['send', 'cancel', 'stop']); expect(finished).toBe(false);
  stopped.resolve(); expect(await result).toBe(failure);
});

test('cancellation interrupts a pending turn without waiting for its deadline', async () => {
  const failure = Error('canceled'), f = fixture({timeoutMs: 1000}); let canceled = false;
  f.options.assertActive = () => { if (canceled) throw failure; };
  const result = runCaptureTurn(f.options).catch(error => error);
  await tick(); canceled = true; expect(await result).toBe(failure);
  expect(f.calls).toEqual(['send', 'cancel', 'stop']);
});

test('cancellation before send never opens an outstanding browser operation', async () => {
  const failure = Error('already canceled'), f = fixture({assertActive: () => { throw failure; }});
  await expect(runCaptureTurn(f.options)).rejects.toBe(failure);
  expect(f.calls).toEqual(['cancel']);
});

test('a late sender rejection is handled after a timeout', async () => {
  const f = fixture(); f.captured.resolve('record');
  await expect(runCaptureTurn(f.options)).rejects.toMatchObject({code: 'CAPTURE_TURN_TIMEOUT'});
  f.sent.reject(Error('page closed')); await tick();
  expect(f.calls).toEqual(['send', 'cancel', 'stop']);
});

test('cleanup failure does not replace the original turn failure', async () => {
  const failure = Error('capture rejected'), f = fixture({stopSend: async () => { throw Error('page already closed'); }});
  const result = runCaptureTurn(f.options); f.captured.reject(failure);
  await expect(result).rejects.toBe(failure);
});

test('successful completion clears cancellation polling and deadline timers', async () => {
  let checks = 0;
  const f = fixture({assertActive: () => { checks++; }});
  f.captured.resolve('record'); f.sent.resolve();
  expect(await runCaptureTurn(f.options)).toBe('record');
  const completedChecks = checks;
  await new Promise(resolve => setTimeout(resolve, 50));
  expect(checks).toBe(completedChecks); expect(f.calls).toEqual(['send']);
});

test('retirement deadline releases a stalled stopSend and aborts late cleanup work',async()=>{
 const stopped=deferred<void>();let signal:AbortSignal|undefined;
 const f=fixture({timeoutMs:5,retirementMs:5,stopSend:(value:AbortSignal)=>{signal=value;return stopped.promise;}});
 const result=runCaptureTurn(f.options).catch(error=>error);
 const bounded=await Promise.race([result,new Promise(resolve=>setTimeout(()=>resolve('still waiting'),80))]);
 stopped.resolve();await result;
 expect(bounded).toMatchObject({code:'CAPTURE_RETIRE_TIMEOUT'});expect(signal?.aborted).toBe(true);
});
