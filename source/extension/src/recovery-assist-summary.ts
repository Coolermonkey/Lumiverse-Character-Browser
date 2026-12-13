import {sanitizeAssistTelemetry} from '../shared/recovery-assist-telemetry';
const reasons:Record<string,string>={
 'invalid-term':'invalid phrase','invalid-quote':'invalid supporting quote','quote-not-in-source':'quote absent from source',
 'unsupported-category':'unsupported category','not-setting-specific':'not marked setting-specific','invalid-scores':'invalid scores',
 'low-evidence':'insufficient evidence','low-trigger':'low trigger suitability','low-importance':'low importance',
 'already-attempted':'already tried','already-covered':'already selected','duplicate':'duplicate suggestions',
 'invalid-connection':'missing or invalid connection','invalid-anchor':'invalid related entity','anchor-not-in-source':'related entity quote absent from source',
 'invalid-target':'unknown evidence target','invalid-source':'mismatched source','quote-not-in-target':'quote absent from target',
 'anchor-not-in-target':'related entity absent from target','unsupported-kind':'unsupported entity kind','unsupported-relation':'unsupported relationship',
 'no-useful-entity':'no useful entity','addition-limit':'addition limit reached',
 'invalid-citations':'invalid citations','quote-not-in-passage':'quote absent from cited passage','term-not-in-quote':'phrase absent from cited quote',
 'anchor-not-in-citations':'related entity absent from citations','invalid-relationship':'invalid relationship evidence',
};
const issues:Record<string,string>={'not-text':'response was not text','response-too-large':'response exceeded the size limit','invalid-json':'invalid JSON','invalid-candidate-list':'invalid candidate list','too-many-candidates':'too many candidates','invalid-node-list':'invalid evidence list','too-many-nodes':'too many evidence additions'};
export function describeAssistDiagnostics(value:any){
 const lines:string[]=[];
 if(value?.policy==='connect-observed-passages-v1'){
  const count=(key:string)=>Number.isSafeInteger(value[key])&&value[key]>=0?value[key]:undefined;
  const passages=count('passageCount'),sources=count('sourceCount'),characters=count('contextCharacters');
  if(passages!==undefined)lines.push(`Cross-passage context: ${passages} excerpt${passages===1?'':'s'}${sources!==undefined?` from ${sources} source${sources===1?'':'s'}`:''}${value.sampled===true?' (sampled)':''}.`);
  if(characters!==undefined)lines.push(`Source text supplied: ${characters} characters.`);
  const skipReasons:Record<string,string>={'no-untried-context':'no untried source context','no-capacity':'no remaining clue budget','no-source-text':'no observed source text'};
  if(value.status==='skipped'&&skipReasons[value.reason])lines.push(`Skipped: ${skipReasons[value.reason]}. No model call.`);
  const counts=Object.entries({returnedCandidates:'proposed',accepted:'source-validated',added:'selected for submission'}).flatMap(([key,label])=>Number.isSafeInteger(value[key])&&value[key]>=0?[`${value[key]} ${label}`]:[]);
  if(counts.length)lines.push('Model candidates: '+counts.join('; ')+'. These are clue counts, not recovered entries.');
  if(Number.isSafeInteger(value.deferred)&&value.deferred>0)lines.push(`${value.deferred} validated clue${value.deferred===1?'':'s'} deferred by the pass budget.`);
 }
 if(value?.policy==='expand-evidence-map-v1'){
  const targets=value?.targets;
  if(Number.isSafeInteger(targets)&&targets>=0)lines.push(`Evidence map: ${targets} unresolved connections reviewed.`);
  if(value.reason==='no-unresolved-targets')lines.push('Skipped: no unresolved source connections.');
  if(value.reason==='budget-full')lines.push('Skipped: second-pass clue budget already full.');
 }
 if(value?.policy==='resolve-source-connections'){
  const count=value?.contextSelection?.passages;
  if(Number.isSafeInteger(count)&&count>=0)lines.push(`Connection review: ${count} source excerpts.`);
  if(value.reason==='no-connection-context')lines.push('Skipped: no relationship or entity context found.');
  if(value.reason==='budget-full')lines.push('Skipped: second-pass clue budget already full.');
 }
 if(value?.attemptedHistory&&Number.isSafeInteger(value.attemptedHistory.terms)&&value.attemptedHistory.terms>=0){
  lines.push(`Earlier-clue context: ${value.attemptedHistory.terms} phrases${value.attemptedHistory.truncated?' (history limit reached)':''}.`);
 }
 const telemetry=sanitizeAssistTelemetry(value?.telemetry);
 if(telemetry?.generationElapsedMs!==undefined){
  lines.push(`Model request: ${(telemetry.generationElapsedMs/1000).toFixed(1)}s${telemetry.timeoutMs!==undefined?` (${(telemetry.timeoutMs/1000).toFixed(1)}s limit)`:''}.`);
 }
 if(telemetry?.queueWaitMs!==undefined)lines.push(`Host pickup: ${(telemetry.queueWaitMs/1000).toFixed(1)}s.`);
 if(telemetry?.requestedReasoningSource==='inherit')lines.push('Reasoning: Lumiverse settings requested; effective level not reported.');
 if(telemetry?.usage){
  const tokens=Object.entries({promptTokens:'input',completionTokens:'output',reasoningTokens:'reasoning'}).flatMap(([key,label])=>telemetry.usage?.[key as keyof typeof telemetry.usage]!==undefined?[`${telemetry.usage[key as keyof typeof telemetry.usage]} ${label}`]:[]);
  if(tokens.length)lines.push('Provider token counts: '+tokens.join(', ')+'.');
 }
 const counts=Object.entries(reasons).flatMap(([key,label])=>Number.isSafeInteger(value?.rejections?.[key])&&value.rejections[key]>0?[`${value.rejections[key]} ${label}`]:[]);
 if(counts.length)lines.push('Rejected: '+counts.join('; ')+'.');
 if(issues[value?.responseIssue])lines.push('Response issue: '+issues[value.responseIssue]+'.');
 return lines.join(' ');
}
