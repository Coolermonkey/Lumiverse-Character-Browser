import {test,expect} from 'bun:test';
import {Window} from 'happy-dom';
import {appendPageContent} from '../src/page-info';
import {cardSelector,cardSelectorList} from '../src/card-css-selector';
import {cardCssTokens} from '../src/card-css-tokens';

function fixture(html:string,check:(root:HTMLElement)=>void){
  const w=new Window(),previous=globalThis.document;(globalThis as any).document=w.document;
  try{
    document.body.style.color='rgb(1, 2, 3)';
    const root=document.createElement('div');document.body.append(root);
    appendPageContent(root,html,'https://saucepan.ai/companion/example','saucepan');
    check(root);
    expect(document.body.style.color).toBe('rgb(1, 2, 3)');
    expect(root.querySelector('style,script,iframe')).toBeNull();
    for(const el of root.querySelectorAll<HTMLElement>('*'))expect(el.getAttribute('style')||'').not.toMatch(/var\(|--[\w-]+\s*:/);
  }finally{globalThis.document=previous;void w.happyDOM.close();}
}

test('page variables restore nested authored colors and spacing without host CSS',()=>fixture(`
<style>:root{--ink:#f0e0c0;--edge:var(--ink);--gap:12px} body{color:var(--ink);font-family:Georgia;background-color:#17202a;position:fixed;display:none}
.panel{border:2px solid var(--edge);padding:var(--gap)} .panel p{--chosen:var(--absent,var(--ink));color:var(--chosen)}</style>
<article class="panel"><p>Readable card</p></article>`,root=>{
  const surface=root.firstElementChild as HTMLElement,article=root.querySelector('article')!;
  expect(surface.style.color).toBe('#f0e0c0');expect(surface.style.fontFamily).toBe('Georgia');
  expect(surface.style.backgroundColor).toBe('#17202a');expect(surface.style.position).toBe('');expect(surface.style.display).toBe('');
  expect(article.style.borderTopWidth).toBe('2px');expect(article.style.padding).toBe('12px');
  expect(root.querySelector('p')!.style.color).toBe('#f0e0c0');
}));

test('inherited variables resolve where declared, with local overrides and important cascade',()=>fixture(`
<style>:root{--tone:red}.parent{--tone:blue;--inherited:var(--tone)}
.child{--tone:green;color:var(--inherited);background-color:var(--tone)}
.parent{--gap:9px!important}.parent .child{padding:var(--gap)}</style>
<div class="parent" style="--gap:30px"><p class="child">Child</p></div>`,root=>{
  const child=root.querySelector('p')!;
  expect(child.style.color).toBe('blue');expect(child.style.backgroundColor).toBe('green');expect(child.style.padding).toBe('9px');
}));

test('nested functional fallbacks work and invalid cycles use the consuming fallback',()=>fixture(`
<style>:root{--a:var(--b);--b:var(--a);--self:var(--self,red)}
p{--ink:var(--a,rgb(21, 31, 41));--edge:var(--absent,var(--missing,rgb(2, 3, 4)));color:var(--ink);background-color:var(--self,#eee);border:1px solid var(--edge)}</style><p>Fallback</p>`,root=>{
  const p=root.querySelector('p')!;
  expect(p.style.color).toBe('rgb(21, 31, 41)');expect(p.style.backgroundColor).toBe('#eee');expect(p.style.borderTopColor).toBe('rgb(2, 3, 4)');
}));

test('nested var expressions resolve directly despite happy-dom omitting nested color expressions',()=>{
  const resolve=cardCssTokens(()=>new Map(),new Map([['--ink','#f0e0c0'],['--a','var(--b)'],['--b','var(--a)']]),new Map());
  expect(resolve('var(--absent,var(--ink))','body')).toBe('#f0e0c0');
  expect(resolve('var(--a,rgb(21, 31, 41))','body')).toBe('rgb(21, 31, 41)');
});

test('resolved resource URLs, extreme geometry and host variables remain rejected',()=>fixture(`
<style>:root{--photo:url(https://example.test/track);--large:9000px;--escape:fixed}
p{background:var(--photo);padding:var(--large);position:var(--escape);color:var(--lumiverse-text)}</style><p>Safe</p>`,root=>{
  const p=root.querySelector('p')!;
  expect(p.style.background).toBe('');expect(p.style.padding).toBe('');expect(p.style.position).toBe('');expect(p.style.color).toBe('');
}));

test('structural and attribute selectors preserve list/table styling and specificity',()=>fixture(`
<style>li{color:red}li:nth-child(even){color:blue}li:first-child{font-weight:700}
li:last-child{border-bottom:2px solid gold}[data-label="a,b"]{background-color:purple}
.card[data-kind="note"]{padding:14px}.card{padding:2px}</style>
<ul><li>One</li><li>Two</li><li>Three</li></ul><section class="card" data-kind="note" data-label="a,b">Note</section>`,root=>{
  const rows=root.querySelectorAll('li');expect(rows[0].style.fontWeight).toBe('700');expect(rows[1].style.color).toBe('blue');
  expect(rows[2].style.borderBottomWidth).toBe('2px');
  const note=root.querySelector('section')!;expect(note.style.padding).toBe('14px');expect(note.style.backgroundColor).toBe('purple');
  expect(note.hasAttribute('data-kind')).toBe(false);
}));

test('selector support is static and bounded',()=>{
  for(const selector of ['a:visited','input:checked','div:has(p)','p:hover','[x="a"]:not(p)',':nth-child(999999n)','div\\:evil'])expect(cardSelector(selector)).toBeNull();
  expect(cardSelector('tr:nth-child(2n + 1)')?.rank).toBe(257);
  expect(cardSelectorList('[data-label="a,b"], p:first-child')).toEqual(['[data-label="a,b"]',' p:first-child']);
});

test('variable shorthands respect later longhands, selector priority and important',()=>fixture(`
<style>:root{--space:12px;--edge:blue}
p{padding:var(--space);border:1px solid var(--edge)}
p{padding-left:4px;border-top-color:red}
.specific{padding-right:6px!important}p{padding-right:30px}</style><p class="specific">Cascade</p>`,root=>{
  const p=root.querySelector('p')!;
  expect(p.style.paddingLeft).toBe('4px');expect(p.style.paddingRight).toBe('6px');
  expect(p.style.borderTopColor).toBe('red');expect(p.style.borderBottomColor).toBe('blue');
}));

test('variable expansion budgets keep recursive doubling bounded',()=>{
  const tokens=Array.from({length:24},(_,i)=>`--v${i}:var(--v${i+1}) var(--v${i+1});`).join('');
  fixture(`<style>:root{${tokens}--v24:1px}p{padding:var(--v0)}</style><p>Still readable</p>`,root=>{
    expect(root.textContent).toBe('Still readable');expect(root.querySelector('p')!.style.padding).toBe('');
  });
});
