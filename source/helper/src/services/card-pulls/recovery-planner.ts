import {observeEvidence,planEvidence,addCrossPassageEvidence,createRecoveryEvidenceMap,evidenceMapLimits} from './recovery-evidence-map';
import {assistCrossPassageRecovery} from './recovery-cross-passage-assist';
import {containsAssistTerm,type RecoveryAssistant,type AssistPhase} from './recovery-assist';
import {appendGroundedLoreLeads,appendGroundedRelationshipLeads,type GroundedEvidencePlan} from './recovery-grounded-selection';

export type EvidenceRecoveryPlanInput={
 map:ReturnType<typeof createRecoveryEvidenceMap>;
 phase:AssistPhase;
 sources:Parameters<typeof observeEvidence>[1]['sources'];
 candidates?:Parameters<typeof observeEvidence>[1]['candidates'];
 baseline:string[];
 attemptedText:string;
 attemptedClues?:string[];
 // Continuity witness for relationship sections in a follow-up delta. This
 // text is never added to the evidence map or sent to the model.
 observedLore?:string;
 generate?:RecoveryAssistant;
 observeValidated?:(terms:string[],passages:string[])=>void;
};

/** The shared runtime/offline entry point. The map is retained across both
 * passes; only observed sources enter it. Proven deterministic selections stay
 * protected. Model evidence may fill spare slots or wait for the next pass;
 * it never competes against an already selected deterministic phrase. */
async function buildEvidencePlan(input:EvidenceRecoveryPlanInput){
 observeEvidence(input.map,{phase:input.phase,sources:input.sources,candidates:input.candidates});
 let plan:GroundedEvidencePlan=planEvidence(input.map,{phase:input.phase,baseline:input.baseline,attemptedText:input.attemptedText,excludeModel:true});
 const combine=(base:typeof plan,next:typeof plan)=>({...next,selectedNodes:[...base.selectedNodes,...next.selectedNodes],
  // Only deterministic clues enter the legacy carry queue. Model proposals
  // remain in this map and must compete solely for later spare model slots.
  remaining:base.remaining.filter(c=>!next.words.some(w=>w.toLowerCase()===c.term.toLowerCase())),
  witnesses:[...base.witnesses,...next.witnesses].filter((w,i,rows)=>rows.findIndex(x=>x.id===w.id&&x.text===w.text)===i),
  evidence:{...base.evidence,...next.evidence,baselineTerms:base.evidence.baselineTerms,omittedBaseline:base.evidence.omittedBaseline,added:base.evidence.added+next.evidence.added}});
 let carriedModel=0;
 if(input.map.nodes.some(n=>n.origins.includes('model'))){
  const carried=planEvidence(input.map,{phase:input.phase,baseline:plan.words,attemptedText:input.attemptedText,additionLimit:Math.max(0,Math.min(8,evidenceMapLimits.additions-plan.evidence.added)),modelOnly:true});
  carriedModel=carried.selectedNodes.length;plan=combine(plan,carried);
 }
 plan=appendGroundedLoreLeads(plan,input.phase,input.attemptedText);
 let assistEvidence:any;
 if(input.generate){
  const before=[...plan.words],capacity=Math.max(0,Math.min(8-carriedModel,evidenceMapLimits.additions-plan.evidence.added,evidenceMapLimits.terms-before.length));
  const assisted=await assistCrossPassageRecovery({phase:input.phase,sources:plan.sources,baseline:before,
   attemptedText:input.attemptedText,attemptedClues:input.attemptedClues,coverageCandidates:input.map.nodes.map(n=>n.term),capacity,allowDeferred:input.phase==='initial',observeValidated:input.observeValidated},input.generate);
  const merged=addCrossPassageEvidence(input.map,assisted.nodes);
  if(merged.accepted){
   const next=planEvidence(input.map,{phase:input.phase,baseline:before,attemptedText:input.attemptedText,additionLimit:capacity,modelOnly:true});
   plan=combine(plan,next);
  }
  const admitted=assisted.nodes.filter(node=>input.map.nodes.some(stored=>stored.term.toLowerCase()===node.term.toLowerCase()&&stored.origins.includes('model')&&stored.targetIds.includes('cross:'+node.id)));
  const selected=admitted.filter(node=>plan.words.some(word=>containsAssistTerm(word,node.term))&&!before.some(word=>containsAssistTerm(word,node.term)));
  assistEvidence={...assisted.evidence,added:selected.length,carriedModel,mapRejected:merged.rejected,
   deferred:admitted.filter(node=>!plan.words.some(word=>containsAssistTerm(word,node.term))).length,
   omittedBaseline:before.filter(term=>!plan.words.some(word=>containsAssistTerm(word,term))).length};
 }
 plan=appendGroundedRelationshipLeads(plan,input.phase,input.attemptedText,input.observedLore);
 return {...plan,...(assistEvidence?{assistEvidence}:{})};
}

export async function planEvidenceRecovery(input:EvidenceRecoveryPlanInput){
 try{return await buildEvidencePlan(input);}
 catch{
  // An optional planner failure cannot strand capture or erase the proven
  // selector's useful clues. Reset partial map state before a later pass.
  Object.assign(input.map,createRecoveryEvidenceMap());
  return {words:[...input.baseline],targets:[],selectedNodes:[],pendingNodes:[],remaining:[],witnesses:[],sources:[],assistEvidence:undefined,
   evidence:{version:1,policy:'cumulative-grounded-evidence-v1',phase:input.phase,status:'fallback',reason:'planner-failed',baselineTerms:input.baseline.length,omittedBaseline:0,added:0}};
 }
}
