'use strict';

/**
 * Normalize loosely-shaped entries (as produced by the extraction LLM) into a
 * valid SillyTavern World Info book that imports directly via
 * "World Info / Lorebook -> Import".
 */

function asArray(v) {
  if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean);
  if (typeof v === 'string') {
    return v.split(',').map((x) => x.trim()).filter(Boolean);
  }
  return [];
}

const bool = (value, fallback) => typeof value === 'boolean' ? value : fallback;
const number = (value, fallback) => Number.isFinite(value) ? value : fallback;
const string = (value, fallback) => typeof value === 'string' ? value : fallback;
const nullableBool = value => typeof value === 'boolean' ? value : null;

function buildEntry(raw, uid) {
  const key = asArray(raw.key ?? raw.keys ?? raw.keywords ?? raw.keysRaw);
  const keysecondary = asArray(raw.keysecondary || raw.secondary_keys || raw.keySecondary);
  const source = raw.content || raw.text;
  const content = typeof source === 'string' ? source : '';
  const comment = String(
    raw.comment || raw.title || raw.name || raw.category || `Entry ${uid}`,
  ).trim();
  const order = Number.isFinite(raw.order) ? raw.order
    : Number.isFinite(raw.priority) ? raw.priority
      : Number.isFinite(raw.insertion_order) ? raw.insertion_order : 100;
  const constant = raw.constant === true;
  // SillyTavern stores probability on a 0-100 scale; tolerate a 0-1 fraction.
  // Native/LLM entries may use fractions. A World Info entry with an explicit
  // useProbability flag already uses percentages (including a genuine 1%).
  const suppliedProbability = number(raw.probability, 100);
  const probability = Math.min(100, Math.max(0,
    typeof raw.useProbability !== 'boolean' && suppliedProbability <= 1
      ? suppliedProbability * 100 : suppliedProbability));

  // Schema mirrors hydall/LorebookConverter (script.js) — a known-good importer
  // for current SillyTavern World Info, so output imports without warnings.
  return {
    extensions: { ...(raw.extensions || {}), janitorSource: raw },
    uid,
    key,
    keysecondary,
    comment,
    content,
    constant,
    selective: bool(raw.selective, !constant),
    order,
    position: Number.isFinite(raw.position) ? raw.position : 0,
    disable: bool(raw.disable, raw.disabled === true || raw.enabled === false),
    displayIndex: uid,
    addMemo: bool(raw.addMemo, true),
    group: string(raw.group, ''),
    groupOverride: bool(raw.groupOverride, false),
    groupWeight: Number.isFinite(raw.groupWeight) ? raw.groupWeight : 100,
    sticky: number(raw.sticky, 0),
    cooldown: number(raw.cooldown, 0),
    delay: number(raw.delay, 0),
    probability,
    depth: number(raw.depth, 4),
    useProbability: bool(raw.useProbability, true),
    role: number(raw.role, null),
    vectorized: bool(raw.vectorized, false),
    excludeRecursion: bool(raw.excludeRecursion, false),
    preventRecursion: bool(raw.preventRecursion, false),
    delayUntilRecursion: typeof raw.delayUntilRecursion === 'boolean'
      ? raw.delayUntilRecursion : number(raw.delayUntilRecursion, false),
    scanDepth: number(raw.scanDepth, null),
    caseSensitive: nullableBool(raw.caseSensitive !== undefined ? raw.caseSensitive : raw.case_sensitive),
    matchWholeWords: nullableBool(raw.matchWholeWords),
    useGroupScoring: nullableBool(raw.useGroupScoring),
    automationId: string(raw.automationId, ''),
    selectiveLogic: Number.isFinite(raw.selectiveLogic) ? raw.selectiveLogic : 0,
    ignoreBudget: bool(raw.ignoreBudget, false),
    matchPersonaDescription: bool(raw.matchPersonaDescription, false),
    matchCharacterDescription: bool(raw.matchCharacterDescription, false),
    matchCharacterPersonality: bool(raw.matchCharacterPersonality, false),
    matchCharacterDepthPrompt: bool(raw.matchCharacterDepthPrompt, false),
    matchScenario: bool(raw.matchScenario, false),
    matchCreatorNotes: bool(raw.matchCreatorNotes, false),
    outletName: string(raw.outletName, ''),
    triggers: asArray(raw.triggers),
    characterFilter: { isExclude: bool(raw.characterFilter?.isExclude, false),
      names: asArray(raw.characterFilter?.names), tags: asArray(raw.characterFilter?.tags) },
  };
}

/**
 * @param {Array<object>} rawEntries
 * @returns {{entries: Object<string, object>}}
 */
function buildWorldInfo(rawEntries) {
  const entries = {};
  let uid = 0;
  for (const raw of rawEntries) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const entry = buildEntry(raw, uid);
    if (!entry.content.trim()) continue; // skip empty, preserve actual source whitespace
    entries[String(uid)] = entry;
    uid += 1;
  }
  return { entries };
}

/** Coerce whatever the LLM returned into an array of raw entry objects. */
function coerceEntries(parsed) {
  if (Array.isArray(parsed)) return parsed;
  if (parsed && Array.isArray(parsed.entries)) return parsed.entries;
  if (parsed && parsed.entries && typeof parsed.entries === 'object') {
    return Object.values(parsed.entries);
  }
  if (parsed && Array.isArray(parsed.lorebook)) return parsed.lorebook;
  return [];
}

module.exports = { buildWorldInfo, buildEntry, coerceEntries };
