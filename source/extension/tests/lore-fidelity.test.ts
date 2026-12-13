import {test,expect} from 'bun:test';
import world from '../shared/vendor/worldinfo.js';
import {entryInput} from '../src/model';
test('public lore keeps insertion order separately from UI position, literal content and source metadata',()=>{
  const native={keysRaw:'gate, key',content:'  Literal {{char}}\n\n[Gate] 🗝️\n',insertion_order:120,disable:false,depth:0,probability:0,useProbability:false,selectiveLogic:2,customRule:'retain for review'};
  const book=world.buildWorldInfo([native,{content:'second',order:30,enabled:false}]);
  const entry=entryInput(book.entries[0],0);
  expect(entry).toMatchObject({order_value:120,content:native.content,key:['gate','key'],disabled:false,depth:0,probability:0,use_probability:false,selective_logic:2,vectorized:false});
  expect(entry.extensions.janitorSource).toEqual(native);
  expect(entryInput(book.entries[1],1)).toMatchObject({order_value:30,disabled:true});
});
