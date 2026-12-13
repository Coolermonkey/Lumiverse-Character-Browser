import {test,expect} from 'bun:test';
import {tagBook} from '../shared/lore-tagger/tagger';
test('single-word aliases require name casing in prose; explicit suggestions and full names are preserved',()=>{
 const result=tagBook({bookId:'aliases',entries:[
  {uid:'person',comment:'Mira Vale',content:'[Description Character Mira Vale: Age: 34; Alias: Ash]'},
  {uid:'botany',comment:'Plants',content:'Mountain ash berry grows nearby. The path is covered in ash.'},
  {uid:'mention',comment:'Visitors',content:'Ash arrived. mira vale left later.'},
 ]}).entries;
 expect(result[0].aliases).toContain('Ash');expect(result[1].references).toEqual([]);
 expect(result[2].references).toEqual([{targetId:'person',role:'mentioned'}]);
});
test('shared single-word aliases still require review when written as names',()=>{
 const result=tagBook({bookId:'aliases',entries:[
  {uid:'a',comment:'Mira Vale',aliases:['Lantern']},
  {uid:'b',comment:'Rowan Gray',aliases:['Lantern']},
  {uid:'c',comment:'Visitors',content:'Lantern arrived.'},
 ]}).entries;
 expect(result[2].references).toEqual([]);expect(result[2].ambiguousNames).toEqual(['lantern']);
});
