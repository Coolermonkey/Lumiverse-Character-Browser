// Unfilled authored image tokens are not resource URLs. Do not request the page
// relative to tokens such as [DIVIDER_URL], including their percent-encoded form.
export function isPlaceholderImageUrl(value:string){
 try{return /^\[(?:[A-Z][A-Z0-9_]*_)?URL\]$/.test(decodeURIComponent(new URL(value,'https://placeholder.invalid/').pathname.split('/').pop()||''));}catch{return false;}
}
export function sourceImageUrl(value:string,_source:string){try{const u=new URL(value);if(u.protocol==='https:'&&!u.username&&!u.password)return '/api/v1/images/remote?url='+encodeURIComponent(u.href);}catch{}return '';}
export const sourceThumbnailUrl=sourceImageUrl;
