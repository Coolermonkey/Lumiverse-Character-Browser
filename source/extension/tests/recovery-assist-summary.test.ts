import {expect,test} from 'bun:test';
import {describeAssistDiagnostics} from '../src/recovery-assist-summary';
test('details explain history and rejection counts without displaying arbitrary diagnostic content',()=>{
 expect(describeAssistDiagnostics({attemptedHistory:{terms:120,truncated:true},rejections:{'already-attempted':30,'quote-not-in-source':4,'injected-html':'<script>'}})).toBe('Earlier-clue context: 120 phrases (history limit reached). Rejected: 4 quote absent from source; 30 already tried.');
 expect(describeAssistDiagnostics({rejections:{'already-attempted':-1},responseIssue:'<script>'})).toBe('');
 expect(describeAssistDiagnostics({responseIssue:'invalid-json'})).toBe('Response issue: invalid JSON.');
 expect(describeAssistDiagnostics({status:'assisted'})).toBe('');
});

test('connection review reports focused excerpts and grounded-link rejection reasons',()=>{
 expect(describeAssistDiagnostics({policy:'resolve-source-connections',contextSelection:{passages:5},rejections:{'invalid-connection':1,'anchor-not-in-source':2}})).toBe('Connection review: 5 source excerpts. Rejected: 1 missing or invalid connection; 2 related entity quote absent from source.');
 expect(describeAssistDiagnostics({policy:'resolve-source-connections',reason:'budget-full',contextSelection:{passages:2}})).toContain('second-pass clue budget already full');
});

test('map review reports bounded target and rejection metadata without source prose',()=>{
 const summary=describeAssistDiagnostics({policy:'expand-evidence-map-v1',targets:3,quote:'PRIVATE SOURCE',rejections:{'quote-not-in-target':2,'invalid-source':1},responseIssue:'invalid-node-list'});
 expect(summary).toContain('3 unresolved connections reviewed');expect(summary).toContain('2 quote absent from target');
 expect(summary).toContain('1 mismatched source');expect(summary).toContain('invalid evidence list');expect(summary).not.toContain('PRIVATE SOURCE');
 expect(describeAssistDiagnostics({policy:'expand-evidence-map-v1',targets:-1,reason:'no-unresolved-targets'})).toBe('Skipped: no unresolved source connections.');
});
test('timing and reported usage are shown without claiming an effective reasoning level',()=>{
 const summary=describeAssistDiagnostics({telemetry:{requestedReasoningSource:'inherit',generationElapsedMs:35500,timeoutMs:35000,queueWaitMs:1200,usage:{promptTokens:1000,completionTokens:500,reasoningTokens:200},reasoning:'SECRET',apiKey:'SECRET'}});
 expect(summary).toContain('Model request: 35.5s (35.0s limit).');expect(summary).toContain('Host pickup: 1.2s.');
 expect(summary).toContain('effective level not reported');expect(summary).toContain('1000 input, 500 output, 200 reasoning');expect(summary).not.toContain('SECRET');
 expect(describeAssistDiagnostics({telemetry:{generationElapsedMs:-3,usage:{promptTokens:'SECRET'},requestedReasoningSource:'SECRET'}})).toBe('');
});

test('cross-passage candidate counts distinguish validated clues from selection and recovered entries',()=>{
 const summary=describeAssistDiagnostics({policy:'connect-observed-passages-v1',returnedCandidates:8,accepted:3,added:2,deferred:1,rejections:{'already-attempted':5},rawResponse:'PRIVATE SOURCE'});
 expect(summary).toContain('Model candidates: 8 proposed; 3 source-validated; 2 selected for submission.');expect(summary).toContain('clue counts, not recovered entries');
 expect(summary).toContain('1 validated clue deferred');expect(summary).toContain('5 already tried');expect(summary).not.toContain('PRIVATE SOURCE');
 expect(describeAssistDiagnostics({policy:'connect-observed-passages-v1',returnedCandidates:-1,accepted:'SECRET',added:null,deferred:-2})).toBe('');
});

test('cross-passage context reports bounded sources and skips without exposing text or inventing a model call',()=>{
 const summary=describeAssistDiagnostics({policy:'connect-observed-passages-v1',sourceCount:3,passageCount:7,contextCharacters:4200,sampled:true,rejections:{'invalid-citations':1,'term-not-in-quote':2,'anchor-not-in-citations':3},passages:[{text:'PRIVATE SOURCE'}]});
 expect(summary).toContain('Cross-passage context: 7 excerpts from 3 sources (sampled).');expect(summary).toContain('Source text supplied: 4200 characters.');
 expect(summary).toContain('1 invalid citations');expect(summary).toContain('2 phrase absent from cited quote');expect(summary).toContain('3 related entity absent from citations');expect(summary).not.toContain('PRIVATE SOURCE');
 for(const reason of ['no-untried-context','no-capacity','no-source-text'])expect(describeAssistDiagnostics({policy:'connect-observed-passages-v1',status:'skipped',reason})).toContain('No model call.');
 expect(describeAssistDiagnostics({policy:'connect-observed-passages-v1',status:'fallback',reason:'no-valid-connections'})).not.toContain('No model call');
 expect(describeAssistDiagnostics({policy:'connect-observed-passages-v1',sourceCount:'SECRET',passageCount:-1,contextCharacters:NaN,sampled:true})).toBe('');
});
