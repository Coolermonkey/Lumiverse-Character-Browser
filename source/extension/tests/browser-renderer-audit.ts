import {mountOriginalCard} from '../src/original-card';
import {appendPageContent} from '../src/page-info';
const root=document.querySelector<HTMLElement>('[data-spindle-modal]')!;
const html=`<div id="background" style="height:20px;background:var(--missing,url(https://images.example.test/a.png))"></div>
<div id="border" style="height:20px;border-image:var(--missing,url(https://images.example.test/b.png)) 30"></div>
<div id="mask" style="height:20px;mask:var(--missing,url(https://images.example.test/c.png))"></div>
<div id="token" style="height:20px;--picture:url(https://images.example.test/d.png);background:var(--picture)">Resource probes</div>
<img src="https://images.example.test/e.png" onerror="document.body.dataset.ran='yes'" srcset="https://images.example.test/unproxied.png 2x" width=24 height=24>
<script>document.body.dataset.ran='yes'<\/script><iframe srcdoc="<script>alert(1)<\/script>"></iframe><object data="https://images.example.test/active"></object>
<input type=password><input type=checkbox id=local><label for=local>Local checkbox</label>
<a href="javascript:alert(1)">Unsafe link</a><details><summary>Disclosure</summary>Content</details>
<div data-lumiverse-regex-action="send" onclick="alert(1)" style="color:red">No host action</div>`;
const original=document.createElement('section'),readable=document.createElement('section');root.append(original,readable);
mountOriginalCard(original,html,'https://example.test/card','janitor');appendPageContent(readable,html,'https://example.test/card','janitor');
const shadow=original.querySelector('.cp-original-card')!.shadowRoot!;
function resources(tree:ParentNode){return Array.from(tree.querySelectorAll<HTMLElement>('[style]')).flatMap(el=>Array.from(el.style.cssText.matchAll(/url\(["']?([^"')]+)["']?\)/g),m=>m[1]));}
const dangerous='script,iframe,object,embed,form,input[type=password],[onclick],[onerror],[data-lumiverse-regex-action]';
const checks={originalRemovesActive:!shadow.querySelector(dangerous),readableRemovesActive:!readable.querySelector(dangerous),originalResourceCount:resources(shadow).length===4,originalResourcesProxied:resources(shadow).every(u=>u.startsWith('/api/v1/images/remote?url=')),readableResourcesProxied:resources(readable).every(u=>u.startsWith('/api/v1/images/remote?url=')),originalLinksSafe:!shadow.querySelector('a[href^="javascript:"]'),readableLinksSafe:!readable.querySelector('a[href^="javascript:"]'),noExecution:!document.body.dataset.ran};
document.querySelector('#result')!.textContent=JSON.stringify({checks,styles:Array.from(shadow.querySelectorAll<HTMLElement>('div[id]'),el=>({id:el.id,style:el.style.cssText}))});
