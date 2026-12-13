export function definitionVisibility(meta: any): 'public' | 'private' | 'unknown' {
  if (meta?.is_public === false || meta?.is_private === true || meta?.showdefinition === false || meta?.showdefinition === 0) return 'private';
  if (meta?.showdefinition === true || meta?.showdefinition === 1) return 'public';
  return 'unknown';
}
