export function createRecoveryAssistPanel(root:HTMLElement,request:(command:string,args?:any)=>Promise<any>){
 const section=document.createElement('section');root.append(section);
 const add=<K extends keyof HTMLElementTagNameMap>(tag:K,text='',parent:HTMLElement=section)=>{const node=document.createElement(tag);node.textContent=text;parent.append(node);return node;};
 add('h3','LLM-assisted lore planning');
 add('p','Recovery builds a map of people, groups, places and world details from the card, greetings and recovered lore. During the first two passes, a Lumiverse model connection can link information across separate excerpts and suggest exact phrases supported by the observed text. These passes share the evidence and attempted-clue history.');
 add('p','The selected provider receives short source excerpts for unresolved connections. Its normal API charges and Lumiverse reasoning settings apply. Unsupported suggestions are rejected; failed assistance keeps the source-grounded plan. When the second pass reveals untried names, an optional third pass follows them using the algorithm, with no additional model call.').className='muted';
 const modeLabel=add('label','Assistance '),mode=add('select','',modeLabel);
 for(const [value,label]of [['off','Off — algorithm only'],['initial','First pass only'],['both','First two passes']]){const o=add('option',label,mode);o.value=value;}
 const connectionLabel=add('label',' Model connection '),connection=add('select','',connectionLabel);
 const status=add('p','Loading assistance settings…');status.setAttribute('role','status');
 const save=add('button','Save assistance settings'),refresh=add('button','Refresh connections');save.type=refresh.type='button';
 let available=false,loading=false;
 function controls(){mode.disabled=loading;connection.disabled=loading||mode.value==='off'||!available;save.disabled=loading||mode.value!=='off'&&(!available||!connection.value);refresh.disabled=loading;}
 function show(value:any){available=value.available===true;mode.value=value.mode||'off';connection.replaceChildren();
  const empty=add('option','Choose a connection',connection);empty.value='';
  for(const c of value.connections||[]){const o=add('option',`${c.name} · ${c.model}`,connection);o.value=c.id;}
  connection.value=value.connectionId||'';
  status.textContent=value.message||(value.mode==='off'?'Assistance is off.':connection.value?'Assistance uses the selected connection.':'The saved connection is unavailable. Choose another connection.');
 }
 async function load(){loading=true;controls();try{show(await request('assist-settings'));}catch(e:any){status.textContent=e.message;}finally{loading=false;controls();}}
 mode.onchange=controls;connection.onchange=controls;
 save.onclick=async()=>{loading=true;controls();try{show(await request('assist-save',{mode:mode.value,connectionId:connection.value}));status.textContent='Assistance settings saved. They apply to the next recovery run.';}catch(e:any){status.textContent=e.message;}finally{loading=false;controls();}};
 refresh.onclick=()=>void load();void load();return {refresh:load};
}
