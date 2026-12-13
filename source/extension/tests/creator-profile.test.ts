import {expect,test} from 'bun:test';
import {Window} from 'happy-dom';
import {createPageInfo} from '../src/page-info';
import {creatorProfile} from '../shared/creator-profile';
import {janitorPageInfo} from '../shared/page-info';
import {parseCatalog} from '../shared/catalog';
import {createDatacatSource} from '../shared/datacat';

const author='12345678-abcd-abcd-abcd-123456789abc';
const character='87654321-dcba-dcba-dcba-cba987654321';

test('Janitor and Datacat carry creator identities through listing and detail normalization',async()=>{
  const janitor={id:character,name:'Card',creator_id:author,creator_name:'Artist'};
  const serialized=JSON.stringify(JSON.stringify({items:{pageSize:1,characters:[janitor]}}));
  expect(parseCatalog('JSON.parse('+serialized+')',1).cards[0].creatorProfileUrl).toBe('https://janitorai.com/profiles/'+author);
  expect(janitorPageInfo(janitor,'https://janitorai.com/characters/'+character,[]).creatorProfileUrl).toBe('https://janitorai.com/profiles/'+author);
  const cat={characterId:character,name:'Card',creatorName:'Artist',creatorId:'saucepan:'+author};
  const data=createDatacatSource({json:async path=>path.includes('recent-public')?{success:true,characters:[cat]}:{success:true,character:cat},avatar:async()=>null});
  expect((await data.browse({})).cards[0].creatorProfileUrl).toBe('https://datacat.run/creators/sauce/'+author);
  expect((await data.info(character)).creatorProfileUrl).toBe('https://datacat.run/creators/sauce/'+author);
  expect(creatorProfile('datacat',{creatorId:author,sourceKind:'datacat'})).toBe('https://datacat.run/user/'+author);
  expect(creatorProfile('datacat',{creator_id:author})).toBe('https://datacat.run/creators/janitor/'+author);
  expect(creatorProfile('datacat',{creatorId:author,sourceKind:'unknown'})).toBeNull();
  expect(creatorProfile('janitor',{creator:'Artist',id:character})).toBeNull();
  expect(creatorProfile('chub',{path:'ActualHandle/card',creator:'Display name'})).toBe('https://chub.ai/users/ActualHandle');
  expect(creatorProfile('saucepan',{author_handle:'@my.name'})).toBe('https://saucepan.ai/u/my.name');
  for(const url of ['https://example.test/profiles/'+author,'https://user@janitorai.com/profiles/'+author,'https://janitorai.com/characters/'+character]){
    expect(creatorProfile('janitor',{creatorProfileUrl:url})).toBeNull();
  }
});

test('one fixed header uses a desktop popup, a normal mobile link, and a text credit for missing IDs',async()=>{
  const win=new Window(),oldDoc=globalThis.document;(globalThis as any).document=win.document;
  try{
    const shell=document.createElement('div');document.body.append(shell);
    shell.innerHTML='<header><h3>Card preview</h3></header><div><div data-spindle-modal></div></div>';
    const root=shell.querySelector<HTMLElement>('[data-spindle-modal]')!;
    const view=createPageInfo({ui:{showModal:()=>({root,onDismiss(){}})}} as any,{creator:'foul'},'janitor',{extract:async()=>{},retry:async()=>{},closed(){}});
    expect(shell.querySelector('header')?.style.display).toBe('none');
    const bar=root.querySelector('.info-preview-bar')!,link=bar.querySelector<HTMLAnchorElement>('a')!;
    expect(link.hidden).toBe(true);expect(bar.querySelector('span.info-credit')?.textContent).toBe('@foul');
    view.show({creator:'foul',creatorProfileUrl:'https://janitorai.com/profiles/'+author});
    expect(link.href).toBe('https://janitorai.com/profiles/'+author);expect(link.hidden).toBe(false);
    expect(link.target).toBe('_blank');expect(link.rel).toBe('noopener noreferrer');expect(root.querySelector('.info-scroll')?.contains(bar)).toBe(false);
    let opened=0,destination='';const pop={opener:true,document,location:{replace:(url:string)=>{destination=url;}}};
    (win as any).open=()=>{opened++;return pop;};
    const click=()=>link.dispatchEvent(new win.MouseEvent('click',{cancelable:true}) as any);
    expect(click()).toBe(false);expect(destination).toBe(link.href);expect(pop.opener).toBeNull();
    (win as any).__LUMIVERSE_MOBILE__=true;
    // Observe the browser's default link action without following it in the test process.
    let handled=true;
    link.addEventListener('click',e=>{handled=e.defaultPrevented;e.preventDefault();});
    click();expect(handled).toBe(false);expect(opened).toBe(1);
    (win as any).__LUMIVERSE_MOBILE__=false;(win as any).open=()=>null;
    click();expect(handled).toBe(false);
    view.show({creator:'Someone else'});expect(link.hasAttribute('href')).toBe(false);
  }finally{(globalThis as any).document=oldDoc;await win.happyDOM.close();}
});
