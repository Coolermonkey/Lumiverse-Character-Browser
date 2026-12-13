import {cleanupModel,cleanupReview,cleanupAnnotations,validateCleanup,type CleanupPlan} from '../shared/lore-cleanup';
import {selectLoreKeys} from '../shared/lore-keys';

export function createLoreCleanup(parent:HTMLElement,card:any,selected:Set<string>,changed:()=>void){
  const draft=card.reviewDraft?.plan;
  const {atoms,plan:initial}=cleanupModel(card,(draft||card.receipt?.loreCleanup)?.version??9);
  if(!atoms.length)throw Error('No recovered passages are available for cleanup.');
  let plan:CleanupPlan=card.receipt?.loreCleanup?validateCleanup(card,card.receipt.loreCleanup):initial;
  if(draft){
    const groups=structuredClone(draft.groups),used=new Set(groups.flatMap((group:any)=>group.parts));
    for(const group of initial.groups)if(group.parts.some(part=>!used.has(part))){let id=group.id;while(groups.some((old:any)=>old.id===id))id+='-new';groups.push({...group,id});}
    plan=validateCleanup(card,{version:draft.version,groups});
  }
  let open='',needsReviewTab=false,locked=false,sequence=0;
  let commit:(()=>void)|undefined,undoButton:HTMLButtonElement|undefined;
  const saved=card.reviewDraft?new Set<string>(card.reviewDraft.selected):Array.isArray(card.receipt?.selectedBooks)?new Set<string>(card.receipt.selectedBooks):null;
  for(const group of plan.groups){
    const wasSelected=saved&&(card.reviewDraft?(!draft?.groups.some((old:any)=>old.id===group.id)||saved.has(group.id)):card.receipt?.loreCleanup?saved.has(group.id):group.parts.some(id=>saved.has(atoms.find(atom=>atom.id===id)!.bookId)));
    if(!saved||wasSelected)selected.add(group.id);
  }
  const history:{plan:CleanupPlan;selection:string[];open:string;needsReviewTab:boolean}[]=[];
  const root=document.createElement('div');root.className='review-cleanup';parent.append(root);
  const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='',container:HTMLElement=root)=>{const node=document.createElement(tag);node.textContent=text;container.append(node);return node;};
  const status=el('p');status.className='cleanup-status';status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  const body=el('div');
  function remember(){history.push({plan:structuredClone(plan),selection:plan.groups.filter(g=>selected.has(g.id)).map(g=>g.id),open,needsReviewTab});if(history.length>20)history.shift();}
  function mutate(next:CleanupPlan,nextOpen=open,message='Entry updated.'){
    const validated=validateCleanup(card,next);remember();
    const previous=new Set(plan.groups.map(g=>g.id));
    for(const group of validated.groups)if(!previous.has(group.id))selected.add(group.id);
    for(const id of previous)if(!validated.groups.some(g=>g.id===id))selected.delete(id);
    plan=validated;open=nextOpen;
    const active=plan.groups.find(group=>group.id===open);
    if(active)needsReviewTab=cleanupReview(active,atoms,plan).needsReview;
    changed();render();status.textContent=message;
  }
  function button(label:string,container:HTMLElement,action:()=>void,primary=false){
    const node=el('button',label,container);node.type='button';if(primary)node.className='primary';node.disabled=locked;
    node.onclick=()=>{if(locked)return;try{action();}catch(error){status.textContent=(error as Error).message;}};return node;
  }
  function render(){
    commit=undefined;body.replaceChildren();
    const annotations=plan.version>=8?cleanupAnnotations(atoms,plan):null;
    const groupNames=new Map(plan.groups.map(group=>[group.id,group.name]));
    const heading=el('div','',body);heading.className='cleanup-heading';el('h3','Recovered entries',heading);
    undoButton=button('Undo',heading,()=>{
      const previous=history.pop();if(!previous)return;
      for(const group of plan.groups)selected.delete(group.id);
      plan=previous.plan;open=previous.open;needsReviewTab=previous.needsReviewTab;
      for(const id of previous.selection)selected.add(id);
      changed();render();status.textContent='Last change undone.';
    });undoButton.disabled=locked||!history.length;
    el('p',plan.version>=5?'Organized entries save enabled. Entries needing review save disabled unless you override the setting.':'This older review saves entries disabled.',body).className='muted';
    const states=new Map(plan.groups.map(group=>[group.id,cleanupReview(group,atoms,plan)]));
    const pending=plan.groups.filter(group=>states.get(group.id)!.needsReview).length;
    const tabs=el('div','',body);tabs.className='cleanup-view';tabs.setAttribute('aria-label','Entry review filters');
    for(const [label,value,count]of [['Organized entries',false,plan.groups.length-pending],['Needs review',true,pending]] as const){
      const tab=button(`${label} (${count})`,tabs,()=>{commit?.();needsReviewTab=value;open='';render();});
      tab.setAttribute('aria-pressed',String(needsReviewTab===value));
    }
    const visible=plan.groups.filter(group=>states.get(group.id)!.needsReview===needsReviewTab);
    if(!visible.length)el('p',needsReviewTab?'No entries need review.':'No organized entries yet. Check the Needs review tab.',body).className='muted';
    for(const group of visible){
      const state=states.get(group.id)!;
      const item=el('article','',body);item.className='review-book cleanup-book';
      const top=el('div','',item);top.className='cleanup-book-top';
      const include=el('input','',top);include.type='checkbox';include.checked=selected.has(group.id);include.disabled=locked;include.setAttribute('aria-label','Include '+group.name);
      include.onchange=()=>{if(locked)return;if(include.checked)selected.add(group.id);else selected.delete(group.id);changed();};
      const toggle=button('',top,()=>{commit?.();open=open===group.id?'':group.id;const current=plan.groups.find(row=>row.id===group.id);if(current)needsReviewTab=cleanupReview(current,atoms,plan).needsReview;render();});
      toggle.className='cleanup-toggle';toggle.setAttribute('aria-expanded',String(open===group.id));
      el('strong',group.name,toggle);
      const chips=el('span','',toggle);chips.className='cleanup-key-chips';
      for(const key of group.keys.slice(0,4))el('span',key,chips).className='cleanup-key-chip';
      if(group.keys.length>4)el('span',`+${group.keys.length-4}`,chips).className='cleanup-key-chip';
      if(!group.keys.length)el('span','No activation keys',chips).className='cleanup-key-empty';
      const annotation=annotations?.get(group.id);
      if(annotations)el('span',annotation?.type?annotation.type[0].toUpperCase()+annotation.type.slice(1):'Type uncertain',toggle).className='muted cleanup-annotation-type';
      if(group.activation&&group.activation!=='auto')el('span',state.enabled?'Enabled override':'Disabled override',toggle).className='cleanup-activation-note';
      if(state.needsReview)el('p',state.reasons[0],item).className='cleanup-review-reason';
      if(open!==group.id)continue;
      const editor=el('div','',item);editor.className='cleanup-editor';
      if(state.needsReview&&state.reasons.length>1){const list=el('ul','',editor);list.className='cleanup-review-reasons';for(const reason of state.reasons.slice(1))el('li',reason,list);}
      const fields=el('div','',editor);fields.className='cleanup-fields';
      const nameLabel=el('label','Entry name',fields),name=el('input','',nameLabel);name.value=group.name;name.maxLength=160;name.disabled=locked;
      const keyLabel=el('label','Activation keys (comma-separated)',fields),keys=el('input','',keyLabel);keys.value=group.keys.join(', ');keys.placeholder='Add a specific name or topic';keys.disabled=locked;
      let activation:HTMLSelectElement|undefined;
      if(plan.version>=5){
        const label=el('label','Save entry as',fields);activation=el('select','',label);activation.disabled=locked;
        for(const [value,label]of [['auto',`Automatic (${state.needsReview?'disabled until reviewed':'enabled'})`],['enabled','Enabled'],['disabled','Disabled']]){const option=el('option',label,activation);option.value=value;}
        activation.value=group.activation||'auto';
      }
      if(annotation){
        const details=el('div','',editor);details.className='cleanup-annotations';
        if(annotation.subject&&annotation.subject.normalize('NFKC').toLowerCase()!==group.name.normalize('NFKC').toLowerCase()){
          el('p',`Inferred subject: ${annotation.subject}`,details).className='muted';
          if(/^(?:unsorted lore|recovered section\b.*|new entry|character details)$/i.test(group.name.trim())){
            const actions=el('div','',details);actions.className='cleanup-actions';
            button('Use suggested name',actions,()=>{name.value=annotation.subject!;status.textContent='Suggested name added to the editor. Apply changes to keep it.';});
          }
        }
        if(annotation.aliases.length){
          el('p','Explicit aliases',details).className='muted';
          const actions=el('div','',details);actions.className='cleanup-actions';
          for(const alias of annotation.aliases){
            const add=button(`Add key: ${alias}`,actions,()=>{
              const existing=keys.value.split(',').map(key=>key.trim().normalize('NFKC').toLowerCase()).filter(Boolean);
              if(!existing.includes(alias.normalize('NFKC').toLowerCase()))keys.value=[keys.value.trim().replace(/,\s*$/,''),alias].filter(Boolean).join(', ');
              status.textContent=`Alias “${alias}” is in the activation key editor. Apply changes to keep it.`;
            });
            add.setAttribute('aria-label',`Add alias ${alias} as an activation key`);
          }
        }
        if(annotation.topics.length)el('p',`Topics: ${annotation.topics.join(', ')}`,details).className='muted';
        if(annotation.references.length){
          const references=annotation.references.map(reference=>`${groupNames.get(reference.targetId)||'Unavailable entry'} (${reference.role})`);
          el('p',`References: ${references.join('; ')}`,details).className='muted';
        }
        if(annotation.ambiguousNames.length)el('p',`Reference uncertainty: ${annotation.ambiguousNames.join(', ')} matches more than one entry.`,details).className='muted';
      }
      const moves=new Map<string,HTMLSelectElement>();
      const apply=(approve=false)=>{
        const next=structuredClone(plan),target=next.groups.find(row=>row.id===group.id)!;let nextOpen=open;
        const editedKeys=[...new Set(keys.value.split(',').map(key=>key.trim()).filter(Boolean))];
        if(target.name!==name.value.trim()||JSON.stringify(target.keys)!==JSON.stringify(editedKeys))target.reviewed=false;
        target.name=name.value.trim();target.keys=editedKeys;
        if(activation)target.activation=activation.value as 'auto'|'enabled'|'disabled';
        for(const [part,select]of moves){
          if(select.value===group.id)continue;
          target.parts=target.parts.filter(id=>id!==part);target.reviewed=false;target.activation='auto';
          let destination=next.groups.find(row=>row.id===select.value);
          if(select.value==='new'){
            const atom=atoms.find(atom=>atom.id===part)!;const suggestion=selectLoreKeys(atom.name||'New entry',atom.content,plan.version>=7?7:plan.version>=6?6:5);
            do{sequence++;}while(next.groups.some(row=>row.id===`cleanup-new-${sequence}`));
            destination={id:`cleanup-new-${sequence}`,name:suggestion.name,keys:suggestion.keys,parts:[],reviewed:false,activation:'auto'};next.groups.push(destination);
          }
          if(!destination)throw Error('Choose an entry for this passage.');
          destination.parts.push(part);destination.reviewed=false;destination.activation='auto';nextOpen=destination.id;
        }
        next.groups=next.groups.filter(row=>row.parts.length);
        if(approve){if(!next.groups.includes(target))throw Error('This entry was moved. Review its new entry instead.');target.reviewed=true;nextOpen=target.id;}
        if(JSON.stringify(next)!==JSON.stringify(plan))mutate(next,nextOpen,approve?'Entry marked reviewed.':'Entry updated.');
      };
      commit=()=>apply();
      const actions=el('div','',editor);actions.className='cleanup-actions';button('Apply changes',actions,()=>apply());
      if(plan.version>=5&&state.needsReview)button('Mark reviewed',actions,()=>apply(true),true);
      const original=el('details','',editor);original.className='cleanup-passage';el('summary','Source text',original);
      for(const [index,part]of group.parts.entries()){
        const atom=atoms.find(atom=>atom.id===part)!;
        if(group.parts.length>1)el('h4',`Passage ${index+1}`,original);
        el('div',atom.content,original).className='review-text cleanup-original';
        const label=el('label','Assign passage to',original),select=el('select','',label);select.disabled=locked;
        for(const destination of plan.groups){const option=el('option',destination.id===group.id?'Keep in this entry':destination.name,select);option.value=destination.id;}
        el('option','New separate entry',select).value='new';select.value=group.id;moves.set(part,select);
      }
    }
  }
  render();
  return {
    plan(){commit?.();return validateCleanup(card,plan);},
    get count(){return plan.groups.length;},
    get selectedCount(){return plan.groups.filter(group=>selected.has(group.id)).length;},
    lock(value:boolean){locked=value;for(const control of root.querySelectorAll<HTMLInputElement|HTMLButtonElement|HTMLSelectElement>('input,button,select'))control.disabled=value;if(undoButton)undoButton.disabled=value||!history.length;},
    dispose(){commit=undefined;root.remove();},
  };
}
