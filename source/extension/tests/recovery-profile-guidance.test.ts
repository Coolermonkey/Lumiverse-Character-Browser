import {test,expect} from 'bun:test';
import {prepareCrossPassageAssist,assistCrossPassageRecovery,validCrossPassageAssistPrompt} from '../shared/recovery-cross-passage-assist';

const profile='Mara Vale\nIdentity: An adult harbor pilot serving the Brine Council.\nOrigin: Raised along the salt coast, she once sailed with lyra.\nPersonality: Patient with passengers but suspicious of council officials.\nSpeech: She speaks slowly and uses precise nautical language.';
const input={phase:'follow-up' as const,sources:[{id:'lore:seen',kind:'newly-recovered-lore',text:profile}],baseline:[] as string[],attemptedText:''};
function response(request:any,terms:string[]){return {text:JSON.stringify({nodes:terms.map(term=>({term,kind:'character',anchor:'Brine Council',citations:[{passageId:request.passages[0].id,quote:profile}],relationship:term==='lyra'?'Mara sailed with this named person, whose own profile is not shown.':'This named pilot serves the council and may have additional associated lore.'}))}),model:'offline-fixture',provider:'offline-fixture'};}

test('profile context identifies its subject, keeps lowercase relationship mentions unknown and protects names',()=>{
 const prepared=prepareCrossPassageAssist({...input,baseline:['Mara Vale','lyra']});
 expect(validCrossPassageAssistPrompt(prepared.prompt)).toBe(true);
 expect(prepared.prompt!.observedProfiles!.map(p=>[p.subject,p.state])).toEqual([['Mara Vale','recovered-profile-observed']]);
 expect(prepared.prompt!.protectedTerms).toEqual(['Mara Vale','lyra']);
 expect(prepared.evidence).toMatchObject({profileContextCount:1,recoveredProfileCount:1,availableCardProfileCount:0});
});

test('profile annotation does not reject a valid subject clue; diagnostics separate subject repetition from mention leads',async()=>{
 const result=await assistCrossPassageRecovery(input,async request=>response(request,['Mara Vale','lyra']));
 expect(result.nodes.map(n=>n.term)).toEqual(['Mara Vale','lyra']);
 expect(result.evidence).toMatchObject({accepted:2,recoveredProfileSubjectProposals:1,recoveredProfileSubjectAccepted:1,availableCardProfileSubjectProposals:0});
 for(const secret of ['Mara Vale','lyra','Brine Council','Raised along'])expect(JSON.stringify(result.evidence)).not.toContain(secret);
});

test('profile annotations do not override the existing protected-name or full-input checks',async()=>{
 const result=await assistCrossPassageRecovery({...input,baseline:['Mara Vale'],attemptedText:'lyra'},async request=>response(request,['Mara Vale','lyra']));
 expect(result.nodes).toEqual([]);
 expect(result.evidence.rejections).toMatchObject({'already-covered':1,'already-attempted':1});
 expect(result.evidence).toMatchObject({recoveredProfileSubjectProposals:1,recoveredProfileSubjectAccepted:0});
});

test('card profiles are available context, not recovered lore; unsupported sources and unstructured mentions remain unknown',()=>{
 const card=prepareCrossPassageAssist({...input,sources:[{...input.sources[0],kind:'greeting-2'}]});
 expect(card.prompt!.observedProfiles![0].state).toBe('available-card-profile-observed');
 expect(card.evidence).toMatchObject({recoveredProfileCount:0,availableCardProfileCount:1});
 for(const source of [{...input.sources[0],kind:'unknown'},{...input.sources[0],text:'The council roster lists Mara Vale, Lyra, Corin and Rowan. Mara Vale is mentioned frequently.'}]){
  const prepared=prepareCrossPassageAssist({...input,sources:[source]});
  expect(prepared.prompt!.observedProfiles).toEqual([]);
  expect(prepared.evidence.profileContextCount).toBe(0);
 }
});
