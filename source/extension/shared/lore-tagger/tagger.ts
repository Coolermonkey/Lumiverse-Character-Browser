import { readIdentity, readAliasField, readAliasDeclaration, readRealNameField, aliasClaimRejected } from "./identity";
import {profileLines,characterProfile} from './profile';

type Row = Record<string, unknown>;
type Kind = "character" | "place" | "faction" | "event" | "item" | "concept";
type Fact = { source: string; points: number };
type RankedType = { type: Kind; score: number; evidence: Fact[] };
type Reference = { targetId: string; role: "supporting" | "mentioned" };
export type TaggedEntry = {
  id: string; subject: string | null; type: Kind | null; needsReview: boolean;
  aliases: string[];
  candidates: RankedType[]; topics: string[]; references: Reference[]; ambiguousNames: string[];
};

// Category names and the nouns that can describe the subject of a definition.
const kinds: Record<Kind, RegExp> = {
  character: /\b(?:characters?|people|persons?|knights?|mages?|pilots?|healers?|physicians?|librarians?|merchants?|teachers?|sorcerers?|witch(?:es)?|princess(?:es)?|warriors?|students?|rangers?|clerks?|blacksmiths?)\b/i,
  place: /\b(?:places?|locations?|cities|city|towns?|villages?|buildings?|taverns?|inns?|kingdoms?|islands?|regions?|rivers?|mountains?|continents?|forests?|ports?|fortresses?|schools?)\b/i,
  faction: /\b(?:factions?|organizations?|organisations?|guilds?|alliances?|coalitions?|orders?|armies|army|regiments?|divisions?|crews?|councils?|militias?|governments?|regimes?|military)\b/i,
  event: /\b(?:events?|battles?|sieges?|ceremon(?:y|ies)|festivals?|tournaments?|wars?|coronations?|disasters?|revolutions?)\b/i,
  item: /\b(?:items?|equipment|artifacts?|artefacts?|weapons?|swords?|spears?|relics?|tools?|daggers?|rings?|amulets?|devices?)\b/i,
  concept: /\b(?:concepts?|systems?|customs?|theor(?:y|ies)|traditions?|laws?|rituals?|econom(?:y|ies)|history|philosoph(?:y|ies)|doctrines?|languages?)\b/i,
};
const types = Object.keys(kinds) as Kind[];
// Corroborate a category noun in a title with distinct vocabulary in the prose.
// These words alone cannot determine the type of an entry that mentions them.
const context: Partial<Record<Kind, RegExp>> = {
  faction: /\b(?:members?|leadership|command|commanders?|forces|infantry|officers?|recruits?|allies|headquarters|councillors?)\b/gi,
  concept: /\b(?:production|markets?|currency|prices?|industry|resources|centuries|historical|generations|origins?|principles?|practice|customary|theoretical)\b/gi,
  event: /\b(?:participants?|contestants?|ceremonial|rounds?|celebrated|annual|took place|begins?|ends?|attendees?)\b/gi,
  place: /\b(?:residents?|visitors?|districts?|landmarks?|population|streets?|buildings?|territory)\b/gi,
};
const category: Record<Kind, RegExp> = {
  character: /^(?:characters?|people|npcs?|personas?|cast|heroes|persons?)$/i,
  place: /^(?:places?|locations?|regions?|geography|settlements?)$/i,
  faction: /^(?:factions?|organizations?|organisations?|guilds?|divisions?|alliances?)$/i,
  event: /^(?:events?|timelines?|historical events?)$/i,
  item: /^(?:items?|equipment|weapons?|artifacts?|artefacts?)$/i,
  concept: /^(?:concepts?|systems?|rules?|customs?|themes?)$/i,
};
const topicWords: Record<string, RegExp> = {
  magic: /\b(?:magic|magical|spells?|enchantments?|sorcery)\b/i,
  trade: /\b(?:trade|trading|economy|commerce|merchants?)\b/i,
  conflict: /\b(?:warfare|battles?|siege|armies|military|wars?)\b/i,
  governance: /\b(?:government|rulers?|governance|politics|political|laws?|councils?)\b/i,
  family: /\b(?:family|siblings?|parents?|kinship|relatives?)\b/i,
};
function string(value: unknown): string { return typeof value === "string" ? value.trim() : ""; }
function strings(value: unknown): string[] {
  if (typeof value === "string" && value.trim().startsWith("[")) {
    try { return strings(JSON.parse(value)); } catch { return []; }
  }
  return (Array.isArray(value) ? value : [value]).map(string).filter(Boolean);
}
function object(value: unknown): value is Row {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
export function normalize(s: string): string {
  return s.normalize("NFKC").replace(/[’‘]/g, "'").replace(/[‐‑]/g, "-").toLowerCase().replace(/\s+/g, " ").trim();
}
function visible(s: string, keepHeadings = false): string {
  // Read text only. Never evaluate markup or resolve external assets.
  return s.replace(/<!--[\s\S]*?(?:-->|$)/g, " ")
    .replace(/<(script|style)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, " ")
    .replace(/<(pre|code)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, " ")
    .replace(/<h([1-6])\b[^>]*>/gi, (_, level: string) => keepHeadings ? "\n" + "#".repeat(Number(level)) + " " : "\n")
    .replace(/<\/?(?:div|p|br|li|h[1-6]|section|tr|article)\b[^>]*>/gi, "\n")
    .replace(/<\/?[a-z][\w:-]*(?:\s+(?:"[^"]*"|'[^']*'|[^'">])*)?\s*\/?>/gi, "")
    .replace(/&(#x[0-9a-f]+|#\d+|amp|nbsp|quot|apos|lt|gt);/gi, (_, entity: string) => {
      const names: Record<string,string> = { amp:"&", nbsp:" ", quot:'"', apos:"'", lt:"<", gt:">" };
      const key = entity.toLowerCase();
      if (key in names) return names[key];
      const n = key.startsWith("#x") ? parseInt(key.slice(2),16) : Number(key.slice(1));
      return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : " ";
    })
    .replace(/https?:\/\/[^\s<>]+/gi, " ").trim();
}

