const completedNotice='Recovery test completed. Original lorebooks were reserved for comparison; results are in the extraction diagnostics.';
const incompleteNotice='Recovery test was incomplete. Its available evidence is in the extraction diagnostics.';

/** Refresh only the generated test status; retain extraction and cleanup details. */
export function normalizeRecoveryTestNotices(notices:string[],diagnostics:any):string[]{
 if(diagnostics?.recoveryMode!=='benchmark'||!['completed','failed','recovery-failed'].includes(diagnostics.outcome))return notices;
 return [...notices.filter(notice=>notice!==completedNotice&&notice!==incompleteNotice),
  diagnostics.outcome==='completed'?completedNotice:incompleteNotice];
}
