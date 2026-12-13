export type LorebookPageStatus = 'available' | 'empty' | 'unavailable' | 'invalid' | 'timeout' | 'too-large';
export type LorebookPagePhase = 'request' | 'body' | 'decode' | 'evaluate' | 'parse';
export type LorebookPageReason = 'timeout' | 'response-too-large' | 'body-unreadable' | 'aborted'
  | 'request-failed' | 'body-read-failed' | 'decode-failed' | 'parse-failed' | 'runtime-failed' | 'unknown-failure'
  | 'invalid-book-id' | 'invalid-options' | 'invalid-response' | 'http-error'
  | 'page-store-missing' | 'page-store-invalid' | 'page-store-rejected' | 'page-store-ambiguous'
  | 'description-empty' | 'description-sampled-empty';
export type LorebookPageErrorName = 'Error' | 'TypeError' | 'ReferenceError' | 'SyntaxError' | 'RangeError'
  | 'AbortError' | 'TimeoutError' | 'NetworkError' | 'SecurityError' | 'InvalidStateError' | 'NotSupportedError' | 'UnknownError';
export interface LorebookPageResult {
  bookId: string;
  sourceUrl: string;
  source: 'lorebook-page';
  status: LorebookPageStatus;
  text: string;
  sourceCharacters?: number;
  truncated?: boolean;
  httpStatus?: number;
  phase?: LorebookPagePhase;
  reason?: LorebookPageReason;
  errorName?: LorebookPageErrorName;
}
export interface LorebookPageOptions { timeoutMs?: number; maxBytes?: number }
export function parseLorebookPage(html: unknown, id: string): LorebookPageResult;
export function fetchLorebookPage(page: any, id: string, options?: LorebookPageOptions): Promise<LorebookPageResult>;
