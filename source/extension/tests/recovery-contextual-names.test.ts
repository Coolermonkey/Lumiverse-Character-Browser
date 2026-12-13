import {test,expect} from 'bun:test';
import {contextualRecoveryNames,supplementContextualNames} from '../shared/recovery-contextual-names';
import {triggerWords,recoveryNames} from '../shared/engine';
import {rankCardKeywords} from '../shared/public-lore/collect';
import {planRecoveryFollowUp} from '../shared/recovery-follow-up';
import {appendRecoveryClues,untriedRecoveryClues} from '../shared/recovery-clue-queue';

test('number-leading factions keep the entire literal name with organization context',()=>{
 expect(contextualRecoveryNames('They expanded through a partnership with the 212 Kings.')).toContain('212 Kings');
 expect(contextualRecoveryNames('The 77 Iron Wolves are a rival gang.')).toContain('77 Iron Wolves');
 for(const prose of ['There were 212 kings in the history book.','Chapter 212 Kings.','He scored 212 points.','The 77 Iron Wolves appear in a drawing.'])expect(contextualRecoveryNames(prose)).toEqual([]);
});

test('relationship labels preserve dictionary names without globally allowing common words',()=>{
 const source='Social Circle\nJames: Best friend, 21, on the lacrosse team.\nThane: Teammate and friend.\nÉlodie de Vaux — Older sister, lives nearby.\n• Ash: Childhood friend.\nRiver: Very good friend.';
 expect(contextualRecoveryNames(source)).toEqual(['James','Thane','Élodie de Vaux','Ash','River']);
 expect(contextualRecoveryNames('The thane has authority. Ash covered the road. River water flooded the town.')).toEqual([]);
 expect(contextualRecoveryNames('Name: Best friend\nPersonality: Good friend\nClasses: Warrior, Mage and Rogue\nWarrior: Best friend')).toEqual([]);
});

test('sentence-leading rosters and human-role lists protect the first and last names',()=>{
 expect(contextualRecoveryNames('Hale has its own royalty. Maddox, River, Malik, Caesar, and Soren are the names everyone knows.')).toEqual(['Maddox','River','Malik','Caesar','Soren']);
 expect(contextualRecoveryNames('She knows influential athletes like Vance and Thane.')).toEqual(['Vance','Thane']);
 expect(contextualRecoveryNames('The students named Élodie, Lucien and Ash were absent.')).toEqual([]); // unsupported shape is conservative
 expect(contextualRecoveryNames('Élodie, Lucien and Ash are the students who founded it.')).toEqual(['Élodie','Lucien','Ash']);
});

test('generic lists, headings, URLs and macros cannot supply new names',()=>{
 for(const source of ['Classes: Warrior, Mage, Rogue.','Warrior, Mage and Rogue are the characters available.','Red, Blue and Green are the colors.','Skills: Cooking, Fishing, Mining.','James is an ordinary sentence start.','{{James: Best friend}}','https://example.test/77 Iron Wolves','<James: Best friend>'])expect(contextualRecoveryNames(source)).toEqual([]);
});

test('supplement preserves every baseline item and carries overflow to the existing next pass',()=>{
 const baseline=Array.from({length:119},(_,i)=>`Retained ${i}`),sources=['James: Best friend.\nThane: Teammate.'];
 const first=supplementContextualNames(baseline,sources,'');
 expect(first.words).toEqual([...baseline,'James']);expect(first.remaining.map(c=>c.term)).toEqual(['Thane']);
 const queue=untriedRecoveryClues(first.clues,first.words.join(', '));
 expect(appendRecoveryClues(['House Draemyr'],queue,first.words.join(', ')).words).toEqual(['House Draemyr','Thane']);
 const full=supplementContextualNames([...baseline,'House Draemyr'],sources,'');
 expect(full.words).toEqual([...baseline,'House Draemyr']);expect(full.remaining).toHaveLength(2);
 const chars=['x'.repeat(5995)];expect(supplementContextualNames(chars,sources,'').words).toEqual(chars);
});

test('already submitted names, aliases and duplicate observations do not cost slots',()=>{
 const source='James: Best friend.\nThane: Teammate.';
 expect(supplementContextualNames(['Thane de Nassau'],[source,source],'James De Luca').words).toEqual(['Thane de Nassau']);
});

test('first-pass return supplies names to pass two while the old selected terms are retained',async()=>{
 const returnedLore='They have a partnership with the 212 Kings.\n\nSocial Circle\nJames: Best friend, 21.\n\nShe knows influential athletes like Vance and Thane.\n\nMaddox, River, Malik, Caesar, and Soren are the names everyone knows.';
 const old=await planRecoveryFollowUp({initialLore:'',returnedLore,attemptedText:'',rank:rankCardKeywords,names:text=>recoveryNames({description:text},''),select:triggerWords});
 const next=supplementContextualNames(old.words,[old.sourceText],'');
 expect(next.words.slice(0,old.words.length)).toEqual(old.words);
 for(const term of ['212 Kings','James','Thane','Maddox'])expect(next.words.some(word=>word===term)).toBe(true);
});

test('contextual names cannot come from the removed initial lore',async()=>{
 const old=await planRecoveryFollowUp({initialLore:'James: Best friend.',returnedLore:'James: Best friend.\n\nThane: Teammate.',attemptedText:'',rank:rankCardKeywords,names:text=>recoveryNames({description:text},''),select:triggerWords});
 const next=supplementContextualNames(old.words,[old.sourceText],'');
 expect(next.clues.map(c=>c.term)).toEqual(['Thane']);expect(next.words).not.toContain('James');
});
