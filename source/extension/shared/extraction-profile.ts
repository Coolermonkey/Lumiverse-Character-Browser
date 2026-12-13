/** Build-time extraction policy, independent of the release label. Beta V0
 * retains the tested master behavior by explicit release-owner choice. */
export const JANITOR_EXTRACTION_PROFILE = Object.freeze({
  channel: 'master',
  extractor: 'basic',
  allowHiddenDefinition: true,
  advancedRecovery: false,
} as const);

export function advancedExtractionUnavailable() {
  return Object.assign(Error('Advanced lore recovery and recovery tests are unavailable in this basic extractor build.'), {code: 'ADVANCED_EXTRACTION_UNAVAILABLE'});
}
