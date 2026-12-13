import {catalogAvatar} from './catalog';

const maxBytes=20*1024*1024;
type ImageFetch=(url:string,options:{maxBytes:number;timeoutMs:number;allowedOrigins:readonly string[]})=>Promise<Response>;

// Public portraits do not need the page's cookie jar. Fetch outside the browser
// so page hydration, navigation, CSP and browser fetch failures cannot drop them.
// The host's safeFetch enforces public DNS, redirect origins and streaming limits.
export async function downloadJanitorAvatar(url:string,fetchImage:ImageFetch):Promise<string>{
  const normalized=/^https:\/\//i.test(url)?catalogAvatar(url):null;
  if(!normalized)throw Error('Unsupported JanitorAI avatar URL.');
  const allowedOrigins=[...new Set([new URL(normalized).origin,'https://ella.janitorai.com','https://janitorsunite.b-cdn.net'])];
  const response=await fetchImage(normalized,{maxBytes,timeoutMs:30000,allowedOrigins});
  const mime=(response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
  if(!response.ok||!/^image\/(png|jpeg|jpg|webp|gif|avif)$/.test(mime)){
    await response.body?.cancel();
    throw Error(!response.ok?`Avatar download returned HTTP ${response.status}.`:'Avatar download did not return a supported image.');
  }
  const bytes=Buffer.from(await response.arrayBuffer());
  if(!bytes.length||bytes.length>maxBytes)throw Error('Avatar download was empty or exceeded 20 MB.');
  return `data:${mime};base64,${bytes.toString('base64')}`;
}
