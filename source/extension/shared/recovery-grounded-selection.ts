import {createHash} from 'node:crypto';
import {collectGroundedEntityLeads,collectGroundedRelationshipLeads} from './recovery-grounded-entities';
import {collectGroundedTopicLeads} from './recovery-grounded-topics';
import {containsAssistTerm} from './recovery-assist';
import {evidenceMapLimits,type EvidenceNode,type EvidencePhase,type EvidenceSource,planEvidence} from './recovery-evidence-map';

export const groundedSelectionLimits={additions:8,topics:4,candidates:320,quoteCharacters:1200} as const;
type GroundedSelectionEvidence={policy:'literal-relationship-and-topic-leads-v1'|'literal-relationship-labels-v1';status:'complete'|'fallback';candidates:number;invalid:number;alreadyAttempted:number;covered:number;deferred:number;added:number;characters:number;topicAdded:number;rules:Record<string,number>;termsSha256:string};
export type GroundedEvidencePlan=ReturnType<typeof planEvidence>&{evidence:ReturnType<typeof planEvidence>['evidence']&{groundedLeads?:GroundedSelectionEvidence;relationshipLeads?:GroundedSelectionEvidence}};
type Lead={term:string;kind:'character'|'group'|'world';quote:string;offset:number;rule:string;source:EvidenceSource;topic:boolean};
const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
const key=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/[‘’ʼ]/gu,"'").replace(/\s+/gu,' ').trim();
const sourceKind=(s:string)=>['card-definition','creator-description','scenario','example-dialogue','public-page','observed-lore','newly-recovered-lore','downloaded-lore'].includes(s)||/^greeting-\d+$/u.test(s);
function grounded(lead:Lead){
 if(typeof lead.term!=='string'||lead.term!==lead.term.trim()||lead.term.length<2||lead.term.length>100||lead.term.split(/\s+/u).length>8||/[\x00-\x1f\x7f<>\[\]{}@`]|https?:|www\./iu.test(lead.term)||!Number.isSafeInteger(lead.offset)||lead.offset<0||lead.source.text.slice(lead.offset,lead.offset+lead.term.length)!==lead.term||!['character','group','world'].includes(lead.kind)||typeof lead.rule!=='string'||!/^[a-z-]{3,80}$/u.test(lead.rule))return false;
 if(/[\p{L}\p{N}_]/u.test(lead.source.text[lead.offset-1]||'')||/[\p{L}\p{N}_]/u.test(lead.source.text[lead.offset+lead.term.length]||''))return false;
 if(typeof lead.quote!=='string'||!lead.quote.trim()||lead.quote.length>groundedSelectionLimits.quoteCharacters)return false;
 // Both term and corroborating quote must refer to the same literal occurrence.
 for(let at=lead.source.text.indexOf(lead.quote);at>=0&&at<=lead.offset;at=lead.source.text.indexOf(lead.quote,at+1))if(at+lead.quote.length>=lead.offset+lead.term.length)return true;
 return false;
}

/** Finish the established plan before adding contextual leads. The original
 * ordered words are immutable; new leads never enter the legacy carry queue.
 * Untried leads can be rescanned from the cumulative map in the next phase. */
export function appendGroundedLoreLeads(plan:GroundedEvidencePlan,phase:EvidencePhase,attemptedText:string):GroundedEvidencePlan{
 const evidence:GroundedSelectionEvidence={policy:'literal-relationship-and-topic-leads-v1',status:'complete',candidates:0,invalid:0,alreadyAttempted:0,covered:0,deferred:0,added:0,characters:0,topicAdded:0,rules:{},termsSha256:hash('[]')};
 try{
  const entities:Lead[]=[],topics:Lead[]=[];
  for(const source of plan.sources){
   if(!sourceKind(source.kind))continue;
   entities.push(...collectGroundedEntityLeads(source.text).map(lead=>({...lead,source,topic:false})));
   topics.push(...collectGroundedTopicLeads(source).map(lead=>({...lead,source,topic:true})));
  }
  // People receive spare slots first. No topic can push out a selected name.
  const leads=[...entities.filter(l=>l.kind==='character'),...entities.filter(l=>l.kind!=='character'),...topics].slice(0,groundedSelectionLimits.candidates);
  evidence.candidates=leads.length;
  const words=[...plan.words],selectedNodes=[...plan.selectedNodes],witnesses=[...plan.witnesses],seen=new Set<string>();
  const added:Lead[]=[],capacity=Math.max(0,Math.min(groundedSelectionLimits.additions,evidenceMapLimits.additions-plan.evidence.added));let characters=words.join(', ').length;
  for(const lead of leads){
   if(!grounded(lead)){evidence.invalid++;continue;}
   const normalized=key(lead.term);if(seen.has(normalized))continue;seen.add(normalized);
   if(containsAssistTerm(attemptedText,lead.term)){evidence.alreadyAttempted++;continue;}
   if(words.some(word=>containsAssistTerm(word,lead.term))){evidence.covered++;continue;}
   const cost=lead.term.length+(words.length?2:0);
   if(added.length>=capacity||words.length>=evidenceMapLimits.terms||characters+cost>evidenceMapLimits.characters||lead.topic&&evidence.topicAdded>=groundedSelectionLimits.topics){evidence.deferred++;continue;}
   words.push(lead.term);characters+=cost;added.push(lead);if(lead.topic)evidence.topicAdded++;
   evidence.rules[lead.rule]=(evidence.rules[lead.rule]||0)+1;
   const node:EvidenceNode={id:'grounded:'+hash(lead.source.id+'|'+lead.offset+'|'+lead.term),term:lead.term,kind:lead.kind,priority:lead.kind==='character'?4:1,firstPhase:phase,phases:[phase],origins:['context'],autoSelect:true,variantOf:[],targetIds:[],
    mentions:[{sourceId:lead.source.id,quote:lead.quote,offset:lead.offset,anchor:lead.term,relation:'reference',phase}]};
   selectedNodes.push(node);
   if(!witnesses.some(w=>w.id===lead.source.id&&w.text===lead.quote))witnesses.push({id:lead.source.id,kind:lead.source.kind,text:lead.quote});
  }
  evidence.added=added.length;evidence.characters=characters-plan.words.join(', ').length;evidence.termsSha256=hash(JSON.stringify(added.map(l=>l.term)));
  return {...plan,words,selectedNodes,witnesses,remaining:plan.remaining.filter(c=>!added.some(l=>containsAssistTerm(l.term,c.term))),
   evidence:{...plan.evidence,added:plan.evidence.added+added.length,selectedTerms:words.length,selectedCharacters:characters,groundedLeads:evidence}};
 }catch{
  // Optional contextual scanning must not erase the existing successful plan.
  return {...plan,evidence:{...plan.evidence,groundedLeads:{...evidence,status:'fallback',added:0,characters:0,topicAdded:0,rules:{},termsSha256:hash('[]')}}};
 }
}

/** A relationship list can establish a person even when the ranker flags their
 * name as an ordinary word. Append after the complete established plan, including
 * model selections; this exception never changes the ranker's global filters. */
export function appendGroundedRelationshipLeads(plan:GroundedEvidencePlan,phase:EvidencePhase,attemptedText:string,originalObservedLore?:string):GroundedEvidencePlan{
 const evidence:GroundedSelectionEvidence={policy:'literal-relationship-labels-v1',status:'complete',candidates:0,invalid:0,alreadyAttempted:0,covered:0,deferred:0,added:0,characters:0,topicAdded:0,rules:{},termsSha256:hash('[]')};
 try{
  const leads:(Lead&{contextOffset:number;contextCharacters:number})[]=[];
  const original=typeof originalObservedLore==='string'?originalObservedLore.replace(/\s+/gu,' ').trim():undefined;
  for(const source of plan.sources){
   if(!sourceKind(source.kind))continue;
   for(const lead of collectGroundedRelationshipLeads(source.text)){
    if(leads.length>=groundedSelectionLimits.candidates)break;
    leads.push({...lead,source,topic:false});
   }
   if(leads.length>=groundedSelectionLimits.candidates)break;
  }
  evidence.candidates=leads.length;
  const words=[...plan.words],selectedNodes=[...plan.selectedNodes],witnesses=[...plan.witnesses],seen=new Set<string>(),added:Lead[]=[];
  const capacity=Math.max(0,Math.min(4,groundedSelectionLimits.additions-(plan.evidence.groundedLeads?.added??0),evidenceMapLimits.additions-plan.evidence.added));let characters=words.join(', ').length;
  for(const lead of leads){
   if(!grounded(lead)){evidence.invalid++;continue;}
   if(!Number.isSafeInteger(lead.contextOffset)||!Number.isSafeInteger(lead.contextCharacters)||lead.contextOffset<0||lead.contextCharacters<1||lead.contextOffset>lead.offset||lead.contextOffset+lead.contextCharacters<lead.offset+lead.term.length||lead.contextOffset+lead.contextCharacters>lead.source.text.length){evidence.invalid++;continue;}
   // Follow-up sources may join separate delta/sampling paragraphs. The raw
   // response is a continuity witness only: never scan it for extra clues.
   const proof=lead.source.text.slice(lead.contextOffset,lead.contextOffset+lead.contextCharacters);
   if(lead.source.kind==='newly-recovered-lore'&&(original!==undefined?!original.includes(proof.replace(/\s+/gu,' ').trim()):/\r?\n[ \t]*\r?\n/u.test(proof))){evidence.invalid++;continue;}
   const normalized=key(lead.term);if(seen.has(normalized))continue;seen.add(normalized);
   if(containsAssistTerm(attemptedText,lead.term)){evidence.alreadyAttempted++;continue;}
   if(words.some(word=>containsAssistTerm(word,lead.term))){evidence.covered++;continue;}
   const cost=lead.term.length+(words.length?2:0);
   if(added.length>=capacity||words.length>=evidenceMapLimits.terms||characters+cost>evidenceMapLimits.characters){evidence.deferred++;continue;}
   words.push(lead.term);characters+=cost;added.push(lead);evidence.rules[lead.rule]=(evidence.rules[lead.rule]||0)+1;
   selectedNodes.push({id:'grounded:'+hash(lead.source.id+'|'+lead.offset+'|'+lead.term),term:lead.term,kind:'character',priority:4,firstPhase:phase,phases:[phase],origins:['context'],autoSelect:true,variantOf:[],targetIds:[],
    mentions:[{sourceId:lead.source.id,quote:lead.quote,offset:lead.offset,anchor:lead.term,relation:'relationship',phase}]});
   if(!witnesses.some(w=>w.id===lead.source.id&&w.text===lead.quote))witnesses.push({id:lead.source.id,kind:lead.source.kind,text:lead.quote});
  }
  evidence.added=added.length;evidence.characters=characters-plan.words.join(', ').length;evidence.termsSha256=hash(JSON.stringify(added.map(l=>l.term)));
  return {...plan,words,selectedNodes,witnesses,remaining:plan.remaining.filter(c=>!added.some(l=>containsAssistTerm(l.term,c.term))),
   evidence:{...plan.evidence,added:plan.evidence.added+added.length,selectedTerms:words.length,selectedCharacters:characters,relationshipLeads:evidence}};
 }catch{
  return {...plan,evidence:{...plan.evidence,relationshipLeads:{...evidence,status:'fallback',added:0,characters:0,rules:{},termsSha256:hash('[]')}}};
 }
}