function splitTitle(raw: string) {
  const title = visible(raw).replace(/\s+/g, " ").trim();
  const match = /^(.{1,32}?)(?:\s*[:：]\s*|\s+[–—-]\s+)(.+)$/u.exec(title);
  if (match) {
    const kind = types.find(k => category[k].test(match[1]));
    if (kind || /^(?:lore|entry|profile|file)$/i.test(match[1])) return { name:match[2].trim(), kind };
  }
  return { name:title, kind:undefined };
}
function usefulName(s: string): boolean {
  return s.length > 0 && s.length <= 140 && /\p{L}/u.test(s) &&
    !/^(?:(?:entry|untitled|unknown|unnamed|note|details?|info|lore|character|location|faction|item|event)(?:\s*[#_-]?\s*\d+)?)$/i.test(s);
}
function words(s: string) {
  return normalize(s).match(/[\p{L}\p{N}]+(?:[-'][\p{L}\p{N}]+)*/gu) ?? [];
}
function asId(v: unknown) { return typeof v === "number" && Number.isFinite(v) ? String(v) : string(v); }
function sameIdentity(name: string, subject: string) {
  if (normalize(name) === normalize(subject)) return true;
  const parts = words(name);
  while (parts.length > 1 && /^(?:dr|mr|mrs|ms|prof|sir|dame|lady|lord|captain|commander)$/i.test(parts[0])) parts.shift();
  // A short first name may expand to a full name. Merely containing that name
  // (e.g. Circle of Mira) does not establish the same owner.
  return words(subject).length === 1 && parts[0] === normalize(subject);
}
function definesIdentity(line: string, identity: string) {
  const definition = readDefinition(line);
  return !!definition && normalize(definition.name) === normalize(identity) && !!definitionHead(definition.description);
}
function cleanLine(line: string) {
  return line.replace(/^#{1,6}\s+|^[-*•]\s+/, "").replace(/^\*\*([^*]+):\*\*\s*/, "$1: ").replace(/^\*\*(.*?)\*\*(?=:|$)/, "$1").trim();
}
function readNameField(line: string) {
  const raw = /^(?:full name|name):\s*(.{1,100})$/i.exec(cleanLine(line))?.[1];
  return raw ? readIdentity(raw) : null;
}
type Definition = { name: string; aliases: string[]; description: string };
function readDefinition(line: string): Definition | null {
  const cleaned = cleanLine(line);
  const match = /^(.{1,140}?)\s+(?:is|was|are|were)\s+(.+)$/i.exec(cleaned) ??
    /^([^:]{1,140}?)\s*:\s*(\S.*)$/.exec(cleaned) ??
    /^(.{1,140}?)\s+[–—]\s+(\S.*)$/.exec(cleaned);
  if (!match) return null;
  const identity = readIdentity(match[1]);
  return {...identity, aliases:aliasClaimRejected(cleaned) ? [] : identity.aliases, description:match[2]};
}
function definitionHead(description: string) {
  const text = description.replace(/^(?:an?|the)\s+/i, "").trim();
  const clause = text.split(/[.!?;]/)[0];
  if (/^(?:not|never|no longer|said|rumou?red|reported(?:ly)?|believed|thought|claimed|alleged(?:ly)?|supposed(?:ly)?|reputed(?:ly)?|possibly|perhaps|maybe|apparently|likely|unlikely|also known|known as|called|named)\b/i.test(text) ||
      /\b(?:if|unless|according to)\b/i.test(clause)) return "";
  // A knight of the city is a knight. The related city is not its type.
  return text.split(/\b(?:of|in|on|by|at|near|beside|about|after|under|who|where|which|from|with|that|for|during|ruled|located|founded|formed|named|called)\b|[.,;:–—]/i)[0]
    .trim().split(/\s+/).slice(0, 8).join(" ");
}
const profileLabel = /^(?:full name|real name|legal name|birth name|name|age|species|personality|appearance|physical form|backstory|occupation|birthplace|pronouns|height|weight|gender|sex|race|alias(?:es)?|nicknames?|birthday|birthdate|date of birth|alignment|outfit|description|behaviou?r|rank|faction|affiliation|path|dungeon floors achieved|nationality|origin|gene|contradiction|clothing)(?:\s*\([^\n:]{1,32}\))?:/i;
function openingDefinition(lines: string[]) {
  const first = readDefinition(lines[0] ?? "");
  if (first && !profileLabel.test(cleanLine(lines[0])) && usefulName(first.name) &&
      !/^(?:if|unless|whether|when|while|according|suppose|assuming|imagine)\b/i.test(first.name) &&
      /^[\p{Lu}][\p{L}\p{N}'’.-]*(?:\s+(?:of|the|and|da|de|van|von|[\p{Lu}][\p{L}\p{N}'’.-]*)){0,7}$/u.test(first.name) && definitionHead(first.description)) return first;
  return null;
}
function openingProfile(lines: string[], subject: string | null, aliases: string[]) {
  const fields = new Set<string>();
  let name = "";
  const identities = [subject, ...aliases].filter((s): s is string => !!s);
  // Only the opening identity block belongs to this entry. A later keeper,
  // mayor, visitor, etc. can have a profile without becoming the subject.
  for (const [i,line] of lines.entries()) {
    const cleaned = cleanLine(line);
    if(/^\]+\s*$/.test(cleaned))break;
    const explicitHeading = /^#{1,6}\s|^\*\*.*\*\*$/.test(line);
    const heading = readIdentity(splitTitle(cleaned.replace(/:\s*$/, "")).name).name;
    if (identities.some(identity => normalize(heading) === normalize(identity)) ||
        /^(?:profile|character(?: profile)?|biography|bio|details)$/i.test(heading)) continue;
    // Without an authored title, a name heading needs confirmation from its
    // own immediate identity field. A heading such as Mayor is not a name.
    const nextName = readNameField(lines[i+1] ?? "")?.name;
    if (!fields.size && nextName && usefulName(heading) && sameIdentity(nextName, heading) &&
        (!identities.length || identities.some(owner => sameIdentity(nextName, owner)))) {
      identities.push(nextName);
      continue;
    }
    // A root profile may start with its full name or a definition before its
    // attribute list. These must identify this subject, not just mention it.
    const plainName = cleaned.replace(/\.$/, "");
    if (!fields.size && identities.some(owner =>
      definesIdentity(cleaned, owner) ||
      (!explicitHeading && /^[\p{Lu}][\p{L}'’-]*(?:\s+[\p{Lu}][\p{L}'’-]*){0,4}$/u.test(plainName) && sameIdentity(plainName, owner)))) continue;
    const identity = readNameField(cleaned)?.name;
    if (identity) {
      if (!usefulName(identity) ||
          (identities.length && !identities.some(owner => sameIdentity(identity, owner))) ||
          (name && !sameIdentity(identity, name) && !sameIdentity(name, identity))) break;
      if (!name || words(identity).length > words(name).length) name = identity;
      if (!identities.length) identities.push(name);
    }
    const field = /^(full name|age|species|personality|appearance|physical form|backstory|occupation|birthplace|pronouns)(?:\s*\([^\n:]{1,32}\))?:/i.exec(cleaned);
    if (field) fields.add(normalize(field[1]));
    // Recognized descriptive fields may sit between identity fields. An
    // arbitrary populated heading (e.g. Keeper: Mira) is a new section too.
    const auxiliary = /^(?:height|weight|gender|sex|race|alias(?:es)?|nicknames?|real name|legal name|birth name|birthday|birthdate|date of birth|alignment|outfit|description|behaviou?r|rank|faction|affiliation|path|dungeon floors achieved|nationality|origin|gene|contradiction|clothing):\s*\S/i.test(cleaned);
    if (!identity && !field && !auxiliary) break;
  }
  return {name, fields};
}
function subjectEvidence(lines: string[], subject: string | null, initialAliases: string[], multiple=false) {
  const aliases = new Map(initialAliases.map(alias=>[normalize(alias),alias]));
  const fields = new Set<string>();
  const sectionDefinitions: Definition[] = [];
  const owners = () => [subject, ...aliases.values()].filter((s): s is string=>!!s);
  const belongs = (name: string) => owners().some(owner=>normalize(name) === normalize(owner));
  const addAliases = (values: string[]) => {
    for (const alias of values) if (usefulName(alias) && normalize(alias) !== normalize(subject ?? "")) aliases.set(normalize(alias), alias);
  };
  let ownSection = !!subject;
  for (const [i,line] of lines.entries()) {
    const cleaned = cleanLine(line);
    if(/^\]+\s*$/.test(cleaned)){ownSection=false;continue;}
    const heading = splitTitle(cleaned.replace(/:\s*$/, "")).name;
    const explicitHeading = /^#{1,6}\s|^\*\*.*\*\*$/.test(line) || /^[^:]{1,140}:\s*$/.test(line);
    if (explicitHeading || belongs(heading)) {
      if (belongs(readIdentity(heading).name)) {
        ownSection = true;
        addAliases(readIdentity(heading).aliases);
        for (const field of openingProfile(lines.slice(i), subject, [...aliases.values()]).fields) fields.add(field);
        const next = cleanLine(lines[i+1] ?? "");
        if (/^(?:an?|the)\s+/i.test(next) && definitionHead(next))
          sectionDefinitions.push({name:subject!,aliases:[],description:next});
      } else if (!/^(?:overview|identity|profile|character(?: profile)?|biography|bio|details|aliases|names)$/i.test(heading)) ownSection = false;
      continue;
    }
    // Named declarations can establish an alias anywhere, even outside the
    // opening window. Bare alias fields still require the subject's section.
    addAliases(readAliasDeclaration(cleaned, owners()));
    const identity = readNameField(cleaned);
    if (identity) {
      if (ownSection && owners().some(owner=>sameIdentity(identity.name, owner))) addAliases([identity.name,...identity.aliases]);
      else ownSection = false;
      continue;
    }
    const aliasField = readAliasField(cleaned) ?? readRealNameField(cleaned);
    if (aliasField !== null) {
      if (ownSection&&!multiple) addAliases(aliasField);
      continue;
    }
    const definition = readDefinition(cleaned);
    if (definition && !profileLabel.test(cleaned)) {
      if (belongs(definition.name)) {
        addAliases(definition.aliases);
        if (definitionHead(definition.description)) ownSection = true;
      } else ownSection = false;
    } else if (/^[^:]{1,50}:\s*\S/.test(cleaned) && !profileLabel.test(cleaned)) ownSection = false;
  }
  const definitions = [...sectionDefinitions];
  // A second pass lets an earlier definition use an alias declared later.
  // Definitions contribute once per type; repeated lines do not add votes.
  for (const line of lines) {
    if (profileLabel.test(cleanLine(line))) continue;
    const definition = readDefinition(line);
    if (definition && belongs(definition.name)) definitions.push(definition);
  }
  aliases.delete(normalize(subject ?? ""));
  return {aliases:[...aliases.values()], definitions, fields};
}
function isDisabled(row: Row) {
  return row.enabled === false || row.enabled === 0 ||
    [row.disable, row.disabled].some(flag => flag === true || flag === 1);
}
function prepare(row: Row, id: string) {
  const body = visible(string(row.content), true);
  let lines = profileLines(body);
  const referenceLines=body.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  const parsed = splitTitle(string(row.comment) || string(row.title) || string(row.name));
  const titleIdentity = readIdentity(parsed.name);
  const opening = openingDefinition(lines);
  const aliases = new Set([...strings(row.aliases).filter(usefulName), ...titleIdentity.aliases]);
  let primarySubject = [titleIdentity.name,opening?.name ?? ""].find(usefulName) ?? null;
  if (opening && primarySubject && normalize(opening.name) === normalize(primarySubject)) for (const alias of opening.aliases) aliases.add(alias);
  const structured=characterProfile(lines,primarySubject,[...aliases]);
  if(structured.character){
    lines=structured.lines;primarySubject=structured.subject;
    for(const alias of structured.aliases)aliases.add(alias);
  }
  const profile = openingProfile(lines, primarySubject, [...aliases]);
  const subject = primarySubject ?? (usefulName(profile.name) ? profile.name : null);
  if (profile.name && subject && sameIdentity(profile.name, subject)) aliases.add(profile.name);
  const evidence = subjectEvidence(lines, subject, [...aliases],structured.multiple);
  for (const field of evidence.fields) profile.fields.add(field);
  const tags = strings(row.tags);
  const groups = [row.category, row.folder, row.group].flatMap(strings).flatMap(s => s.split(/\s*[/›>]\s*/));
  const isRegex = row.use_regex === true || row.use_regex === 1 || row.useRegex === true;
  const keys = isRegex ? [] : strings(row.keys ?? row.key).filter(k => !/^\/.*\/[a-z]*$/i.test(k));
  return { id, subject, aliases:evidence.aliases, definitions:evidence.definitions, titleKind:parsed.kind, body, lines, referenceLines, tags, groups, keys, bioFields:profile.fields,characterHeading:structured.character };
}
type Prepared = ReturnType<typeof prepare>;
function classify(e: Prepared): TaggedEntry {
  const candidates: RankedType[] = [];
  const subject = e.subject ?? "";
  let lead = "";
  for (const line of e.lines.slice(0, 5)) {
    const cleaned = line.replace(/^#{1,6}\s*/, "").trim();
    if (normalize(splitTitle(cleaned).name) === normalize(subject) || /^[^:]{1,30}:/.test(cleaned)) continue;
    lead = cleaned; break;
  }
  const match = /^(.{1,140}?)\s+(?:is|was|are|were)\s+(?:a |an |the )?(.+)/i.exec(lead);
  const namedDef = match && [subject, ...e.aliases].some(n => n && normalize(match[1]) === normalize(n));
  const fragment = /^(?:an?|the)\s+(.+)/i.exec(lead);
  // Only examine the head of the definition. "Knight of the city" describes a knight.
  const definition = namedDef ? match![2] : fragment?.[1] ?? "";
  const head = definitionHead(definition);
  const directKinds = new Set(types.filter(k=>e.definitions.some(def=>kinds[k].test(definitionHead(def.description)))));
  const prose = e.lines.filter(l => normalize(splitTitle(l).name) !== normalize(subject)).join(" ").slice(0, 1800);
  const restatesTitle = e.lines[0] && normalize(splitTitle(e.lines[0]).name) === normalize(subject);
  for (const k of types) {
    const facts: Fact[] = [];
    const record = (source:string, points:number) => facts.push({ source, points });
    // Multiple copies of a category across a folder, prefix, and tags supply one vote.
    if (e.tags.some(t => category[k].test(t)) || e.groups.some(t => category[k].test(t)) || e.titleKind === k) record("authored category", 65);
    const titleHit = kinds[k].test(subject);
    if (titleHit) record("subject wording", 28);
    if (directKinds.has(k)) record("subject definition", 78);
    else if (head && kinds[k].test(head)) record(namedDef ? "subject definition" : "opening definition", namedDef ? 78 : 56);
    if (!namedDef && restatesTitle && fragment && kinds[k].test(head) && /\b(?:ruled|located|formed|founded|built|known|established|composed)\b/i.test(lead))
      record("descriptive opening after heading", 10);
    if (k === "place" && namedDef && /^(?!not\b).{0,55}\b(?:located|situated)\s+(?:on|in|at|between|along)\b/i.test(definition))
      record("subject explicitly located", 36);
    if (titleHit && context[k]) {
      const seen = new Set(Array.from(prose.matchAll(context[k]!), m => normalize(m[0])));
      if (seen.size >= 2) record("independent context in prose", 34);
    }
    if (k === "character" && (e.bioFields.size >= 2||e.characterHeading)) record(e.characterHeading?"named character heading":"profile fields", 82);
    if (e.keys.some(key => normalize(key) !== normalize(subject) && category[k].test(key))) record("category keyword", 12);
    if (facts.length) candidates.push({type:k, score:Math.min(100, facts.reduce((a,b)=>a+b.points,0)), evidence:facts});
  }
  candidates.sort((a,b)=>b.score-a.score || a.type.localeCompare(b.type));
  const [best, next] = candidates;
  const accepted = subject && directKinds.size <= 1 && !(e.characterHeading&&[...directKinds].some(kind=>kind!=='character')) && best && best.score >= 60 && (!next || best.score - next.score >= 15);
  const topics = Object.entries(topicWords).filter(([topic, pattern]) => {
    const titleHit = pattern.test(subject);
    const explicit = e.tags.some(t => normalize(t) === topic);
    const keyHit = e.keys.some(k => normalize(k) !== normalize(subject) && pattern.test(k));
    const hits = e.lines.filter(l => normalize(splitTitle(l).name) !== normalize(subject) && pattern.test(l)).length;
    return explicit || (hits > 0 && (titleHit || keyHit || hits > 1));
  }).map(([topic]) => topic);
  return { id:e.id, subject:e.subject, aliases:e.aliases, type:accepted ? best.type : null, needsReview:!accepted, candidates, topics, references:[], ambiguousNames:[] };
}

type Node = { children: Map<string,Node>; ids: Set<string>; specificIds:Set<string> };
function node(): Node { return {children:new Map(),ids:new Set(),specificIds:new Set()}; }
function literalTokens(s:string){
  return s.normalize('NFKC').replace(/[’‘]/g,"'").replace(/[‐‑]/g,'-').match(/[\p{L}\p{N}]+(?:[-'][\p{L}\p{N}]+)*|[.,;:!?()[\]{}]/gu)??[];
}
function referenceTokens(s: string) {
  // Keep clause punctuation in both the index and prose. Known names such as
  // Dr. Vale can include it; Finch North cannot match across "Finch. North".
  return normalize(s).match(/[\p{L}\p{N}]+(?:[-'][\p{L}\p{N}]+)*|[.,;:!?()[\]{}]/gu) ?? [];
}
function makeIndex(entries: Prepared[]) {
  const root = node();
  for (const e of entries) {
    if (!e.subject) continue;
    for (const alias of [e.subject,...e.aliases]) {
      const tokens = referenceTokens(alias);
      if (!tokens.length) continue;
      let branch = root;
      for (const token of tokens) {
        if (!branch.children.has(token)) branch.children.set(token, node());
        branch = branch.children.get(token)!;
      }
      branch.ids.add(e.id);
      // One-word aliases are often ordinary words too. Their declarations stay
      // available as suggestions, but lowercase incidental prose is insufficient
      // to resolve a reference. Canonical subjects/multiword names keep their
      // existing case-insensitive matching behavior.
      if(normalize(alias)===normalize(e.subject)||tokens.length>1)branch.specificIds.add(e.id);
    }
  }
  return root;
}
function link(e: Prepared, out: TaggedEntry, root: Node) {
  const hits = new Map<string, Set<number>>();
  const ambiguous = new Set<string>();
  for (const [i,line] of e.referenceLines.entries()) {
    // Match within a line, preserving punctuation internal to known names.
    const tokens = referenceTokens(line);
    const literals=literalTokens(line);
    for (let start = 0; start < tokens.length; start++) {
      let branch = root;
      let match: Set<string> | undefined, end = start;
      for (let j=start; j < tokens.length; j++) {
        const next = branch.children.get(tokens[j]) ?? (/['’]s$/.test(tokens[j]) ? branch.children.get(tokens[j].slice(0,-2)) : undefined);
        if (!next) break;
        branch = next;
        const eligible=/^\p{Lu}/u.test(literals[start]||'')?branch.ids:branch.specificIds;
        if (eligible.size) { match = eligible; end = j; }
      }
      if (!match) continue;
      if (match.size > 1) ambiguous.add(tokens.slice(start,end+1).join(" "));
      else {
        const id = match.values().next().value!;
        if (id !== e.id) {
          if (!hits.has(id)) hits.set(id,new Set());
          hits.get(id)!.add(i);
        }
      }
      start = end;
    }
  }
  out.references = [...hits].map(([targetId,lines]) => ({ targetId, role:lines.size >= 2 ? "supporting" : "mentioned" }));
  out.ambiguousNames = [...ambiguous];
  if (ambiguous.size) out.needsReview = true;
}

// One call is one book. Results carry its ID so callers can qualify entry references.
export function tagBook(input: unknown) {
  if (!object(input)) throw Error("Expected a lorebook object.");
  const bookId = asId(input.bookId ?? input.id);
  if (!bookId) throw Error("Supply a stable bookId or id for this lorebook.");
  if (!Array.isArray(input.entries) && !object(input.entries)) throw Error("Expected an entries array or ID-keyed object.");
  const array = Array.isArray(input.entries);
  const entries: Prepared[] = [];
  const ids = new Set<string>();
  for (const [key,row] of Object.entries(input.entries)) {
    if (!object(row)) throw Error("Invalid entry at " + key);
    if (isDisabled(row)) continue;
    const id = asId(row.uid) || asId(row.id) || (!array ? key : "");
    if (!id || ids.has(id)) throw Error("Missing or duplicate entry ID at " + key);
    ids.add(id);
    entries.push(prepare(row,id));
  }
  const root = makeIndex(entries);
  return { bookId, entries:entries.map(e => {const result = classify(e); link(e,result,root); return result;}) };
}

