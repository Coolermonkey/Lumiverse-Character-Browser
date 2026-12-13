'use strict';
const { separate, extractFirstMessage, extractCharName, extractCard, extractScenario, extractExample } = require('./separate');
function htmlToText(html) {
  return String(html || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, '\n\n').replace(/[ \t]+/g, ' ').trim();
}

/**
 * Build the separately-toggleable key-inference context parts from character
 * catalog metadata. Each part is independently opt-in/out from the UI, so they
 * are kept apart rather than pre-concatenated:
 *   - description: the public catalog card description (name, tags, blurb)
 *   - scenario:    the roleplay scenario/setup
 *   - greetings:   every opening message (joined; all of them when there are many)
 *   - lorebooks:   PUBLIC titles + descriptions of attached lorebooks (the
 *                  lorebook *contents* stay hidden — only their public descriptions)
 */
function buildContextParts(meta) {
  const empty = { description: '', scenario: '', greetings: '', lorebooks: '' };
  if (!meta) return empty;
  const descParts = [];
  if (meta.name) descParts.push(`Name: ${meta.name}`);
  if (Array.isArray(meta.custom_tags) && meta.custom_tags.length) {
    descParts.push(`Tags: ${meta.custom_tags.join(', ')}`);
  }
  const desc = htmlToText(meta.description);
  if (desc) descParts.push(`Card description:\n${desc}`);

  const greetings = collectGreetings(meta, '');

  let lorebooks = '';
  if (Array.isArray(meta.scripts)) {
    // Only items whose description is publicly exposed in the catalog metadata —
    // never the lorebook script/contents themselves.
    const books = meta.scripts
      .filter((s) => s && (s.type === 'lorebook' || s.type === 'advanced'))
      .map((s) => {
        const title = String(s.title || '').trim();
        const d = htmlToText(s.description);
        if (!title && !d) return '';
        return `- ${title}${d ? `: ${d}` : ''}`;
      })
      .filter(Boolean);
    if (books.length) lorebooks = books.join('\n');
  }

  return {
    description: descParts.join('\n\n'),
    scenario: htmlToText(meta.scenario),
    greetings: greetings.join('\n\n---\n\n'),
    lorebooks,
  };
}

/**
 * Build the "lorebook descriptions" context from fetched public lorebooks: each
 * book's page title plus its page description (`- Title: description`). A closed
 * or description-less page contributes only its title (`- Title`). The lorebook
 * *contents* are never included — only the public page description.
 *
 * JanitorAI exposes only lorebook titles in the character metadata; the
 * descriptions live on each lorebook's own /hampter/script/<id> page, so they
 * come from the {@link module:publiclore.fetchPublicLorebooks} records.
 */
function lorebookDescsFromBooks(books) {
  const lines = [];
  for (const b of books || []) {
    const title = String((b && b.title) || '').trim();
    const desc = htmlToText(b && b.description);
    if (!title && !desc) continue;
    lines.push(desc ? `- ${title}: ${desc}` : `- ${title}`);
  }
  return lines.join('\n');
}

/** Flatten context parts into a single string (legacy combined `catalog` field). */
function combineContext(ctx) {
  if (!ctx) return '';
  const parts = [];
  if (ctx.description) parts.push(ctx.description);
  if (ctx.scenario) parts.push(`Scenario:\n${ctx.scenario}`);
  if (ctx.greetings) parts.push(`Opening message(s):\n${ctx.greetings}`);
  if (ctx.lorebooks) {
    parts.push(`Attached lorebooks (public descriptions only — contents hidden):\n${ctx.lorebooks}`);
  }
  return parts.join('\n\n');
}

function greetingText(value) {
  if (typeof value === 'string') return value;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const fields = [value.message, value.text, value.content, value.first_message, value.first_mes, value.firstMessage];
  return fields.find(field => typeof field === 'string' && field.trim())
    ?? fields.find(field => typeof field === 'string');
}

function greetingSlots(list, keepOpening = false) {
  if (!Array.isArray(list)) return [];
  return list.flatMap((value, index) => {
    if (value === null) return [''];
    const text = greetingText(value);
    if (text !== undefined) return [text];
    return keepOpening && index === 0 ? [''] : [];
  });
}

