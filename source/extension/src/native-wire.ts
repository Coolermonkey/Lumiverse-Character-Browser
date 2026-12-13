// Small ASCII-safe chunks keep UTF-8 and JSON escaping below the host's 1 MiB frame.
export const CHUNK_CHARS=48_000,MAX_CHARS=40_000_000,MAX_PARTS=Math.ceil(MAX_CHARS/CHUNK_CHARS);
export function checksum(text:string){let n=2166136261;for(let i=0;i<text.length;i++){n^=text.charCodeAt(i);n=Math.imul(n,16777619);}return (n>>>0).toString(16).padStart(8,'0');}
export function wireError(error:any){return {message:String(error?.message||error).slice(0,1000),code:typeof error?.code==='string'?error.code:undefined,retryable:error?.retryable===true};}
export function unwrap(value:any){if(value?.error)throw Object.assign(Error(value.error.message),{code:value.error.code,retryable:value.error.retryable});return value?.data;}
export function validateTransfer(value:any){if(!value||typeof value.id!=='string'||!Number.isInteger(value.characters)||value.characters<1||value.characters>MAX_CHARS||value.total!==Math.ceil(value.characters/CHUNK_CHARS)||!/^[a-f0-9]{8}$/.test(value.checksum))throw Error('Invalid native transfer.');return value;}
