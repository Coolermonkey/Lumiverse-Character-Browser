import {expect,test} from 'bun:test';
import {Window} from 'happy-dom';
import {frontendPollDelay,historyState} from '../src/frontend-policies';
import {observePanelVisibility} from '../src/panel-visibility';

test('drawer visibility lowers idle polling after closing or switching drawers and preserves active work',async()=>{
  const w=new Window(),drawer=w.document.createElement('section'),root=w.document.createElement('div');
  w.document.body.append(drawer);drawer.append(root);
  const visibility=observePanelVisibility(root as unknown as HTMLElement);
  const delay=(workPending=false)=>frontendPollDelay({again:false,urgentRead:false,failed:false,visible:visibility.visible(),workPending});
  try{
    expect(delay()).toBe(1500);
    drawer.hidden=true;expect(delay()).toBe(7500);expect(delay(true)).toBe(1500);
    drawer.hidden=false;drawer.style.display='none';expect(delay()).toBe(7500);
    drawer.style.display='';visibility.activated();expect(delay()).toBe(1500);
    root.remove();expect(delay()).toBe(7500);
  }finally{visibility.dispose();await w.happyDOM.close();}
});

test('offscreen drawer observation controls idle polling and is disconnected on cleanup',async()=>{
  const w=new Window(),root=w.document.createElement('div');w.document.body.append(root);
  let callback:(entries:any[])=>void=()=>{},disconnected=false;
  (w as any).IntersectionObserver=class{constructor(fn:any){callback=fn;}observe(){}disconnect(){disconnected=true;}};
  const visibility=observePanelVisibility(root as unknown as HTMLElement);
  try{
    callback([{target:root,isIntersecting:false}]);expect(visibility.visible()).toBe(false);
    visibility.activated();expect(visibility.visible()).toBe(true);
    callback([{target:root,isIntersecting:false}]);expect(visibility.visible()).toBe(false);
    callback([{target:root,isIntersecting:true}]);expect(visibility.visible()).toBe(true);
    visibility.dispose();expect(disconnected).toBe(true);
  }finally{visibility.dispose();await w.happyDOM.close();}
});

test('unreadable and unknown save records remain discoverable in Needs review',()=>{
  expect(historyState('done',true).category).toBe('review');
  expect(historyState(undefined).category).toBe('review');
  expect(historyState('partial').label).toBe('Needs review');
});
