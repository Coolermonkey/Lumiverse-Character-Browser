import {createHash} from 'node:crypto';

export const RECOVERY_DIAGNOSTIC_SCHEMA_VERSION=1;
export const RECOVERY_DIAGNOSTIC_ANALYSIS_VERSION='normalized-full-body-v1';
export const recoveryDiagnosticLimits={books:128,entries:10000,referenceChars:8_000_000,bodyChars:500_000,sourceRowChars:1_000_000,sourceChars:16_000_000,sourceNodes:20000,sourceDepth:32,loreRegions:128,loreChars:8_000_000,inputChars:2_000_000,turns:8,keysPerSet:64,keyTerms:20000,keyChars:200,minBodyChars:24,minProbeChars:32,maxProbeChars:96,reportBytes:8*1024*1024} as const;
type Provenance='current'|'cached'|'partial'|'unknown';
type Availability='available'|'missing'|'private'|'unknown';
type Status='full'|'partial-evidence'|'absent'|'unscoreable';
export type RecoveryReferenceBook={bookId:string;provenance:Provenance;availability:Availability;entries?:unknown};
export type RecoveryDiagnosticOptions={runId:string;sourceUrl:string;engineVersion:string;startedAt?:number|string;references:RecoveryReferenceBook[]};
export type RecoveryDiagnosticTurn={phase:'definition'|'bootstrap'|'recovery';inputText:unknown;loreRegions:{kind:'context'|'system-lore';text:unknown}[];candidateSourceHash?:string;warnings?:string[];unsupportedContent?:boolean;activationTextPresent?:boolean};
type Keys={suppliedCount:number|null;termHashes:string[];omittedCount:number;unsupportedCount:number;complete:boolean};
type EntryMeta={refId:string;entryId:string;sha256:string;sourceSha256:string|null;sourceChars:number|null;sourceHashReason:string|null;bodySha256:string|null;normalizedBodySha256:string|null;chars:number|null;normalizedChars:number|null;disabled:boolean;constant:boolean;regex:boolean;sourceSettingsConfidence:'unknown'|'unverified';primary:Keys;secondary:Keys;scoreable:boolean;reason:string|null;sharedBodyEntries:number};
type BookMeta={bookId:string;provenance:Provenance;availability:Availability;sha256:string|null;entryCount:number|null;examinedEntries:number;omittedEntries:number;omittedEntryDetails:number;denominatorKnown:boolean;entries:EntryMeta[]};
type Prepared={bookId:string;meta:EntryMeta;body:string|null;primary:{text:string;hash:string}[];secondary:{text:string;hash:string}[]};
type KeyHits={checked:number;hitCount:number;hitHashes:string[];complete:boolean};
type EntryEvidence={refId:string;status:Status;reason:string|null;fullRegions:number[];bodyOwnership:'unique-reference-body'|'shared-reference-body';partialProbe:{prefixChars:number;suffixChars:number;prefixFound:boolean;suffixFound:boolean};keyEvidence:{scope:'standardized-submitted-input';sourceEligibility:'unknown';primary:KeyHits;secondary:KeyHits;secondaryTermsPresent:boolean;reason:string|null}};
type Counts={full:number;partialEvidence:number;absent:number;unscoreable:number;uniqueFullBodies:number;sharedBodyFullEntries:number;observedTurns:number;incompleteTurns:number};
type TurnMeta={index:number;phase:RecoveryDiagnosticTurn['phase'];input:{sha256:string|null;chars:number|null;scannedChars:number;supported:boolean};candidateSourceHash:string|null;activationTextPresent:boolean|null;regions:{index:number;kind:'context'|'system-lore'|'unknown';sha256:string|null;chars:number|null;examined:boolean}[];omittedRegions:number;unsupportedRegions:number;omittedEntryDetails:number;truncated:boolean;coverageIncomplete:boolean;warnings:string[];entries:EntryEvidence[];counts:Counts};
export type RecoveryDiagnosticReport={schemaVersion:1;analysisVersion:string;engineVersion:string;runId:string;sourceUrl:string|null;startedAt:number|string;comparison:{normalization:string;fullBodyScope:string;partialEvidence:string;keyEvidence:string};limits:typeof recoveryDiagnosticLimits;references:{books:BookMeta[];counts:{suppliedBooks:number;examinedBooks:number;omittedBooks:number;knownEntries:number;examinedEntries:number;omittedEntries:number;scoreableEntries:number;disabledEntries:number;unscoreableEntries:number;unknownDenominatorBooks:number;duplicateEntries:number};truncated:boolean;denominatorKnown:boolean};turns:TurnMeta[];aggregate:{bootstrap:Counts;final:Counts;union:Counts};details:{truncated:boolean;omittedReferenceEntries:number;omittedTurnEntries:number};omittedTurns:number;diagnosticFailures:number;warnings:string[]};

