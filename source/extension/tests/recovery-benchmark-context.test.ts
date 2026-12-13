import {test,expect} from 'bun:test';
import {recoveryKeywordContext} from '../shared/recovery-context';

const meta={name:'Cardmarker',personality:'Definitionmarker',scenario:'Scenariomarker',example_dialogs:'Examplemarker',description:'<p>Notemarker</p>',first_messages:['Greetingmarker'],tags:['Tagmarker'],scripts:[{type:'lorebook',title:'Attachmenttitle',description:'Attachmentdescription'}]};
const records=[{title:'Recordtitle',description:'Recorddescription'}];
const books=[{name:'Bookname',kind:'public',worldInfo:{entries:{0:{comment:'Entrytitle',key:['Primarymarker'],keysecondary:['Secondarymarker'],content:'Bodymarker'}}}}];
const withheld=['Attachmenttitle','Attachmentdescription','Recordtitle','Recorddescription','Bookname','Entrytitle','Primarymarker','Secondarymarker','Bodymarker'];

test('benchmark scanner retains card fields and observed lore while excluding every original-book clue',()=>{
 const context=recoveryKeywordContext(meta,records,books,{lore:'Observedmarker'},'benchmark');
 for(const value of ['Cardmarker','Definitionmarker','Scenariomarker','Examplemarker','Notemarker','Greetingmarker','Tagmarker','Observedmarker'])expect(context.text).toContain(value);
 for(const value of withheld)expect(context.text).not.toContain(value);
 const standard=recoveryKeywordContext(meta,records,books,{lore:'Observedmarker'});
 for(const value of withheld)expect(standard.text).toContain(value);
});

test('benchmark input is invariant to changes in original metadata, contents, keys and cached copies',()=>{
 const first=recoveryKeywordContext(meta,records,books,{},'benchmark');
 const altered=recoveryKeywordContext({...meta,scripts:[{type:'lorebook',title:'Entirely different',description:'More clues'}]},[{title:'Changed',description:'Secret'}],[...books.map(b=>({...b,name:'Changed',recovery:{source:'copy'},worldInfo:{entries:{0:{comment:'Changed',key:['Newkey'],keysecondary:['Otherkey'],content:'Huge altered body '.repeat(100000)}}}})),...books],{},'benchmark');
 expect(altered).toEqual(first);expect(altered.truncated).toBe(false);
});

test('observed bootstrap lore can introduce a clue even when its original was withheld',()=>{
 const empty=recoveryKeywordContext(meta,records,books,{},'benchmark');
 const observed=recoveryKeywordContext(meta,records,books,{lore:'Bodymarker contains an observed clue.'},'benchmark');
 expect(empty.text).not.toContain('Bodymarker');expect(observed.text).toContain('Bodymarker contains an observed clue.');
 expect(observed.text).not.toContain('Primarymarker');
});
