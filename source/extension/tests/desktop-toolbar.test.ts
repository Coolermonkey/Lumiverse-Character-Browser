import {expect,test} from 'bun:test';
import {Window} from 'happy-dom';
import {createBrowserPanel,type BrowseOptions} from '../src/browse-panel';
import {sourceIds} from '../src/sources';

async function fixture(source:typeof sourceIds[number],run:(app:any)=>Promise<void>){
  const win=new Window(),previous=globalThis.document;
  (globalThis as any).document=win.document;
  const root=document.createElement('div');document.body.append(root);
  const queued:BrowseOptions[]=[];
  const panel=createBrowserPanel(root,source,{
    queue:o=>queued.push(o),info:async()=>{},inspect:async()=>{},fail:()=>{},busy:()=>false,
    fetchLorebooks:async()=>({cards:[]}),
    fetchTagOptions:source==='datacat'?async()=>({tags:[{value:'22',label:'Fantasy'}]}):undefined
  });
  const get=(selector:string)=>root.querySelector<HTMLElement>(selector)!;
  const sort=get('.sort-select') as HTMLSelectElement;
  const choose=(value:string)=>{sort.value=value;sort.dispatchEvent(new win.Event('change'));};
  const tags=get('.desktop-tags'),filters=get('.compact-options'),apply=get('.compact-options-done');
  const add=async()=>{
    const input=get('.tag-search-field input') as HTMLInputElement;
    input.value=source==='datacat'?'Fantasy':'Male';input.dispatchEvent(new win.Event('input'));
    if(source==='datacat')await new Promise(r=>setTimeout(r,340));
    get('.include-tag-options input').click();
    expect(document.activeElement).not.toBe(input);
  };
  try{panel.setDesktop(true);await run({root,panel,get,sort,choose,tags,filters,apply,add,queued,win});}
  finally{panel.dispose();(globalThis as any).document=previous;await win.happyDOM.close();}
}

for(const source of sourceIds)test(source+' desktop sort is immediate and both menus share one draft',()=>fixture(source,async({root,panel,get,sort,choose,tags,filters,apply,add,queued,win})=>{
  const row=get('.search-row');
  const periods=get('.feed-options');
  expect(row.contains(periods)).toBe(true);expect(periods.hidden).toBe(true);
  expect(!!sort.querySelector('option[value=trending-week]')).toBe(source==='janitor');
  expect(row.contains(sort)).toBe(true);expect(tags.hidden).toBe(false);
  expect(root.querySelectorAll('.sort-select')).toHaveLength(1);
  tags.click();await add();
  expect(tags.textContent).toContain('1');
  filters.dispatchEvent(new win.PointerEvent('pointerdown',{bubbles:true,composed:true,pointerId:4}));
  filters.click();
  expect(tags.getAttribute('aria-expanded')).toBe('false');
  expect(filters.getAttribute('aria-expanded')).toBe('true');
  expect(get('.tag-chip')).toBeTruthy();
  choose('popular');expect(queued).toHaveLength(0);
  apply.click();expect(document.activeElement).toBe(filters);expect(queued).toHaveLength(1);
  expect(queued[0].feed).toBe('popular');expect(queued[0].tags).toHaveLength(1);
  choose('trending');expect(queued).toHaveLength(2);
  expect(queued[1]).toMatchObject({feed:'trending',tags:queued[0].tags,page:1});

  tags.click();get('.tag-chip').click();
  document.activeElement!.dispatchEvent(new win.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
  expect(document.activeElement).toBe(tags);expect(tags.textContent).toContain('1');
  expect(queued).toHaveLength(2);
  panel.setDesktop(false);panel.compact.setCompact(true);
  expect(row.contains(sort)).toBe(false);expect(tags.hidden).toBe(true);
  expect(get('.browse-toolbar').contains(periods)).toBe(true);
  filters.click();expect(get('.filter-sort-row').contains(sort)).toBe(true);
  expect(get('.tag-chip')).toBeTruthy();expect(get('.include-tag-picker').contains(get('.tag-menu-actions'))).toBe(true);
  filters.click();panel.compact.setCompact(false);panel.setDesktop(true);
  expect(row.contains(sort)).toBe(true);expect(queued).toHaveLength(2);
}));

test('Janitor desktop maps Daily and Weekly to real periods and keeps the mobile controls in sync',()=>fixture('janitor',async({panel,get,sort,choose,tags,filters,apply,queued,add})=>{
  const range=get('.feed-options');
  const labels=()=>[...sort.options].map(option=>option.textContent);
  expect(labels()).toEqual(['Trending today','Trending this week','Popular','Following']);
  panel.setSetupBlocked(true);
  for(const node of [sort,tags,filters])expect(node.disabled).toBe(true);
  panel.setSetupBlocked(false);
  for(const node of [sort,tags,filters])expect(node.disabled).toBe(false);
  tags.click();await add();choose('trending-week');filters.click();
  expect(queued).toHaveLength(0);apply.click();
  expect(queued[0]).toMatchObject({feed:'trending',period:'week',page:1});
  expect(queued[0].tags).toHaveLength(1);
  choose('trending');choose('popular');choose('trending-week');
  expect(queued.map((row:BrowseOptions)=>[row.feed,row.period])).toEqual([
    ['trending','week'],['trending','24h'],['popular','24h'],['trending','week']
  ]);
  for(const row of queued)expect(row.tags).toEqual(queued[0].tags);
  panel.setDesktop(false);panel.compact.setCompact(true);filters.click();
  expect(labels()).toEqual(['Trending','Popular','Following']);
  expect(range.hidden).toBe(false);expect(sort.value).toBe('trending');
  expect(range.lastElementChild.getAttribute('aria-pressed')).toBe('true');
  get('.feed-options button[aria-label="24 hours"]').click();apply.click();
  panel.compact.setCompact(false);panel.setDesktop(true);
  expect(sort.selectedOptions[0].textContent).toBe('Trending today');
  expect(queued).toHaveLength(5);expect(queued[4].tags).toEqual(queued[0].tags);
}));

test('a token validation error stays visible when changing desktop menus',()=>fixture('datacat',async({get,filters,tags,queued})=>{
  filters.click();const field=get('.datacat-token-filter input[type=number]');
  field.value='-1';tags.click();expect(filters.getAttribute('aria-expanded')).toBe('true');
  field.value='1200';tags.click();expect(tags.getAttribute('aria-expanded')).toBe('true');
  get('.filter-close').click();
  expect(field.value).toBe('889');expect(queued).toHaveLength(0);
}));
