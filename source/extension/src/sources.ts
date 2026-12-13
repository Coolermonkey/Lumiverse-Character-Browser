export const sourceIds=['janitor','chub','saucepan','datacat'] as const;
export type Source=typeof sourceIds[number];
export const sourceHosts:Record<Source,string>={janitor:'janitorai.com',chub:'chub.ai',saucepan:'saucepan.ai',datacat:'datacat.run'};
export const sourceNames:Record<Source,string>={janitor:'JanitorAI',chub:'Chub.ai',saucepan:'Saucepan',datacat:'Datacat'};
export const sourceName=(source:string)=>sourceNames[source as Source]||'JanitorAI';
export const browseOperation=(source:Source)=>source==='janitor'?'browse':source+'-browse';
export const inspectOperation=(source:Source)=>source==='janitor'?'inspect':source+'-inspect';
export function operationSource(operation:string):Source{return sourceIds.find(id=>operation.startsWith(id+'-'))||'janitor';}