const hash=(text:string)=>createHash('sha256').update(text).digest('hex');
const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
const yes=(value:unknown)=>value===true||value===1;
const no=(value:unknown)=>value===false||value===0;
// UTF-16 character lengths; only case, whitespace, typographic quotes and dash
// variants are folded. No HTML stripping, token reordering or fuzzy matching.
export const normalizeDiagnosticText=(text:string)=>text.toLowerCase().replace(/[‘’ʼ]/g,"'").replace(/[“”]/g,'"').replace(/[‐‑‒–—]/g,'-').replace(/\s+/g,' ').trim();
function identifier(value:unknown,fallback:string){return typeof value==='string'||typeof value==='number'?(/^[a-zA-Z0-9_.:-]{1,200}$/.test(String(value))?String(value):'sha256:'+hash(String(value))):fallback;}
function safeUrl(value:unknown){try{if(typeof value!=='string'||value.length>4096)return null;const url=new URL(value);return /^https?:$/.test(url.protocol)?url.origin+url.pathname:null;}catch{return null;}}
function emptyCounts():Counts{return {full:0,partialEvidence:0,absent:0,unscoreable:0,uniqueFullBodies:0,sharedBodyFullEntries:0,observedTurns:0,incompleteTurns:0};}
const warningCodes=new Set(['diagnostic-message-limit','diagnostic-character-limit','diagnostic-region-limit','diagnostic-known-text-limit','unsupported-message-content','malformed-context','nested-context','context-echoes-submitted-input','context-input-unverified','unmatched-scaffolding','known-card-text-removed','unknown-system-layout']);
const safeWarnings=(values:unknown)=>Array.isArray(values)?[...new Set(values.slice(0,32).map(value=>typeof value==='string'&&warningCodes.has(value)?value:'unrecognized-diagnostic-warning'))]:[];

function makeReport(options:RecoveryDiagnosticOptions):RecoveryDiagnosticReport{
  return {schemaVersion:1,analysisVersion:RECOVERY_DIAGNOSTIC_ANALYSIS_VERSION,engineVersion:typeof options.engineVersion==='string'&&/^[a-zA-Z0-9._+-]{1,64}$/.test(options.engineVersion)?options.engineVersion:'unknown',runId:identifier(options.runId,'unknown'),sourceUrl:safeUrl(options.sourceUrl),startedAt:typeof options.startedAt==='number'&&Number.isFinite(options.startedAt)?options.startedAt:typeof options.startedAt==='string'&&Number.isFinite(Date.parse(options.startedAt))?new Date(options.startedAt).toISOString():Date.now(),
    comparison:{normalization:'case, whitespace, straight/curly quotes and dash variants; UTF-16 lengths',fullBodyScope:'one supplied contiguous lore region; presence is not proof of activation or unique ownership',partialEvidence:'bounded prefix/suffix matches only; not completeness or a confirmed cutoff',keyEvidence:'standardized submitted-input term hits only; source eligibility is unknown'},limits:recoveryDiagnosticLimits,
    references:{books:[],counts:{suppliedBooks:0,examinedBooks:0,omittedBooks:0,knownEntries:0,examinedEntries:0,omittedEntries:0,scoreableEntries:0,disabledEntries:0,unscoreableEntries:0,unknownDenominatorBooks:0,duplicateEntries:0},truncated:false,denominatorKnown:false},turns:[],aggregate:{bootstrap:emptyCounts(),final:emptyCounts(),union:emptyCounts()},details:{truncated:false,omittedReferenceEntries:0,omittedTurnEntries:0},omittedTurns:0,diagnosticFailures:0,warnings:[]};
}

