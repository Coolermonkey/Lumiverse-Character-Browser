import {test,expect} from 'bun:test';
import {sanitizeAssistTelemetry,providerAssistTelemetry} from '../shared/recovery-assist-telemetry';
test('telemetry persists only bounded numeric counts and recognized enum values',()=>{
 const metrics=sanitizeAssistTelemetry({requestedReasoningSource:'inherit',timeoutMs:35000,generationElapsedMs:35001,usage:{promptTokens:123,completionTokens:45,totalTokens:168,reasoningTokens:7,raw:'SECRET'},apiKey:'SECRET',reasoning:'SECRET',finishReason:'stop'});
 expect(metrics).toEqual({requestedReasoningSource:'inherit',timeoutMs:35000,generationElapsedMs:35001,usage:{promptTokens:123,completionTokens:45,totalTokens:168,reasoningTokens:7},finishReason:'stop'});
 expect(sanitizeAssistTelemetry({timeoutMs:Infinity,hostElapsedMs:-1,brokerElapsedMs:1e10,responseCharacters:80001,usage:{promptTokens:'123',completionTokens:1.5,totalTokens:NaN},finishReason:'SECRET'})).toBeUndefined();
 expect(sanitizeAssistTelemetry(null)).toBeUndefined();
});
test('provider usage normalization discards raw objects and never estimates absent reasoning counts',()=>{
 const result={content:'{}',finish_reason:'stop',reasoning:'SECRET',usage:{prompt_tokens:12,completion_tokens:9,total_tokens:21,provider_raw:{completion_tokens_details:{reasoning_tokens:5},private:'SECRET'}}};
 expect(providerAssistTelemetry(result)).toEqual({responseCharacters:2,finishReason:'stop',usage:{promptTokens:12,completionTokens:9,totalTokens:21,reasoningTokens:5}});
 expect(providerAssistTelemetry({usage:{provider_raw:{thoughtsTokenCount:0}}}).usage).toEqual({reasoningTokens:0});
 expect(providerAssistTelemetry({usage:{provider_raw:{usageMetadata:{thoughtsTokenCount:3}}}}).usage).toEqual({reasoningTokens:3});
 expect(providerAssistTelemetry({reasoning:'SECRET',finish_reason:'provider private error'})).toEqual({finishReason:'other'});
 expect(providerAssistTelemetry({})).toEqual({});
});
