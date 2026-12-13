import {test,expect} from 'bun:test';
import {createSaucepanSource,saucepanText} from '../shared/saucepan';
import {createSaucepanLorebookPreview} from '../shared/saucepan-lorebook-preview';
import {readFileSync} from 'node:fs';
const card='11111111-1111-4111-8111-111111111111',book='22222222-2222-4222-8222-222222222222';
const linked={id:book,name:'Harbor records',access_level:'public',short_description:'The port and its people'};
function fixture(overrides:Record<string,any>={}){
 const calls:string[]=[];const responses:any={
  ['/api/v2/companions/'+card]:{companion:{id:card,name:'Captain',lorebook_count:1,open_definition:true}},
  ['/api/v2/companions/'+card+'/lorebooks']:{lorebooks:[linked],lorebook_count:1},
  ['/api/v2/lorebooks/'+book]:{...linked,can_read:'open',chapter_count:2},
  ['/api/v2/lorebooks/'+book+'/chapters']:{chapters:[{index:0,title:'Town',level:0},{index:3,title:'People',level:1}]},
  ['/api/v2/lorebooks/'+book+'/chapters/0']:{index:0,title:'The town',text_fragments:'Town lore'},
  ['/api/v2/lorebooks/'+book+'/chapters/3']:{index:3,title:'People',text_fragments:'Character lore'},...overrides};
 const reader={avatar:async()=>{throw Error('No downloads');},json:async(path:string)=>{calls.push(path);if(!Object.hasOwn(responses,path))throw Error('Unexpected request '+path);const result=responses[path];if(result instanceof Error)throw result;return result;}};
 return {calls,responses,source:createSaucepanSource(reader),preview:createSaucepanLorebookPreview(reader,saucepanText)};
}
test('Saucepan info lists named attachments without reading chapters or definitions',async()=>{
 const f=fixture(),info=await f.source.info(card);expect(info.lorebooks).toHaveLength(1);expect(info.lorebooks![0]).toMatchObject({id:book,title:'Harbor records',canOpen:true,kind:'lorebook'});expect(f.calls).toHaveLength(2);expect(f.calls.some(p=>p.includes('/chapters')||p.includes('/definition'))).toBe(false);
});
test('chapter preview verifies membership, preserves source chapter order and assembles decoded entry JSON',async()=>{
 const f=fixture(),result=await f.source.lorebookPage(card,book);expect(result).toMatchObject({source:'saucepan',id:book,title:'Harbor records',entryCount:2,pageAvailable:false});
 expect(JSON.parse(result.rawJson!).entries).toEqual([{name:'The town',content:'Town lore',extensions:{saucepan:{chapter_index:0,level:0}}},{name:'People',content:'Character lore',extensions:{saucepan:{chapter_index:3,level:1}}}]);
 expect(f.calls).toEqual(['/api/v2/companions/'+card+'/lorebooks','/api/v2/lorebooks/'+book,'/api/v2/lorebooks/'+book+'/chapters','/api/v2/lorebooks/'+book+'/chapters/0','/api/v2/lorebooks/'+book+'/chapters/3']);expect(result.notice).toContain('assembled');
});
test('hidden attachments and failed list reads never become a false no-books result',async()=>{
 const path='/api/v2/companions/'+card+'/lorebooks';
 const hidden=await fixture({[path]:{lorebooks:[],lorebook_count:1}}).source.info(card);expect(hidden.lorebooks).toBeUndefined();expect(hidden.lorebookNotice).toContain('not made their details available');
 const failed=await fixture({[path]:new Error('Source unavailable')}).source.info(card);expect(failed.name).toBe('Captain');expect(failed.lorebooks).toBeUndefined();expect(failed.lorebookNotice).toContain('Source unavailable');
 const f=fixture({['/api/v2/companions/'+card]:{companion:{id:card,name:'Captain',lorebook_count:0}}});expect((await f.source.info(card)).lorebooks).toEqual([]);expect(f.calls).toHaveLength(1);
});
test('locked, unconfirmed and unattached books never request chapter text',async()=>{
 for(const can_read of ['closed','private','partial',false,undefined]){const f=fixture({['/api/v2/lorebooks/'+book]:{...linked,can_read}}),result=await f.source.lorebookPage(card,book);expect(result.rawJson).toBeUndefined();expect(result.notice).toContain('not made');expect(f.calls).toHaveLength(2);}
 const f=fixture({['/api/v2/companions/'+card+'/lorebooks']:{lorebooks:[]}});await expect(f.source.lorebookPage(card,book)).rejects.toThrow('no longer');expect(f.calls).toHaveLength(1);
});
test('wrong book IDs, duplicate indices, missing chapters and locked text fail explicitly',async()=>{
 for(const override of [
  {['/api/v2/lorebooks/'+book]:{...linked,id:card,can_read:'open'}},
  {['/api/v2/lorebooks/'+book+'/chapters']:{chapters:[{index:0}]}},
  {['/api/v2/lorebooks/'+book+'/chapters']:{chapters:[{index:0},{index:0}]}},
  {['/api/v2/lorebooks/'+book+'/chapters']:{chapters:[{index:-1},{index:3}]}},
  {['/api/v2/lorebooks/'+book+'/chapters/0']:{index:3,text_fragments:'Wrong'}},
  {['/api/v2/lorebooks/'+book+'/chapters/0']:{index:0,is_locked:true,text_fragments:'Private'}},
  {['/api/v2/lorebooks/'+book+'/chapters/0']:{index:0}},
 ])await expect(fixture(override).source.lorebookPage(card,book)).rejects.toThrow();
 const f=fixture();await expect(f.source.lorebookPage('../bad',book)).rejects.toThrow();await expect(f.source.lorebookPage(card,'../bad')).rejects.toThrow();expect(f.calls).toHaveLength(0);
});
test('valid empty books and the actual text-fragment wire format are supported',async()=>{
 const empty=fixture({['/api/v2/lorebooks/'+book]:{...linked,can_read:'open',chapter_count:0},['/api/v2/lorebooks/'+book+'/chapters']:{chapters:[]}});expect((await empty.source.lorebookPage(card,book)).entryCount).toBe(0);
 const content='Decoded chapter 🐱';let hash=2166136261;for(const b of new TextEncoder().encode(content))hash=Math.imul(hash^b,16777619)>>>0;
 const f=fixture({['/api/v2/lorebooks/'+book+'/chapters/0']:{index:0,text_fragments:{version:1,mask:0,fragments:[{key:0,proof:hash,text:content}]}}});expect(JSON.parse((await f.source.lorebookPage(card,book)).rawJson!).entries[0].content).toBe(content);
});
test('chapter failure does not produce a partial successful export',async()=>{
 const f=fixture({['/api/v2/lorebooks/'+book+'/chapters/3']:new Error('Denied (403)')});await expect(f.source.lorebookPage(card,book)).rejects.toThrow('Denied (403)');expect(f.calls).toHaveLength(5);
});
test('Saucepan source and controller mirrors remain exact',()=>{for(const name of ['saucepan.ts','saucepan-lorebook-preview.ts','controller.ts'])expect(readFileSync(new URL('../shared/'+name,import.meta.url),'utf8')).toBe(readFileSync(new URL('../../helper/src/services/card-pulls/'+name,import.meta.url),'utf8'));});

