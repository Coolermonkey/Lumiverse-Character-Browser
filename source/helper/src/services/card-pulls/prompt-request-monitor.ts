export type PromptRequestSnapshot = {
  requestSeen: boolean;
  requestStartedAt?: number;
  responseStatus?: number;
  responseReceivedAt?: number;
  requestFailed?: boolean;
};

/** Observe only the first prompt-assembly request begun during this turn.
 * Request identity is kept in memory; URLs, headers and bodies are never saved.
 */
export function startPromptRequestMonitor(page: any): {
  snapshot(): PromptRequestSnapshot;
  dispose(): void;
} {
  const state: PromptRequestSnapshot = {requestSeen: false};
  let active = true, firstRequest: any;
  const onRequest = (request: any) => {
    if (!active || state.requestSeen) return;
    try {
      if (request.method() !== 'POST') return;
      const url = new URL(request.url());
      if (url.origin !== 'https://janitorai.com' ||
          !/^\/(?:hampter\/)?generateAlpha\/?$/.test(url.pathname)) return;
      firstRequest = request;
      state.requestSeen = true;
      state.requestStartedAt = Date.now();
    } catch { /* Malformed event data must never interrupt extraction. */ }
  };
  const onResponse = (response: any) => {
    if (!active || !state.requestSeen || state.responseReceivedAt !== undefined) return;
    try {
      if (response.request() !== firstRequest) return;
      const status = response.status();
      if (!Number.isInteger(status) || status < 100 || status > 599) return;
      state.responseStatus = status;
      state.responseReceivedAt = Date.now();
    } catch { /* A disconnected page can invalidate response handles. */ }
  };
  const onRequestFailed = (request: any) => {
    if (active && state.requestSeen && request === firstRequest) state.requestFailed = true;
  };
  const listeners: [string, (event: any) => void][] = [
    ['request', onRequest], ['response', onResponse], ['requestfailed', onRequestFailed],
  ];
  for (const [event, listener] of listeners) {
    try { page.on?.(event, listener); } catch { /* Diagnostics are best effort. */ }
  }
  return {
    snapshot: () => ({...state}),
    dispose() {
      if (!active) return;
      active = false;
      firstRequest = undefined;
      for (const [event, listener] of listeners) {
        try {
          if (typeof page.off === 'function') page.off(event, listener);
          else page.removeListener?.(event, listener);
        } catch { /* Page closure may have already removed the listeners. */ }
      }
    },
  };
}
