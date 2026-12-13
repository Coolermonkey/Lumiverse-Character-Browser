// Background Janitor retrieval needs only the source, its session service and
// Cloudflare challenge resources. Arbitrary card-embedded URLs are not needed.
// This is a request allowlist, not a replacement for OS-level network isolation.
// JanitorAI serves its frontend bundle and media from named BunnyCDN hosts;
// exact hostnames only — b-cdn.net is shared infrastructure.
const janitorAssetHosts=new Set([
  'frontend-production-assets.b-cdn.net', // app bundle — the SPA cannot boot without it
  'janitorsunite.b-cdn.net',               // avatars and page media
  'fonts.googleapis.com',                  // page fonts
]);
export function janitorNetworkTarget(value:string){
  try{
    const url=new URL(value);
    if(url.protocol!=='https:'||url.port||url.username||url.password)return false;
    const host=url.hostname;
    return host==='janitorai.com'||host.endsWith('.janitorai.com')
      ||host.endsWith('.supabase.co')||host==='challenges.cloudflare.com'
      ||janitorAssetHosts.has(host);
  }catch{return false;}
}
