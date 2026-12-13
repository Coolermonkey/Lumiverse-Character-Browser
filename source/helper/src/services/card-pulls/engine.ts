import {recoveredLoreBooks,recoveredSections} from './recovered-lore';
import {loreRetrieval,recoveryMode as parseRecoveryMode,type RecoveryMode} from './lore-retrieval';
import type {LoginViewHook} from './login-view';
import {createHash,randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {existsSync,mkdirSync,writeFileSync} from 'node:fs';
import {assertDownload,downloadResponseObserver,observeDownloadResponse} from './download-context';
import capture from './vendor/capture.js';
import browserRuntime from './vendor/browser.js';
import trigger from './vendor/autotrigger.js';
import profiles from './vendor/profile.js';
import personas from './vendor/personas.js';
import publicLore from './vendor/publiclore.js';
import lorebookPage from './vendor/lorebook-page.js';
import {createLorebookPageReader,lorebookPageEvidence,lorebookPageNotice,type LorebookPageDescription} from './lorebook-page-descriptions';
import {supplementPageKeywords} from './recovery-page-keywords';
import {collectPublicLore,rankCardKeywords} from './public-lore/collect';
import {collectScriptSources} from './script-collection';
import {recoveryKeywordContext,type CapturedKeywordContext} from './recovery-context';
import {scanRecoveryKeywords,interleave} from './recovery-keyword-scan';
import {planRecoveryFollowUp} from './recovery-follow-up';
import {planRecoveryThirdPass} from './recovery-third-pass';
import {supplementContextualNames} from './recovery-contextual-names';
import {type RecoveryAssistant} from './recovery-assist';
import {createRecoveryEvidenceMap,recordEvidenceAttempt} from './recovery-evidence-map';
import {planEvidenceRecovery} from './recovery-planner';
import {groundRecoveryClues,untriedRecoveryClues,appendRecoveryClues,type RecoveryClue,type ClueCandidate} from './recovery-clue-queue';
import {runCaptureTurn} from './capture-turn';
import {startPromptRequestMonitor} from './prompt-request-monitor';
import data from './vendor/character-data.js';
import separator from './vendor/separate.js';
import waiterModule from './vendor/captureWaiter.js';
import {janitorNetworkTarget} from './network-policy';
import {catalogRequest,catalogAvatar,parseCatalog,allowCatalogRequest} from './catalog';
import {catalogLorebookRequest,type LorebookCard} from './catalog-lorebooks';
import {janitorLorebookPresence} from './lorebook-presence';
import {CatalogSession, type ReadWindow} from './catalog-session';
import {janitorPageInfo,pageTags} from './page-info';
import {pageGreetingRecords,reconcilePageGreetings} from './janitor-greeting-preview';
import {readChatGreetings,type GreetingReceipts} from './janitor-chat-greetings';
import {accountStatus,profileStatus,type AccountStatus} from './accounts';
import {createRecoveryDiagnostics} from './recovery-diagnostics';
import {diagnosticLoreRegions} from './recovery-diagnostic-regions';
import {writeExtractionDiagnostics} from './extraction-diagnostic-store';
import {createRecoveryClueTrace,saveRecoveryClueTrace} from './recovery-clue-trace';
import {summarizeRecoveryBenchmark} from './recovery-benchmark-summary';

function pageInterrupted(error:any){
  return /NS_BINDING_ABORTED|navigation[^\n]*interrupted|execution context[^\n]*destroyed|frame[^\n]*detached|(?:target page|page)[^\n]*(?:has been |was )?closed/i.test(String(error?.message||error));
}
function cleanupDetail(error:any){
  // Keep the actual browser/status failure, without ANSI logs or API response
  // bodies (which may contain account data).
  return String(error?.message||error).replace(/\x1b\[[0-9;]*m/g,'').split('\n')[0].replace(/(HTTP \d{3})[\s\S]*/,'$1').slice(0,300);
}
// Best-effort wait for the load event, then a short first-paint pause. Fakes
// and pre-load pages simply continue.
async function p_waitForLoad(p:any,settleMs:number){
  try{await p.waitForLoadState?.('load',{timeout:10000});}catch{}
  try{await p.waitForTimeout(settleMs);}catch{}
}
// Capitalised words that label, structure or open prose without naming anything.
const recoveryNameStop=new Set(('a an the and or but so yet of in on at to for with by from as is are was were be been being am do does did done have has had '+
  'i me my you your he him his she her it its we us our they them their this that these those there here what which who when where why how '+
  'if then else because while until since although though however instead perhaps maybe yes all any each every some most many much more both either neither '+
  'please note notes important read warning warnings disclaimer disclaimers credit credits image images art intro introduction summary overview '+
  'backstory setting plot story persona user character characters scenario greeting greetings alternate alternates example examples roleplay bot chat '+
  'prologue epilogue part scene act chapter day week month year name age height gender pronouns species personality appearance likes dislikes '+
  'tags content trigger triggers update updates version new added changelog nsfw sfw pov anypov fandom canon ooc '+
  'janitor janitorai discord chub chubai tavern sillytavern openai claude kobold risu risuai agnai glaze pixai seaart midjourney stable diffusion '+
  'twitter instagram patreon kofi reddit youtube spotify linktree '+
  'cast npcs npc locations places gallery about info information details features extras main minor supporting secondary '+
  'original preview previews rules guidelines instructions tips help faq contact social links summary description first message '+
  'dialogue format template permissions trivia sometimes premise').split(' ').filter(Boolean));
// Names for the keyword pass: capitalised phrases in the creator notes that the
// card's own text never mentions. A lone capitalised word counts only where it
// does not open a sentence, which drops ordinary prose without losing lists.
export function recoveryNames(meta:any,scanned:string){
  const notes=String(meta?.description??'').slice(0,2_000_000);
  if(!notes.trim())return [];
  const normal=(value:string)=>value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const known=' '+normal([scanned,meta?.name].filter(Boolean).join(' '))+' ';
  // Tags, links and macros are structural breaks: the phrase pattern cannot cross them.
  const text=notes.replace(/<[^>]*>/g,' | ').replace(/https?:\/\/[^\s<"]+/g,' | ').replace(/\{\{[^}]*\}\}/g,' | ');
  const pattern=/(?<![\p{L}\p{N}])(\p{Lu}[\p{L}'’-]*(?:\s+(?:(?:of|the|de|del|della|di|da|do|dos|du|des|la|le|van|von|der|den|al)\s+)?\p{Lu}[\p{L}'’-]*){0,4})/gu;
  const names:string[]=[],seen=new Set<string>();let size=0;
  for(const match of text.matchAll(pattern)){
    const words=match[1].split(/\s+/);
    if(['the','a','an'].includes(words[0].toLowerCase()))words.shift();
    const parts:string[]=[];
    for(const word of words){
      if(!/^\p{Lu}/u.test(word)){parts.push(word);continue;}
      const letters=word.replace(/[^\p{L}]/gu,'');
      // A stop word ends the phrase; what precedes it may still be a name.
      if(letters.length<3||letters.length>24||recoveryNameStop.has(letters.toLowerCase()))break;
      parts.push(word);
    }
    if(!parts.length)continue;
    const before=text.slice(0,match.index??0).trimEnd();
    if(parts.length===1&&(before.length===0||/[.!?…]['"”’)\]]*$/.test(before)))continue;
    const name=parts.join(' ').replace(/(?:['’]s)$/,'').trim(),key=normal(name);
    if(seen.has(key)||known.includes(` ${key} `))continue;
    seen.add(key);names.push(name);size+=name.length;
    if(names.length>=400||size>12000)break;
  }
  return names;
}
// Lore from a later turn is appended only for blocks the earlier one did not
// already hold, so an entry active in both turns appears once.
export function mergeRecoveredLore(earlier:string,later:string){
  // Identity records may contain blank lines and shared behavior paragraphs.
  // Keep them whole: dropping a repeated heading would assign changed text to
  // the preceding character, while dropping shared prose would truncate it.
  const units=(text:string)=>{
    const sections=recoveredSections(text,[]);
    return sections.some(section=>section.heading)
      ? sections.map(section=>({text:section.content.trim(),identity:!!section.heading}))
      : text.split(/\n\s*\n/).map(block=>({text:block.trim(),identity:false})).filter(block=>block.text);
  };
  const whole=(text:string)=>text.replace(/\s+/g,' ').trim();
  const lines=(block:string)=>block.split('\n').map(whole).filter(Boolean);
  const existing=units(earlier);
  const held=new Set(existing.flatMap(block=>lines(block.text)));
  const heldBlocks=new Set(existing.map(block=>whole(block.text)));
  const added:string[]=[];
  for(const block of units(later)){
    const rows=lines(block.text),key=whole(block.text);
    if(heldBlocks.has(key)||(!block.identity&&rows.some(row=>row.length>=12)&&rows.every(row=>held.has(row))))continue;
    added.push(block.text);heldBlocks.add(key);for(const row of rows)held.add(row);
  }
  return {text:[earlier.trim(),...added].filter(Boolean).join('\n\n'),added:added.length};
}
// Case, whitespace and quote or dash variants are ignored on both sides, the
// same tolerance separate() applies when it subtracts public entries.
const checkPlain=(value:string)=>value.toLowerCase().replace(/\s+/g,' ').replace(/['‘’ʼ]/g,"'").replace(/["“”]/g,'"').replace(/[-–—]/g,'-').trim();
// Whether normalised text holds a term as a whole word, ignoring case. A term
// that is not made of plain words is looked for as given.
const mentions=(text:string,term:string)=>{
  const value=checkPlain(term);
  if(!value)return false;
  return /^[\p{L}\p{N}][\p{L}\p{N}\s'-]*$/u.test(value)?new RegExp(String.raw`(?<![\p{L}\p{N}])${value}(?![\p{L}\p{N}])`,'u').test(text):text.includes(value);
};
// Compare a captured prompt with the public entries it should hold. An entry
// is active when its public copy is found in the prompt, which is what lets
// separate() subtract it. found lists the entry's keywords that occur in the
// chat text, where JanitorAI looks for them.
export function lorebookCheck(systemContent:string|string[],books:any[],chat:string){
  const systems=(Array.isArray(systemContent)?systemContent:[systemContent]).map(value=>checkPlain(String(value??''))),text=checkPlain(String(chat??''));
  const hasKey=(key:string)=>mentions(text,String(key));
  const report:any[]=[];
  for(const book of books){
    const entries=book?.accessible?book.worldInfo?.entries:null;
    if(!entries)continue;
    const rows:any[]=[];
    for(const [uid,entry] of Object.entries<any>(entries)){
      if(!entry||entry.disable===true)continue;
      const content=checkPlain(String(entry.content??''));
      // Shorter text is not distinctive enough for separate() to subtract.
      const active=content.length>=12&&systems.some(system=>system.includes(content));
      // An always-on entry needs no keyword, so none is looked for.
      const found=entry.constant===true?[]:(Array.isArray(entry.key)?entry.key:[]).map(String).filter(hasKey);
      const second=(Array.isArray(entry.keysecondary)?entry.keysecondary:[]).map(String).some(Boolean);
      // missed: a keyword was in the chat text, yet the entry stayed out of
      // the prompt. off: an always-on entry stayed out. second: the entry
      // also needs one of its secondary keywords, so it was not tested.
      rows.push({uid,comment:String(entry.comment||''),constant:entry.constant===true,active,found,
        state:active?'active':entry.constant===true?'off':second&&found.length?'second':found.length?'missed':'untested'});
    }
    const count=(state:string)=>rows.filter((row:any)=>row.state===state).length;
    report.push({id:String(book?.id??''),title:String(book?.title||''),entries:rows.length,active:count('active'),
      alwaysOn:rows.filter((row:any)=>row.active&&row.constant).length,found:rows.filter((row:any)=>row.found.length).length,
      missed:count('missed'),off:count('off'),second:count('second'),untested:count('untested'),rows});
  }
  return report;
}
// One line per book, then what the prompt held beyond the public entries.
export function lorebookCheckNotices(report:any[],leftoverChars:number){
  const lines:string[]=[];
  for(const book of report){
    if(!book.entries){lines.push(`Lorebook check — "${book.title}" has no enabled entries.`);continue;}
    const one=(n:number)=>n===1;
    const missedKeys=[...new Set<string>(book.rows.filter((row:any)=>row.state==='missed').flatMap((row:any)=>row.found))].slice(0,6);
    lines.push(`Lorebook check — "${book.title}": ${book.entries} ${one(book.entries)?'entry':'entries'}. `+
      `${book.active} ${one(book.active)?'was':'were'} in the prompt (${book.alwaysOn} always on). `+
      `${book.found} had a keyword in the chat text; ${book.missed} of those ${one(book.missed)?'was':'were'} not in the prompt`+
      (missedKeys.length?` (${missedKeys.map((key:string)=>JSON.stringify(key)).join(', ')})`:'')+`. `+
      (book.off?`${book.off} always-on ${one(book.off)?'entry was':'entries were'} not in the prompt. `:'')+
      `${book.untested} had no keyword in the chat text and ${one(book.untested)?'was':'were'} not tested.`+
      (book.second?` ${book.second} ${one(book.second)?'needs':'need'} a second keyword.`:''));
  }
  if(report.some((book:any)=>book.entries)){
    const active=report.reduce((total:number,book:any)=>total+book.active,0);
    lines.push(`${active?`${active} public ${active===1?'entry':'entries'} in the prompt matched ${active===1?'its':'their'} public ${active===1?'copy':'copies'}`:'No public entry was in the prompt'}; `+
      (leftoverChars?`${leftoverChars} characters in the prompt match no public entry.`:'nothing else was found in the prompt.'));
  }
  return lines;
}
// Keywords to offer for books the download could not supply. Reserve room for
// primary subjects, aliases and fallback names before filling unused capacity.
export function triggerWords(suggestions:any[],names:string[],message:string,onCandidates?:(rows:ClueCandidate[])=>void){
  const text=checkPlain(message),words:string[]=[],seen=new Set<string>();let size=0;
  const add=(term:unknown,countLimit=120,sizeLimit=6000)=>{
    const word=String(term??'').trim(),key=checkPlain(word);
    const cost=word.length+(words.length?2:0);
    if(!key||mentions(text,word)||seen.has(key)||words.length>=countLimit||size+cost>sizeLimit)return;
    seen.add(key);words.push(word);size+=cost;
  };
  const primary:string[]=[],aliasLists:string[][]=[],riskyNames=new Set<string>();
  for(const suggestion of suggestions){
    if(suggestion?.section==='maybe')continue;
    const risky=new Set((Array.isArray(suggestion?.riskyKeys)?suggestion.riskyKeys:[]).map((value:any)=>checkPlain(String(value))));
    for(const key of risky)riskyNames.add(key);
    if(typeof suggestion?.key==='string'&&!risky.has(checkPlain(suggestion.key)))primary.push(suggestion.key);
    aliasLists.push((Array.isArray(suggestion?.aliases)?suggestion.aliases:[]).filter((value:any)=>typeof value==='string'&&!risky.has(checkPlain(value))));
  }
  const aliases=[...interleave(aliasLists)];
  const fallback=names.filter(name=>!riskyNames.has(checkPlain(name)));
    if(onCandidates){
      const distinctive=new Set<string>();
      for(const row of suggestions)if(row?.section!=='maybe'&&row?.section!=='concept'&&(['character','faction','place'].includes(row?.category)||(row?.evidence||[]).some((e:string)=>['invented','named','defined'].includes(e)))){
        for(const term of [row.key,...(row.aliases||[])])if(typeof term==='string')distinctive.add(checkPlain(term));
      }
      const pool:ClueCandidate[]=[],seenPool=new Set<string>();
      for(const term of interleave([primary,aliases,fallback])){const normalized=checkPlain(term);if(!normalized||seenPool.has(normalized)||mentions(text,term))continue;seenPool.add(normalized);pool.push({term,priority:distinctive.has(normalized)});if(pool.length>=800)break;}
      onCandidates(pool);
    }
  const fill=(values:string[],count:number,characters:number)=>{
    const countLimit=Math.min(120,words.length+count),sizeLimit=Math.min(6000,size+characters);
    for(const value of values)add(value,countLimit,sizeLimit);
  };
  fill(primary,80,4000);fill(aliases,20,1000);fill(fallback,20,1000);
  for(const values of [primary,aliases,fallback])fill(values,120,6000);
  // Compact only after the original quotas have selected their full baseline.
  // Exact case/punctuation and whole-word containment preserve every original
  // literal term, while freeing slots for previously unselected candidates.
  const literalPatterns=new Map<string,RegExp>();
  const containsLiteral=(container:string,term:string)=>{
    let pattern=literalPatterns.get(term);
    if(!pattern){pattern=new RegExp(String.raw`(?<![\p{L}\p{N}])${term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}(?![\p{L}\p{N}])`,'u');literalPatterns.set(term,pattern);}
    return pattern.test(container);
  };
  const retained=words.filter(word=>!words.some(other=>other.length>word.length&&containsLiteral(other,word)));
  if(retained.length===words.length)return words;
  words.splice(0,words.length,...retained);size=words.join(', ').length;
  seen.clear();for(const word of words)seen.add(checkPlain(word));
  for(const values of [primary,aliases,fallback])for(const value of values){
    if(words.some(word=>containsLiteral(word,value)))continue;
    add(value);
  }
  return words;
}
// Persist only structure/counts, never prompts, account data or activation text.
export function promptRecoveryEvidence(payload:any,submitted:string){
  const messages=Array.isArray(payload?.messages)?payload.messages:[];
  const systems=messages.filter((message:any)=>message?.role==='system');
  const users=messages.filter((message:any)=>message?.role==='user');
  const last=users.at(-1)?.content;
  const expected=checkPlain(submitted);
  // JanitorAI folds earlier turns and a <context> lore block into the latest
  // user message, so the submitted text only has to be found inside it.
  const actual=typeof last==='string'?checkPlain(String(last).replace(/^\s*<context>[\s\S]*?<\/context>/,'')):'';
  return {messages:messages.length,systemMessages:systems.length,
    systemChars:systems.reduce((sum:number,message:any)=>sum+(typeof message.content==='string'?message.content.length:0),0),
    unsupportedSystemContent:systems.some((message:any)=>typeof message.content!=='string'),
    userMessages:users.length,submittedChars:submitted.length,lastUserChars:typeof last==='string'?last.length:0,
    contextChars:contextBlock(payload).length,activationTextPresent:!!expected&&actual.includes(expected)};
}
// The <context> block JanitorAI puts at the top of the latest user message,
// holding the lorebook entries that turn activated. Earlier layouts placed
// them in the system message instead.
export function contextBlock(payload:any){
  const messages=Array.isArray(payload?.messages)?payload.messages:[];
  const latest=messages.filter((message:any)=>message?.role==='user').at(-1)?.content;
  const last=typeof latest==='string'?latest.trimStart():'';
  const end=last.startsWith('<context>')?last.indexOf('</context>'):-1;
  return end<0?'':last.slice('<context>'.length,end).trim();
}
// That block with the public entries subtracted, so only text from books the
// download could not supply remains.
export function contextLore(payload:any,separator:any,publicContents:string[]){
  const inner=contextBlock(payload);
  return inner?separator.separateLore(inner,publicContents):'';
}
export function janitorUrl(value:unknown){
  let url:URL;try{url=new URL(String(value));}catch{throw Error('Paste a JanitorAI character URL.');}
  if(url.protocol!=='https:'||!['janitorai.com','www.janitorai.com'].includes(url.hostname)||url.port||url.username||url.password)throw Error('Use a normal https://janitorai.com/characters/… URL.');
  const match=url.pathname.match(/^\/characters\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})(?:[_/].*)?$/i);
  if(!match)throw Error('That is not a JanitorAI character page.');
  return {id:match[1],url:`https://janitorai.com/characters/${match[1]}`};
}

// The capture assembles a prompt only. Never let the browser forward it to a
// configured model provider, a loopback proxy, or Janitor's generation endpoint.
export function allowCaptureRequest(url:string,method:string){
  if(!janitorNetworkTarget(url))return false;
  if(['GET','HEAD','OPTIONS'].includes(method))return true;
  const parsed=new URL(url);
  if(parsed.protocol!=='https:')return false;
  if(parsed.hostname.endsWith('.supabase.co')&&parsed.pathname.startsWith('/auth/v1/'))return true;
  if(!['janitorai.com','www.janitorai.com'].includes(parsed.hostname))return false;
  if(/\/generateAlpha\/?$/.test(parsed.pathname))return true;
  if(!parsed.pathname.startsWith('/hampter/'))return false;
  return !/(?:generate|completion|inference)/i.test(parsed.pathname);
}

// Interactive remote sign-in permits authentication, never chat/generation writes.
export function allowLoginRequest(value:string,method:string,document=false){
 let url:URL;try{url=new URL(value);}catch{return false;}
 if(url.protocol!=='https:'||url.port||url.username||url.password)return false;
 const identity=['accounts.google.com','discord.com'].includes(url.hostname);
 const asset=['www.gstatic.com','ssl.gstatic.com','accounts.gstatic.com','lh3.googleusercontent.com'].includes(url.hostname);
 if(!janitorNetworkTarget(value)&&!identity&&!asset)return false;
 if(['GET','HEAD','OPTIONS'].includes(method))return true;
 if(method!=='POST')return false;
 if(url.hostname==='accounts.google.com')return true;
 if(url.hostname==='discord.com')return /^\/api\/(?:v\d+\/)?(?:auth|oauth2)(?:\/|$)/.test(url.pathname);
 if(url.hostname==='challenges.cloudflare.com')return true;
 if(url.hostname.endsWith('.supabase.co'))return url.pathname.startsWith('/auth/v1/');
 return ['janitorai.com','www.janitorai.com'].includes(url.hostname)&&(url.pathname.startsWith('/cdn-cgi/challenge-platform/')||document&&url.pathname==='/login');
}

export class NativeExtractor {
  private readonly catalogSession = new CatalogSession<any>();
  private browseBrowser:any=null;
  private browseIdle:ReturnType<typeof setTimeout>|undefined;
  private browseClosing:Promise<void>=Promise.resolve();
  private checkedContext:any=null;
  private checkedAt=0;
  private catalogReadyPage:any=null;
  private catalogReadyUrl='';
  constructor(private readonly directory:string,private readonly modules:any={capture,trigger,profiles,personas,publicLore,lorebookPage,data,separator,waiterModule},private readonly browseIdleMs=60000,private readonly onAccount?:(status:AccountStatus)=>void,private readonly readAvatar?:(url:string)=>Promise<string>,private confirmedSession=false,private readonly engineVersion='unknown',private readonly createAssist?:()=>{mode:'initial'|'both';generate:RecoveryAssistant}|undefined){}
  private async probeProfile(page:any){
    let status:AccountStatus;
    try{const response=await this.modules.trigger.authedFetch(page,'https://janitorai.com/hampter/profiles/mine');let body;try{body=JSON.parse(response.body);}catch{}status=profileStatus('janitor',response.status,body,this.confirmedSession);}
    catch{status=accountStatus('janitor','error');}
    return status;
  }
  private reportAccount(status:AccountStatus){
    if(status.state==='signed_in')this.confirmedSession=true;
    if(this.confirmedSession)status.confirmedSession=true;
    this.onAccount?.(status);return status;
  }
  private async profile(page:any){
    return this.reportAccount(await this.probeProfile(page));
  }
  async account():Promise<AccountStatus>{
    try{return await this.readPage(catalogRequest().url,()=>{},page=>this.profile(page),false);}
    catch{return this.reportAccount(accountStatus('janitor','error'));}
  }
  private makeBrowser(onCapture:(value:any)=>void,allowRequest?:(url:string,method:string,resourceType?:string)=>boolean,skipInitialNavigation=false){
    mkdirSync(this.directory,{recursive:true});
    return new this.modules.capture.BrowserManager({userDataDir:browserRuntime.profileDirectory(this.directory),onCapture,allowRequest,skipInitialNavigation});
  }
  async closeBrowse(){
    clearTimeout(this.browseIdle);this.browseIdle=undefined;
    const browser=this.browseBrowser;this.browseBrowser=null;this.checkedContext=null;this.checkedAt=0;this.catalogReadyPage=null;this.catalogReadyUrl='';
    if(browser)this.browseClosing=this.browseClosing.then(async()=>{
      // A shutdown can arrive while the browser is launching. Wait for that owned
      // launch before closing it, and serialize the next launch with this close.
      try{await browser.starting;}catch{}
      await browser.dispose();
    });
    return this.browseClosing;
  }
  async login(remote?:LoginViewHook){
    await this.closeBrowse();
    const browser=this.makeBrowser(()=>{},undefined,!!remote);
    return browser.withBrowser(async(ctx:any)=>{
      if(remote)await ctx.route('**/*',(route:any)=>{const r=route.request();return allowLoginRequest(r.url(),r.method(),r.isNavigationRequest()&&r.resourceType()==='document')?route.continue():route.abort();});
      if(remote)await remote.attach(ctx);
      const result=await this.modules.capture.openLogin(ctx);
      if(!result.loggedIn)throw Error('JanitorAI sign-in was not completed.');
      remote?.confirming?.();
      // Verification remains visible and human-controlled; never solve a CAPTCHA.
      const page=ctx.pages()[0]||await ctx.newPage();
      await page.goto(catalogRequest().url,{waitUntil:'domcontentloaded'});
      const deadline=Date.now()+180000;
      let checks=0;
      while(Date.now()<deadline){
        let readable=false;
        try{parseCatalog(await page.content(),1);readable=true;}catch{}
        if(readable){
          const status=await this.probeProfile(page);
          remote?.assertActive?.();
          if(status.state!=='signed_in')throw Error('JanitorAI login could not be confirmed. Check your account using the JanitorAI account status on Browse.');
          return this.reportAccount(status);
        }
        // If the catalog still needs attention, release the transition so
        // a human can complete verification even on a non-iframe prompt.
        if(++checks===3)remote?.confirming?.(false);
        await page.waitForTimeout(1500);
      }
      throw Error('Catalog access is still blocked. Complete the CAPTCHA in the sign-in window and try again.');
    },{mode:remote&&!remote.desktop?'remote-login':'visible'});
  }
  async browse(input:any,progress:(message:string)=>void){
    const request=catalogRequest(input);
    return this.readPage(request.url,progress,async(page:any)=>({...parseCatalog(await page.content(),request.page),search:request.search,feed:request.feed,period:request.period,nsfw:request.nsfw,tags:request.tags}));
  }
  async lorebooks(input:string[]){
    const {ids}=catalogLorebookRequest({source:'janitor',ids:input});
    return this.readPage(catalogRequest().url,()=>{},async(page:any)=>{
      const cards:LorebookCard[]=[];
      for(const id of ids){
        try{
          const meta=await this.modules.trigger.fetchCharacter(page,id,{timeoutMs:12000,maxBytes:2*1024*1024});
          cards.push({id,hasLorebook:janitorLorebookPresence(meta)});
        }catch{cards.push({id,hasLorebook:null});}
      }
      return cards;
    },true,true);
  }
  async chatGreetings(input:string,requestId:string,receipts:GreetingReceipts){
    const source=janitorUrl(input);
    await this.closeBrowse();
    const ctx=await browserRuntime.launchJanitorBrowser(browserRuntime.profileDirectory(this.directory),'background');
    try{
      await browserRuntime.verifyInterception(ctx);
      return await readChatGreetings(ctx,{...source,id:source.id.toLowerCase()},requestId,receipts,this.modules);
    }finally{await ctx.close();}
  }
  async info(input:string,progress:(message:string)=>void){
    const source=janitorUrl(input);
    return this.readPage(source.url,progress,async(page:any)=>{
      const meta=await this.modules.trigger.fetchCharacter(page,source.id);
      let greetings:string[]=this.modules.data.collectGreetings(meta,'');
      if (!greetings[0]?.trim() && typeof page.evaluate === 'function') {
        const records=await page.evaluate(pageGreetingRecords,source.id).catch(()=>[]);
        for (const record of records) {
          greetings=reconcilePageGreetings(greetings,this.modules.data.collectGreetings(record,''));
          if (greetings[0]?.trim()) break;
        }
      }
      return janitorPageInfo(meta,source.url,greetings);
    });
  }
  private async readPage(url:string,progress:(message:string)=>void,read:(page:any)=>Promise<any>,checkLogin=true,reuseLoadedCatalog=false){
    return this.catalogSession.read(
      () => this.readCatalogPage(url, progress, read, checkLogin,reuseLoadedCatalog),
      async context => {
        progress('Loading the JanitorAI page…');
        const page = await context.newPage();
        try {
          await page.route('**/*', (route:any) => {
            const request = route.request();
            return allowCatalogRequest(request.url(), request.method(), request.resourceType())
              ? route.fallback() : route.abort('blockedbyclient');
          });
          const response = await page.goto(url, {waitUntil:'domcontentloaded', timeout:20000});
          if (response?.status() === 429) throw Error('JanitorAI is limiting requests. Try again shortly.');
          if (checkLogin) await this.modules.capture.requireLogin({pages: () => [page]});
          return await read(page);
        } finally {
          await page.close().catch(() => {});
        }
      },
    );
  }
  private catalogPageUrl(page:any){
    try{
      if(typeof page.isClosed!=='function'||page.isClosed())return '';
      const url=new URL(page.url());
      if(url.protocol!=='https:'||url.username||url.password||url.port||!['janitorai.com','www.janitorai.com'].includes(url.hostname))return '';
      // Do not reuse sign-in, challenge, chat or arbitrary same-origin pages.
      if(!['/','/search'].includes(url.pathname)&&!/^\/characters\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}(?:[_/].*)?$/i.test(url.pathname))return '';
      return url.href;
    }catch{return '';}
  }
  private async readCatalogPage(url:string,progress:(message:string)=>void,read:(page:any)=>Promise<any>,checkLogin:boolean,reuseLoadedCatalog=false){
    clearTimeout(this.browseIdle);await this.browseClosing;
    const browser=this.browseBrowser??(this.browseBrowser=this.makeBrowser(()=>{},allowCatalogRequest,true));
    try{return await browser.withBrowser(async(ctx:any)=>{
      progress('Loading the JanitorAI page…');
      let page=ctx.pages()[0],response;
      if(!page||reuseLoadedCatalog&&page.isClosed?.())page=await ctx.newPage();
      const trustedUrl=this.catalogPageUrl(page);
      const reuse=reuseLoadedCatalog&&checkLogin&&this.checkedContext===ctx&&this.catalogReadyPage===page&&!!trustedUrl&&trustedUrl===this.catalogReadyUrl
        &&await page.evaluate((expected:string)=>location.href===expected&&document.readyState!=='loading',trustedUrl).catch(()=>false);
      if(!reuse){
        this.catalogReadyPage=null;this.catalogReadyUrl='';
        try{response=await page.goto(url,{waitUntil:'domcontentloaded'});}
        catch(error){
          // A source page can start a late client-side navigation just as the next
          // feed is requested. Retry once in a fresh tab, keeping the same session.
          if(!String((error as Error).message).includes('NS_BINDING_ABORTED'))throw error;
          const previous=page;page=await ctx.newPage();await previous.close().catch(()=>{});
          response=await page.goto(url,{waitUntil:'domcontentloaded'});
        }
      }
      if(response?.status()===429)throw Error('JanitorAI is limiting requests. Wait a little before loading more cards.');
      if(checkLogin&&(this.checkedContext!==ctx||Date.now()-this.checkedAt>=60000)){
        try{await this.modules.capture.requireLogin(ctx);}catch{if(this.onAccount)await this.profile(page);throw Error('Open Character Browser settings to log in to JanitorAI or verify access on your Lumiverse PC, then retry browsing.');}
        this.checkedContext=ctx;this.checkedAt=Date.now();
      }
      if(checkLogin){this.catalogReadyPage=page;this.catalogReadyUrl=this.catalogPageUrl(page);}
      return read(page);
    },{mode:'background',keepOpen:true});}
    catch(error){await this.closeBrowse();throw error;}
    finally{if(this.browseBrowser===browser){this.browseIdle=setTimeout(()=>{void this.closeBrowse().catch(()=>{});},this.browseIdleMs);this.browseIdle.unref?.();}}
  }
  async extract(input:string,progress:(message:string)=>void,recoverLore=false,mode:RecoveryMode='standard'){
    const recoveryMode=parseRecoveryMode(mode);
    if(recoveryMode==='benchmark'&&!recoverLore)throw Error('Recovery tests must be started explicitly from extraction review.');
    return this.catalogSession.extract(window => this.runExtraction(input, progress, window,recoverLore,recoveryMode));
  }
  private async runExtraction(input:string,progress:(message:string)=>void,window:ReadWindow<any>,recoverLore:boolean,recoveryMode:RecoveryMode){
    await this.closeBrowse();
    const benchmark=recoveryMode==='benchmark';
    const source=janitorUrl(input),m=this.modules;
    const assistSession=this.createAssist?.();
    const runId=randomUUID(),startedAt=Date.now();
    const clueTrace=createRecoveryClueTrace(runId,this.engineVersion);let clueTraceSummary:any;
    const saveClueTrace=()=>{if(!recoverLore||clueTraceSummary)return;try{clueTraceSummary=saveRecoveryClueTrace(this.directory,clueTrace.snapshot());}catch{clueTraceSummary={version:1,status:'unavailable'};}};
    const candidateTerms=(suggestions:any[],names:string[])=>[...suggestions.flatMap(row=>[row?.key,...(Array.isArray(row?.aliases)?row.aliases:[])]),...names].filter((term):term is string=>typeof term==='string');
    const modelTrace=(phase:'initial'|'follow-up')=>(terms:string[],passages:string[])=>clueTrace.observe(phase,'model-validated',terms,passages.map((text,index)=>({kind:'model-passage',id:String(index+1),text})));
    const diagnosticOptions={runId,sourceUrl:source.url,engineVersion:this.engineVersion,startedAt};
    let evidence:ReturnType<typeof createRecoveryDiagnostics>|undefined;
    let diagnosticDefinitionPublic:boolean|null=null,promptAttempted=false,recoveryFailed=false,returnedLore='';
    let scanEvidence:any,followUpEvidence:any,thirdPassEvidence:any,cleanupEvidence:any,downloadEvidence:any[]=[];
    let activeRecoveryPass:1|2|3=1;
    let pageDescriptions:LorebookPageDescription[]=[];
    const submissionAttempts:{phase:string;characters:number;sha256:string;responseCaptured:boolean;sendCompleted:boolean;startedAt:number;finishedAt?:number;failure?:string;request?:ReturnType<ReturnType<typeof startPromptRequestMonitor>['snapshot']>}[]=[];
    const diagnosticWarnings=new Set<string>();
    try{evidence=createRecoveryDiagnostics({...diagnosticOptions,references:[]});}catch{diagnosticWarnings.add('diagnostic-initialization-failed');}
    const regionEvidence=new WeakMap<object,ReturnType<typeof diagnosticLoreRegions>>();
    const diagnosticReport=(outcome:'completed'|'recovery-failed'|'failed')=>{
      let snapshot:any;
      try{snapshot=evidence?.snapshot();}catch{diagnosticWarnings.add('diagnostic-summary-failed');}
      const report:any={...(snapshot||{schemaVersion:1,analysisVersion:'unavailable',...diagnosticOptions,turns:[],references:{books:[],unknown:true}}),
        outcome,finishedAt:Date.now(),recoveryRequested:recoverLore,recoveryMode,definitionPublic:diagnosticDefinitionPublic,promptCaptureAttempted:promptAttempted,
        downloads:downloadEvidence,lorebookPages:lorebookPageEvidence(pageDescriptions),submissionAttempts,returnedLore:{characters:returnedLore.length,sha256:createHash('sha256').update(returnedLore).digest('hex'),completeness:'unknown'},
        ...(scanEvidence?{keywordScan:scanEvidence}:{}),...(followUpEvidence?{followUp:followUpEvidence}:{}),...(thirdPassEvidence?{thirdPass:thirdPassEvidence}:{}),...(cleanupEvidence?{cleanup:cleanupEvidence}:{}),...(clueTraceSummary?{clueTrace:clueTraceSummary}:{}),diagnosticWarnings:[...diagnosticWarnings]};
      if(benchmark){
        report.benchmark={version:1,referenceUse:'scoring-only',candidateInputs:scanEvidence?.inputPolicy||'card-and-observed-bootstrap',
          ...(followUpEvidence?{followUpCandidateInputs:followUpEvidence.inputPolicy}:{}),...(thirdPassEvidence?{thirdPassCandidateInputs:'newly-observed-names-only'}:{})};
        try{report.benchmarkSummary=summarizeRecoveryBenchmark(report);}catch{report.diagnosticWarnings.push('benchmark-summary-failed');}
      }
      return report;
    };
    const waiters=new Set<any>();
    let browser:any;
    const capture = async(ctx:any) => {
      progress('Checking your JanitorAI sign-in…');
      // Boot evidence for capture failures: JS exceptions, console errors,
      // failed/blocked subresource requests and chat-document responses. Kept
      // small; only surfaced when extraction fails.
      const diagnostics={pageErrors:[] as string[],console:[] as string[],failed:[] as string[],responses:[] as string[]};
      const attach=(p:any)=>{
        try{
          p.on?.('pageerror',(e:any)=>{diagnostics.pageErrors.push(String(e?.message||e).slice(0,200));if(diagnostics.pageErrors.length>30)diagnostics.pageErrors.shift();});
          p.on?.('console',(msg:any)=>{try{const kind=msg?.type();if(kind==='error'||kind==='warning')diagnostics.console.push(kind+': '+String(msg.text()).slice(0,160));}catch{}if(diagnostics.console.length>20)diagnostics.console.shift();});
          p.on?.('requestfailed',(r:any)=>{try{diagnostics.failed.push(String(r.url()).slice(0,140)+' — '+String(r.failure()?.errorText||'unknown'));}catch{}if(diagnostics.failed.length>40)diagnostics.failed.shift();});
          p.on?.('response',downloadResponseObserver());
          p.on?.('response',(r:any)=>{try{const u=String(r.url());if(/janitorai\.com\/chats\//.test(u))diagnostics.responses.push(r.status()+' '+u.slice(0,120));}catch{}if(diagnostics.responses.length>10)diagnostics.responses.shift();});
        }catch{}
      };
      for(const existing of ctx.pages())attach(existing);
      try{ctx.on?.('page',(created:any)=>attach(created));}catch{}
      let page=ctx.pages()[0]||await ctx.newPage();
      const recoveryPath=join(this.directory,'profile-recovery.json');
      const freshPage=async()=>{
        const previous=page;page=await ctx.newPage();
        // Settings recovery is tied to the Page object, so rebind on replacement.
        m.profiles.setRecoveryPath(page,recoveryPath);
        await previous.close().catch(()=>{});
      };
      const navigate=async(url:string)=>{
        try{const response=await page.goto(url,{waitUntil:'domcontentloaded',timeout:20000});if(response?.status){observeDownloadResponse(response.status(),await response.allHeaders?.());assertDownload();}}
        catch(error){
          if(!pageInterrupted(error))throw error;
          await freshPage();
          // Retry only this navigation, never persona/chat creation or sending.
          const response=await page.goto(url,{waitUntil:'domcontentloaded',timeout:20000});if(response?.status){observeDownloadResponse(response.status(),await response.allHeaders?.());assertDownload();}
        }
      };
      // Loading the requested card establishes the same origin/session as the
      // homepage. Avoid downloading and rendering both pages for every extract.
      await navigate(source.url);
      try{await m.capture.requireLogin(ctx);}catch{if(this.onAccount)await this.profile(page);throw Error('Log in to JanitorAI in Character Browser settings, then click Extract again. Use the in-app sign-in panel from your phone or PC.');}
      window.publish(ctx);
      progress('Reading character data and lorebooks…');
      // Metadata failure must not produce a partial save.
      const meta=await m.trigger.fetchCharacter(page,source.id);
      assertDownload();
      if(!meta||typeof meta.name!=='string'||!meta.name.trim())throw Error('JanitorAI returned incomplete character metadata. Try again after signing in.');
      if(meta.id!=null&&String(meta.id).toLowerCase()!==source.id.toLowerCase())throw Error('JanitorAI returned a different character. Reopen the card and retry.');
      // Test references come from this download only. Cached-copy recovery and
      // its ranking are reserved for the normal extraction path.
      const pageReader=createLorebookPageReader(m.lorebookPage?.fetchLorebookPage
        ?(id,options)=>m.lorebookPage.fetchLorebookPage(page,id,options):undefined,progress);
      pageDescriptions=pageReader.pages;
      const lore=await collectPublicLore(meta,this.directory,(id:string,title:string)=>m.publicLore.fetchPublicLorebook(page,id,{title,readPageDescription:pageReader.read}),progress,recoverLore&&!benchmark);
      assertDownload();
      // The same reader also visits attached lorebook pages when the original
      // entry download failed. Script outcomes never enter this collection.
      pageDescriptions=await pageReader.collect(lore.outcomes);
      assertDownload();
      // Script source is stored separately from all lore/scanner inputs. A lore
      // recovery/test reuses the held source instead of issuing extra requests.
      const scriptRefs=lore.scripts.map(ref=>({...ref,type:(Array.isArray(meta.scripts)?meta.scripts:[]).find((row:any)=>String(row?.id).toLowerCase()===ref.id.toLowerCase()&&['advanced','script'].includes(row.type))?.type}));
      const scripts=!recoverLore&&!benchmark?await collectScriptSources(scriptRefs,
        m.trigger.authedFetch?((url,init,limits)=>m.trigger.authedFetch(page,url,init,limits)):undefined,progress):lore.scripts;
      assertDownload();
      const records=[...lore.records.values()];
      try{
        downloadEvidence=lore.books.map((book:any)=>({bookId:book.id,origin:book.recovery?.source||'current',complete:book.kind==='public'&&!book.recovery?.partial,entries:Object.keys(book.worldInfo?.entries||{}).length}));
        const references=lore.outcomes.filter((outcome:any)=>outcome.state!=='script').map((outcome:any)=>{
          const book=lore.books.find((item:any)=>item.id==='public:'+outcome.id),record=lore.records.get(outcome.id);
          const rows=book?.worldInfo?.entries||(record?.accessible?record.worldInfo?.entries:undefined);
          return {bookId:String(outcome.id),availability:rows?'available':record?.downloadState==='private'?'private':'missing',
            provenance:book?.kind==='public-partial'||book?.recovery?.partial?'partial':book?.recovery?.source==='copy'?'cached':rows?'current':'unknown',entries:rows};
        });
        evidence=createRecoveryDiagnostics({...diagnosticOptions,references});
      }catch{diagnosticWarnings.add('reference-analysis-failed');}
      if(benchmark&&!lore.books.some((book:any)=>book.kind==='public'&&!book.recovery?.partial&&book.recovery?.source!=='copy'&&Object.keys(book.worldInfo?.entries||{}).length)){
        throw Error('Recovery testing needs at least one complete public lorebook downloaded for this run. Cached or unavailable originals cannot provide a current comparison.');
      }
      // Lorebooks the download could not supply: closed ones and
      // failed downloads. Their entries can only come back as text that a
      // temporary chat activates.
      const missing=lore.outcomes.filter((outcome:any)=>outcome.state!=='downloaded'&&outcome.state!=='script');
      // A definition the metadata carries stays verbatim. A hidden or
      // unconfirmed one is read from the prompt JanitorAI assembles; only text
      // activated in this temporary chat can be recovered, generation remains
      // blocked and no model provider receives the prompt.
      const definitionPublic=m.data.isCardPublic(meta);
      diagnosticDefinitionPublic=definitionPublic;
      const sourceAvatar=meta.avatar||meta.profile_image||await m.capture.getAvatarUrl(page)||'';
      const avatarUrl=catalogAvatar(sourceAvatar,1200);
      const notices:string[]=[];
      const pageNotice=lorebookPageNotice(pageDescriptions);if(pageNotice)notices.push(pageNotice);
      let avatar='',avatarError='';
      if(avatarUrl)try{avatar=this.readAvatar?await this.readAvatar(avatarUrl):await m.capture.downloadAvatar(page,avatarUrl);}
      catch(error){avatarError=cleanupDetail(error);}
      if(sourceAvatar&&!avatar)notices.push('The avatar could not be retrieved from JanitorAI. This card will save without an avatar.'+(avatarError?' '+avatarError:''));
      if(existsSync(recoveryPath))notices.push('A previous version left a JanitorAI settings recovery record. Review your settings on the original JanitorAI account.');
      const publicBooks=records.filter((book:any)=>book.accessible&&book.worldInfo&&Object.keys(book.worldInfo.entries||{}).length);
      let character:any=definitionPublic?m.data.buildPublicCharacter(meta,avatar):null;
      const importedBooks:any[]=benchmark?[]:[...lore.books];
      let rawLore='',captured=false;
      let keywordScan:any;
      let queuedClues:RecoveryClue[]=[];
      let firstPassClues:string[]=[];
      let assistCoverageCandidates:string[]=[];
      const evidenceMap=createRecoveryEvidenceMap();
      const recoveryDiagnostics:ReturnType<typeof promptRecoveryEvidence>[]=[];
      if(!definitionPublic||recoverLore&&(benchmark||missing.length)){
        promptAttempted=true;
        // A download that failed outright is not a closed book: its public
        // entries could not be told apart from recovered text.
        for(const book of records)if(recoverLore&&book.downloadState==='error'&&![403,404].includes(book.status)&&!lore.outcomes.some((outcome:any)=>outcome.id===book.id&&outcome.state==='partial'))throw Error((book.title||'Lorebook')+' could not be downloaded completely. Please retry extraction. '+(book.error||''));
        assertDownload();
        progress(!definitionPublic?'Capturing the hidden definition in a temporary chat…':missing.length?'Recovering lore text in a temporary chat…':'Checking the public lorebook in a temporary chat…');
        // The public path never touches JanitorAI settings, so settings
        // recovery is bound only when a capture is about to change them.
        m.profiles.setRecoveryPath(page,recoveryPath);
        const snapshot=await m.profiles.enterExtractionMode(page);
        let ownedPersona:any=null,ownedChat:string|null=null;
        const cleanup:string[]=[];
        let extractionError:any=null;
        try{
          assertDownload();
          const configured=await m.profiles.getApiSettings(page);
          if(configured?.settings?.selected_proxy_config_id!==snapshot.dummyServerId||configured?.settings?.source!=='proxy'||configured?.settings?.generation_settings?.context_length!==0)throw Error('JanitorAI did not confirm the no-provider capture settings. Extraction stopped and your settings will be restored.');
          // Create an owned temporary persona; never delete an existing user persona.
          assertDownload();
          ownedPersona=await m.personas.createPersona(page,'{{user}}');
          if(!ownedPersona?.id||ownedPersona.name!=='{{user}}')throw Error('Could not confirm a temporary {{user}} persona; capture stopped to preserve placeholders.');
          assertDownload();ownedChat=await m.trigger.createChat(page,source.id,ownedPersona.id);
          const captureChat=await m.trigger.getCaptureChat(page,ownedChat,ownedPersona.id);
          browser.setPersonaOverride(ownedPersona,captureChat);
          // This full navigation loads the new API settings. Reloading again
          // can collide with Janitor's hydration/redirects in Firefox.
          await navigate(`https://janitorai.com/chats/${ownedChat}`);
          // The chat document can arrive as a blank shell (boot crash or an
          // empty serve). Wait out first paint, then re-request the document
          // once in a fresh tab — the session is untouched either way.
          const shellState=async(p:any)=>{
            try{return await p.evaluate(()=>({title:document.title,body:(document.body?document.body.innerText:'').trim(),editors:document.querySelectorAll('textarea,[contenteditable="true"],[contenteditable="plaintext-only"],[role="textbox"]').length}));}
            catch{return {title:'',body:'',editors:0};}
          };
          const isBlank=(s:any)=>!s.title&&!s.body&&!s.editors;
          await p_waitForLoad(page,3000);
          if(isBlank(await shellState(page))){
            const retry=await ctx.newPage().catch(() => null);
            if(retry){
              let loaded=false;try{await retry.goto(`https://janitorai.com/chats/${ownedChat}`,{waitUntil:'domcontentloaded',timeout:20000});loaded=true;}catch{}
              await p_waitForLoad(retry,3000);
              if(loaded&&!isBlank(await shellState(retry))){
                const previous=page;page=retry;
                // Settings recovery is tied to the Page object, so rebind on swap.
                m.profiles.setRecoveryPath(page,recoveryPath);
                await previous.close().catch(()=>{});
              }else await retry.close().catch(()=>{});
            }
          }
          const send=async(text:string,timeout:number,phase:'definition'|'bootstrap'|'recovery',candidateSourceHash=scanEvidence?.sourceSha256)=>{
            assertDownload();
            const attempt:typeof submissionAttempts[number]={phase,characters:text.length,sha256:createHash('sha256').update(text).digest('hex'),responseCaptured:false,sendCompleted:false,startedAt:Date.now()};
            const submissionIndex=submissionAttempts.length;submissionAttempts.push(attempt);
            const waiter=m.waiterModule.createCaptureWaiter(waiters,timeout);
            const sendPage=page,isFollowUp=activeRecoveryPass>1;
            const turnEvidence=activeRecoveryPass===3?thirdPassEvidence:followUpEvidence;
            const turnPhase=activeRecoveryPass===3?'third-pass':activeRecoveryPass===2?'follow-up':'initial';
            const turnLabel=activeRecoveryPass===3?'third-pass':'follow-up';
            const mark=(status:'attempted'|'send-completed'|'response-confirmed'|'response-unverified'|'failed')=>{if(phase==='recovery')clueTrace.submission(turnPhase,submissionIndex,text,status);};
            mark('attempted');
            const monitor=startPromptRequestMonitor(sendPage);
            let turnFinished=false;
            try{const record:any=await runCaptureTurn({
              timeoutMs:timeout,assertActive:assertDownload,
              send:async()=>{await m.trigger.sendMessage(sendPage,text,{});if(turnFinished)return;attempt.sendCompleted=true;mark('send-completed');
                if(isFollowUp&&!attempt.responseCaptured){turnEvidence.status='waiting';progress(`Waiting for JanitorAI’s ${turnLabel} response (30-second limit)…`);}},
              capture:waiter.promise.then((record:any)=>{if(!turnFinished)attempt.responseCaptured=true;return record;}),
              cancelCapture:(error:unknown)=>{turnFinished=true;waiter.cancel(error);},
              // Keep a replacement tab alive before retiring the sender.
              // Closing Camoufox's last tab can close the whole context and
              // make account restoration impossible.
              stopSend:async()=>{try{if(page===sendPage){const replacement=await ctx.newPage();m.profiles.setRecoveryPath(replacement,recoveryPath);page=replacement;}}
                finally{await sendPage.close({runBeforeUnload:false});}},
            });
              if(isFollowUp){turnEvidence.status='processing';progress(`${activeRecoveryPass===3?'Third-pass':'Follow-up'} response received. Checking recovered lore…`);}
              recoveryDiagnostics.push(promptRecoveryEvidence(record.payload,text));
              mark(promptRecoveryEvidence(record.payload,text).activationTextPresent?'response-confirmed':'response-unverified');
              try{
                const known=[meta.personality,meta.scenario,meta.example_dialogs,...m.data.collectGreetings(meta,''),
                  m.separator.extractCard(record.payload),m.separator.extractScenario(record.payload),m.separator.extractExample(record.payload),m.separator.extractFirstMessage(record.payload)]
                  .filter((value:any)=>typeof value==='string'&&value.trim());
                const regions=diagnosticLoreRegions(record.payload,text,known);
                if(record.payload&&typeof record.payload==='object')regionEvidence.set(record.payload,regions);
                evidence?.addTurn({phase,inputText:text,loreRegions:regions.regions,candidateSourceHash,
                  warnings:regions.warnings,unsupportedContent:regions.unsupportedContent,activationTextPresent:regions.activationTextPresent});
              }catch{diagnosticWarnings.add('turn-analysis-failed');}
              return record;}
            catch(e){mark('failed');attempt.failure=/timed out|timeout/i.test(String((e as any)?.message||e))?'timeout':/cancel/i.test(String((e as any)?.message||e))?'canceled':'send-or-capture-failed';waiter.cancel(e);throw e;}
            finally{turnFinished=true;monitor.dispose();attempt.request=monitor.snapshot();attempt.finishedAt=Date.now();}
          };
          const publicContents:string[]=benchmark?[]:[...new Set<string>([...m.publicLore.publicEntryContents(records),...lore.books.flatMap(book=>Object.values<any>(book.worldInfo.entries).map(row=>row.content).filter((content:any)=>typeof content==='string'&&content.trim()))])];
          // Everything a turn activated that is not from a downloaded book,
          // whether JanitorAI put it in the system message or in the
          // <context> block of the latest user turn.
          const recovered=(payload:any)=>mergeRecoveredLore(m.separator.separate(payload,'',publicContents).lorebookText||'',contextLore(payload,m.separator,publicContents)).text;
          // Closed entries surface only when one of their keywords appears in the
          // scanned chat, so the activation message carries every keyword source.
          const activationContext=(parts:unknown[],capturedFirst='')=>[meta.name,...parts,...m.data.collectGreetings(meta,capturedFirst)]
            .filter(part=>typeof part==='string'&&part.trim()).join('\n\n')||'.';
          // Compile once all details available for this path have arrived. The
          // hidden-definition bootstrap is deliberately separate from ranking.
          const compileWords=async(message:string,captured:CapturedKeywordContext={})=>{
            if(!recoverLore||!benchmark&&!missing.length)return [];
            progress('Compiling recovery keywords from the available card details…');
            const context=recoveryKeywordContext(meta,records,lore.books,captured,recoveryMode);
            if(context.truncated)notices.push(`Recovery keyword scanning sampled across long fields (${context.scannedCharacters.toLocaleString('en-US')} of ${context.sourceCharacters.toLocaleString('en-US')} characters). Some terms may still be missed.`);
            const scan=await scanRecoveryKeywords(context.chunks,m.rankCardKeywords??rankCardKeywords,(index,total)=>{
              assertDownload();if(total>1)progress(`Scanning recovery keywords: section ${index+1} of ${total}…`);
            });
            assertDownload();
            if(scan.failedChunks)notices.push(scan.failedChunks===context.chunks.length?'The combined card details could not be ranked, so only names found in those details were offered to the lorebooks.':'Some card sections could not be ranked. Keywords from the other sections and names found in the text were retained.');
            const names:string[]=[],seen=new Set<string>();
            for(const name of interleave(context.chunks.map(chunk=>recoveryNames({name:meta.name,description:chunk},message)))){
              const key=checkPlain(name);if(seen.has(key))continue;seen.add(key);names.push(name);if(names.length>=400)break;
            }
            clueTrace.observe('initial','algorithm',candidateTerms(scan.suggestions,names),context.sourceFields);
            assistCoverageCandidates=candidateTerms(scan.suggestions,names);
            const initialClues:RecoveryClue[]=[];
            const contextualSources=[...context.chunks],contextualLocations=[...context.sourceFields];
            const baselineWords=triggerWords(scan.suggestions,names,message,rows=>initialClues.push(...groundRecoveryClues(rows,context.chunks)));
            const supplemental=await supplementPageKeywords({words:baselineWords,descriptions:pageDescriptions,message,
              rank:m.rankCardKeywords??rankCardKeywords,names:text=>recoveryNames({name:meta.name,description:text},message),select:triggerWords,
              onCandidates:(suggestions,names,sources,locations)=>{contextualSources.push(...sources);contextualLocations.push(...locations);assistCoverageCandidates.push(...candidateTerms(suggestions,names));clueTrace.observe('initial','page-algorithm',candidateTerms(suggestions,names),locations);triggerWords(suggestions,names,message,rows=>initialClues.push(...groundRecoveryClues(rows,sources)));},
              beforeChunk:()=>{assertDownload();progress('Checking lorebook descriptions for extra recovery keywords…');}});
            assertDownload();
            const contextual=supplementContextualNames(supplemental.words,contextualSources,message);
            initialClues.push(...contextual.clues);
            clueTrace.observe('initial','algorithm',contextual.clues.map(clue=>clue.term),contextualLocations);
            if(assistSession)progress('Model assistance: resolving initial lore connections…');
            const mapped=await planEvidenceRecovery({map:evidenceMap,phase:'initial',
              sources:[...context.sourceFields.map((source,index)=>({id:`initial:${source.kind}:${source.id||index}`,kind:source.kind,text:source.text})),
                ...pageDescriptions.filter(p=>p.source==='lorebook-page'&&p.status==='available'&&typeof p.text==='string').map(p=>({id:`page:${p.bookId}`,kind:'public-page',text:p.text!}))],
              candidates:[...assistCoverageCandidates.map(term=>({term,priority:1})),...initialClues.map(clue=>({term:clue.term,priority:clue.priority?4:1}))],
              baseline:contextual.words,attemptedText:message,generate:assistSession?.generate,observeValidated:modelTrace('initial')});
            assertDownload();
            let words=mapped.words;const assistEvidence=mapped.assistEvidence;
            initialClues.push(...mapped.remaining);
            clueTrace.observe('initial','evidence-map',mapped.selectedNodes.concat(mapped.pendingNodes).map(node=>node.term),mapped.witnesses);
            if(assistEvidence)notices.push(assistEvidence.status==='assisted'?'LLM assistance checked source-backed lore connections.':'Initial model assistance added no clues; the source-grounded plan was retained.');
            firstPassClues=[...words];
            queuedClues=untriedRecoveryClues(initialClues,message+'\n\n'+words.join(', '));
            clueTrace.observe('initial','selected-planner-output',words,[...context.sourceFields,...pageDescriptions.filter(p=>p.status==='available'&&typeof p.text==='string').map(p=>({kind:'public-page',id:p.bookId,text:p.text!}))]);
            clueTrace.decide('initial',words,queuedClues.map(c=>c.term),message);
            const deferredClues={count:queuedClues.length,names:queuedClues.filter(c=>c.priority).length,
              sha256:createHash('sha256').update(JSON.stringify(queuedClues.map(c=>({term:c.term,priority:c.priority})))).digest('hex')};
            // Reports retain contribution counts and hashes, not page excerpts
            // or literal page keywords. The capture holds the source separately.
            const pageScanEvidence={...supplemental.evidence,sources:supplemental.evidence.sources.map(({addedTerms,...source})=>({...source,
              addedTerms:addedTerms.length,addedTermsSha256:createHash('sha256').update(JSON.stringify(addedTerms)).digest('hex')}))};
            keywordScan={sourceCharacters:context.sourceCharacters,scannedCharacters:context.scannedCharacters,sections:context.chunks.length,sampled:context.truncated,failedSections:scan.failedChunks,keywords:words.length,deferredClues,pageDescriptions:pageScanEvidence,planner:mapped.evidence,...(assistEvidence?{llmAssist:assistEvidence}:{})};
            scanEvidence={...keywordScan,sourceSha256:createHash('sha256').update(context.text).digest('hex'),selectedKeywordsSha256:createHash('sha256').update(words.join(', ')).digest('hex'),
              inputPolicy:benchmark?(supplemental.evidence.inputCharacters>0?'card-observed-bootstrap-and-page-descriptions':'card-and-observed-bootstrap'):(supplemental.evidence.inputCharacters>0?'available-card-and-lore-with-page-descriptions':'available-card-and-lore'),downloadedLoreUsed:!benchmark,bootstrapLoreCharacters:captured.lore?.length||0};
            return words;
          };
          // The second pass keeps its established planner. A final conditional
          // pass uses only strong new names from the second response. Reference
          // copies never enter either planner in benchmark mode.
          const followUp=async(base:string,attemptedText:string,initialLore:string,firstLore:string,round:2|3=2)=>{
            if(!recoverLore||!benchmark&&!missing.length)return null;
            const hash=(text:string)=>createHash('sha256').update(text).digest('hex');
            const label=round===3?'third pass':'follow-up';
            const stageEvidence:any={version:1,pass:round,maxAdditionalTurns:round-1,status:'planning',attempted:false,
              inputPolicy:round===3?'newly-observed-names-only':'cumulative-card-page-and-observed-lore',downloadedLoreUsed:round===2&&!benchmark&&publicContents.length>0,
              initialLoreSha256:hash(initialLore),observedLoreSha256:hash(firstLore),
              attemptedTextSha256:hash(attemptedText)};
            if(round===3)thirdPassEvidence=stageEvidence;else followUpEvidence=stageEvidence;
            try{
              assertDownload();
              let plan:any,plannerEvidence:any,assistEvidence:any,deferredEvidence:any;
              if(round===3){
                progress('Checking the second response for new names worth a third pass…');
                plan=await planRecoveryThirdPass({initialLore,returnedLore:firstLore,attemptedText,
                  names:text=>recoveryNames({name:meta.name,description:text},attemptedText),beforeChunk:()=>assertDownload()});
                assertDownload();plannerEvidence=plan.evidence;
                const deferredNames=plan.deferredWitnesses.map((clue:any)=>clue.term);
                clueTrace.observe('third-pass','third-pass-planner',[...plan.words,...deferredNames],[{kind:'newly-recovered-lore',text:plan.sourceText}]);
                clueTrace.decide('third-pass',plan.words,deferredNames,attemptedText);
              }else{
                recordEvidenceAttempt(evidenceMap,{words:firstPassClues,input:attemptedText,index:submissionAttempts.length-1});
                const followUpCandidates:string[]=[];
                for(const [index,clue]of queuedClues.entries())clueTrace.observe('follow-up','deferred-first-pass',[clue.term],[{kind:'first-pass-witness',id:String(index+1),text:clue.quote}]);
                plan=await planRecoveryFollowUp({initialLore,returnedLore:firstLore,attemptedText,
                  observeCandidates:(suggestions,names,text)=>{followUpCandidates.push(...candidateTerms(suggestions,names));clueTrace.observe('follow-up','algorithm',candidateTerms(suggestions,names),[{kind:'newly-recovered-lore',text}]);},
                  rank:m.rankCardKeywords??rankCardKeywords,
                  names:text=>recoveryNames({name:meta.name,description:text},attemptedText),select:triggerWords,
                  beforeChunk:(index,total)=>{assertDownload();progress(`Checking newly recovered lore: section ${index+1} of ${total}…`);}});
                assertDownload();
                const carried=appendRecoveryClues(plan.words,queuedClues,attemptedText);
                const contextual=supplementContextualNames(carried.words,[plan.sourceText],attemptedText);
                clueTrace.observe('follow-up','algorithm',contextual.clues.map(clue=>clue.term),[{kind:'newly-recovered-lore',text:plan.sourceText}]);
                if(assistSession?.mode==='both')progress('Model assistance: resolving remaining lore connections…');
                const mapped=await planEvidenceRecovery({map:evidenceMap,phase:'follow-up',
                  sources:plan.sourceText.trim()?[{id:'follow-up:observed',kind:'newly-recovered-lore',text:plan.sourceText}]:[],
                  candidates:[...followUpCandidates.map(term=>({term,priority:1})),...contextual.clues.map(clue=>({term:clue.term,priority:clue.priority?4:1}))],
                  baseline:contextual.words,attemptedText,attemptedClues:firstPassClues,observedLore:firstLore,
                  generate:assistSession?.mode==='both'?assistSession.generate:undefined,observeValidated:modelTrace('follow-up')});
                assertDownload();plan.words=mapped.words;assistEvidence=mapped.assistEvidence;
                if(plan.words.length)plan.reason='ready';
                clueTrace.observe('follow-up','evidence-map',mapped.selectedNodes.concat(mapped.pendingNodes).map(node=>node.term),mapped.witnesses);
                if(assistEvidence)notices.push(assistEvidence.status==='assisted'?'LLM assistance checked remaining source-backed lore connections.':'Follow-up model assistance added no clues; the source-grounded plan was retained.');
                clueTrace.observe('follow-up','selected-planner-output',plan.words,[{kind:'newly-recovered-lore',text:plan.sourceText},...queuedClues.map((clue,index)=>({kind:'first-pass-witness',id:String(index+1),text:clue.quote}))]);
                clueTrace.decide('follow-up',plan.words,[...carried.remaining.map(c=>c.term),...contextual.remaining.map(c=>c.term),...mapped.remaining.map(c=>c.term)],attemptedText);
                plannerEvidence=mapped.evidence;deferredEvidence=carried.evidence;
                }
              const sourceSha256=hash(plan.sourceText);
              Object.assign(stageEvidence,{reason:plan.reason,keywordScan:{
                sourceCharacters:plan.sourceCharacters,scannedCharacters:plan.scannedCharacters,
                sections:plan.sections,sampled:plan.sampled,failedSections:plan.failedSections,
                keywords:plan.words.length,...(deferredEvidence?{deferredClues:deferredEvidence}:{}),planner:plannerEvidence,sourceSha256,selectedKeywordsSha256:hash(plan.words.join(', ')),...(assistEvidence?{llmAssist:assistEvidence}:{})}});
              if(plan.reason!=='ready'){
                stageEvidence.status=plan.reason==='scan-failed'?'failed':'skipped';
                if(plan.reason==='scan-failed'){
                  recoveryFailed=true;
                  notices.push(`The ${label} keyword scan failed. Earlier recovered lore was retained.`);
                }
                return null;
              }
              if(plan.sampled)notices.push(`The ${label} keyword scan sampled the newly returned lore. Some additional terms may be missed.`);
              if(plan.failedSections)notices.push(`Some newly returned lore sections could not be ranked for the ${label}. Terms from the other sections were retained.`);
              // Consecutive user sends can merge into the previous pending
              // message. A long follow-up may then regenerate that old prompt.
              // Retire the completed chat and send the extra turn in its own
              // owned chat, with the same verified placeholder persona.
              progress(`Preparing a fresh temporary chat for the ${label}…`);
              await navigate(source.url);assertDownload();
              if(await m.trigger.deleteChat(page,ownedChat)===false)throw Error(`The earlier temporary chat could not be removed before the ${label}.`);
              ownedChat=null;assertDownload();
              ownedChat=await m.trigger.createChat(page,source.id,ownedPersona.id);assertDownload();
              const nextChat=await m.trigger.getCaptureChat(page,ownedChat,ownedPersona.id);
              browser.setPersonaOverride(ownedPersona,nextChat);
              await navigate(`https://janitorai.com/chats/${ownedChat}`);await p_waitForLoad(page,3000);assertDownload();
              progress(`Sending ${label} with ${plan.words.length} new lore clue${plan.words.length===1?'':'s'}…`);
              await page.waitForTimeout(1500);assertDownload();
              // Context is preserved, but the keyword list contains only terms
              // absent from all prior activation messages.
              const message=`${base}\n\n${plan.words.join(', ')}`;
              stageEvidence.attempted=true;stageEvidence.status='sending';stageEvidence.submissionIndex=submissionAttempts.length;
              activeRecoveryPass=round;
              const extra=await send(message,30000,'recovery',sourceSha256);
              if(!promptRecoveryEvidence(extra.payload,message).activationTextPresent)throw Error(`JanitorAI returned a prompt without the new ${label} message. The additional keywords could not be verified.`);
              recordEvidenceAttempt(evidenceMap,{words:plan.words,input:message,index:submissionAttempts.length-1});
              const checked=m.separator.separate(extra.payload,base,publicContents);
              if(!checked.systemContent?.trim()||!checked.removed?.some((part:any)=>['card','scenario','knownCard'].includes(part.label)))throw Error(`The ${label} returned an unrecognized prompt layout.`);
              const extraLore=mergeRecoveredLore(checked.lorebookText||'',contextLore(extra.payload,m.separator,publicContents)).text;
              const merged=mergeRecoveredLore(rawLore,extraLore);
              rawLore=merged.text;
              stageEvidence.status='captured';stageEvidence.reason=merged.added?(round===3?'turn-limit':'new-lore'):'no-new-lore';
              stageEvidence.returnedLore={characters:extraLore.length,sha256:hash(extraLore)};
              stageEvidence.addedBlocks=merged.added;
              notices.push(...(checked.warnings||[]));
              notices.push(`${round===3?'Third pass':'Follow-up'} tried ${plan.words.length} new activation term${plan.words.length===1?'':'s'}. Earlier recovered lore was retained.`);
              return {...extra,recoveryInput:message,recoveryLore:extraLore};
            }catch(error){
              // Cancellation must still escape through normal account cleanup.
              stageEvidence.status='failed';stageEvidence.reason=round===3?'third-pass-failed':'follow-up-failed';
              try{assertDownload();}catch(interrupted){stageEvidence.status='interrupted';stageEvidence.reason=/cancel/i.test(String((interrupted as any)?.message||interrupted))?'canceled':'source-interrupted';throw interrupted;}
              recoveryFailed=true;
              notices.push(`Lore ${label} could not finish. Earlier recovered lore was retained. `+cleanupDetail(error));
              return null;
            }
          };
          const additionalPasses=async(base:string,submitted:string,initialLore:string,firstLore:string)=>{
            if(!recoverLore||!benchmark&&!missing.length)return [];
            const beforeSecond=rawLore;
            const second=await followUp(base,submitted,initialLore,firstLore,2);
            if(!second){
              thirdPassEvidence={version:1,pass:3,maxAdditionalTurns:2,status:'skipped',attempted:false,
                inputPolicy:'newly-observed-names-only',downloadedLoreUsed:false,
                reason:followUpEvidence?.status==='skipped'?'no-second-pass':'previous-pass-incomplete'};
              return [];
            }
            // The third pass can see only what the second response exposed,
            // with all prior lore and submitted text supplied for exclusion.
            const third=await followUp(base,submitted+'\n\n'+second.recoveryInput,beforeSecond,second.recoveryLore,3);
            return third?[second,third]:[second];
          };
          // Compares the final prompt with the public entries and keeps the
          // detail beside the captures for review. A failure here never fails
          // the extraction.
          const audit=async(payload:any,leftover:string,earlierPayloads:any[]=[])=>{
            if(benchmark||!recoverLore||!publicBooks.length)return;
            try{
              // Every turn after the system prompt is text JanitorAI may scan.
              // The <context> block is left out: a keyword inside activated
              // lore is not a keyword the chat carried.
              const observed=[...earlierPayloads,payload];
              const chat=observed.flatMap(item=>(item?.messages||[]).filter((message:any)=>message?.role!=='system').map((message:any)=>String(message?.content??'').replace(/^\s*<context>[\s\S]*?<\/context>/,''))).join('\n');
              // An entry counts as in the prompt wherever JanitorAI placed it.
              const regions=observed.map(item=>regionEvidence.get(item));
              if(regions.some(item=>!item||item.unsupportedContent||item.warnings.some(warning=>warning!=='known-card-text-removed')))throw Error('The returned lore regions could not be checked completely.');
              // Keep every region separate: no entry body may be stitched
              // together across different messages or recovery turns.
              const check=lorebookCheck(regions.flatMap(item=>(item?.regions||[]).map(region=>region.text)),records,chat);
              notices.push(...lorebookCheckNotices(check,leftover.trim().length));
              writeFileSync(join(this.directory,'lorebook-check.json'),JSON.stringify({format:1,createdAt:Date.now(),sourceUrl:source.url,definitionPublic,observedTurns:observed.length,scope:'observed-turn-union',chatChars:chat.length,contextChars:observed.reduce((sum,item)=>sum+contextBlock(item).length,0),books:check,leftoverChars:leftover.trim().length},null,2));
            }catch{notices.push('The lorebook check could not be completed.');}
          };
          if(definitionPublic){
            const known=[meta.personality,meta.scenario,meta.example_dialogs].filter(v=>typeof v==='string'&&v.trim());
            const base=activationContext(known);
            // Tests get the same initial observation opportunity as hidden-card
            // recovery. Only returned lore, never the withheld copies, is fed back.
            let observed:CapturedKeywordContext={};
            if(benchmark){
              progress('Testing recovery: capturing the initial lore response…');
              const probe=await send('.',60000,'bootstrap');
              observed={lore:recovered(probe.payload)};
              rawLore=observed.lore||'';
              await page.waitForTimeout(1500);
            }
            const words=await compileWords(base,observed);
            const submitted=words.length?`${base}\n\n${words.join(', ')}`:base;
            const full=await send(submitted,120000,'recovery');
            const separated=m.separator.separate(full.payload,known.join('\n\n'),publicContents);
            if(!separated.systemContent?.trim()||!separated.removed?.some((part:any)=>['card','scenario','knownCard'].includes(part.label)))throw Error('JanitorAI returned an unrecognized prompt layout. Lore recovery stopped rather than treating unrelated prompt text as lore.');
            const finalLore=mergeRecoveredLore(separated.lorebookText||'',contextLore(full.payload,m.separator,publicContents)).text;
            rawLore=benchmark?mergeRecoveredLore(finalLore,rawLore).text:finalLore;
            notices.push(...(separated.warnings||[]));
            if(words.length)notices.push(`${words.length} keyword${words.length===1?'':'s'} from the combined card details ${words.length===1?'was':'were'} offered to the lorebooks.`);
            const extras=await additionalPasses(base,submitted,observed.lore||'',finalLore);
            await audit(extras.at(-1)?.payload||full.payload,rawLore,extras.length?[full.payload,...extras.slice(0,-1).map(extra=>extra.payload)]:[]);
          }else{
            // First collect the definition. Rank only after it, the public
            // fields, greetings and downloaded lore are available together.
            const probe=await send('.',60000,recoverLore?'bootstrap':'definition');
            const card=m.separator.extractCard(probe.payload);
            if(!card)throw Error('JanitorAI did not expose a complete character definition in this capture. Nothing was saved to Characters.');
            await page.waitForTimeout(1500);
            const capturedDetails:CapturedKeywordContext={definition:card,
              scenario:m.separator.extractScenario(probe.payload)||meta.scenario,
              example:m.separator.extractExample(probe.payload)||meta.example_dialogs,
              greeting:m.separator.extractFirstMessage(probe.payload),
              lore:recoverLore?recovered(probe.payload):''};
            const base=activationContext([card,capturedDetails.scenario,capturedDetails.example],capturedDetails.greeting);
            const words=await compileWords(base,capturedDetails);
            const submitted=words.length?`${base}\n\n${words.join(', ')}`:base;
            const full=recoverLore?await send(submitted,120000,'recovery'):probe;
            const built=m.data.assembleResult(full,card,m.data.buildContextParts(benchmark?{...meta,scripts:[]}:meta),meta,avatar,publicContents);
            character=built.character;
            rawLore=mergeRecoveredLore(built.lorebookText||'',contextLore(full.payload,m.separator,publicContents)).text;
            notices.push(...(m.separator.separate(full.payload,'',publicContents).warnings||[]));
            // A probe can activate lore through the greeting/always-on rules,
            // even when there were no additional ranked keywords to send.
            const firstLore=rawLore,initialLore=recovered(probe.payload);
            const merged=mergeRecoveredLore(rawLore,initialLore);
            rawLore=merged.text;
            if(words.length)notices.push(`${words.length} keyword${words.length===1?'':'s'} from the combined card details ${words.length===1?'was':'were'} offered to the lorebooks.`);
            if(merged.added)notices.push(`${merged.added} lore block${merged.added===1?' was':'s were'} recovered only from the initial capture.`);
            const extras=await additionalPasses(base,submitted,initialLore,firstLore);
            // The initial capture can contain entries absent from later turns.
            // Include it even when the optional follow-up is skipped or fails.
            await audit(extras.at(-1)?.payload||full.payload,rawLore,extras.length?[probe.payload,full.payload,...extras.slice(0,-1).map(extra=>extra.payload)]:[probe.payload]);
          }
          captured=true;
        }catch(error){extractionError=error;}
        finally{
          progress('Restoring JanitorAI settings and removing the temporary chat…');
          cleanupEvidence={status:'running',failures:[]};
          for(const waiter of [...waiters])waiter.cancel();browser.setPersonaOverride(null);
          // Deleting the displayed chat can redirect its page mid-cleanup.
          // Leave it first. If navigation fails, still attempt each cleanup;
          // page/context failures get one fresh-tab retry below.
          if(ownedChat)try{await navigate(source.url);}catch{}
          const clean=async(label:string,action:()=>Promise<unknown>,settings=false)=>{
            let firstError:any;
            try{
              try{if(await action()===false)throw Error('JanitorAI did not confirm deletion.');return;}
              catch(error){firstError=error;if(!pageInterrupted(error))throw error;}
              await freshPage();
              await page.goto(source.url,{waitUntil:'domcontentloaded',timeout:20000});
              if(await action()===false)throw Error('JanitorAI did not confirm deletion.');
            }catch(error){
              const detail=firstError&&firstError!==error?`${cleanupDetail(firstError)}; retry failed: ${cleanupDetail(error)}`:cleanupDetail(error);
              cleanup.push(`${label}. ${detail}${settings?' Saved settings recovery will be retried before the next extraction.':''}`);
              cleanupEvidence.failures.push(settings?'settings':label.startsWith('Temporary Janitor chat')?'chat':'persona');
            }
          };
          if(ownedChat)await clean(`Temporary Janitor chat ${ownedChat} could not be removed`,()=>m.trigger.deleteChat(page,ownedChat));
          if(ownedPersona?.id)await clean(`Temporary persona ${ownedPersona.id} could not be removed`,()=>m.personas.deletePersona(page,ownedPersona.id));
          await clean('Janitor settings could not be restored',()=>m.profiles.restoreProfile(page,snapshot),true);
          cleanupEvidence.status=cleanup.length?'failed':'restored';
        }
        notices.push(...cleanup);
        if(cleanup.length){recoveryFailed=true;returnedLore=rawLore;diagnosticWarnings.add('account-cleanup-failed');throw Error(cleanup.join(' '));}
        if(extractionError){
          recoveryFailed=true;
          // Account cleanup has finished; cancellation and source cooldowns
          // must still escape instead of becoming a successful partial card.
          assertDownload();
          // Attach the boot evidence so one retry identifies the cause: a JS
          // crash, blocked subresources, console errors or an empty serve.
          const evidence=[
            'chat responses: '+JSON.stringify(diagnostics.responses),
            'page errors: '+JSON.stringify(diagnostics.pageErrors.slice(-8)),
            'console: '+JSON.stringify(diagnostics.console.slice(-8)),
            'failed requests: '+JSON.stringify(diagnostics.failed.slice(-12)),
          ].join(' | ');
          // A failed capture must not cost a public card its definition and
          // downloaded lorebooks. Settings that could not be restored still
          // fail the extraction.
          if(definitionPublic&&!cleanup.length)notices.push('Prompt recovery could not run. '+cleanupDetail(extractionError));
          else throw Error([cleanupDetail(extractionError),...cleanup,evidence].join(' '));
        }
      }
      if(recoveryDiagnostics.some(turn=>turn.unsupportedSystemContent))notices.push('The captured prompt contains an unsupported system-message format. Lore recovery may be incomplete.');
      if(recoveryDiagnostics.some(turn=>!turn.activationTextPresent))notices.push('The submitted activation text was not found intact in the latest user message of at least one captured prompt. Lore activation could not be verified for that turn.');
      // The prompt capture reports the books it tried to recover itself.
      const attempted=new Set(missing.map((outcome:any)=>`${lore.records.get(outcome.id)?.title||outcome.title} was omitted. ${outcome.detail}`));
      notices.push(...lore.notices.filter((notice:string)=>!attempted.has(notice)));
      for(const outcome of missing){
        const record=lore.records.get(outcome.id),title=record?.title||outcome.title;
        if(recoverLore&&captured)notices.push(`${title}: full entries were unavailable${record?.status?` (HTTP ${record.status})`:''}. Prompt recovery was attempted; completeness of any recovered text is unknown. Original entry boundaries and activation rules were not supplied.`);
        else notices.push(`${title} was omitted. ${outcome.detail}`);
      }
      if(!character)throw Error('No complete character definition was retrieved.');
      // Info lists Janitor's built-in tags beside the creator's custom tags; a
      // saved card keeps the same set.
      character={...character,tags:pageTags(meta.tags,meta.custom_tags)};
      // Only explicit manual recovery adds prompt-derived lore.
      if(!benchmark&&recoverLore&&missing.length&&rawLore.trim()){
        const grouped=recoveredLoreBooks(rawLore,missing.map((outcome:any)=>({id:outcome.id,title:lore.records.get(outcome.id)?.title||outcome.title||''})),character.name);
        importedBooks.push(...grouped.books);
        for(const book of grouped.books)for(const entry of Object.values<any>(book.worldInfo.entries)){const match=lore.outcomes.find((row:any)=>row.id===entry.extensions?.recovered_lore?.matchedBookId);if(match&&match.state!=='downloaded')match.state='partial';}
        notices.push('Recovered lore comes from prompt text; its completeness is unknown. '+(grouped.matched?`${grouped.matched} recovered section(s) were grouped by explicit identity headings matching attached book titles. These are inferred groups, not verified original book boundaries. Matched names are suggested activation keys; review them before enabling. `:'')+(grouped.unsorted?`${grouped.unsorted} unassigned section(s) remain in the unsorted lorebook. `:'')+'Recovered entries are disabled for review. Unactivated entries, original keys and activation rules are unavailable. No model-generated text was used.');
      }else if(!benchmark&&recoverLore&&captured&&missing.length){
        notices.push('No additional lore text was recovered from this prompt. Attached entries may not have activated; this does not mean the lorebooks are empty or removed.');
      }
      returnedLore=rawLore;
      const result:any={id:runId,source:'janitor-native',sourceUrl:source.url,siteTitle:meta.name.trim(),mediaCoverUrl:avatarUrl,character,books:importedBooks,scripts,lorebookPageDescriptions:pageDescriptions,notices,ready:true,canCapture:false,captured,recoveryDiagnostics,...(keywordScan?{keywordScan}:{}),loreRetrieval:{...loreRetrieval(lore.outcomes),attempted:recoverLore},createdAt:Date.now()};
      return result;
    };
    try {
      browser=this.makeBrowser((record:any)=>{for(const waiter of [...waiters])record.error?waiter.cancel(new Error(record.error)):waiter.resolve(record);},allowCaptureRequest,true);
      const result=await browser.withBrowser(async (ctx:any) => {
        try { return await capture(ctx); }
        finally { window.close(); }
      }, {mode:'background'});
      saveClueTrace();
      const report=diagnosticReport(recoveryFailed?'recovery-failed':'completed');
      progress('Saving extraction results and diagnostics…');
      result.extractionDiagnostics=report;result.diagnosticRunIds=[runId];
      try{writeExtractionDiagnostics(this.directory,report);}catch{result.notices.push('This extraction’s diagnostic archive could not be saved. Its report is still included in the capture.');}
      result.fingerprint=createHash('sha256').update(JSON.stringify(result)).digest('hex');
      return result;
    } catch(error){
      saveClueTrace();
      try{writeExtractionDiagnostics(this.directory,diagnosticReport('failed'));}catch{/* Diagnostics never replace the extraction error. */}
      throw error;
    } finally { for(const waiter of [...waiters])waiter.cancel(); }
  }
}