/** Metadata only leaves this collector. Raw reference bodies/keys and submitted
 * text stay private to the comparison; payload objects are never serialized.
 * All failures are contained so diagnostics cannot fail the extraction. */
export function createRecoveryDiagnostics(options:RecoveryDiagnosticOptions){
  let report:RecoveryDiagnosticReport;
  const prepared:Prepared[]=[];
  try{report=makeReport(options);}catch{report=makeReport({runId:'unknown',sourceUrl:'',engineVersion:'unknown',references:[]});report.diagnosticFailures++;}
  let referenceChars=0,keyTerms=0,sourceChars=0;
  // Canonical JSON is bounded before serialization; retain only the final hash.
  // This includes authored probability/secondary modes and other native fields.
  function sourceHash(value:unknown):{sha256:string|null;chars:number|null;reason:string|null}{
    const tokens:string[]=[];let chars=0,nodes=0;const ancestors=new Set<object>();
    const append=(token:string)=>{chars+=token.length;if(chars>recoveryDiagnosticLimits.sourceRowChars||sourceChars+chars>recoveryDiagnosticLimits.sourceChars)throw 'source-character-limit';tokens.push(token);};
    const visit=(part:unknown,depth:number):void=>{
      if(++nodes>recoveryDiagnosticLimits.sourceNodes||depth>recoveryDiagnosticLimits.sourceDepth)throw 'source-structure-limit';
      if(part===null){append('null');return;}
      if(typeof part==='string'){if(part.length>recoveryDiagnosticLimits.sourceRowChars||sourceChars+chars+part.length>recoveryDiagnosticLimits.sourceChars)throw 'source-character-limit';append(JSON.stringify(part));return;}
      if(typeof part==='boolean'||typeof part==='number'&&Number.isFinite(part)){append(JSON.stringify(part));return;}
      if(!part||typeof part!=='object'||ancestors.has(part))throw 'unsupported-source-row';
      ancestors.add(part);
      if(Array.isArray(part)){append('[');for(let i=0;i<part.length;i++){if(i)append(',');visit(part[i],depth+1);}append(']');}
      else{
        if(Object.getPrototypeOf(part)!==Object.prototype&&Object.getPrototypeOf(part)!==null)throw 'unsupported-source-row';
        const keys=Object.keys(part);if(keys.length>recoveryDiagnosticLimits.sourceNodes)throw 'source-structure-limit';keys.sort();append('{');
        for(let i=0;i<keys.length;i++){if(i)append(',');visit(keys[i],depth+1);append(':');visit((part as Record<string,unknown>)[keys[i]],depth+1);}append('}');
      }
      ancestors.delete(part);
    };
    try{visit(value,0);sourceChars+=chars;return {sha256:hash(tokens.join('')),chars,reason:null};}
    catch(error){return {sha256:null,chars:null,reason:typeof error==='string'&&['source-character-limit','source-structure-limit','unsupported-source-row'].includes(error)?error:'unsupported-source-row'};}
  }
  function readKeys(value:unknown):{meta:Keys;terms:{text:string;hash:string}[]}{
    const terms:{text:string;hash:string}[]=[],seen=new Set<string>();
    const meta:Keys={suppliedCount:Array.isArray(value)?value.length:value===undefined?0:null,termHashes:[],omittedCount:0,unsupportedCount:0,complete:true};
    if(value===undefined)return {meta,terms};
    if(!Array.isArray(value)){meta.complete=false;meta.unsupportedCount=1;return {meta,terms};}
    for(let i=0;i<value.length;i++){
      if(i>=recoveryDiagnosticLimits.keysPerSet||keyTerms>=recoveryDiagnosticLimits.keyTerms){meta.omittedCount+=value.length-i;meta.complete=false;break;}
      const raw=value[i];
      if(typeof raw!=='string'){meta.unsupportedCount++;meta.complete=false;continue;}
      if(raw.length>recoveryDiagnosticLimits.keyChars){meta.omittedCount++;meta.complete=false;continue;}
      const text=normalizeDiagnosticText(raw);if(!text||seen.has(text))continue;
      seen.add(text);keyTerms++;const sha256=hash(text);terms.push({text,hash:sha256});meta.termHashes.push(sha256);
    }
    return {meta,terms};
  }
  try{
    const books=Array.isArray(options.references)?options.references:[];
    if(!Array.isArray(options.references)){report.warnings.push('unsupported-reference-list');report.references.truncated=true;}
    const counts=report.references.counts;counts.suppliedBooks=books.length;
    counts.omittedBooks=Math.max(0,books.length-recoveryDiagnosticLimits.books);
    const bookIds=new Set<string>(),entryIds=new Map<string,Prepared>();
    for(let b=0;b<Math.min(books.length,recoveryDiagnosticLimits.books);b++){
      const source=books[b],bookId=identifier(source?.bookId,'book-'+b);
      if(bookIds.has(bookId)){counts.omittedBooks++;report.warnings.push('duplicate-reference-book');const previous=report.references.books.find(book=>book.bookId===bookId);if(previous)previous.denominatorKnown=false;continue;}
      bookIds.add(bookId);
      const provenance:Provenance=['current','cached','partial'].includes(source?.provenance)?source.provenance:'unknown';
      const availability:Availability=['available','missing','private'].includes(source?.availability)?source.availability:'unknown';
      const book:BookMeta={bookId,provenance,availability,sha256:null,entryCount:null,examinedEntries:0,omittedEntries:0,omittedEntryDetails:0,denominatorKnown:false,entries:[]};
      report.references.books.push(book);counts.examinedBooks++;
      if(availability!=='available'||(!Array.isArray(source.entries)&&!object(source.entries)))continue;
      const entries=Object.entries(source.entries);book.entryCount=entries.length;counts.knownEntries+=entries.length;
      book.denominatorKnown=provenance==='current';
      for(let i=0;i<entries.length;i++){
        if(prepared.length>=recoveryDiagnosticLimits.entries){book.omittedEntries=entries.length-i;counts.omittedEntries+=book.omittedEntries;book.denominatorKnown=false;break;}
        const [sourceId,value]=entries[i],row=object(value)?value:{};
        const entryId=identifier(row.uid??row.id??sourceId,'entry-'+i),refId=hash(JSON.stringify([bookId,entryId]));
        const primary=readKeys(row.key??row.keys),secondary=readKeys(row.keysecondary??row.secondary_keys??row.keySecondary);
        const disabled=yes(row.disable)||yes(row.disabled)||no(row.enabled),constant=yes(row.constant),regex=yes(row.useRegex)||yes(row.use_regex);
        let body:string|null=null,bodySha256:string|null=null,reason:string|null=null;
        const chars=typeof row.content==='string'?row.content.length:null;
        if(!object(value)||typeof row.content!=='string')reason='unsupported-reference-body';
        else if(row.content.length>recoveryDiagnosticLimits.bodyChars||referenceChars+row.content.length>recoveryDiagnosticLimits.referenceChars){reason='reference-character-limit';book.denominatorKnown=false;report.references.truncated=true;}
        else{referenceChars+=row.content.length;bodySha256=hash(row.content);body=normalizeDiagnosticText(row.content);if(!body)reason='empty-reference-body';else if(body.length<recoveryDiagnosticLimits.minBodyChars)reason='short-reference-body';}
        if(disabled)reason='disabled-reference';
        const normalizedBodySha256=body===null?null:hash(body),original=sourceHash(value);
        if(original.sha256===null){report.references.truncated=true;book.denominatorKnown=false;}
        const sha256=hash(JSON.stringify({sourceSha256:original.sha256,bodySha256,normalizedBodySha256,primary:primary.meta.termHashes,secondary:secondary.meta.termHashes,disabled,constant,regex}));
        const previous=entryIds.get(refId);
        if(previous){counts.duplicateEntries++;if(previous.meta.sha256!==sha256){previous.meta.scoreable=false;previous.meta.reason='conflicting-reference-id';previous.body=null;book.denominatorKnown=false;}continue;}
        const meta:EntryMeta={refId,entryId,sha256,sourceSha256:original.sha256,sourceChars:original.chars,sourceHashReason:original.reason,bodySha256,normalizedBodySha256,chars,normalizedChars:body?.length??null,disabled,constant,regex,sourceSettingsConfidence:[row.disable,row.disabled,row.enabled,row.constant,row.useRegex,row.use_regex,row.probability,row.selectiveLogic].some(v=>v!==undefined)?'unverified':'unknown',primary:primary.meta,secondary:secondary.meta,scoreable:reason===null,reason,sharedBodyEntries:1};
        const entry={bookId,meta,body,primary:primary.terms,secondary:secondary.terms};
        entryIds.set(refId,entry);prepared.push(entry);book.entries.push(meta);book.examinedEntries++;counts.examinedEntries++;
      }
      book.sha256=book.omittedEntries||book.entries.some(entry=>entry.sourceSha256===null)?null:hash(JSON.stringify(book.entries.map(entry=>[entry.entryId,entry.sourceSha256]).sort((a,b)=>a[0]!.localeCompare(b[0]!))));
    }
    const bodies=new Map<string,number>();for(const entry of prepared)if(entry.meta.normalizedBodySha256)bodies.set(entry.meta.normalizedBodySha256,(bodies.get(entry.meta.normalizedBodySha256)||0)+1);
    for(const entry of prepared)entry.meta.sharedBodyEntries=entry.meta.normalizedBodySha256?bodies.get(entry.meta.normalizedBodySha256)!:1;
    counts.scoreableEntries=prepared.filter(entry=>entry.meta.scoreable).length;counts.disabledEntries=prepared.filter(entry=>entry.meta.disabled).length;counts.unscoreableEntries=prepared.length-counts.scoreableEntries;
    counts.unknownDenominatorBooks=report.references.books.filter(book=>!book.denominatorKnown).length+counts.omittedBooks;
    report.references.truncated ||= counts.omittedBooks>0||counts.omittedEntries>0;
  }catch{report.diagnosticFailures++;report.references.truncated=true;report.warnings.push('reference-analysis-failed');for(const book of report.references.books)book.denominatorKnown=false;}
  report.references.counts.scoreableEntries=prepared.filter(entry=>entry.meta.scoreable).length;
  report.references.counts.disabledEntries=prepared.filter(entry=>entry.meta.disabled).length;
  report.references.counts.unscoreableEntries=prepared.length-report.references.counts.scoreableEntries;
  report.references.counts.unknownDenominatorBooks=report.references.books.filter(book=>!book.denominatorKnown).length+report.references.counts.omittedBooks;
  report.references.denominatorKnown=report.references.books.length>0&&!report.references.truncated&&report.diagnosticFailures===0&&report.references.counts.unknownDenominatorBooks===0;

  function summarize(turns:TurnMeta[]):Counts{
    const result=emptyCounts(),fullBodies=new Set<string>();result.observedTurns=turns.length;result.incompleteTurns=turns.filter(turn=>turn.coverageIncomplete).length;
    const maps=turns.map(turn=>new Map(turn.entries.map(row=>[row.refId,row])));
    for(const entry of prepared){
      const rows=maps.map(map=>map.get(entry.meta.refId)).filter((row):row is EntryEvidence=>!!row);
      const status:Status=rows.some(row=>row.status==='full')?'full':rows.some(row=>row.status==='partial-evidence')?'partial-evidence':!rows.length||rows.some(row=>row.status==='unscoreable')?'unscoreable':'absent';
      if(status==='full'){result.full++;if(entry.meta.normalizedBodySha256)fullBodies.add(entry.meta.normalizedBodySha256);if(entry.meta.sharedBodyEntries>1)result.sharedBodyFullEntries++;}
      else if(status==='partial-evidence')result.partialEvidence++;else result[status]++;
    }
    result.uniqueFullBodies=fullBodies.size;return result;
  }
  function addTurn(input:RecoveryDiagnosticTurn){
    try{
      if(report.turns.length>=recoveryDiagnosticLimits.turns){report.omittedTurns++;return;}
      const inputSupported=typeof input.inputText==='string'&&input.inputText.length<=recoveryDiagnosticLimits.inputChars;
      const inputText=inputSupported?normalizeDiagnosticText(input.inputText as string):null;
      const sourceRegions=Array.isArray(input.loreRegions)?input.loreRegions:[];
      const turn:TurnMeta={index:report.turns.length,phase:['definition','bootstrap','recovery'].includes(input.phase)?input.phase:'recovery',input:{sha256:inputSupported?hash(input.inputText as string):null,chars:typeof input.inputText==='string'?input.inputText.length:null,scannedChars:inputSupported?(input.inputText as string).length:0,supported:inputSupported},candidateSourceHash:typeof input.candidateSourceHash==='string'&&/^[a-f0-9]{64}$/i.test(input.candidateSourceHash)?input.candidateSourceHash.toLowerCase():null,activationTextPresent:typeof input.activationTextPresent==='boolean'?input.activationTextPresent:null,regions:[],omittedRegions:Math.max(0,sourceRegions.length-recoveryDiagnosticLimits.loreRegions),unsupportedRegions:Array.isArray(input.loreRegions)?0:1,omittedEntryDetails:0,truncated:sourceRegions.length>recoveryDiagnosticLimits.loreRegions,coverageIncomplete:input.unsupportedContent===true,warnings:safeWarnings(input.warnings),entries:[],counts:emptyCounts()};
      const regions:{index:number;text:string}[]=[];let chars=0;
      for(let i=0;i<Math.min(sourceRegions.length,recoveryDiagnosticLimits.loreRegions);i++){
        const region=sourceRegions[i],kind=region?.kind==='context'||region?.kind==='system-lore'?region.kind:'unknown',text=region?.text;
        const supported=kind!=='unknown'&&typeof text==='string',within=supported&&chars+text.length<=recoveryDiagnosticLimits.loreChars;
        turn.regions.push({index:i,kind,sha256:within?hash(text):null,chars:typeof text==='string'?text.length:null,examined:within});
        if(!supported){turn.unsupportedRegions++;continue;}
        if(!within){turn.omittedRegions++;turn.truncated=true;continue;}
        chars+=text.length;regions.push({index:i,text:normalizeDiagnosticText(text)});
      }
      turn.coverageIncomplete ||= turn.truncated||turn.unsupportedRegions>0||report.diagnosticFailures>0||turn.warnings.some(warning=>warning!=='known-card-text-removed');
      const termHits=new Map<string,boolean>();
      const hits=(terms:Prepared['primary'],meta:Keys,regex:boolean):KeyHits=>{
        if(inputText===null||regex)return {checked:0,hitCount:0,hitHashes:[],complete:false};
        const hitHashes=terms.filter(term=>{
          if(/^\/.*\/[a-z]*$/i.test(term.text))return false;
          if(termHits.has(term.hash))return termHits.get(term.hash)!;
          const escaped=term.text.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
          const hit=new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`,'u').test(inputText);termHits.set(term.hash,hit);return hit;
        }).map(term=>term.hash);
        return {checked:terms.filter(term=>!/^\/.*\/[a-z]*$/i.test(term.text)).length,hitCount:hitHashes.length,hitHashes,complete:meta.complete&&!terms.some(term=>/^\/.*\/[a-z]*$/i.test(term.text))};
      };
      const bodyMatches=new Map<string,{fullRegions:number[];probeChars:number;prefixFound:boolean;suffixFound:boolean}>();
      for(const entry of prepared){
        const {meta,body}=entry;let match=meta.scoreable&&meta.normalizedBodySha256?bodyMatches.get(meta.normalizedBodySha256):undefined;
        if(!match){
          const fullRegions=meta.scoreable&&body?regions.filter(region=>region.text.includes(body)).map(region=>region.index):[];
          const length=meta.scoreable&&body?Math.min(recoveryDiagnosticLimits.maxProbeChars,Math.floor(body.length/2)):0;
          const probeChars=length>=recoveryDiagnosticLimits.minProbeChars?length:0;
          match={fullRegions,probeChars,prefixFound:!!probeChars&&regions.some(region=>region.text.includes(body!.slice(0,probeChars))),suffixFound:!!probeChars&&regions.some(region=>region.text.includes(body!.slice(-probeChars)))};
          if(meta.scoreable&&meta.normalizedBodySha256)bodyMatches.set(meta.normalizedBodySha256,match);
        }
        const {fullRegions,probeChars,prefixFound,suffixFound}=match;
        const status:Status=!meta.scoreable?'unscoreable':fullRegions.length?'full':prefixFound||suffixFound?'partial-evidence':turn.coverageIncomplete?'unscoreable':'absent';
        turn.entries.push({refId:meta.refId,status,reason:!meta.scoreable?meta.reason:status==='unscoreable'?'incomplete-lore-region-analysis':null,fullRegions,bodyOwnership:meta.sharedBodyEntries>1?'shared-reference-body':'unique-reference-body',partialProbe:{prefixChars:probeChars,suffixChars:probeChars,prefixFound,suffixFound},keyEvidence:{scope:'standardized-submitted-input',sourceEligibility:'unknown',primary:hits(entry.primary,meta.primary,meta.regex),secondary:hits(entry.secondary,meta.secondary,meta.regex),secondaryTermsPresent:(meta.secondary.suppliedCount??0)>0,reason:inputText===null?'unsupported-or-oversized-input':meta.regex?'regex-key-settings-unverified':null}});
      }
      turn.counts=summarize([turn]);report.turns.push(turn);
    }catch{report.diagnosticFailures++;report.warnings.push('turn-analysis-failed');}
  }
  function snapshot():RecoveryDiagnosticReport{
    try{
      report.aggregate={bootstrap:summarize(report.turns.filter(turn=>turn.phase==='bootstrap')),final:summarize(report.turns.slice(-1)),union:summarize(report.turns)};report.warnings=[...new Set(report.warnings)];
      const result=structuredClone(report);let bytes=Buffer.byteLength(JSON.stringify(result),'utf8');
      if(bytes>recoveryDiagnosticLimits.reportBytes){
        // Preserve calculated counts; omit only excess row-level details from the
        // serialized snapshot. The private collector remains intact for updates.
        result.details.truncated=true;result.warnings.push('diagnostic-detail-limit');
        for(const turn of [...result.turns].reverse())while(turn.entries.length&&bytes>recoveryDiagnosticLimits.reportBytes-1024){const removed=turn.entries.pop()!;bytes-=Buffer.byteLength(JSON.stringify(removed),'utf8')+1;turn.omittedEntryDetails++;result.details.omittedTurnEntries++;}
        for(const book of [...result.references.books].reverse())while(book.entries.length&&bytes>recoveryDiagnosticLimits.reportBytes-1024){const removed=book.entries.pop()!;bytes-=Buffer.byteLength(JSON.stringify(removed),'utf8')+1;book.omittedEntryDetails++;result.details.omittedReferenceEntries++;}
      }
      return result;
    }
    catch{const failed=makeReport({runId:report.runId,sourceUrl:report.sourceUrl||'',engineVersion:report.engineVersion,startedAt:report.startedAt,references:[]});failed.diagnosticFailures=report.diagnosticFailures+1;failed.warnings=['diagnostic-snapshot-failed'];return failed;}
  }
  return {addTurn,snapshot};
}
