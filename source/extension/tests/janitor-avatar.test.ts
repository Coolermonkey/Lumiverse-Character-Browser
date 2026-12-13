import {test,expect} from 'bun:test';
import {downloadJanitorAvatar} from '../shared/janitor-avatar';
const url='https://ella.janitorai.com/bot-avatars/example.webp?width=1200';
test('downloads image bytes with bounded public-host fetch and keeps the image type',async()=>{
  const bytes=new Uint8Array([82,73,70,70,0,0,0,0,87,69,66,80]);
  const value=await downloadJanitorAvatar(url,async(target,options)=>{
    expect(target).toBe(url);expect(options.maxBytes).toBe(20*1024*1024);expect(options.timeoutMs).toBe(30000);
    expect(options.allowedOrigins).toEqual(['https://ella.janitorai.com','https://janitorsunite.b-cdn.net']);
    return new Response(bytes,{headers:{'content-type':'image/webp; charset=binary'}});
  });
  expect(value).toBe('data:image/webp;base64,'+Buffer.from(bytes).toString('base64'));
});
test('rejects unsafe URLs before invoking the network fetcher',async()=>{
  for(const value of ['http://ella.janitorai.com/a','https://127.0.0.1/a','https://evil.test/a','https://ella.janitorai.com:7860/a','https://user:pass@ella.janitorai.com/a','relative.webp']){
    let called=false;
    await expect(downloadJanitorAvatar(value,async()=>{called=true;return new Response();})).rejects.toThrow('Unsupported');
    expect(called).toBe(false);
  }
});
test('rejects HTTP errors, HTML challenges, empty images and oversized bodies',async()=>{
  for(const response of [new Response('unavailable',{status:503}),new Response('<html>verify</html>',{headers:{'content-type':'text/html'}}),new Response('',{headers:{'content-type':'image/webp'}}),new Response(new Uint8Array(20*1024*1024+1),{headers:{'content-type':'image/webp'}})]){
    await expect(downloadJanitorAvatar(url,async()=>response)).rejects.toThrow();
  }
});
test('preserves network failures for a useful extraction notice',async()=>{
  await expect(downloadJanitorAvatar(url,async()=>{throw Error('Request timed out');})).rejects.toThrow('timed out');
});
