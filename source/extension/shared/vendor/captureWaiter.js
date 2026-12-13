'use strict';

// The rejection is handled immediately, including while sendMessage is still
// running. cancel removes both the timer and registration on every failure path.
function createCaptureWaiter(waiters, timeout) {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  promise.catch(() => {});
  let timer;
  const finish = (fn, value) => {
    clearTimeout(timer);
    waiters.delete(waiter);
    fn(value);
  };
  const waiter = {
    promise,
    resolve: (value) => finish(resolve, value),
    cancel: (error = new Error('Capture cancelled')) => finish(reject, error),
  };
  timer = setTimeout(() => waiter.cancel(new Error('timed out waiting for a generateAlpha capture')), timeout);
  waiters.add(waiter);
  return waiter;
}

module.exports = { createCaptureWaiter };
