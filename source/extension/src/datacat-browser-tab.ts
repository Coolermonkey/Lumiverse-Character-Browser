// Reserve the browser tab synchronously during the user's tap. Opening it only
// after the connection request returns loses user activation on mobile Safari.
export function reserveDatacatTab(){
  let tab:Window|null=null,navigated=false;
  try{
    tab=window.open('about:blank','_blank');
    if(tab){
      tab.opener=null;
      tab.document.title='Connecting to Datacat';
      const policy=tab.document.createElement('meta');policy.name='referrer';policy.content='no-referrer';tab.document.head.append(policy);
      tab.document.body.textContent='Preparing your Datacat sign-in or verification page. If this page stays blank, return to Lumiverse and use the Open Datacat button.';
      tab.document.body.style.cssText='font:18px/1.5 system-ui,sans-serif;margin:32px;max-width:640px';
    }
  }catch{try{tab?.close();}catch{}tab=null;}
  return {
    navigate(value:string){
      try{
        const url=new URL(value);
        if(url.origin!=='https://datacat.run'||url.username||url.password||!['/client-link','/client-verify'].includes(url.pathname))throw Error('Invalid Datacat link.');
        if(!tab||tab.closed)return false;
        tab.location.replace(url.href);navigated=true;return true;
      }catch{return false;}
    },
    closeBlank(){if(!navigated)try{tab?.close();}catch{}},
  };
}
