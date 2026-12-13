import {expect,test} from 'bun:test';
import {janitorCreatorName} from '../shared/creator-profile';
import {janitorCreatorName as helperName} from '../../helper/src/services/card-pulls/creator-profile';
for(const fn of [janitorCreatorName,helperName]){
 test('public card byline supports either Janitor metadata shape without guessing the author',()=>{
  expect(fn({creator_name:'  @Élia  ',creator:{username:'Different'}})).toBe('Élia');
  expect(fn({creator_name:'  ',creator:{username:'@星港'}})).toBe('星港');
  expect(fn({creator_name:42,creator:{username:'writer.2'}})).toBe('writer.2');
  expect(fn({name:'Card name',description:'Art by @A',creator_id:'id',scripts:[{creator_name:'Unrelated'}]})).toBe('');
  expect(fn(null)).toBe('');
 });
}
