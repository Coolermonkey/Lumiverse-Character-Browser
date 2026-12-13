/** Numeric/enum-only diagnostics. Never forward provider_raw, reasoning, or errors. */
export type AssistTelemetry={
 requestedReasoningSource?:'inherit'; timeoutMs?:number; hostElapsedMs?:number; generationElapsedMs?:number;
 brokerElapsedMs?:number; brokerTimeoutMs?:number; queueWaitMs?:number; responseCharacters?:number;
 finishReason?:'stop'|'length'|'max_tokens'|'MAX_TOKENS'|'STOP'|'content_filter'|'SAFETY'|'RECITATION'|'ERROR'|'other';
 usage?:{promptTokens?:number;completionTokens?:number;totalTokens?:number;reasoningTokens?:number};
};
const integer=(n:unknown,max=1_000_000_000):n is number=>Number.isSafeInteger(n)&&Number(n)>=0&&Number(n)<=max;
const finishes=['stop','length','max_tokens','MAX_TOKENS','STOP','content_filter','SAFETY','RECITATION','ERROR','other'];
export function sanitizeAssistTelemetry(value:any):AssistTelemetry|undefined{
 if(!value||typeof value!=='object')return undefined;
 const result:AssistTelemetry={};
 if(value.requestedReasoningSource==='inherit')result.requestedReasoningSource='inherit';
 for(const key of ['timeoutMs','hostElapsedMs','generationElapsedMs','brokerElapsedMs','brokerTimeoutMs','queueWaitMs'] as const)if(integer(value[key],86_400_000))result[key]=value[key];
 if(integer(value.responseCharacters,80000))result.responseCharacters=value.responseCharacters;
 if(finishes.includes(value.finishReason))result.finishReason=value.finishReason;
 const usage:NonNullable<AssistTelemetry['usage']>={};
 for(const key of ['promptTokens','completionTokens','totalTokens','reasoningTokens'] as const)if(integer(value.usage?.[key]))usage[key]=value.usage[key];
 if(Object.keys(usage).length)result.usage=usage;
 return Object.keys(result).length?result:undefined;
}
export function providerAssistTelemetry(result:any):AssistTelemetry{
 const usage=result?.usage,raw=usage?.provider_raw;
 // Lumiverse exposes normalized basic counts; reasoning is provider-specific.
 const reasoning=[raw?.completion_tokens_details?.reasoning_tokens,raw?.thoughtsTokenCount,raw?.usageMetadata?.thoughtsTokenCount].find(n=>integer(n));
 return sanitizeAssistTelemetry({responseCharacters:typeof result?.content==='string'?result.content.length:undefined,
  finishReason:typeof result?.finish_reason==='string'?(finishes.includes(result.finish_reason)?result.finish_reason:'other'):undefined,
  usage:{promptTokens:usage?.prompt_tokens,completionTokens:usage?.completion_tokens,totalTokens:usage?.total_tokens,reasoningTokens:reasoning}})||{};
}
