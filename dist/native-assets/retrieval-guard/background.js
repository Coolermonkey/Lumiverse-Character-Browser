'use strict';
// Enforce at Firefox's network layer, including sockets opened by web workers.
// No account data is read, saved or forwarded by this extension.
browser.webRequest.onBeforeRequest.addListener(
  () => ({ cancel: true }),
  { urls: ['<all_urls>'], types: ['websocket'] },
  ['blocking'],
);
browser.webRequest.onBeforeSendHeaders.addListener(
  request => ({ cancel: (request.requestHeaders || []).some(header =>
    header.name.toLowerCase() === 'service-worker'
    || (header.name.toLowerCase() === 'sec-fetch-dest' && header.value === 'serviceworker')) }),
  { urls: ['http://*/*', 'https://*/*'] },
  ['blocking', 'requestHeaders'],
);

// A controlled, locally fulfilled startup page checks these listeners loaded.
browser.runtime.onMessage.addListener(message => {
  if (message === 'card-pulls-guard-ready') return Promise.resolve({ version: 1 });
});
