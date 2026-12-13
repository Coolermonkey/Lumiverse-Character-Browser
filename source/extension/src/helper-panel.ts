export function createHelperPanel(root:HTMLElement,request:(command:string,args?:any)=>Promise<any>,connected:()=>void){
  const add=<K extends keyof HTMLElementTagNameMap>(tag:K,text='')=>{const node=document.createElement(tag);node.textContent=text;root.append(node);return node;};
  add('h3','Character Browser helper');add('p','Run the helper on the machine hosting Lumiverse. Your phone connects through Lumiverse automatically.');
  const state=add('p','Checking connection…');state.setAttribute('role','status');
  const addressLabel=add('label','Local helper address'),address=document.createElement('input');address.value='http://127.0.0.1:43127';addressLabel.append(address);
  const codeLabel=add('label','Pairing code'),code=document.createElement('input');code.type='password';code.autocomplete='off';codeLabel.append(code);
  const pair=add('button','Connect helper');pair.type='button';const check=add('button','Check connection');check.type='button';
  async function refresh(){try{const result=await request('helper-status');state.textContent=result.connected?'Connected · helper '+result.version:result.paired?'Helper offline. Start it on the Lumiverse server.':'Not paired. Start the helper and enter its pairing code.';if(result.endpoint)address.value=result.endpoint;}catch(error:any){state.textContent=error.message;}}
  pair.onclick=async()=>{pair.disabled=true;state.textContent='Connecting…';try{await request('helper-pair',{endpoint:address.value,code:code.value.trim()});code.value='';await refresh();connected();}catch(error:any){state.textContent=error.message;}finally{pair.disabled=false;}};
  check.onclick=()=>{void refresh();};void refresh();return {refresh};
}
