export type DatacatFlow={id:string;flow:'account'|'guest'|'verification';url:string;expires:number;interval:number;next:number;device?:string};
type Record={pending?:DatacatFlow;completed?:{id:string;expires:number;result:any}};
export type FlowStorage={read():Promise<Record|null>;write(record:Record|null):Promise<void>};
export function datacatError(message:string,retryable=false){return Object.assign(Error(message),{retryable});}
export function publicFlow(flow:DatacatFlow){return {id:flow.id,flow:flow.flow,url:flow.url,expires:flow.expires,interval:flow.interval};}
export class DatacatFlowJournal{
  private memory:Record|null=null;
  constructor(private storage?:FlowStorage,private now=Date.now){}
  private read(){return this.storage?this.storage.read():Promise.resolve(this.memory);}
  private async write(value:Record|null){if(this.storage)await this.storage.write(value);else this.memory=value;}
  async pending(){
    const flow=(await this.read())?.pending;
    if(!flow||!Number.isFinite(flow.expires)||flow.expires<=this.now())return null;
    try{
      const url=new URL(flow.url);
      if(url.origin!=='https://datacat.run'||url.username||url.password||!['account','guest','verification'].includes(flow.flow)||url.pathname!==(flow.flow==='verification'?'/client-verify':'/client-link'))return null;
      if(!/^[a-f0-9-]{36}$/i.test(flow.id)||!Number.isFinite(flow.interval)||flow.interval<1000||flow.interval>30000)return null;
      return flow;
    }catch{return null;}
  }
  async result(id:string){const done=(await this.read())?.completed;return done?.id===id&&done.expires>this.now()?done.result:null;}
  save(pending:DatacatFlow){return this.write({pending});}
  clear(){return this.write(null);}
  complete(id:string,result:any){return this.write({completed:{id,expires:this.now()+600000,result}});}
}
