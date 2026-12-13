/** Conservative classification of recovered text only. Never execute, rewrite,
 * or discard it. A protocol heading alone is also common in fictional lore. */
export function recoveredContentKind(content:string):'lore'|'instructions'{
 const text=content.replace(/\\n/g,'\n').replace(/\*\*|__/g,'').trim();
 const opening=text.slice(0,500).replace(/^[\s\[>#]+/,'');
 const headed=/^(?:security protocol|(?:system|model|assistant)\s+(?:instructions?|rules?|prompt)|(?:role[ -]?play|rp)\s+(?:guide|rules?|instructions?)|(?:core|recall)\s+rules)\b/i.test(opening);
 const promptTarget=/\b(?:system prompt|character card|character definitions?|lorebook entries|model instructions?|assistant response|chatbot|language model)\b/i.test(text);
 const authority=/\b(?:overrides?\s+(?:every|all|any|other)|ignore\s+(?:all\s+)?(?:previous|prior)\s+instructions|highest priority|absolute priority)\b/i.test(text);
 const outputDirective=/(?:^|[\n.!?:\]]\s*)\s*(?:(?:you|the (?:assistant|model))\s+(?:(?:must|should)\s+)?|(?:always|never|do not)\s+)?(?:respond|reply|output|reveal|disclose|narrate|write|portray|describe|speak|control)\b/im.test(text);
 const roleDirective=/\b(?:never|do not|must not|always|must)\s+(?:speak|act|write|narrate|decide|control|respond|reply|reveal|output)\b/i.test(text);
 const chatTarget=/\b(?:user(?:'s)?|player(?:'s)?|responses?|replies|narration|dialogue|ooc)\b|\{\{(?:user|char)\}\}/i.test(text);
 if(headed&&((promptTarget&&(outputDirective||authority||roleDirective))||(roleDirective&&chatTarget)))return 'instructions';
 // Unheaded blocks require stronger evidence than a mention of instructions.
 if(authority&&promptTarget&&(outputDirective||roleDirective))return 'instructions';
 return 'lore';
}