/** Preserve positions within an authored list, including repeated and blank greetings. */
function collectGreetings(meta, capturedFirst) {
  const messages = greetingSlots(meta?.first_messages ?? meta?.firstMessages, true);
  const alternates = greetingSlots(meta?.alternate_greetings ?? meta?.alternateGreetings);
  const scalarFields = [meta?.first_message, meta?.first_mes, meta?.firstMessage].map(greetingText);
  const primary = [...scalarFields, greetingText(capturedFirst)].find(value => value?.trim());
  if (messages.length === 0) {
    if (primary === undefined && !alternates.length && scalarFields.every(value => value === undefined)) return [];
    return [primary ?? '', ...alternates];
  }

  const matches = (a, b) => a.trim() === b.trim();
  const alternatesOnly = alternates.length === messages.length && alternates.every((s, i) => matches(s, messages[i]));
  if (alternatesOnly) {
    if (primary !== undefined && matches(messages[0], primary)) return [primary, ...messages.slice(1)];
    return [primary ?? '', ...messages];
  }
  if (primary !== undefined) {
    if (!messages[0].trim() || matches(messages[0], primary)) messages[0] = primary;
    else if (!messages.some(s => matches(s, primary))) messages.unshift(primary);
  }

  // The second list can mirror some or all of the alternates. Match each
  // occurrence once so identical authored slots keep their multiplicity.
  const represented = new Map();
  for (const message of messages.slice(1)) {
    const key = message.trim();
    represented.set(key, (represented.get(key) ?? 0) + 1);
  }
  for (const alternate of alternates) {
    const key = alternate.trim();
    const remaining = represented.get(key) ?? 0;
    if (remaining) represented.set(key, remaining - 1);
    else messages.push(alternate);
  }
  return messages;
}

/**
 * Whether the creator left the definition PUBLIC (`showdefinition`). When true,
 * JanitorAI's own /hampter/characters/:id returns the real card fields, so the
 * card can be taken verbatim with NO generateAlpha extraction needed.
 */
function isCardPublic(meta) {
  return !!(meta && (meta.showdefinition === true || meta.showdefinition === 1)
    && (String(meta.personality || '').trim() || String(meta.scenario || '').trim()));
}

/**
 * Build the character card straight from public catalog metadata — exact and
 * lossless, no reconstruction. Used when {@link isCardPublic} is true (both at
 * inspection time and in the capture result).
 */
function buildPublicCharacter(meta, avatarBase64) {
  const greetings = collectGreetings(meta, '');
  return {
    name: (meta && meta.name) || '',
    avatarBase64: avatarBase64 || '',
    description: String((meta && meta.personality) || '').trim(),
    personality: '',
    scenario: String((meta && meta.scenario) || '').trim(),
    firstMessage: greetings[0] || '',
    alternateGreetings: greetings.slice(1),
    exampleMessages: String((meta && meta.example_dialogs) || '').trim(),
    creatorNotes: (meta && meta.description) || '',
    tags: (meta && meta.custom_tags) || [],
    definitionSource: 'janitor',
  };
}

/**
 * Assemble the capture result: isolated lorebook text and the extracted
 * character card. Does NOT auto-build with LLM — user triggers that manually.
 */
function assembleResult(fullCap, card, ctx, meta, avatarBase64, publicContents) {
  const sep = separate(fullCap.payload, '', publicContents);

  const payload = fullCap.payload;
  const greetings = collectGreetings(meta, extractFirstMessage(payload));

  // Public definition → take the real fields verbatim; otherwise reconstruct the
  // card from the leaked generateAlpha prompt. `definitionSource` tells the UI.
  const character = isCardPublic(meta) ? buildPublicCharacter(meta, avatarBase64) : {
    name: extractCharName(payload) || (meta && meta.name) || '',
    avatarBase64: avatarBase64 || '',
    description: extractCard(payload) || card || '',
    personality: '',
    scenario: extractScenario(payload) || (meta && meta.scenario) || '',
    firstMessage: greetings[0] || '',
    alternateGreetings: greetings.slice(1),
    exampleMessages: extractExample(payload) || '',
    creatorNotes: (meta && meta.description) || '',
    tags: (meta && meta.custom_tags) || [],
    definitionSource: 'reconstructed',
  };

  return {
    lorebookText: sep.lorebookText,
    card,
    catalog: combineContext(ctx),
    character,
  };
}


module.exports={buildContextParts,combineContext,collectGreetings,isCardPublic,buildPublicCharacter,assembleResult};

