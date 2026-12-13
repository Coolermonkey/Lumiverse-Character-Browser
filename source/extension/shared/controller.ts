import {datacatBookId} from './datacat-lorebook-preview';
import {chubBookId} from './chub-lorebook-preview';
import {applyCleanup,validateCleanup,type CleanupPlan} from './lore-cleanup';
import {advancedExtractionUnavailable} from './extraction-profile';
import type { SpindleAPI } from 'lumiverse-spindle-types';
import {validateExcludedTags} from './tags';
import {validDatacatTokens} from './datacat-tokens';
import {chubPath,uuid} from './direct-card';
import {favoriteRequest} from './card-favorite';
import {downloadSources,downloadQueueLimit,janitorDownloadUrl} from './download-safety';
import { captureDisplayName, identifier, importBooks, characterInput, avatarInput, preview, type Capture, type RecordValue } from './model';

function galleryCover(value:unknown){
  if(Array.isArray(value))return value.filter((url):url is string=>typeof url==='string').slice(0,6).map(url=>url.slice(0,4096));
  return typeof value==='string'?value.slice(0,4096):null;
}
type Download={source:'janitor'|'chub'|'datacat'|'saucepan';target:string;name:string;key:string;ticket:string;queuedAt?:number;resumeCount?:number};
type Queue={revision:number;waiting:Download[];batch?:any};
type HistoryMark={id:string;status:string;ts:number};
function queueOf(state:RecordValue):Queue{return {...(state.queue??{revision:0,waiting:[]}),batch:state.downloadBatch??null} as Queue;}
function downloadsOf(state:RecordValue):RecordValue{const downloads={...state.downloads};if(state.jobId&&state.currentDownload?.source){downloads[state.currentDownload.source]={...state.currentDownload,id:state.jobId};delete state.jobId;delete state.currentDownload;}state.downloads=downloads;return downloads;}
function historyStatus(card:RecordValue){return card.corrupt?'unreadable':card.status;}
function sameHistoryEntry(mark:HistoryMark|undefined,card:RecordValue){
  return !!mark&&mark.status===historyStatus(card)&&mark.ts===(card.ts||0);
}
export function createController(api: SpindleAPI, nativeSource: (user:string,path:string,body?:any)=>Promise<any>, insertRows?: (user:string,book:string,rows:RecordValue[])=>void) {
  const locks = new Map<string,Promise<void>>();
  const imports = new Map<string, RecordValue>();
  const importTasks=new Map<string,Promise<void>>();
  const read = <T>(user: string, path: string, fallback: T) => api.userStorage.getJson<T>(path, {userId:user, fallback});
  const write = (user: string, path: string, data: unknown) => api.userStorage.setJson(path, data, {userId:user});
  async function inOrder<T>(user:string,fn:()=>Promise<T>){
    const task=(locks.get(user)??Promise.resolve()).then(fn);
    const tail=task.then(()=>{},()=>{});
    locks.set(user,tail);
    try{return await task;}finally{if(locks.get(user)===tail)locks.delete(user);}
  }
  async function exclusive<T>(user: string, fn: () => Promise<T>) {
    if (locks.has(user)) throw new Error('Another action is starting. Please wait a moment.');
    return inOrder(user,fn);
  }
  const receiptPath = (id: string) => `imports/${identifier(id)}.json`;
  async function receipt(user: string, id: string) {
    const saved = await read<RecordValue | null>(user, receiptPath(id), null);
    if (saved?.status === 'running' && !imports.has(user + ':' + id)) return {...saved, status:'interrupted', error:'Lumiverse restarted during import. Review the listed items before retrying; automatic retry is blocked to avoid duplicates.'};
    return saved;
  }
  async function runImport(user: string, capture: Capture, selected: string[], job: RecordValue) {
    const key = user + ':' + capture.id;
    const save = () => write(user, receiptPath(capture.id), job);
    try {
      // Validate all card, avatar and entry data before creating anything.
      const card = characterInput(capture, []);
      const avatar = avatarInput(capture.character.avatarBase64);
      const books = importBooks(capture,selected,job.loreLayout==='single-book-v1',job.normalizedUserMacro===true);
      job.total = books.reduce((n,b) => n + b.rows.length, 0); await save();
      for (const {book,rows} of books) {
        const created = await api.world_books.create({name:book.name, description:`Imported with Character Browser from ${capture.sourceUrl || 'a saved capture'}`, metadata:{jar_card_pulls:{captureId:capture.id,sourceBook:book.id,kind:book.kind}}}, user);
        job.bookIds.push(created.id); await save();
        for(let offset=0;offset<rows.length;offset+=64){
          const batch=rows.slice(offset,offset+64);
          if(insertRows)insertRows(user,created.id,batch);
          else for(const row of batch)await api.world_books.entries.create(created.id,row,user);
          job.progress+=batch.length;
          await save();
          if(offset+batch.length<rows.length)await new Promise(resolve=>setTimeout(resolve,0));
        }
      }
      card.world_book_ids = job.bookIds;
      const created = await api.characters.create(card as any, user);
      job.characterId = created.id; await save();
      if (avatar) await api.characters.setAvatar(created.id, avatar, user);
      job.status = 'done'; job.finishedAt = Date.now(); await save();
    } catch (error) {
      const remaining: string[] = [];
      if (job.characterId) {
        try { await api.characters.delete(job.characterId, user); job.characterId = null; }
        catch { remaining.push(`Character ${job.characterId}`); }
      }
      for (const id of [...job.bookIds].reverse()) {
        try { await api.world_books.delete(id, user); job.bookIds = job.bookIds.filter((x:string) => x !== id); }
        catch { remaining.push(`Lorebook ${id}`); }
      }
      job.status = remaining.length ? 'partial' : 'failed';
      job.error = String((error as Error).message || error);
      job.remaining = remaining;
      try { await save(); } catch { /* In-memory receipt remains available while this worker lives. */ }
    } finally { if (job.status === 'done' || job.status === 'failed') imports.delete(key); }
  }
  async function beginImport(user:string,capture:Capture,selected:string[],currentState?:RecordValue,loreCleanup?:CleanupPlan){
    const id=capture.id;
        if (!capture.ready) throw new Error('Capture the full definition first.');

        if (!Array.isArray(selected) || selected.some(x=>typeof x!=='string' || !capture.books.some(b=>b.id===x)) || new Set(selected).size !== selected.length) throw new Error('Choose valid lorebooks from the preview.');
        if (!await api.permissions.has('characters') || (selected.length && !await api.permissions.has('world_books'))) throw new Error('Grant Characters and World Books in the extension’s permissions.');
        const job:RecordValue = {captureId:id,name:captureDisplayName(capture),status:'running',characterId:null,bookIds:[],selectedBooks:[...selected],progress:0,total:0,startedAt:Date.now()};
        if (capture.source === 'janitor-native') job.normalizedUserMacro = true;
        if (capture.source === 'janitor-native') job.loreLayout = 'single-book-v1';
        if(loreCleanup)job.loreCleanup=structuredClone(loreCleanup);
        await nativeSource(user,'/claim-save',{id,fingerprint:capture.fingerprint});
        const state=currentState??await read<RecordValue>(user,'state.json',{});state.importId=id;
        await write(user,'state.json',state);
        await write(user,receiptPath(id),job); imports.set(user+':'+id,job);
        const key=user+':'+id;const task=runImport(user,capture,selected,job).finally(()=>importTasks.delete(key));importTasks.set(key,task);
        return {...job};
  }
  async function restoreResult(user:string,state:RecordValue,item:Download,result:any){
    const entry=state.downloadBatch?.items.find((row:any)=>row.ticket===item.ticket);
    if(result.captureId){
      const id=identifier(result.captureId),old=imports.get(user+':'+id)||await receipt(user,id);
      if(!old&&item.source!=='janitor'){
        const capture:Capture=await nativeSource(user,`/captures/${id}`);
        // A downloaded card is reused; no source request or receipt is replayed.
        try{await beginImport(user,capture,capture.books.map(book=>book.id),state);}catch(error){if(entry)entry.error=String((error as Error).message);}
      }
      if(entry){entry.captureId=id;entry.status='done';entry.finishedAt=Date.now();}
      return true;
    }
    if(result.outcome){if(entry){entry.status=result.outcome==='canceled'?'canceled':'failed';entry.finishedAt=Date.now();}return true;}
    return false;
  }
  return async function handle(user: string, command: string, args: RecordValue = {}) {
    if (!user) throw new Error('Your Lumiverse session is missing. Sign in again.');
    switch (command) {
      case 'processing-settings':case 'save-processing':case 'processing-activity':case 'cancel-read':return nativeSource(user,'/'+command,args);
      case 'login-frame':case 'login-input':case 'login-cancel':return nativeSource(user,'/'+command,args);
      case 'safety':case 'save-safety':case 'pause-downloads':case 'resume-downloads':return nativeSource(user,'/'+command,args);
      case 'state': {const saved=await read<RecordValue>(user,'browser-filters.json',{excludedTags:[]}),state=await read<RecordValue>(user,'state.json',{});downloadsOf(state);return {...state,queue:queueOf(state),native:true,filters:{...saved,includeNsfw:saved.includeNsfw===true}};}
      case 'enqueue-download': return inOrder(user,async()=>{
        const source=args.source;
        if(!downloadSources.includes(source))throw Error('Choose a supported download source.');
        const target=source==='janitor'?janitorDownloadUrl(args.target):source==='chub'?chubPath(args.target):uuid(args.target);
        const ticket=identifier(args.ticket),key=source+'/'+target.toLowerCase();
        const name=typeof args.name==='string'&&args.name.trim()?args.name.trim().slice(0,300):target;
        const state=await read<RecordValue>(user,'state.json',{}),queue=queueOf(state);
        if(Object.values(downloadsOf(state)).some((item:any)=>item.key===key)||queue.waiting.some(item=>item.key===key||item.ticket===ticket))return {queue,duplicate:true};
        if(queue.waiting.length>=downloadQueueLimit)throw Error('The queue is full (20 cards). Finish or remove queued cards before adding more.');
        const item={source,target,key,ticket,name,queuedAt:Date.now()};
        const downloads=downloadsOf(state);
        if(!queue.waiting.length&&!Object.keys(downloads).length)state.downloadBatch={id:ticket,items:[]};
        state.downloadBatch??={id:ticket,items:[]};
        state.downloadBatch.items.push({...item,status:'queued'});
        const next={revision:queue.revision+1,waiting:[...queue.waiting,item]};
        await write(user,'state.json',{...state,queue:next});
        return {queue:queueOf({...state,queue:next})};
      });
      case 'prioritize-download':return inOrder(user,async()=>{
        const ticket=identifier(args.ticket),state=await read<RecordValue>(user,'state.json',{}),queue=queueOf(state);
        const item=queue.waiting.find(row=>row.ticket===ticket);if(!item)throw Error('This card has already started or left the queue.');
        state.queue={revision:queue.revision+1,waiting:[item,...queue.waiting.filter(row=>row.ticket!==ticket)]};
        if(state.downloadBatch?.items){const rows=state.downloadBatch.items,entry=rows.find((row:any)=>row.ticket===ticket);if(entry){const rest=rows.filter((row:any)=>row.ticket!==ticket),first=rest.findIndex((row:any)=>queue.waiting.some(item=>item.ticket===row.ticket));rest.splice(first<0?rest.length:first,0,entry);state.downloadBatch.items=rest;}}
        await write(user,'state.json',state);return {queue:queueOf(state)};
      });
      case 'save-filters': return inOrder(user,async()=>{
        if(args.includeNsfw!==undefined&&typeof args.includeNsfw!=='boolean')throw Error('Choose whether to show NSFW cards.');
        const previous=await read<RecordValue>(user,'browser-filters.json',{excludedTags:[]});
        const filters:RecordValue={...previous,includeNsfw:args.includeNsfw??(previous.includeNsfw===true)};
        if(args.datacatTokens!==undefined){
          if(!validDatacatTokens(args.datacatTokens))throw Error('Choose a positive whole number for the Datacat minimum.');
          filters.datacatTokens={enabled:args.datacatTokens.enabled,minimum:args.datacatTokens.minimum};
        }
        if(args.excludedTags!==undefined||args.datacatTokens===undefined)filters.excludedTags=validateExcludedTags(args.excludedTags);
        await write(user,'browser-filters.json',filters);
        return filters;
      });
      case 'janitor-media-badge': return nativeSource(user,'/janitor-media-badge',{id:args.id});
      case 'datacat-media-badge': {
        const filters=await read<RecordValue>(user,'browser-filters.json',{});
        return nativeSource(user,'/datacat-media-badge',{id:args.id,includeNsfw:filters.includeNsfw===true});
      }
      case 'saucepan-gallery-badge':
      case 'chub-gallery-badge': {
        const filters=await read<RecordValue>(user,'browser-filters.json',{});
        if(command==='saucepan-gallery-badge'&&typeof args.includeNsfw==='boolean'&&args.includeNsfw!==(filters.includeNsfw===true))return {hasGallery:null};
        return nativeSource(user,'/'+command,{id:args.id,cover:galleryCover(args.cover),includeNsfw:filters.includeNsfw===true});
      }
      case 'card-favorite': {
        const {source,id,liked}=favoriteRequest(args.source,args.id,args.liked);
        if(source==='janitor'&&liked===undefined&&args.readKey!==undefined){
          return nativeSource(user,'/card-favorite',{source,id,readKey:args.readKey,_client:args._client});
        }
        if(source==='janitor'&&liked!==undefined&&args.waitKey!==undefined){
          return nativeSource(user,'/card-favorite',{source,id,liked,waitKey:args.waitKey,_client:args._client});
        }
        return nativeSource(user,'/card-favorite',{source,id,...(liked===undefined?{}:{liked})});
      }
      case 'janitor-chat-greetings': return nativeSource(user,'/janitor-chat-greetings',{url:args.url,requestId:args.requestId,...(args.readKey!==undefined?{readKey:args.readKey,_client:args._client}:{})});
      case 'gallery': {
        const filters=await read<RecordValue>(user,'browser-filters.json',{});
        return nativeSource(user,'/gallery',{source:args.source,id:args.id,cover:galleryCover(args.cover),includeNsfw:filters.includeNsfw===true,...(args.readKey!==undefined?{readKey:args.readKey,_client:args._client}:{})});
      }
      case 'catalog-tags': return nativeSource(user,'/catalog-tags',args);
      case 'catalog-lorebooks': return nativeSource(user,'/catalog-lorebooks',args);
      case 'tag-options': return nativeSource(user,'/tag-options',args);
      case 'accounts': return nativeSource(user,'/accounts');
      case 'sign-out': return nativeSource(user,'/sign-out',{source:args.source});
      case 'chub-link': return exclusive(user,()=>nativeSource(user,'/chub-link',{token:args.token}));
      case 'datacat-client': return nativeSource(user,'/datacat-client',args);
      case 'list': {
        const result=await nativeSource(user,'/captures',{version:args.version,force:args.force===true});
        if(result.unchanged){const state=await read<RecordValue>(user,'state.json',{});return {...result,queue:queueOf(state)};}
        const hidden=new Map((await read<HistoryMark[]>(user,'deleted-history.json',[])).map(mark=>[mark.id,mark]));
        const state=await read<RecordValue>(user,'state.json',{});
        return {...result,queue:queueOf(state),captures:result.captures.filter((card:RecordValue)=>!sameHistoryEntry(hidden.get(card.id),card)).map((card:RecordValue)=>card.status==='running'&&!imports.has(user+':'+card.id)?{...card,status:'interrupted'}:card)};
      }
      case 'delete-history': return inOrder(user,async()=>{
        const id=identifier(args.id),marks=await read<HistoryMark[]>(user,'deleted-history.json',[]);
        const previous=marks.find(mark=>mark.id===id);
        if(previous&&previous.status===args.status&&previous.ts===args.ts)return {};
        const {captures}=await nativeSource(user,'/captures');
        const card=captures.find((row:RecordValue)=>row.id===id);
        const mark={id,status:args.status,ts:args.ts};
        if(!card||!['done','canceled','download-failed','unreadable'].includes(mark.status)||!sameHistoryEntry(mark,card))throw Error('This history entry changed. Refresh Recent Extractions.');
        await write(user,'deleted-history.json',[...marks.filter(item=>item.id!==id),mark]);
        return {};
      });
      case 'cancel-extraction': {
        if(args.kind==='queued'&&args.persisted===true)return inOrder(user,async()=>{
          const id=identifier(args.id),state=await read<RecordValue>(user,'state.json',{}),queue=queueOf(state);
          const item=queue.waiting.find(row=>row.ticket===id);
          if(!item)return {queue};
          await nativeSource(user,'/cancel-extraction',{kind:'queued',id,source:item.source,name:item.name});
          const next={revision:queue.revision+1,waiting:queue.waiting.filter(row=>row.ticket!==id)};
          const entry=state.downloadBatch?.items.find((row:any)=>row.ticket===id);if(entry)entry.status='canceled';
          await write(user,'state.json',{...state,queue:next});return {queue:queueOf({...state,queue:next})};
        });
        return exclusive(user,()=>nativeSource(user,'/cancel-extraction',args));
      }
      case 'preview': {
        const id = identifier(args.id);
        const capture: Capture = await nativeSource(user,`/captures/${id}`,{reviewMedia:true});
        await exclusive(user, async () => {const state = await read<RecordValue>(user,'state.json',{}); await write(user,'state.json',{...state,captureId:id});});
        const saved = await receipt(user,id);
        // Completed and interrupted saves should show the text used by that version.
        const convert = capture.source === 'janitor-native' && (!saved || saved.status === 'failed' || saved.normalizedUserMacro === true);
        const reviewed=saved?.loreCleanup&&saved.status!=='failed'?applyCleanup(capture,saved.loreCleanup):capture;
        return {...preview(reviewed, convert), receipt:saved};
      }
      case 'start': if(args.transient===true){
        if(args.operation==='datacat-lorebook-info')return nativeSource(user,'/jobs',{operation:args.operation,transient:true,...(args.readKey?{readKey:args.readKey,_client:args._client}:{}),...(args.readKey?{readKey:args.readKey,_client:args._client}:{}),path:uuid(args.path),bookId:datacatBookId(args.bookId)});
        if(args.operation==='saucepan-lorebook-info')return nativeSource(user,'/jobs',{operation:args.operation,transient:true,...(args.readKey?{readKey:args.readKey,_client:args._client}:{}),...(args.readKey?{readKey:args.readKey,_client:args._client}:{}),path:uuid(args.path),bookId:uuid(args.bookId)});
        if(args.operation==='chub-lorebook-info')return nativeSource(user,'/jobs',{operation:args.operation,transient:true,...(args.readKey?{readKey:args.readKey,_client:args._client}:{}),...(args.readKey?{readKey:args.readKey,_client:args._client}:{}),path:chubPath(args.path),bookId:chubBookId(args.bookId)});
        if(args.operation==='janitor-lorebook-info'||args.operation==='janitor-script-info'){
          const url=janitorDownloadUrl(args.url);uuid(new URL(url).pathname.split('/')[2]);
          return nativeSource(user,'/jobs',{operation:args.operation,transient:true,...(args.readKey?{readKey:args.readKey,_client:args._client}:{}),...(args.readKey?{readKey:args.readKey,_client:args._client}:{}),url,...(args.operation==='janitor-script-info'?{scriptId:uuid(args.scriptId)}:{bookId:uuid(args.bookId)})});
        }
        if(!['browse','chub-browse','saucepan-browse','datacat-browse','janitor-info','chub-info','saucepan-info','datacat-info'].includes(args.operation))throw Error('Unsupported browse action.');
        return nativeSource(user,'/jobs',args);
      }
      return (args.queueTicket===undefined?exclusive:inOrder)(user, async () => {
        if (!['inspect','janitor-login','browse','chub-browse','chub-inspect','janitor-info','chub-info','saucepan-browse','saucepan-info','saucepan-inspect','saucepan-login','datacat-browse','datacat-info','datacat-inspect','datacat-verify','chub-login','datacat-login','accounts-check'].includes(args.operation)) throw new Error('Unsupported extraction action.');
        const state=await read<RecordValue>(user,'state.json',{}),queue=queueOf(state);
        let item:Download|undefined;
        if(args.queueTicket!==undefined){
          item=queue.waiting.find(row=>row.ticket===identifier(args.queueTicket));
          if(!item)return {queueChanged:true,queue};
          if(queue.waiting.find(row=>row.source===item!.source)!==item)return {queueChanged:true,queue};
          if(args.operation!==(item.source==='janitor'?'inspect':item.source+'-inspect')||(item.source==='janitor'?args.url:args.path)!==item.target)throw Error('Invalid queued download.');
          if(downloadsOf(state)[item.source])throw Error('Another Character Browser action is running for this source. Wait for it to finish.');
        }
        if(item){
          const previous=await nativeSource(user,'/download-result',{...item});
          if(await restoreResult(user,state,item,previous)){
            state.queue={revision:queue.revision+1,waiting:queue.waiting.filter(row=>row.ticket!==item!.ticket)};
            await write(user,'state.json',state);return {queueChanged:true,queue:queueOf(state)};
          }
        }
        const job=await nativeSource(user,'/jobs',{...args,queuedAt:item?.queuedAt});
        if(job.safetyWait)return {...job,queue};
        if(item)state.queue={revision:queue.revision+1,waiting:queue.waiting.filter(row=>row.ticket!==item!.ticket)};
        if(job.queueCanceled){await write(user,'state.json',state);return {queueChanged:true,queue:queueOf(state)};}
        const downloads=downloadsOf(state);
        if(job.download||item){const download=item??job.download;downloads[download.source]={...download,id:job.id};const entry=state.downloadBatch?.items.find((row:any)=>row.ticket===download.ticket);if(entry){entry.jobId=job.id;entry.status='running';}}
        else state.jobId=job.id;
        await write(user,'state.json',state);
        return {...job,queue:queueOf(state)};
      });
      case 'start-lore-recovery': throw advancedExtractionUnavailable();
      case 'cancel-lore-recovery': return nativeSource(user,'/cancel-lore-recovery',{id:identifier(args.id)});
      case 'job': return nativeSource(user,`/jobs/${identifier(args.id)}`);
      case 'ack-job': return inOrder(user,async()=>{
        const id=identifier(args.id),state=await read<RecordValue>(user,'state.json',{}),downloads=downloadsOf(state);
        const entry=state.downloadBatch?.items.find((row:any)=>row.jobId===id);
        const tracked=Object.values(downloads).find((row:any)=>row.id===id) as (Download&{id:string})|undefined;
        // Another tab may already have reconciled this job while this response
        // was in flight. Never overwrite its completed result or its new job.
        if(!tracked&&(entry&&['done','failed','canceled'].includes(entry.status)||state.downloadBatch?.items.some((row:any)=>row.previousJobId===id)))return {queue:queueOf(state),recovered:true};
        let resumed=false,recovered=false;
        if(entry||tracked){
          const job=await nativeSource(user,`/jobs/${id}`).catch(error=>{if(error?.code==='DOWNLOAD_JOB_MISSING')return null;throw error;});
          if(job?.status==='running')throw Error('This download is still running.');
          if((!job||job.status==='interrupted')&&tracked?.ticket&&tracked.target){
            const result=await nativeSource(user,'/download-result',tracked);
            recovered=await restoreResult(user,state,tracked,result);
            if(!recovered){
              if(result.job)throw Error('This download is still being reconciled.');
              const item={...tracked,resumeCount:(tracked.resumeCount||0)+1};delete (item as any).id;
              const waiting=queueOf(state).waiting.filter(row=>row.ticket!==item.ticket);
              const ranks=new Map((state.downloadBatch?.items||[]).map((row:any,index:number)=>[row.ticket,index]));
              waiting.push(item);waiting.sort((a,b)=>Number(ranks.get(a.ticket)??-1)-Number(ranks.get(b.ticket)??-1));
              state.queue={...queueOf(state),waiting};resumed=true;
              if(entry){entry.status='queued';entry.resumeCount=item.resumeCount;entry.interruptedAt=Date.now();entry.previousJobId=id;delete entry.jobId;delete entry.error;}
            }
          }else if(entry){entry.status=job?.status||'failed';if(job?.captureId)entry.captureId=job.captureId;entry.finishedAt=Date.now();entry.error=job?.saveError||job?.error;}
        }
        for(const [source,item] of Object.entries(downloads))if((item as any).id===id)delete downloads[source];
        if(state.jobId===id){delete state.jobId;delete state.currentDownload;}
        state.queue={...queueOf(state),revision:queueOf(state).revision+1};delete state.queue.batch;
        await write(user,'state.json',state);return {queue:queueOf(state),resumed,recovered};
      });
      case 'receipt': {
        const id = identifier(args.id);
        return imports.get(user+':'+id) || await receipt(user,id);
      }
      case 'recover': return exclusive(user,async()=>{
        const id=identifier(args.id),key=user+':'+id,old=imports.get(key)||await receipt(user,id);
        if(!old)throw Error('There is no interrupted save to recover.');
        if(old.status==='running')throw Error('This save is still running. Wait for it to finish.');
        if(old.status==='done'||old.status==='failed')return old;
        const result=await nativeSource(user,`/recovery/${id}`,old);
        await write(user,receiptPath(id),result);imports.delete(key);return result;
      });
      case 'auto-import': {
        const id=identifier(args.id),key=user+':'+id;
        await inOrder(user,async()=>{
          const capture:Capture=await nativeSource(user,`/captures/${id}`);
          if(!['chub','datacat','saucepan'].includes(capture.source))throw Error('JanitorAI cards require review before saving.');
          const old=imports.get(key)||await receipt(user,id);if(old)return old;
          return beginImport(user,capture,capture.books.map(book=>book.id));
        });
        await importTasks.get(key);return receipt(user,id);
      }
      case 'import': return exclusive(user, async () => {
        const id = identifier(args.id);
        const old = imports.get(user+':'+id) || await receipt(user,id);
        if (old && old.status !== 'failed') return old;
        const capture:Capture = await nativeSource(user,`/captures/${id}`);
        if (capture.fingerprint !== args.fingerprint) throw new Error('This capture changed after preview. Reload it before importing.');
        const cleanup=args.loreCleanup===undefined?undefined:validateCleanup(capture,args.loreCleanup);
        const reviewed=cleanup?applyCleanup(capture,cleanup):capture;
        return beginImport(user,reviewed,args.books,undefined,cleanup);
      });
      default: throw new Error('Unknown Character Browser command.');
    }
  };
}

