import {randomUUID} from 'node:crypto';
import {CHUNK_CHARS,MAX_CHARS,checksum,wireError} from '../../extension/src/native-wire';
type Task={pending:boolean;text?:string;at:number};
export function createNativeProtocol(source:(path:string,body:any)=>Promise<any>,idle:()=>boolean,now=Date.now){
 const tasks=new Map<string,Task>(),uploads=new Map<string,{text:string;index:number;total:number;characters:number;checksum:string;at:number}>();let stopped=false;
 const valid=(id:any)=>{if(typeof id!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(id))throw Error('Invalid request ID.');return id;};
 function sweep(){for(const [id,row]of tasks)if(!row.pending&&now()-row.at>120000)tasks.delete(id);for(const[id,row]of uploads)if(now()-row.at>120000)uploads.delete(id);}
 function result(id:string){const row=tasks.get(valid(id));if(!row)throw Error('Native request expired. Refresh before retrying.');if(row.pending)return {pending:true};row.at=now();const text=row.text!;return text.length<=CHUNK_CHARS?JSON.parse(text):{transfer:{id,total:Math.ceil(text.length/CHUNK_CHARS),characters:text.length,checksum:checksum(text)}};}
 return {
  async call(payload:any){
   try{
    if(stopped)throw Error('Native extractor is stopping.');sweep();if(!payload||typeof payload!=='object')throw Error('Invalid native request.');
    if(payload.type==='idle')return {idle:idle()&&![...tasks.values()].some(t=>t.pending)&&uploads.size===0};
    let data:any;
    if(payload.type==='upload'){
     valid(payload.id);if(uploads.has(payload.id)||tasks.has(payload.id))throw Error('Request already exists.');
     if(uploads.size>=4||!Number.isInteger(payload.characters)||payload.characters<1||payload.characters>MAX_CHARS||payload.total!==Math.ceil(payload.characters/CHUNK_CHARS)||!/^[a-f0-9]{8}$/.test(payload.checksum))throw Error('Invalid upload.');
     uploads.set(payload.id,{...payload,text:'',index:0,at:now()});data={};
    }else if(payload.type==='upload-part'){
     const row=uploads.get(valid(payload.id));if(!row||payload.index!==row.index||typeof payload.text!=='string'||payload.text.length>CHUNK_CHARS||row.text.length+payload.text.length>row.characters)throw Error('Invalid upload chunk.');
     row.text+=payload.text;row.index++;row.at=now();data={};
    }else if(payload.type==='begin'){
     const id=valid(payload.id);if(tasks.has(id))return {data:result(id)};
     if(tasks.size>=64)throw Error('Native extractor has too many pending requests.');
     let request=payload.request;
     if(payload.uploaded){const row=uploads.get(id);uploads.delete(id);if(!row||row.index!==row.total||row.text.length!==row.characters||checksum(row.text)!==row.checksum)throw Error('Incomplete request upload.');request=JSON.parse(row.text);}
     if(!request||typeof request.path!=='string'||request.path.length>200||!request.path.startsWith('/'))throw Error('Invalid source request.');
     const row:Task={pending:true,at:now()};tasks.set(id,row);
     const finish=(value:any)=>{if(stopped)return;let text=JSON.stringify(value);if(text.length>MAX_CHARS||[...tasks.values()].reduce((n,t)=>n+(t.text?.length||0),0)+text.length>120_000_000)text=JSON.stringify({error:{message:'Native result is too large.'}});row.text=text;row.pending=false;row.at=now();};
     void Promise.resolve().then(()=>source(request.path,request.body??{})).then(value=>finish({data:value??null}),error=>finish({error:wireError(error)}));
     data={pending:true};
    }else if(payload.type==='poll')data=result(payload.id);
    else if(payload.type==='chunk'){const row=tasks.get(valid(payload.id));if(!row||row.pending||!Number.isInteger(payload.index)||payload.index<0||payload.index>=Math.ceil(row.text!.length/CHUNK_CHARS))throw Error('Invalid result chunk.');row.at=now();data={index:payload.index,text:row.text!.slice(payload.index*CHUNK_CHARS,(payload.index+1)*CHUNK_CHARS)};}
    else if(payload.type==='release'){const id=valid(payload.id);uploads.delete(id);if(!tasks.get(id)?.pending)tasks.delete(id);data={};}
    else throw Error('Unsupported native protocol operation.');
    return {data};
   }catch(error){return {error:wireError(error)};}
  },stop(){stopped=true;tasks.clear();uploads.clear();},get pending(){return [...tasks.values()].some(t=>t.pending);}
 };
}
