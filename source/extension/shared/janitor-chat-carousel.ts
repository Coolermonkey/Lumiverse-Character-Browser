type Step={chatId:string;index:number;total:number;selector:string;primary:string};

// Only operate the greeting arrows in the fresh chat. Match the already-known
// opening before trusting a message container across subsequent slides.
function readSlide(step:Step){
  if(document.location.origin!=='https://janitorai.com' || document.location.pathname!=='/chats/'+step.chatId)return null;
  const visible=(el:Element)=>el.getClientRects().length>0 && document.defaultView!.getComputedStyle(el).visibility!=='hidden';
  const expected=new RegExp('^'+step.index+'\\s*/\\s*(\\d+)$');
  const counters=Array.from(document.querySelectorAll('span,small,div,p')).filter(el=>
    el.childElementCount<=3 && expected.test(el.textContent?.trim()||'') &&
    !Array.from(el.children).some(child=>expected.test(child.textContent?.trim()||'')) && visible(el));
  if(counters.length!==1)return null;
  const counter=counters[0],total=Number(expected.exec(counter.textContent!.trim())![1]);
  if(total<step.index || total>10000 || (step.total && total!==step.total))return null;

  const normalize=(s:string)=>s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  let selector=step.selector;
  if(!selector){
    const raw=new document.defaultView!.DOMParser().parseFromString(step.primary,'text/html').body.textContent||'';
    const words=normalize(raw).split(/\s+/);
    const tail=words.slice(-6).join(' ');
    for(const candidate of ['[data-testid="message-content"]','.message-content','.markdown-body','[class*="markdown" i]','[data-message-id]','article']){
      const nodes=Array.from(document.querySelectorAll<HTMLElement>(candidate)).filter(visible);
      if(nodes.length!==1)continue;
      if(tail ? !normalize(nodes[0].innerText).includes(tail) : ['[data-message-id]','article'].includes(candidate))continue;
      selector=candidate;break;
    }
  }
  if(!selector)return null;
  const messages=Array.from(document.querySelectorAll<HTMLElement>(selector)).filter(visible);
  if(messages.length!==1 || messages[0].contains(counter) || messages[0].querySelector('textarea,input,button,[contenteditable="true"]'))return null;
  const text=messages[0].innerText.trim();
  let advanced=false;
  if(step.index<Math.min(total,30)){
    let group=counter.parentElement;
    for(let depth=0;group && depth<4;depth++,group=group.parentElement){
      if(group.querySelector('textarea,input,[contenteditable="true"]'))break;
      const buttons=Array.from(group.querySelectorAll<HTMLElement>('button,[role="button"]')).filter(node=>
        visible(node) && !node.matches(':disabled,[aria-disabled="true"]') && !node.closest('form'));
      if(buttons.length>2)break;
      const next=buttons.filter(node=>/^(next( (greeting|message|slide|swipe))?|chevron right|[→›❯])$/i.test(
        (node.getAttribute('aria-label')||node.title||node.textContent||'').trim()) ||
        node.querySelector('svg.lucide-chevron-right,svg[data-icon="chevron-right"],svg[data-icon="angle-right"]'));
      if(next.length===1){next[0].click();advanced=true;break;}
      // Some carousels render an unlabeled SVG chevron. Only use it in a
      // compact pager whose entire visible text is the position itself.
      if(!next.length && group.textContent?.trim()===counter.textContent?.trim()){
        const after=buttons.filter(node=>(counter.compareDocumentPosition(node)&4)!==0 &&
          node.querySelector('svg') && !node.getAttribute('aria-label') && !node.title);
        if(after.length===1){after[0].click();advanced=true;break;}
      }
    }
  }
  return {total,selector,text,advanced};
}

export async function readChatCarousel(page:any,chatId:string,primary:string){
  const texts:string[]=[];
  let total=0,selector='';
  try{
    await page.goto('https://janitorai.com/chats/'+chatId,{waitUntil:'domcontentloaded',timeout:10000});
    const deadline=Date.now()+8000;
    for(let index=1;index<=30 && Date.now()<deadline;index++){
      const counter=page.getByText(new RegExp('^'+index+'\\s*/\\s*\\d+$'));
      await counter.first().waitFor({state:'visible',timeout:Math.max(1,Math.min(3000,deadline-Date.now()))});
      const slide=await page.evaluate(readSlide,{chatId,index,total,selector,primary:index===1?primary:''});
      if(!slide)break;
      total=slide.total;selector=slide.selector;texts.push(slide.text);
      if(!slide.advanced)break;
    }
  }catch{/* The chat data already read remains available if the site's controls change. */}
  return {texts,total};
}
