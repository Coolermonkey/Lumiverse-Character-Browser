/** Conservative, explicit identity syntax. This module does not infer aliases
 * from mentions, occupations, or similarity between different names. */
export type Identity = { name: string; aliases: string[] };

function compact(value: string): string { return value.replace(/\s+/g, " ").trim(); }
function typography(value: string): string {
  return value.normalize("NFKC").replace(/[‘’]/g, "'").replace(/[‐‑]/g, "-");
}
function key(value: string): string { return compact(typography(value)).toLowerCase(); }
function unquote(value: string): string {
  const text = value.trim();
  return /^(?:"[\s\S]*"|'[\s\S]*'|“[\s\S]*”|‘[\s\S]*’)$/.test(text) ? text.slice(1, -1).trim() : text;
}
const noise = /^(?:unknown|none|nil|null|n\/?a|not applicable|not known|not provided|not specified|no alias(?:es)?|no nicknames?|unnamed|unavailable|unspecified|tbd|tba|-)$/i;
const abbreviation = /^(?:\p{L}|mr|mrs|ms|dr|st|sr|jr|prof|rev|capt|gen|sgt|lt)\.$/iu;

function conciseName(raw: string): string | null {
  let value = compact(unquote(raw));
  // A final sentence stop is harmless on a short explicit label. Keep the
  // actual stops in initials and conventional abbreviated titles.
  const last = value.split(/\s+/).at(-1) ?? "";
  if (value.endsWith(".") && !abbreviation.test(last) && !/^(?:\p{L}\.){2,}$/u.test(last)) value = value.slice(0, -1).trim();
  if (!value || noise.test(value) || value.length > 100 || value.split(/\s+/).length > 8 ||
      !/\p{L}/u.test(value) || !/^[\p{L}\p{N}][\p{L}\p{N}\s.'’‘‐‑&-]*$/u.test(value)) return null;
  // Explicit fields still sometimes contain prose rather than usable names.
  if (/\b(?:is|are|was|were|has|have|had|does|did|been|being|because|unless|if|when|while|otherwise|known|called|not|never)\b/i.test(value) ||
      /^(?:a|an|no|not|never|unknown|none|who|which|that|this|these|those|he|she|they|it|we|you|nobody)\b/i.test(value) ||
      /\b(?:usually|sometimes|occasionally|perhaps|possibly|probably|maybe|currently|formerly|previously)\b/i.test(value)) return null;
  // Do not join two sentences into a name, while retaining Dr. Vale / J. R.
  for (const token of value.split(/\s+/)) {
    if (token.includes(".") && !abbreviation.test(token) && !/^(?:\p{L}\.){2,}$/u.test(token)) return null;
  }
  return value;
}

/** Validate one explicit identity label without deriving shorter names from it. */
export function conciseIdentityName(value: string): string | null {
  return conciseName(value);
}

function realNameValue(raw: string): string[] {
  // A field is evidence only when it actually supplies a name, rather than a
  // rumor, denial, placeholder, or explanation of why the name is unknown.
  if (/\b(?:allegedly|reportedly|supposedly|rumou?red|unconfirmed|uncertain|disputed|fake|false|incorrect|mistaken|untrue)\b/i.test(raw)) return [];
  if (/^(?:said|believed|thought|claimed|reported|supposed|alleged)\s+to\s+be\b/i.test(raw.trim())) return [];
  const quotedStop = /^(?:"[^"\r\n]+"|'[^'\r\n]+'|“[^”\r\n]+”|‘[^’\r\n]+’)\.$/.test(raw.trim());
  const name = conciseIdentityName(quotedStop ? raw.trim().slice(0,-1) : raw);
  return name ? [name] : [];
}

function unique(values: string[], owner?: string): string[] {
  const seen = new Set(owner ? [key(owner)] : []);
  return values.filter(value => {
    const normalized = key(value);
    if (seen.has(normalized)) return false;
    seen.add(normalized); return true;
  });
}

/** Split explicit lists outside quoted names; apostrophes within names do not
 * start quotes. Invalid prose rejects the list instead of harvesting its nouns. */
function aliasList(value: string): string[] | null {
  const text = compact(value).replace(/,\s*$/, "");
  if (!text || noise.test(unquote(text))) return [];
  const parts: string[] = [];
  let start = 0, closing = "";
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (closing) { if (char === closing) closing = ""; continue; }
    if (char === '"' || char === "“" || char === "‘" || (char === "'" && (i === 0 || /[\s,;|/]/.test(text[i-1])))) {
      closing = char === "“" ? "”" : char === "‘" ? "’" : char;
    } else if (/[,;|/]/.test(char)) {
      parts.push(text.slice(start, i)); start = i + 1;
    }
  }
  if (closing) return null;
  parts.push(text.slice(start));
  if (parts.length > 12) return null;
  const aliases: string[] = [];
  for (const part of parts) {
    if (!part.trim() || noise.test(unquote(part))) continue;
    const alias = conciseName(part);
    if (!alias) return null;
    aliases.push(alias);
  }
  return unique(aliases);
}

function matchingAcronyms(name: string, raw: string): string[] | null {
  const tokens = name.match(/[\p{L}\p{N}]+(?:['’‐‑-][\p{L}\p{N}]+)*/gu) ?? [];
  if (tokens.length < 2 || tokens.length > 16) return null;
  const optional = /^(?:a|an|the|of|and|for|in|on|to|at)$/i;
  let initials = new Set([""]);
  for (const token of tokens) {
    const next = new Set<string>();
    for (const prefix of initials) {
      next.add(prefix + Array.from(token)[0].toUpperCase());
      if (optional.test(token)) next.add(prefix);
    }
    initials = next;
  }
  const aliases = raw.split(/\s*[,;/|]\s*/);
  if (!aliases.length || aliases.length > 6 || aliases.some(alias => {
    const plain = alias.replace(/\./g, "");
    return !/^[\p{Lu}\p{N}.]+$/u.test(alias) || plain.length < 2 || plain.length > 12 || !initials.has(plain);
  })) return null;
  return unique(aliases);
}

/** Extract only explicit nickname/aka/real-name syntax and verified initialisms. Other
 * parentheses (age, role, editorial notes) remain part of the supplied name. */
export function readIdentity(value: string): Identity {
  let name = compact(value);
  const aliases: string[] = [];
  const suffix = /^(.*?)\s*\(\s*(?:a\.?k\.?a\.?|also known as)\s+(.+?)\s*\)\s*$/i.exec(name);
  const inline = suffix ? null : /^(.*?)\s+(?:a\.?k\.?a\.?|also known as)\s+(.+?)\s*$/i.exec(name);
  const explicit = suffix ?? inline;
  if (explicit) {
    const owner = explicit[1].replace(/,\s*$/, "").trim();
    const found = aliasList(explicit[2]);
    if (conciseName(owner) && found?.length) { name = owner; aliases.push(...found); }
  }

  // Quotes count as a nickname beside actual name portions.
  // Do not reinterpret an entirely quoted title or a quoted descriptive word
  // after an article (The "Lost" City).
  const quoted = /^(.*?)\s+(?:"([^"\n]+)"|“([^”\n]+)”|'([^'\n]+)'|‘([^’\n]+)’)(?:\s+(.+))?$/u.exec(name);
  if (quoted && !/^(?:the|a|an)$/i.test(quoted[1])) {
    const owner = compact(`${quoted[1]} ${quoted[6] ?? ""}`);
    const ownerWithoutNote = owner.replace(/\s*\([^()]*\)$/, "");
    const alias = conciseName(quoted[2] ?? quoted[3] ?? quoted[4] ?? quoted[5]);
    if (alias && conciseName(ownerWithoutNote)) { name = owner; aliases.push(alias); }
  }

  const parenthetical = /^(.*?)\s*\(([^()]*)\)\s*$/.exec(name);
  if (parenthetical && conciseName(parenthetical[1])) {
    const realNames = readRealNameField(parenthetical[2]);
    const found = realNames !== null ? realNames : matchingAcronyms(parenthetical[1], parenthetical[2].trim());
    if (found?.length) { name = parenthetical[1].trim(); aliases.push(...found); }
  }
  return { name, aliases:unique(aliases, name) };
}

/** null means this is not an alias field; [] means a recognized field has no
 * trustworthy alias values. The caller decides whether the field is in scope. */
export function readAliasField(line: string): string[] | null {
  const text = line.trim().replace(/^(?:[-*]\s+)/, "").replace(/\*\*|__/g, "");
  const field = /^(?:alias(?:es)?|nicknames?|a\.?k\.?a\.?|also known as)\s*:\s*(.*)$/i.exec(text);
  return field ? aliasList(field[1]) ?? [] : null;
}

/** Like alias fields, bare real-name fields require an owner established by
 * the caller. A publication or profile heading alone must not supply ownership. */
export function readRealNameField(line: string): string[] | null {
  const text = line.trim().replace(/^(?:[-*]\s+)/, "").replace(/\*\*|__/g, "");
  const field = /^(?:real|legal|birth)\s+name\s*[:：]\s*(.*)$/i.exec(text);
  return field ? realNameValue(field[1]) : null;
}

function escapeRegex(value: string): string { return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

/** A disclaimed or conditional identity must not become a usable alias just
 * because another parser also recognizes the sentence as a definition. */
export function aliasClaimRejected(line: string): boolean {
  return /\b(?:if|unless)\b/i.test(line) ||
    /\b(?:alias|nickname|name|claim|statement)\b[^.!?\n]{0,45}\b(?:false|incorrect|mistaken|untrue|wrong)\b/i.test(line) ||
    /\b(?:not|never)\s+(?:(?:actually|really)\s+)?(?:also known as|known as|called|nicknamed|a\.?k\.?a\.?)\b/i.test(line);
}

/** Require an exact owner at the start of an affirmative declaration. The
 * appositive form terminates its alias at the next comma; other prose is not
 * interpreted as additional names. */
export function readAliasDeclaration(line: string, owners: string[]): string[] {
  const text = compact(typography(line.replace(/\*\*|__/g, "")));
  if (aliasClaimRejected(text)) return [];
  for (const owner of unique(owners.filter(Boolean))) {
    const prefix = escapeRegex(compact(typography(owner))).replace(/\s+/g, "\\s+");
    const possessive = /s$/i.test(owner.trim()) ? "'(?:s)?" : "'s";
    const realName = new RegExp(`^${prefix}${possessive}\\s+(?:real|legal|birth)\\s+name\\s+(?:is|was)\\s+(.+)$`, "iu").exec(text);
    if (realName) return unique(realNameValue(realName[1]), owner);
    const stated = new RegExp(`^${prefix}\\s+(?:is|was)\\s+(?:also known as|a\\.?k\\.?a\\.?)\\s+(.+)$`, "iu").exec(text);
    if (stated) return unique(aliasList(stated[1]) ?? [], owner);
    const aside = new RegExp(`^${prefix}\\s*,\\s*(?:also known as|a\\.?k\\.?a\\.?)\\s+([^,]+),\\s*(.*)$`, "iu").exec(text);
    if (aside) {
      if (/^(?:if|unless|but|though|although|might|could|would|may)\b/i.test(aside[2])) return [];
      return unique(aliasList(aside[1]) ?? [], owner);
    }
  }
  return [];
}
