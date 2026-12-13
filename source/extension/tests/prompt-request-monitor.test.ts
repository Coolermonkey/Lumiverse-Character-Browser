import {expect, test} from 'bun:test';
import {EventEmitter} from 'node:events';
import {startPromptRequestMonitor} from '../shared/prompt-request-monitor';

const request = (url = 'https://janitorai.com/generateAlpha', method = 'POST') => ({
  url: () => url, method: () => method,
  postData: () => { throw Error('Request content must not be read'); },
  headers: () => { throw Error('Request headers must not be read'); },
});
const response = (req: any, status = 200) => ({
  request: () => req, status: () => status,
  body: () => { throw Error('Response content must not be read'); },
});

test('monitor ignores unrelated methods, origins and endpoint suffixes', () => {
  const page = new EventEmitter(), monitor = startPromptRequestMonitor(page);
  for (const req of [
    request(undefined, 'GET'), request('http://janitorai.com/generateAlpha'),
    request('https://janitorai.com.evil.invalid/generateAlpha'),
    request('https://example.com/generateAlpha'), request('https://janitorai.com:8443/generateAlpha'),
    request('https://janitorai.com/generateAlpha/extra'), request('https://janitorai.com/not-generateAlpha'),
    request('https://janitorai.com/other/generateAlpha'),
  ]) {
    page.emit('request', req); page.emit('response', response(req)); page.emit('requestfailed', req);
  }
  expect(monitor.snapshot()).toEqual({requestSeen: false}); monitor.dispose();
});

test('monitor accepts root and hampter prompt paths with queries and trailing slash', () => {
  for (const path of ['/generateAlpha', '/generateAlpha/?v=1', '/hampter/generateAlpha?x=1']) {
    const page = new EventEmitter(), monitor = startPromptRequestMonitor(page);
    const req = request('https://janitorai.com' + path), before = Date.now();
    page.emit('request', req); page.emit('response', response(req, 429));
    const state = monitor.snapshot();
    expect(state.requestSeen).toBe(true); expect(state.responseStatus).toBe(429);
    expect(state.requestStartedAt).toBeGreaterThanOrEqual(before);
    expect(state.responseReceivedAt).toBeGreaterThanOrEqual(state.requestStartedAt!);
    expect(state.responseReceivedAt).toBeLessThanOrEqual(Date.now());
    expect(Object.keys(state).sort()).toEqual(['requestSeen', 'requestStartedAt', 'responseReceivedAt', 'responseStatus'].sort());
    monitor.dispose();
  }
});

test('monitor only accepts responses and failures from its first observed request', () => {
  const page = new EventEmitter(), earlier = request(), first = request(), second = request();
  page.emit('request', earlier);
  const monitor = startPromptRequestMonitor(page);
  page.emit('response', response(earlier)); expect(monitor.snapshot()).toEqual({requestSeen: false});
  page.emit('request', first); page.emit('request', second);
  page.emit('response', response(earlier)); page.emit('response', response(second, 500));
  page.emit('requestfailed', second);
  expect(monitor.snapshot().responseStatus).toBeUndefined(); expect(monitor.snapshot().requestFailed).toBeUndefined();
  page.emit('response', response(first, 503)); page.emit('response', response(first, 200));
  page.emit('requestfailed', first);
  expect(monitor.snapshot().responseStatus).toBe(503); expect(monitor.snapshot().requestFailed).toBe(true);
  monitor.dispose();
});

test('disposal removes listeners and freezes snapshots even if a handler was retained', () => {
  const page = new EventEmitter(), monitor = startPromptRequestMonitor(page), req = request();
  const handlers = ['request', 'response', 'requestfailed'].map(event => page.listeners(event)[0]);
  page.emit('request', req); const before = monitor.snapshot();
  monitor.dispose(); monitor.dispose();
  for (const event of ['request', 'response', 'requestfailed']) expect(page.listenerCount(event)).toBe(0);
  handlers[0](request()); handlers[1](response(req)); handlers[2](req);
  expect(monitor.snapshot()).toEqual(before);
  before.requestSeen = false;
  expect(monitor.snapshot().requestSeen).toBe(true);
});

test('malformed events and unavailable event APIs do not fail extraction', () => {
  const page = new EventEmitter(), monitor = startPromptRequestMonitor(page);
  page.emit('request', null); page.emit('request', request('not a url'));
  expect(monitor.snapshot()).toEqual({requestSeen: false});
  const req = request(); page.emit('request', req);
  page.emit('response', null); page.emit('response', response(req, NaN));
  expect(monitor.snapshot().responseStatus).toBeUndefined(); monitor.dispose();
  const unsupported = startPromptRequestMonitor({});
  expect(unsupported.snapshot()).toEqual({requestSeen: false}); unsupported.dispose();
});