function concurrentFixture(total=20){
 const base=fixture();base.responses['/api/v2/lorebooks/'+book].chapter_count=total;base.responses['/api/v2/lorebooks/'+book+'/chapters']={chapters:Array.from({length:total},(_,index)=>({index,title:'Chapter '+index}))};
 const pending=new Map<number,{resolve:(v:any)=>void;reject:(e:any)=>void}>(),started:number[]=[];let active=0,maximum=0;
 const preview=createSaucepanLorebookPreview({avatar:async()=>null,json:async path=>{const match=/\/chapters\/(\d+)$/.exec(path);if(!match)return base.responses[path];const index=Number(match[1]);started.push(index);maximum=Math.max(maximum,++active);try{return await new Promise((resolve,reject)=>pending.set(index,{resolve,reject}));}finally{active--;pending.delete(index);}}},saucepanText);
 return {preview,pending,started,get maximum(){return maximum;},finish(index:number){pending.get(index)!.resolve({index,title:'Chapter '+index,text_fragments:'Text '+index});}};
}
const flush=async()=>{for(let i=0;i<15;i++)await Promise.resolve();};
test('twenty chapters overlap up to three reads while preserving exact source order',async()=>{
 const f=concurrentFixture(),result=f.preview.page(card,book);await flush();expect(f.started).toEqual([0,1,2]);
 for(let i=0;i<20;i++){const index=Math.max(...f.pending.keys());f.finish(index);await flush();}
 const page=await result,entries=JSON.parse(page.rawJson!).entries;expect(f.maximum).toBe(3);expect(f.started).toEqual(Array.from({length:20},(_,i)=>i));expect(entries.map((e:any)=>e.content)).toEqual(Array.from({length:20},(_,i)=>'Text '+i));
});
test('a failed concurrent read stops queued work, drains in-flight reads and never returns partial success',async()=>{
 const f=concurrentFixture();let settled=false;const result=f.preview.page(card,book).then(()=>({success:true}),error=>({error})).finally(()=>{settled=true;});await flush();
 f.pending.get(1)!.reject(Error('Rate limited (429)'));await flush();expect(f.started).toEqual([0,1,2]);expect(settled).toBe(false);
 f.finish(0);await flush();expect(settled).toBe(false);f.finish(2);const outcome:any=await result;expect(outcome.error.message).toBe('Rate limited (429)');expect(outcome.success).toBeUndefined();expect(f.started).toEqual([0,1,2]);expect(f.pending.size).toBe(0);
});
