export function frames(value: any): any[] {
  const text = JSON.stringify(value), size = 128000, total = Math.ceil(text.length / size);
  if (total > 384) throw new Error('This preview exceeds the 48 MB transfer limit. Choose a smaller card.');
  return total <= 1 ? [value] : Array.from({length:total},(_,index)=>({_jarChunk:true,requestId:value.requestId,total,index,text:text.slice(index*size,(index+1)*size)}));
}
export class Reassembler {
  private pending = new Map<string,{parts:string[];total:number;time:number}>();
  accept(frame:any):any {
    for(const [key,v] of this.pending) if(Date.now()-v.time>60000) this.pending.delete(key);
    if(!frame?._jarChunk) return frame;
    const fail=()=>{this.pending.delete(frame.requestId);throw new Error('Interrupted card preview. Reload the capture.');};
    if(typeof frame.requestId!=='string'||typeof frame.text!=='string'||frame.text.length>128000||!Number.isInteger(frame.total)||frame.total<1||frame.total>384||!Number.isInteger(frame.index)) return fail();
    if(frame.index===0){if(this.pending.size>=4)return fail(); this.pending.set(frame.requestId,{parts:[],total:frame.total,time:Date.now()});}
    const state=this.pending.get(frame.requestId);
    if(!state||state.total!==frame.total||state.parts.length!==frame.index)return fail();
    state.parts.push(frame.text);
    if(state.parts.length!==state.total)return undefined;
    this.pending.delete(frame.requestId);
    const result=JSON.parse(state.parts.join(''));
    if(result.requestId!==frame.requestId||result._jarChunk)return fail();
    return result;
  }
  forget(requestId:string){this.pending.delete(requestId);}
  clear(){this.pending.clear();}
}
