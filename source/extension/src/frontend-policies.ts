export type HistoryCategory='completed'|'canceled'|'failed'|'review';

// The row label and its filter must agree about work that still needs attention.
const historyStates:Record<string,{label:string;category:HistoryCategory}>={
  done:{label:'Saved',category:'completed'},
  canceled:{label:'Canceled',category:'canceled'},
  'download-failed':{label:'Download failed',category:'failed'},
  ready:{label:'Ready to review',category:'review'},
  running:{label:'Saving',category:'review'},
  partial:{label:'Needs review',category:'review'},
  interrupted:{label:'Save interrupted',category:'review'},
  failed:{label:'Save failed',category:'review'},
  review:{label:'Save record unreadable',category:'review'},
};
export function historyState(status:unknown,corrupt=false){
  if(corrupt)return {label:'Unreadable',category:'review' as const};
  return historyStates[typeof status==='string'?status:'']??historyStates.ready;
}

export function frontendPollDelay(state:{again:boolean;urgentRead:boolean;failed:boolean;visible:boolean;workPending:boolean}){
  if(state.again)return 0;
  if(state.urgentRead&&!state.failed)return 300;
  return !state.visible&&!state.workPending?7500:1500;
}
