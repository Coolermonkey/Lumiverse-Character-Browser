export const defaultDatacatTokens = {enabled: true, minimum: 889};
export type DatacatTokens = typeof defaultDatacatTokens;

export function validTokenCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function validDatacatTokens(value: unknown): value is DatacatTokens {
  if (!value || typeof value !== 'object') return false;
  return 'enabled' in value && typeof value.enabled === 'boolean' &&
    'minimum' in value && validTokenCount(value.minimum) && value.minimum > 0;
}
