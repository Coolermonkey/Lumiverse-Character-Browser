/**
 * Lorebook Keyword Extractor (prototype)
 * ---------------------------------------
 * Scans a body of text (character card, chat log, story, wiki dump) and
 * proposes lorebook / world-info entries: a primary activation key, aliases,
 * a rough category, and warnings for keys that would misfire.
 *
 * Pure functions with no runtime dependencies. Pass an English dictionary via
 * `isWord` (see dictionary.ts) for much better results on character cards.
 * See DESIGN.md for the reasoning behind each stage.
 */

// ───────────────────────────── Types ─────────────────────────────

export type Category = "character" | "place" | "faction" | "item" | "concept" | "unknown";

export const DEFAULT_MAX_RESULTS = 40;

export interface ExtractOptions {
  /** Max entries returned (after ranking). Default 40. */
  maxResults?: number;
  /**
   * Real-word names and phrases must appear at least this many times. Default 2.
   * Invented names ("Dawnspire") and defined terms ("Cast: ...") are kept even if seen once.
   */
  minOccurrences?: number;
  /** Longest lowercase phrase (in words) to consider, e.g. "dark eco". Default 3. */
  maxPhraseWords?: number;
  /** Also propose repeated lowercase phrases ("blood moon"). Off by default: on real cards they are mostly noise. */
  includePhrases?: boolean;
  /** Keys already in the user's lorebook; matches are skipped. */
  existingKeys?: string[];
  /** Extra words to never propose (user's own ignore list). */
  ignore?: string[];
  /**
   * Returns true if a lowercase word is ordinary English. Lets the extractor tell
   * invented names ("Noxis") from capitalized real words ("Regal"). Strongly recommended.
   */
  isWord?: (lowerWord: string) => boolean;
  /**
   * How often a lowercase word appears in everyday English, per million words (undefined = not in the list).
   * Enables concept detection: ordinary words used far more than normal ("vampire", "mana", "guild").
   * See loadFrequency() in dictionary.ts.
   */
  frequencyPerMillion?: (lowerWord: string) => number | undefined;
  /** Minimum "how unusual" ratio vs everyday English for a concept. Default 25. */
  conceptRatio?: number;
  /** Minimum concept strength = log10(ratio) × log2(1 + uses). Balances rare-but-few vs common-but-many. Default 5.0. */
  conceptStrength?: number;
  /** Max concept suggestions to add (the strongest are kept). Default: 1 per 200 words of text, at least 8. */
  maxConcepts?: number;
  /** Max "maybe" names (unchecked section for rarely-seen possible names). Default: 1 per 400 words, at least 5. 0 turns it off. */
  maxMaybe?: number;
}

export interface KeywordSuggestion {
  /** The best activation key, in its most common written form. */
  key: string;
  /** Other forms that should also trigger the entry (short names, titles, "(or X)" forms). */
  aliases: string[];
  category: Category;
  /** Ranking score; only meaningful relative to other suggestions from the same run. */
  score: number;
  occurrences: number;
  /** Why it was picked: "defined" (Term: line or roster line), "invented" word, "named" (X the Y), "prose" capitalization, "phrase" repetition, "frequent" (used far more than in everyday English). */
  evidence: string[];
  /** Recommend case-sensitive matching (the word also appears as an ordinary lowercase word). */
  caseSensitive: boolean;
  /** At least one name or alias is a common English word that could misfire. */
  riskyCommonWord: boolean;
  /** Which retained triggers caused the warning. Older suggestions may omit this. */
  riskyKeys?: string[];
  /**
   * Which review-panel section it belongs in:
   * - "suggested": strong evidence, pre-checked
   * - "concept": a word the card uses unusually often (evidence "frequent"), unchecked
   * - "maybe": a possible name seen too rarely to be sure (evidence "maybe"), unchecked
   */
  section: "suggested" | "concept" | "maybe";
}

/** SillyTavern-style world-info shape. Adapt field names to Lumiverse's world book schema. */
export interface LorebookEntryDraft {
  keys: string[];
  comment: string;
  content: string;
  caseSensitive: boolean;
  matchWholeWords: boolean;
}

// ─────────────────────────── Word lists ───────────────────────────

// Function words + very common words. Used to (a) drop sentence-initial noise
// like "The" / "She" and (b) flag proper nouns that are also ordinary words.
const COMMON = new Set(
  (
    "a about above after again against all also am an and any are as at back be because been before being below " +
    "between both but by can could did do does doing down during each even ever every few for from further get got " +
    "had has have having he her here hers herself him himself his how i if in into is it its itself just know like " +
    "me more most my myself no nor not now of off on once only or other our ours ourselves out over own same she " +
    "should so some such than that the their theirs them themselves then there these they this those through to too " +
    "under until up us very was we were what when where which while who whom why will with would you your yours " +
    "yourself yourselves yes yeah oh okay ok well still yet maybe perhaps though although however instead meanwhile " +
    "suddenly finally later soon first next last one two three something someone nothing nobody everyone everything " +
    "anyone anything let lets say said says go going gone come came look looked see saw make made take took give gave " +
    "think thought want wanted need needed time day night way man woman people thing hand hands eyes head voice " +
    "right left new old good great little big long small sure really much many never always sometimes again away " +
    "hey hi hello please thanks sorry wait stop listen today tomorrow yesterday morning evening " +
    "mr mrs ms dr sir chapter part book scene end hell damn lol lmao ngl tbh btw omg " +
    "january february march april may june july august september october november december " +
    "monday tuesday wednesday thursday friday saturday sunday million thousand hundred billion"
  ).split(/\s+/)
);

// Common English words that are also used as names. Flagged as risky keys.
const NAME_LIKE_COMMON = new Set(
  (
    "will may april june august mark rose hope faith grace joy summer autumn winter dawn sky river stone ash " +
    "hunter archer baker cooper mason carter lily daisy ruby pearl amber jade crystal storm rain frost wolf fox " +
    "bear hawk raven crow sage blaze ember iris violet bill rob pat sue jack max ray dean chase lance drew gene " +
    "gray grey black white brown green red angel star nova luna sol rex king queen prince duke knight"
  ).split(/\s+/)
);

const TITLES = new Set(
  (
    "king queen prince princess lord lady sir dame captain commander general admiral lieutenant sergeant major " +
    "colonel doctor dr professor mr mrs ms miss master mistress father mother brother sister aunt uncle grandma " +
    "grandpa elder chief baron baroness count countess duke duchess emperor empress saint agent detective officer"
  ).split(/\s+/)
);

const PLACE_HEADS = new Set(
  (
    "zone zones archive archives library city town village forest woods mountain mountains peak river lake sea ocean desert wasteland waste kingdom " +
    "empire realm temple tower castle palace fortress keep citadel station district quarter isle island islands " +
    "valley ruins port harbor harbour bay coast cave caves mine mines academy school tavern inn market plaza square " +
    "street road bridge gate gates hall halls sanctum shrine swamp marsh plains hills canyon falls springs " +
    "outpost base camp colony planet moon world dimension tunnels sewers docks arena garden gardens estate manor"
  ).split(/\s+/)
);

const FACTION_HEADS = new Set(
  (
    "guard guards order guild clan council army legion corps tribe cult brotherhood sisterhood rebellion " +
    "resistance alliance league syndicate cartel gang company society federation republic union church " +
    "inquisition knights circle coven pack crew family dynasty party militia"
  ).split(/\s+/)
);

const SPEECH_VERBS = new Set(
  (
    "said says asked replied whispered shouted yelled muttered murmured laughed smiled grinned nodded sighed " +
    "growled snapped answered added continued explained admitted insisted frowned shrugged"
  ).split(/\s+/)
);

const PLACE_PREPS = new Set(["in", "at", "to", "from", "into", "toward", "towards", "across", "through", "near", "inside", "outside", "reach", "reached", "entered", "left"]);
const VENUE_BEFORE = /\b(?:work(?:s|ed|ing)?|barista|bartender|clerk|server|cashier|chef|shop(?:s|ped|ping)?|din(?:e|es|ed|ing))[ \t]+at[ \t]+(?:the[ \t]+)?$/i;
const VENUE_AFTER = /^[ \t]*[(,:–—][ \t]*(?:(?:a|an|the|independent|local|small|old|family-run|neighborhood)[ \t]+)*(?:caf[eé]|coffee[ \t]+shop|bakery|shop|store|bookstore|restaurant|bar|pub|inn|tavern|hotel|market)\b/i;

// Small words allowed *inside* a capitalized name: "Order of the Phoenix", "Leonardo da Vinci".
// "the" is only allowed directly after "of" (see collectCandidates); "and" is never allowed,
// otherwise "Varek and the Sunken Archive" would become one name.
const NAME_CONNECTORS = new Set(["of", "the", "de", "da", "du", "del", "von", "van", "la", "le", "al"]);

// Platform / meta words that show up in card descriptions but are never lore.
// A candidate made only of these, or ending in one, is dropped.
const META = new Set(
  (
    "proxy proxies deepseek chutes chute janitorai janitor jllm imgur imgbb reddit discord ooc openrouter gemini claude " +
    "gpt chatgpt sillytavern lumiverse kobold api token tokens bot bots persona personas memory chat chats message " +
    "messages update updates guide guides collection section characters character readme link links image images " +
    "review reviews comment comments dlc nsfw sfw entry entries lorebook lorebooks qol rpg addon version changelog changelogs npc npcs pov ooc narration narrator roleplay author authors protagonist deuteragonist antagonist"
  ).split(/\s+/)
);

// Field labels from character sheets ("Height: 5'3", "Speech: soft-spoken"). Never lore on their own.
const SHEET_FIELDS = new Set(
  (
    "name full nickname nicknames alias aliases age sex gender sexuality pronouns race species height weight build " +
    "figure body face hair eyes eye skin voice clothing clothes outfit attire attires casualwear accessories " +
    "appearance personality traits trait likes dislikes loves hates fears fear goals goal desires motivation " +
    "insecurities weaknesses weakness strengths skills skill talents abilities ability powers power " +
    "equipment weapon weapons gear inventory items occupation job role status title housing home " +
    "residence location background backstory history lore relationships relationship family speech quotes quote " +
    "dialogue habits quirks kinks fetishes notes note scenario summary premise setting tags tag world rules system " +
    "story intro intros other misc extra description info information details style styles depth vulnerability " +
    "vulnerabilities dynamics dynamic hook hooks instinct instincts play kink handling exchange overload length " +
    "guidelines guideline core horns horn wings tail fangs scars tattoos physique breasts thighs ass genitals " +
    "intimacy attraction preferences boundaries triggers flaws ideals beliefs values mannerisms"
  ).split(/\s+/)
);

// Model / platform names that show up in author notes ("Recommended with DeepSeekV3").
const MODEL_PREFIXES = ["deepseek", "gpt", "claude", "gemini", "llama", "mistral", "jllm", "qwen", "kimi", "glm", "grok", "mixtral"];

// Lowercase phrases containing these are usually physical description ("white gloves", "sky blue"), not lore.
const DESCRIPTIVE = new Set(
  (
    "white black red blue green yellow gray grey pink purple orange brown golden gold silver cyan violet light dark " +
    "bright pale deep fur ears ear eyes eye nose gloves glove soles sclera hair skin tail tails muzzle quills " +
    "shoes boots shirt jacket hat cheeks arms legs chest belly"
  ).split(/\s+/)
);

// Abbreviated titles whose period doesn't end a sentence: "Dr. Starline".
const ABBREV_TITLES = new Set(["dr", "mr", "mrs", "ms", "st", "prof", "gen", "capt", "lt", "sgt", "col", "cmdr"]);

// Last words of a `Term: ...` line that mark template/meta fields, not lore.
const HEADING_STOP = new Set(
  (
    "note notes update updates updated warning scenario personality appearance background summary example examples " +
    "tip tips edit edits credit credits disclaimer readme name age gender race status class reputation rules rule " +
    "guide description intro instructions"
  ).split(/\s+/)
);

const SHEET_SECTION = /\b(?:character sheet|personality(?: traits)?|appearance|behaviou?rs?|habits|(?:writing|interpersonal) style|(?:system|writing|narration|roleplay) (?:rules|guides?|guidelines|instructions))(?: for roleplay)?$/i;
const WORLD_SECTION = /\b(?:world information|worldbuilding|setting lore|factions|organizations|locations|places|world lore)$/i;

// ─────────────────────────── Tokenizing ───────────────────────────

interface Token {
  raw: string;          // surface form with possessive stripped
  lower: string;
  start: number;        // char offset in source
  end: number;
  cap: boolean;         // starts with an uppercase letter (and isn't ALL CAPS)
  numberedPlace: boolean;
  allCaps: boolean;     // handled separately from ordinary capitalized names
  possessive: boolean;  // was "Kaito's" — a name run must end here
  sentenceStart: boolean;
  listy: boolean;       // inside a trait list like "Cold, Regal, Proud" — capitals there prove nothing
  skip: boolean;        // inside an epithet ("- The Playboy:") or a trait list after a definition — never a candidate
  para: number;
}

const WORD_RE = /\b\d{1,4}(?:st|nd|rd|th)\b|[\p{L}][\p{L}\p{N}'’\-]*/giu;
const ORDINAL = /^\d{1,4}(?:st|nd|rd|th)$/i;
// Only location labels consume a following identifier. Bare numbers, dates and ordinals
// keep their usual tokenization everywhere else.
const NUMBERED_PLACE_HEADS = new Set("area block bunker cell checkpoint depot district dock floor gate hangar outpost platform room sector station terminal vault ward zone".split(" "));
const PLACE_NUMBER = /[ \t]+(\d{1,4}(?:-?[A-Z])?)(?:['’]s)?(?![\p{L}\p{N}_]|[.,:/–—-]\d|-\p{L})/uy;
const UNIT_HEADS = new Set("division regiment battalion brigade squadron fleet legion corps company platoon detachment wing squad".split(" "));
const ACRONYM = /^[A-Z]{2,8}$/;
const ROMAN_NUMERAL = /^M{0,4}(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})$/;

function tokenize(text: string, listRanges: Array<[number, number]>, skipRanges: Array<[number, number]>): { tokens: Token[]; paraCount: number } {
  const paraBreaks: number[] = [];
  const paraRe = /\n\s*\n/g;
  let m: RegExpExecArray | null;
  while ((m = paraRe.exec(text))) paraBreaks.push(m.index);
  let pi = 0;

  const tokens: Token[] = [];
  WORD_RE.lastIndex = 0;
  while ((m = WORD_RE.exec(text))) {
    let raw = m[0].replace(/['’]s$/i, "").replace(/['’\-]+$/, "");
    if (!raw) continue;
    const start = m.index;
    let end = WORD_RE.lastIndex;
    let numberedPlace = false;
    if (/^\p{Lu}/u.test(raw) && NUMBERED_PLACE_HEADS.has(m[0].toLowerCase())) {
      PLACE_NUMBER.lastIndex = end;
      const number = PLACE_NUMBER.exec(text);
      if (number) {
        raw += " " + number[1];
        end = WORD_RE.lastIndex = PLACE_NUMBER.lastIndex;
        numberedPlace = true;
      }
    }
    const possessive = /['’]s?$/i.test(text.slice(Math.max(start, end - 2), end));
    while (pi < paraBreaks.length && paraBreaks[pi] < m.index) pi++;
    const allCaps = !numberedPlace && raw.length >= 2 && /\p{Lu}/u.test(raw) && !/\p{Ll}/u.test(raw);
    tokens.push({
      raw,
      lower: raw.toLowerCase(),
      start,
      end,
      cap: /^\p{Lu}/u.test(raw) && !allCaps,
      numberedPlace,
      allCaps,
      possessive,
      sentenceStart: isSentenceStart(text, start),
      listy: listRanges.some(([a, b]) => start >= a && start < b),
      skip: skipRanges.some(([a, b]) => start >= a && start < b),
      para: pi,
    });
  }
  return { tokens, paraCount: paraBreaks.length + 1 };
}

/** Walk back over spaces / opening quotes / brackets; a sentence starts at text start, a line break or terminal punctuation. */
function isSentenceStart(text: string, pos: number): boolean {
  let i = pos - 1;
  while (i >= 0 && /[\s"“”'‘(\[*_~>\-]/.test(text[i])) {
    if (text[i] === "\n") return true;
    i--;
  }
  if (i >= 0 && text[i] === ".") {
    const w = /(\p{L}+)$/u.exec(text.slice(Math.max(0, i - 6), i));
    if (w && ABBREV_TITLES.has(w[1].toLowerCase())) return false;
  }
  return i < 0 || /[.!?…:;]/.test(text[i]);
}

/** Is this run an item in a comma list ("Cold, Regal, Proud")? A name merely next to a comma ("…parchment, Mag'thera sat") is not. */
function inCommaList(text: string, start: number, end: number): boolean {
  let i = start - 1;
  while (i >= 0 && text[i] === " ") i--;
  let j = end;
  while (j < text.length && text[j] === " ") j++;
  const prev = i < 0 ? "\n" : text[i];
  const next = j >= text.length ? "\n" : text[j];
  return (prev === "," && /[,.;\n]/.test(next)) || (next === "," && /[,:;\n]/.test(prev));
}

/** Tokens are "adjacent" if only spaces (no punctuation) separate them. */
function adjacent(text: string, a: Token, b: Token): boolean {
  if (a.possessive) return false;
  const gap = text.slice(a.end, b.start);
  return /^[ \t]+$/.test(gap) || (ABBREV_TITLES.has(a.lower) && /^\.[ \t]+$/.test(gap));
}

// ─────────────────────── Definition lines ───────────────────────
//
// Card authors define lore as lines like:
//   (F) Elenara Vaelith Dawnspire - The Princess: Cold, Regal, Proud.
//   Cast (or Casting): Basically your standard spells...
//   Diamond: The absolute best...
// The term before the colon is the strongest lorebook signal there is.

interface Definition {
  aliases: string[];
  worldHeading?: boolean;
  /** How many lines define this term. A term defined once per character ("Height:") is a template field. */
  times?: number;
  genderMarked: boolean;
  /** Came from a name-alone-on-a-line roster rather than a `Term: ...` line — almost always a character. */
  roster?: boolean;
  /** The name as written, e.g. "Miles Prower" (used when the name never appears as a clean run). */
  surface?: string;
  /** Part of a tier list: a run of one-word definition lines whose terms refer to each other (Diamond, Gold, Silver…). */
  tierList?: boolean;
}

const DEF_LINE =
  /^[ \t]*(?:[-*•>]+[ \t]*)?(\((?:M|F|NB|M\/F|F\/M)\)[ \t]*)?([^:\n()]{1,60}?)(?:[ \t]+\((?:(?:or|aka|a\.k\.a\.?)[ \t]+)?([^)\n]{1,40})\))?([ \t]+[-–—][ \t]+[^:\n]{1,80})?:[ \t]+(\S[^\n]*)/gim;

// A bullet label under Personality has a different job from one under Factions.
// Mask only the label. Its value can still introduce people, places or organizations.
function readSections(source: string) {
  let scope: "sheet" | "world" | undefined;
  const worldLines = new Set<number>();
  const text = source.replace(/[^\r\n]+/g, (line, offset: number) => {
    const trimmed = line.trim();
    const heading = trimmed.replace(/^(?:#{1,6}\s+|>\s*|\[)/, "").replace(/^\*\*|[\]*:#\s]+$/g, "");
    const numberedCharacter = /^Character\s+\d+\s*:/i.test(heading);
    const marked = /^(?:#{1,6}\s|>|\[)/.test(trimmed) || /^\*\*[^*]+\*\*:?$/.test(trimmed);
    const bullet = /^[-*•]\s/.test(trimmed);
    if (numberedCharacter || (!bullet && heading.length <= 70 && !heading.includes(":") && (marked || trimmed.endsWith(":")))) {
      if (numberedCharacter || SHEET_SECTION.test(heading)) scope = "sheet";
      else if (WORLD_SECTION.test(heading)) scope = "world";
      else scope = undefined;
      return line;
    }
    if (/^(?:-{3,}|\*{3,})$/.test(trimmed)) scope = undefined;
    if (scope === "world") worldLines.add(offset);
    if (scope === "sheet") {
      return line.replace(/^([ \t]*(?:[-*•][ \t]+)?)(?:\*\*)?([\p{L}][^:\n]{0,65}):(?:\*\*)?(?=[ \t]|$)/u,
        (label: string, prefix: string) => prefix + " ".repeat(label.length - prefix.length - 1) + ":");
    }
    return line;
  });
  return { text, worldLines };
}

function parseDefinitions(text: string, worldLines: Set<number>, isWord?: (word:string)=>boolean) {
  const defs = new Map<string, Definition>();
  const listRanges: Array<[number, number]> = [];
  const skipRanges: Array<[number, number]> = [];
  let m: RegExpExecArray | null;
  // One-word definition lines in order, to spot tier lists afterwards.
  const oneWordLines: Array<{ norm: string; start: number; end: number; word: string }> = [];
  DEF_LINE.lastIndex = 0;
  while ((m = DEF_LINE.exec(text))) {
    const [, gender, rawName, alias, epithet, rest] = m;
    const restStart = m.index + m[0].length - rest.length;
    // "- The Playboy" — an epithet, not a separate entry.
    if (epithet) {
      const eStart = m.index + m[0].indexOf(epithet);
      skipRanges.push([eStart, eStart + epithet.length]);
    }
    // "Cold, Regal, Proud, Arrogant." after a character name — a trait list; skip it entirely.
    // Only short comma-separated items count: "Personality: Rouge is a complex character, ..." is prose, not a list.
    const items = rest.split(",").map((x) => x.trim()).filter(Boolean);
    const avgWords = items.reduce((n, x) => n + x.split(/\s+/).length, 0) / Math.max(1, items.length);
    if (items.length >= 3 && avgWords <= 4) {
      listRanges.push([restStart, restStart + rest.length]);
      if (gender || epithet) skipRanges.push([restStart, restStart + rest.length]);
    }
    // "Armament: (Weapon, armour...)" — a template field to fill in, not a definition.
    if (rest.startsWith("(")) continue;

    let words = rawName.trim().split(/\s+/);
    if (words[0]?.toLowerCase() === "the") words = words.slice(1);
    const ok =
      words.length >= 1 && words.length <= 5 &&
      words.every((w) => NAME_CONNECTORS.has(w.toLowerCase()) || /^\p{Lu}[\p{L}'’\-]*$/u.test(w)) &&
      // "BEN Drowned" is a name; "BACKGROUND" or "OOC NOTE" is a heading.
      !words.every((w) => w.length >= 2 && w === w.toUpperCase()) &&
      !words.some((w) => COMMON.has(w.toLowerCase()) && !NAME_CONNECTORS.has(w.toLowerCase())) &&
      !HEADING_STOP.has(words[words.length - 1].toLowerCase());
    if (!ok) continue;
    const norm = normKey(words.map((w) => w.toLowerCase()));
    const d = defs.get(norm) ?? { aliases: [], genderMarked: false, times: 0 };
    if (worldLines.has(m.index)) d.worldHeading = true;
    d.times = (d.times ?? 0) + 1;
    // "Laughing Jack (L.J.): ..." / "Clockwork (Natalie Ouellette): ..." — a bracket before the colon is an alias.
    // "(F)" is a gender marker; "(age 20)" or "(optional)" is a note, not a name.
    let parenGender = false;
    if (alias) {
      for (const a of alias.split(/\s*[,/]\s*/).map((s) => s.trim()).filter(Boolean)) {
        if (/^(M|F|NB|M\/F|F\/M)$/.test(a)) parenGender = true;
        else if (/^\p{Lu}/u.test(a) && !/\.(jpe?g|png|gif|webp)$/i.test(a)) d.aliases.push(a);
      }
    }
    if (gender || parenGender) d.genderMarked = true;
    defs.set(norm, d);
    if (words.length === 1 && !gender && !epithet) oneWordLines.push({ norm, start: m.index, end: m.index + m[0].length, word: words[0] });
  }
  // An em/en dash can introduce a subject just like a colon. Require an
  // intact line label and a descriptive sentence, not ordinary mid-sentence
  // dashes, sheet headings, dividers, or an inline list of traits.
  const DASH_DEFINITION = /^[ \t]*(?:[-*•>]+[ \t]*)?((?:\p{Lu}[\p{L}'’\-]*[ \t]+){0,4}\p{Lu}[\p{L}'’\-]*)[ \t]+[—–][ \t]+(\p{Lu}[^\r\n]{15,})/gmu;
  while ((m = DASH_DEFINITION.exec(text))) {
    const words=m[1].split(/\s+/),last=words[words.length-1].toLowerCase();
    if(words.some(w=>COMMON.has(w.toLowerCase())||SHEET_FIELDS.has(w.toLowerCase())||META.has(w.toLowerCase())))continue;
    if(HEADING_STOP.has(last)||ROMAN_NUMERAL.test(words[words.length-1])||words.every(w=>w===w.toUpperCase()))continue;
    // Ordinary labels such as Quest Rewards are not subjects merely because
    // a dash follows them. Require world scope or a coined/proper-name word.
    if(!worldLines.has(m.index)&&(!isWord||words.every(w=>isWord(w.toLowerCase()))))continue;
    const norm=normKey(words.map(w=>w.toLowerCase()));
    const d=defs.get(norm)??{aliases:[],genderMarked:false,times:0};
    d.times=(d.times??0)+1;
    if(worldLines.has(m.index))d.worldHeading=true;
    defs.set(norm,d);
  }
  // Tier lists: 3+ one-word definition lines in a row (only blank lines between) where at least two of the
  // terms are mentioned outside their own line ("Bronze: A step above Iron"). Ranks like Silver are each
  // defined once and rarely mentioned again, unlike stray trait lines ("Vortex: ...").
  for (let a = 0; a < oneWordLines.length; ) {
    let b = a + 1;
    while (b < oneWordLines.length && /^\s*$/.test(text.slice(oneWordLines[b - 1].end, oneWordLines[b].start))) b++;
    const run = oneWordLines.slice(a, b);
    if (run.length >= 3) {
      const referenced = run.filter((r) => {
        const re = new RegExp(`(^|[^\\p{L}])${r.word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}])`, "gu");
        let n = 0, x: RegExpExecArray | null;
        while ((x = re.exec(text))) if (x.index + 1 < r.start || x.index > r.end) n++;
        return n > 0;
      }).length;
      if (referenced >= 2) for (const r of run) defs.get(r.norm)!.tierList = true;
    }
    a = b;
  }
  // Some authors put the description on the next line after a named place heading.
  const DESCRIBED_HEAD = /^[ \t]*(?:The[ \t]+)?((?:\p{Lu}[\p{L}'’\-]*[ \t]+){0,3}\p{Lu}[\p{L}'’\-]*)(?:\.[ \t]+|(:)[ \t]*\r?\n(?:[ \t]*\r?\n)*[ \t]*)(?=\p{Lu}[^\r\n]{10,})/gmu;
  while ((m = DESCRIBED_HEAD.exec(text))) {
    const words = m[1].split(/\s+/);
    if (m[2] && (words.length < 2 || !PLACE_HEADS.has(words[words.length - 1].toLowerCase()))) continue;
    if (words.some((w) => COMMON.has(w.toLowerCase()) || SHEET_FIELDS.has(w.toLowerCase()))) continue;
    // "III. The Second Era..." — a numbered heading, not a name.
    if (words.some((w) => w.length >= 2 && w === w.toUpperCase())) continue;
    if (words.length === 1 && ABBREV_TITLES.has(words[0].toLowerCase())) continue;
    const norm = normKey(words.map((w) => w.toLowerCase()));
    const d = defs.get(norm) ?? { aliases: [], genderMarked: false, times: 0 };
    d.times = (d.times ?? 0) + 1;
    defs.set(norm, d);
  }

  // Roster lines: a name alone on its own line, e.g.
  //   Knuckles the Echidna
  //   Doctor Eggman/Doctor Ivo Robotnik
  //   Miles "Tails" Prower
  const ROSTER = /^[ \t]*(?:[-*•>]+[ \t]*)?(\p{Lu}[^\n.:!?,;()]{0,70})[ \t]*$/gmu;
  while ((m = ROSTER.exec(text))) {
    let label=m[1];
    if(label.includes('·')){
      // A named location/person can have compact badges on the same line:
      // "Qelvoria · B-RANK · STABLE", followed by descriptive prose.
      // Require an unfamiliar name; ordinary class/trait labels stay filtered.
      const parts=label.split(/[ \t]+·[ \t]+/),name=parts[0].trim();
      if(parts.length<2||parts.length>4||!parts.slice(1).every(part=>/^[A-Z0-9][A-Z0-9 /+\-]{1,47}$/.test(part.trim())))continue;
      if(!isWord||name.split(/\s+/).every(word=>isWord(word.toLowerCase())))continue;
      if(!/^[ \t]*\r?\n(?:[ \t]*\r?\n)*[ \t]*\p{Lu}[^\r\n]{20,}/u.test(text.slice(m.index+m[0].length)))continue;
      label=name;
    }
    const variants = label.split(/\s*\/\s*/);
    const names: string[] = [];
    const nicks: string[] = [];
    for (let v of variants) {
      v = v.replace(/["“”]([^"“”]+)["“”]/g, (_, nick) => { nicks.push(nick.trim()); return " "; }).replace(/\s+/g, " ").trim();
      let words = v.split(" ").filter(Boolean);
      if (words[0]?.toLowerCase() === "the") words = words.slice(1);
      const ok =
        words.length >= 1 && words.length <= 6 &&
        words.every((w) => NAME_CONNECTORS.has(w.toLowerCase()) || /^\p{Lu}[\p{L}\p{N}'’\-]*$/u.test(w)) &&
        !words.some((w) => w.length >= 2 && w === w.toUpperCase() && !/\d/.test(w)) &&
        !words.some((w) => COMMON.has(w.toLowerCase()) && !NAME_CONNECTORS.has(w.toLowerCase())) &&
        !words.some((w) => META.has(w.toLowerCase())) &&
        !HEADING_STOP.has(words[words.length - 1].toLowerCase());
      if (ok) names.push(words.join(" "));
    }
    if (!names.length) continue;
    const norm = normKey(names[0].toLowerCase().split(" "));
    const d = defs.get(norm) ?? { aliases: [], genderMarked: false, roster: true, surface: names[0], times: 0 };
    d.times = (d.times ?? 0) + 1;
    d.aliases.push(...names.slice(1), ...nicks);
    defs.set(norm, d);
  }
  // A lowercase coined species may appear only in a world taxonomy. Do not
  // promote ordinary lowercase prose or arbitrary lists of traits/inventory.
  const TAXONOMY = /\b(?:species|races|peoples)\b[^:\r\n.!?]{0,50}:[ \t]+([^\r\n.;!?]{1,240})/giu;
  if(isWord)while((m=TAXONOMY.exec(text))){
    const items=m[1].split(/,[ \t]*|[ \t]+and[ \t]+/).map(item=>item.trim());
    if(items.length<3||items.length>12)continue;
    for(const item of items){
      if(!/^\p{Ll}[\p{Ll}'’-]{3,29}$/u.test(item))continue;
      if(isWord(item)||item.endsWith('s')&&isWord(item.slice(0,-1)))continue;
      if(COMMON.has(item)||SHEET_FIELDS.has(item)||META.has(item)||DESCRIPTIVE.has(item)||DESCRIPTIVE_SUFFIX.test(item))continue;
      const d=defs.get(item)??{aliases:[],genderMarked:false,times:0,surface:item};
      d.times=(d.times??0)+1;defs.set(item,d);
    }
  }
  return { defs, listRanges, skipRanges };
}

// ─────────────────────────── Candidates ───────────────────────────

interface Candidate {
  forms: Map<string, number>;
  namedPlace?: boolean;
  namedEvent?: boolean;
  designation?: "unit" | "acronym";
  initialism?: string;
  count: number;
  midUses: number;            // occurrences not at a sentence start ("Hell, you could..." has none)
  proseCaps: number;          // capitalized mid-sentence in normal prose (not a list, not a sub-part of a longer name)
  paras: Set<number>;
  words: string[];
  proper: boolean;
  prevWords: Map<string, number>;
  nextWords: Map<string, number>;
  described: number;          // times followed by a bracket or ", the/a …" description, which marks a name even at a line start
  listItem: number;           // times at a line start followed by " - ": "Ivy - Earth Invasion"
  cued: number;               // times introduced by a naming phrase: "named X", "known as X", "goes by X"
}

function bump(map: Map<string, number>, k: string, n = 1) {
  map.set(k, (map.get(k) ?? 0) + n);
}

let textRef = "";
// "a girl named Ivy", "known as the Warden", "goes by Ash". ("called" is left out: "he called Mom".)
// Last words that make a Title Case phrase a named ability or school of magic.
const SKILL_HEADS = new Set("magic magics sorcery arts technique techniques blessing blessings curse curses spell spells".split(" "));
const NAMING_CUE = /\b(named|nicknamed|dubbed|christened|known as|goes by|go by|went by|by the name(?: of)?|name is|name's|names are)[ \t]+(?:the[ \t]+)?$/i; // the text being scanned, for small lookahead checks in addCandidate

// "Mana Forms" and "Mana Form" should count as one term (only when the singular is a real word, so "Noxis" stays "Noxis").
let pluralCheck: ((w: string) => boolean) | undefined;
function normKey(words: string[]): string {
  const w = [...words];
  const last = w[w.length - 1];
  if (pluralCheck && last.length > 3 && /[^s]s$/.test(last) && pluralCheck(last.slice(0, -1))) w[w.length - 1] = last.slice(0, -1);
  return w.join(" ");
}

function addCandidate(cands: Map<string, Candidate>, toks: Token[], all: Token[], idx: number, proper: boolean, isPart = false, joinedName?: string) {
  const surface = joinedName ?? toks.map((t) => t.raw).join(" ");
  const norm = joinedName
    ? joinedName.toLowerCase().replace(/[ \t]*&[ \t]*/g, " & ")
    : normKey(toks.map((t) => t.lower));
  let c = cands.get(norm);
  if (!c) {
    c = { forms: new Map(), count: 0, midUses: 0, proseCaps: 0, paras: new Set(), words: norm.split(" "), proper, prevWords: new Map(), nextWords: new Map(), cued: 0, described: 0, listItem: 0 };
    cands.set(norm, c);
  }
  bump(c.forms, surface);
  c.count++;
  const first = toks[0];
  const after = all[idx + toks.length];
  const subjectOfSentence = !!after && !after.cap && !after.allCaps && /^[ \t]+$/.test(textRef.slice(toks[toks.length - 1].end, after.start));
  // Name clues that work even at the start of a line: "Yeilnel (a stranded pilot…)", "Ivy, the ship's medic".
  const tail = textRef.slice(toks[toks.length - 1].end, toks[toks.length - 1].end + 12);
  const described = /^[ \t]*\([ \t]*\p{L}/u.test(tail) || /^,[ \t]+(the|a|an)[ \t]/i.test(tail);
  if (!first.sentenceStart || isPart || subjectOfSentence) c.midUses++;
  else if (described) c.described++;
  if (first.sentenceStart && /^[ \t]+[-–—][ \t]+\p{Lu}/u.test(tail)) c.listItem++;
  if (proper && NAMING_CUE.test(textRef.slice(Math.max(0, first.start - 24), first.start))) c.cued++;
  if (!isPart && first.cap && !first.sentenceStart && !toks.some((t) => t.listy) && !inCommaList(textRef, first.start, toks[toks.length - 1].end)) c.proseCaps++;
  c.paras.add(first.para);
  const prev = all[idx - 1];
  const next = all[idx + toks.length];
  if (prev) bump(c.prevWords, prev.lower);
  if (next) bump(c.nextWords, next.lower);
  return c;
}

function collectCandidates(text: string, tokens: Token[], maxPhraseWords: number, minOccurrences: number, isWord?: ExtractOptions["isWord"]) {
  const cands = new Map<string, Candidate>();
  const acronyms = new Map<string, number[]>();
  const joinedNames = new Map<string, Candidate>();
  let previousRun: { start: number; end: number } | undefined;

  // 1a. Capitalized runs: "Ashveil City", "Captain Varek", "Trial of Intent"
  let i = 0;
  while (i < tokens.length) {
    const token = tokens[i];
    if (!token.skip && ORDINAL.test(token.raw)) {
      let j = i + 1;
      while (j < tokens.length && j <= i + 3 && !tokens[j].skip && adjacent(text, tokens[j - 1], tokens[j])) {
        if (UNIT_HEADS.has(tokens[j].lower)) {
          addCandidate(cands, tokens.slice(i, j + 1), tokens, i, true).designation = "unit";
          i = j;
          break;
        }
        if (!tokens[j].cap && !tokens[j].allCaps) break;
        j++;
      }
      i++;
      continue;
    }
    if (token.allCaps && !token.skip && ACRONYM.test(token.raw) && token.raw.length >= 3 &&
        !COMMON.has(token.lower) && !META.has(token.lower) && !ROMAN_NUMERAL.test(token.raw) && !isWord?.(token.lower)) {
      const prev = tokens[i - 1], next = tokens[i + 1];
      if ((prev && !prev.allCaps && adjacent(text, prev, token)) || (next && !next.allCaps && adjacent(text, token, next))) {
        const uses = acronyms.get(token.raw) ?? [];
        uses.push(i);
        acronyms.set(token.raw, uses);
      }
    }
    if (!tokens[i].cap || tokens[i].skip) { i++; continue; }
    let j = i + 1;
    while (j < tokens.length && !tokens[j - 1].numberedPlace && adjacent(text, tokens[j - 1], tokens[j])) {
      if (tokens[j].skip) break;
      if (tokens[j].cap && !tokens[j].sentenceStart) { j++; continue; }
      if (NAME_CONNECTORS.has(tokens[j].lower) && !tokens[j].cap) {
        let k = j;
        while (
          k < tokens.length && NAME_CONNECTORS.has(tokens[k].lower) && !tokens[k].cap &&
          adjacent(text, tokens[k - 1], tokens[k]) &&
          (tokens[k].lower !== "the" || tokens[k - 1].lower === "of" || tokens[k - 1].cap)
        ) k++;
        if (k === j) break;
        if (k < tokens.length && tokens[k].cap && adjacent(text, tokens[k - 1], tokens[k])) { j = k + 1; continue; }
      }
      break;
    }
    let run = tokens.slice(i, j);
    let startIdx = i;
    let namedEvent = false;
    while (run.length && COMMON.has(run[0].lower) && !TITLES.has(run[0].lower)) {
      // "the Night of Broken Glass" keeps its event title. A calendar date
      // such as "the Day of June" still follows the usual common-word rule.
      const subject = run[run[2]?.lower === "the" ? 3 : 2];
      if ((run[0].lower === "night" || run[0].lower === "day") && run[1]?.lower === "of" &&
          subject?.cap && !COMMON.has(subject.lower) && !SHEET_FIELDS.has(subject.lower)) {
        namedEvent = true;
        break;
      }
      run = run.slice(1);
      startIdx++;
    }
    while (run.length && NAME_CONNECTORS.has(run[run.length - 1].lower)) run = run.slice(0, -1);
    // One-line cards glue the next field label on: "Divine Blessings Appearance: 178cm" → "Divine Blessings".
    if (run.length > 1 && SHEET_FIELDS.has(run[run.length - 1].lower) && /^[ \t]*:/.test(text.slice(run[run.length - 1].end, run[run.length - 1].end + 3))) run = run.slice(0, -1);
    if (run.length && run.length <= 5 && !(run.length === 1 && run[0].lower === "i")) {
      const candidate = addCandidate(cands, run, tokens, startIdx, true);
      if (namedEvent) candidate.namedEvent = true;
      if (run[run.length - 1].numberedPlace) candidate.namedPlace = true;
      // An ampersand can join either a business name or two people. Keep the existing
      // candidates for each side and require at least one venue cue for the joined form.
      if (previousRun && previousRun.end + 1 === startIdx &&
          /^[ \t]*&[ \t]*$/.test(text.slice(tokens[previousRun.end].end, run[0].start))) {
        const first = tokens[previousRun.start], last = run[run.length - 1];
        const joined = tokens.slice(previousRun.start, startIdx + run.length);
        const surface = text.slice(first.start, last.start + last.raw.length).replace(/[ \t]+/g, " ");
        const pair = addCandidate(joinedNames, joined, tokens, previousRun.start, true, false, surface);
        const before = text.slice(Math.max(0, first.start - 64), first.start);
        const after = text.slice(last.end, last.end + 70);
        if (VENUE_BEFORE.test(before) || VENUE_AFTER.test(after)) pair.namedPlace = true;
      }
      previousRun = { start: startIdx, end: startIdx + run.length - 1 };
      const end = run[run.length - 1].end;
      const short = run.length >= 2 && /^[ \t]*\(([A-Z]{2,8})\)/.exec(text.slice(end, end + 16))?.[1];
      if (short && short === run.filter((t) => t.cap).map((t) => t.raw[0]).join("")) candidate.initialism = short;
      // "General of Detrelmar Division", "Captain of the Royal Guard": the part after "of" is a name in its own right.
      if (run.length >= 3 && TITLES.has(run[0].lower) && run[1].lower === "of") {
        let k = 1;
        while (k < run.length && NAME_CONNECTORS.has(run[k].lower) && !run[k].cap) k++;
        const rest = run.slice(k);
        if (rest.length && rest.length < run.length - 1 && rest.every((t) => t.cap || NAME_CONNECTORS.has(t.lower))) addCandidate(cands, rest, tokens, startIdx + k, true, true);
      }
      if (run.length > 1) {
        const firstConnector = run.findIndex((t) => NAME_CONNECTORS.has(t.lower) && !t.cap);
        const head = firstConnector === -1 ? run : run.slice(0, firstConnector);
        head.forEach((t, k) => {
          if (t.cap && !t.numberedPlace && !COMMON.has(t.lower) && !TITLES.has(t.lower)) addCandidate(cands, [t], tokens, startIdx + k, true, true);
        });
      }
    }
    i = j;
  }

  for (const [key, pair] of joinedNames) {
    if (!pair.namedPlace) continue;
    cands.set(key, pair);
    for (const side of key.split(" & ")) {
      const part = normKey(side.split(" "));
      // Each joined occurrence also contributed one ordinary run on each side.
      // Keep a side as its own candidate when the author also uses it independently.
      if (cands.get(part)?.count === pair.count) cands.delete(part);
    }
  }

  // Repeated uppercase tokens in running prose, excluding headings and ordinary emphatic words.
  for (const uses of acronyms.values()) {
    if (uses.length < Math.max(2, minOccurrences)) continue;
    for (const pos of uses) addCandidate(cands, [tokens[pos]], tokens, pos, true).designation = "acronym";
  }
  // 1b. Repeated lowercase phrases: "blood moon", "dark eco"
  for (let n = 2; n <= maxPhraseWords; n++) {
    for (let s = 0; s + n <= tokens.length; s++) {
      const win = tokens.slice(s, s + n);
      if (win.some((t) => t.cap || t.allCaps || t.skip || ORDINAL.test(t.raw))) continue;
      if (COMMON.has(win[0].lower) || COMMON.has(win[n - 1].lower)) continue;
      if (win.some((t) => t.lower.length < 3 && !NAME_CONNECTORS.has(t.lower))) continue;
      let ok = true;
      for (let k = 1; k < n; k++) if (!adjacent(text, win[k - 1], win[k])) { ok = false; break; }
      if (ok) addCandidate(cands, win, tokens, s, false);
    }
  }

  // 1c. Coined lowercase words: "half-elf", "zx-9"
  tokens.forEach((t, s) => {
    if (!t.cap && !t.allCaps && !t.skip && /[-\d]/.test(t.raw) && !ORDINAL.test(t.raw) && t.raw.length > 3) addCandidate(cands, [t], tokens, s, false);
  });

  return cands;
}

// ─────────────────────────── Evidence ───────────────────────────

const nameWords = (c: Candidate) => c.namedPlace ? [] : c.words.filter((w) => !TITLES.has(w) && !NAME_CONNECTORS.has(w));

function isInvented(c: Candidate, isWord?: (w: string) => boolean): boolean {
  if (!isWord || !c.proper) return false;
  // At a sentence start only the first word might be capitalized for grammar: in "General of Detrelmar Division."
  // the later words are still evidence.
  // But "Meet Sydney" / "Hates Vivienne" are an ordinary word glued to a name, so the first word must be a title or made up.
  const first = c.words[0];
  const firstOk = TITLES.has(first) || (/^\p{L}{3,}$/u.test(first) && !COMMON.has(first) && !isWord(first));
  let words: string[];
  if (c.midUses > 0) words = nameWords(c);
  else if (c.words.length === 1 && c.described > 0) words = c.words;  // "Yeilnel (a stranded pilot…)" at a line start
  else if (firstOk) words = c.words.slice(1).filter((w) => !TITLES.has(w) && !NAME_CONNECTORS.has(w));
  else return false;
  return words.some((w) => {
    if (/\p{L}/u.test(w) && /\d/.test(w)) return true; // model numbers: E-123
    if (/^\p{L}{3,}$/u.test(w)) return !COMMON.has(w) && !isWord(w);
    // "Mag'thera", "Gaat'eth": apostrophe names are invented unless the whole thing is a dictionary word
    if (/^\p{L}+['’](ve|re|ll|d|m|t|s|em)$/iu.test(w) || /n['’]t$/i.test(w)) return false; // contractions: you're, might've
    if (/^\p{L}+['’]\p{L}+$/u.test(w)) return !isWord(w) && w.replace(/['’]/g, "").length >= 4;
    // "Half-Giant": invented only if one of the parts isn't a word
    if (/^\p{L}+(-\p{L}+)+$/u.test(w)) return w.split("-").some((p) => p.length >= 3 && !COMMON.has(p) && !isWord(p));
    return false;
  });
}

/**
 * A possible name with too little evidence to suggest outright:
 * - a made-up word seen only at sentence or line starts ("Quessarin" opening a line), or
 * - a real word that is never written in lowercase on the card and is either capitalized mid-sentence
 *   once, or opens a "Name - Title" list line ("Ivy - Earth Invasion").
 */
function maybeName(
  c: Candidate, isWord: ((w: string) => boolean) | undefined, lowercaseUses: Map<string, number>,
  freq?: (w: string) => number | undefined,
): boolean {
  if (!c.proper || !isWord || c.words.length > 2) return false;
  const nw = nameWords(c);
  if (!nw.length || nw.some((w) => COMMON.has(w) || SHEET_FIELDS.has(w) || META.has(w) || TITLES.has(w) || !/^\p{L}{3,}$/u.test(w))) return false;
  if (nw.some((w) => !/[aeiouy]/.test(w))) return false; // "Hngh", "Mmph"
  // "Cultists", "Classmates": a plural of a real word, even if the dictionary lacks the plural
  if (nw.some((w) => w.length > 4 && /[^s]s$/.test(w) && isWord(w.slice(0, -1)))) return false;
  if ([...c.forms.keys()].some((f) => /[^s]s$/i.test(f) && f.toLowerCase() !== c.words.join(" "))) return false; // folded plural
  if (nw.some((w) => !isWord(w))) return true;
  // Real words: only one-word, rare-in-everyday-English nouns that are never written lowercase on the card.
  // "Ivy", "Delta", "Olive" pass; "Total", "Boys", "Updated", "Social" (headings and list labels) don't.
  const w = c.words[0];
  if (c.words.length !== 1 || !freq || (lowercaseUses.get(w) ?? 0) > 0) return false;
  if (DESCRIPTIVE_SUFFIX.test(w) || /(al|ent|ant)$/.test(w)) return false;
  if (w.length > 3 && /[^s]s$/.test(w) && isWord(w.slice(0, -1))) return false; // plural of a word
  if ((freq(w) ?? 0) > 10) return false;
  return c.proseCaps >= 1 || c.listItem > 0;
}

function categorize(c: Candidate, def?: Definition): Category {
  if (c.namedPlace) return "place";
  if (c.namedEvent) return "concept";
  if (c.designation === "unit") return "faction";
  if (c.designation === "acronym") return "unknown";
  const first = c.words[0];
  const last = c.words[c.words.length - 1];
  if (def?.genderMarked) return "character";
  if (c.proper) {
    if (TITLES.has(first)) return "character";
    if (FACTION_HEADS.has(last)) return "faction";
    if (PLACE_HEADS.has(last)) return "place";
  }
  const total = c.count || 1;
  const sum = (m: Map<string, number>, set: Set<string>) => [...m].reduce((a, [w, n]) => a + (set.has(w) ? n : 0), 0);
  const speech = sum(c.nextWords, SPEECH_VERBS) + sum(c.prevWords, SPEECH_VERBS);
  const placey = sum(c.prevWords, PLACE_PREPS);
  const theBefore = c.prevWords.get("the") ?? 0;

  if (c.proper) {
    if (speech / total >= 0.15) return "character";
    if (placey / total >= 0.3) return "place";
    if (theBefore / total >= 0.5) return "item";
    if (def?.roster) return "character"; // a name alone on its own line is almost always a character
    if (def) return "concept"; // "Diamond: The absolute best..." — a defined term, not a person
    return c.words.length === 1 ? "character" : "unknown";
  }
  return theBefore / total >= 0.4 ? "item" : "concept";
}

// ─────────────────────────── Alias merging ───────────────────────────

interface Group { primary: string; members: Set<string> }

function mergeAliases(cands: Map<string, Candidate>, kept: string[], isPartOfDefinedName: (k: string) => boolean): Group[] {
  const groups = new Map<string, Group>();
  const ownerOf = new Map<string, string>();
  for (const k of kept) { groups.set(k, { primary: k, members: new Set() }); ownerOf.set(k, k); }

  // A character or place named inside an event title can have its own entry.
  const multi = kept.filter((k) => {
    const c = cands.get(k)!;
    return c.words.length > 1 && !c.namedEvent;
  }).sort((a, b) => b.length - a.length);
  // How many different kept names contain each word ("Ryota" is in two → stays its own entry).
  const containers = new Map<string, number>();
  for (const k of multi) {
    const c = cands.get(k)!;
    const parts = nameWords(c);
    // A title that resolves to an existing name is another mention of the same person.
    if (TITLES.has(c.words[0]) && groups.has(parts.join(" "))) continue;
    for (const w of new Set(parts)) bump(containers, w);
  }
  for (const long of multi) {
    const c = cands.get(long)!;
    const parts = nameWords(c);

    // "Demon Queen Nyssara", "Demon King Vaelgor" → folded into the final name when a title sits before it
    const lastWord = c.words[c.words.length - 1];
    if (c.words.length >= 2 && c.words.slice(0, -1).some((w) => TITLES.has(w)) && !TITLES.has(lastWord)) {
      const target = ownerOf.get(lastWord);
      if (target && target !== long && groups.has(long) && groups.has(target)) {
        groups.get(target)!.members.add(long);
        for (const m of groups.get(long)!.members) groups.get(target)!.members.add(m);
        groups.delete(long);
        ownerOf.set(long, target);
        continue;
      }
    }

    // "Captain Varek" → folded into "Varek"
    if (TITLES.has(c.words[0]) && parts.length >= 1) {
      const target = ownerOf.get(parts.join(" "));
      if (target && target !== long && groups.has(long)) {
        groups.get(target)!.members.add(long);
        for (const m of groups.get(long)!.members) groups.get(target)!.members.add(m);
        groups.delete(long);
        ownerOf.set(long, target);
        continue;
      }
    }

    // Parts of a longer name: used alone ("Noxis") → alias; generic ("City") or never alone ("Vaelith") → dropped.
    const tgt = ownerOf.get(long)!;
    if (!groups.has(tgt)) continue;
    for (const part of parts) {
      const owner = ownerOf.get(part);
      if (!owner || owner !== part || !groups.has(part) || part === long) continue;
      const pc = cands.get(part)!;
      if ((containers.get(part) ?? 0) > 1) continue; // shared by several names → keep as its own entry
      // A person's first name always belongs to their full name ("Celest" → "Celest Liora"),
      // even when the first name is used far more often on its own.
      const lastW = c.words[c.words.length - 1];
      const personLike =
        c.words.length <= 3 && part === c.words[0] && !c.words.includes("the") &&
        !PLACE_HEADS.has(lastW) && !FACTION_HEADS.has(lastW) && !SHEET_FIELDS.has(lastW);
      if (!personLike && c.count / pc.count < 0.6 && !isPartOfDefinedName(long)) continue; // has a life of its own
      const usedAlone = pc.count > c.count;
      const generic = PLACE_HEADS.has(part) || FACTION_HEADS.has(part) || (c.designation === "unit" && UNIT_HEADS.has(part));
      if (usedAlone && !generic) {
        groups.get(tgt)!.members.add(part);
        for (const m of groups.get(part)!.members) groups.get(tgt)!.members.add(m);
      }
      groups.delete(part);
      ownerOf.set(part, tgt);
    }
  }
  return [...groups.values()];
}

// ─────────────────────────── Public API ───────────────────────────

function triggerId(key: string): string {
  return key.normalize("NFKC").trim().replace(/\s+/g, " ").replace(/’/g, "'").toLowerCase();
}

function isCommonTrigger(key: string, isWord?: ExtractOptions["isWord"]): boolean {
  const word = triggerId(key);
  return !word.includes(" ") && (NAME_LIKE_COMMON.has(word) || COMMON.has(word) || !!isWord?.(word));
}

export function extractKeywords(inputText: string, opts: ExtractOptions = {}): KeywordSuggestion[] {
  // NFKC folds "fancy font" letters (𝗥𝗘𝗩𝗔𝗠𝗣𝗘𝗗, 𝓢𝓵𝓮𝓷𝓭𝓮𝓻) and full-width characters into plain letters.
  let text = inputText.normalize("NFKC");
  const {
    maxResults = DEFAULT_MAX_RESULTS, minOccurrences = 2, maxPhraseWords = 3, existingKeys = [], ignore = [], isWord, includePhrases = false,
    frequencyPerMillion, conceptRatio = 25, conceptStrength = 5.0, maxConcepts, maxMaybe,
  } = opts;

  pluralCheck = isWord;
  // Pronoun contractions delimit names in dialogue; keep offsets for evidence.
  // Quotes can surround dialogue, but apostrophes/hyphens inside an identifier
  // and adjacent Unicode letters must not expose a false contraction boundary.
  text = text.replace(/(?<![\p{L}\p{M}\p{N}]|[\p{L}\p{M}\p{N}]['’‐‑-])(?:I['’](?:m|d|ll|ve)|(?:you|we|they)['’](?:re|d|ll|ve)|(?:he|she|it)['’](?:s|d|ll))(?![\p{L}\p{M}\p{N}]|['’‐‑-][\p{L}\p{M}\p{N}])/giu,
    contraction => "|".padEnd(contraction.length));
  // Keep visible link labels, but give the destination a punctuation boundary so
  // names on opposite sides of a bare URL cannot become one capitalized phrase.
  text = text.replace(/\bhttps?:\/\/(?:[^\s<>()[\]"'`]|\([^\s<>()]*\))+(?<![.,!?;:])/gi, (url) => "|".padEnd(url.length));
  text = text.replace(/@[\w.\-]+/g, (h) => " ".repeat(h.length)); // "@Alpha_Merger" is a username, not lore
  text = text.replace(/created by \S+/gi, (h) => " ".repeat(h.length)); // JanitorAI author stamp
  text = text.replace(/\{\{?[^{}\n]{1,20}\}\}?/g, (h) => " ".repeat(h.length)); // {{user}}, {{char}}, {user} placeholders
  const sections = readSections(text);
  text = sections.text;
  textRef = text;
  const { defs, listRanges, skipRanges } = parseDefinitions(text, sections.worldLines, isWord);
  const { tokens, paraCount } = tokenize(text, listRanges, skipRanges);
  const cands = collectCandidates(text, tokens, maxPhraseWords, minOccurrences, isWord);

  // A defined/roster name that never appears as a clean run (e.g. Miles "Tails" Prower) still gets a candidate.
  for (const [norm, d] of defs) {
    if (cands.has(norm)) continue;
    const words = norm.split(" ");
    cands.set(norm, {
      forms: new Map([[d.surface ?? text.match(new RegExp(norm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"))?.[0] ?? norm, 1]]),
      count: 1, midUses: 1, proseCaps: 0, paras: new Set([0]), words, proper: true,
      prevWords: new Map(), nextWords: new Map(), cued: 0, described: 0, listItem: 0,
    });
  }

  // "Motobug" + "Motobugs" → one candidate (the plural's counts fold into the singular).
  for (const [norm, c] of [...cands]) {
    if (!norm.endsWith("s") || norm.endsWith("ss")) continue;
    const sing = cands.get(norm.slice(0, -1));
    if (!sing || sing === c || sing.proper !== c.proper) continue;
    sing.count += c.count; sing.midUses += c.midUses; sing.proseCaps += c.proseCaps;
    c.paras.forEach((p) => sing.paras.add(p));
    for (const f of c.forms.keys()) if (!sing.forms.has(f)) sing.forms.set(f, 0);
    cands.delete(norm);
  }

  const lowercaseUses = new Map<string, number>();
  for (const t of tokens) if (!t.cap && !t.allCaps) bump(lowercaseUses, t.lower);

  const skip = new Set([...existingKeys, ...ignore].map(triggerId));

  // "Mag'thera (Maggy)", "Shota Aizawa (Eraser Head)": a capitalized name in brackets right after a name is a nickname.
  // A bracket label used for several different names ("(Shiketsu)") is a group, not a nickname, and is skipped.
  const parenAliases = new Map<string, string[]>();
  {
    const PAREN = /(\p{Lu}[\p{L}'’\-]+(?:[ \t]+\p{Lu}[\p{L}'’\-]+){0,2})[ \t]+\((\p{Lu}[\p{L}'’\-]{2,}(?:[ \t]+\p{Lu}[\p{L}'’\-]+){0,2})\)/gu;
    const outersByInner = new Map<string, Set<string>>();
    const pairs: Array<[string, string]> = [];
    const expanded = new Set<string>();
    for (const [outer, c] of cands) {
      if (c.initialism) {
        pairs.push([outer, c.initialism]);
        expanded.add(c.initialism);
      }
    }
    let pm: RegExpExecArray | null;
    while ((pm = PAREN.exec(text))) {
      const outer = normKey(pm[1].toLowerCase().split(/\s+/));
      const inner = pm[2];
      // The nickname pattern can capture just the tail of a longer expansion.
      if (expanded.has(inner)) continue;
      if (inner.split(/\s+/).every((w) => COMMON.has(w.toLowerCase()) || SHEET_FIELDS.has(w.toLowerCase()))) continue;
      pairs.push([outer, inner]);
    }
    for (const [outer, inner] of pairs) {
      if (!outersByInner.has(inner)) outersByInner.set(inner, new Set());
      outersByInner.get(inner)!.add(outer);
    }
    for (const [outer, inner] of pairs) {
      if (outersByInner.get(inner)!.size > 1) {
        const def = defs.get(outer);
        if (def && expanded.has(inner)) def.aliases = def.aliases.filter((alias) => alias !== inner);
        continue;
      }
      const list = parenAliases.get(outer) ?? [];
      if (!list.includes(inner)) list.push(inner);
      parenAliases.set(outer, list);
    }
  }

  // "(or Casting)" aliases from definition lines are attached later, not proposed on their own.
  const definedAliasOf = new Map<string, string>();
  for (const [norm, d] of defs) {
    for (const alias of d.aliases) {
      const aliasNorm = normKey(alias.toLowerCase().split(/\s+/));
      if (aliasNorm !== norm) definedAliasOf.set(aliasNorm, norm);
    }
  }
  for (const [outer, inners] of parenAliases) {
    if (!cands.has(outer)) continue;
    // "External Mana Expression (Cast)": if the bracketed term is defined on its own elsewhere, it is its own entry.
    const keep = inners.filter((a) => {
      const aliasNorm = normKey(a.toLowerCase().split(/\s+/));
      return aliasNorm !== outer && !defs.has(aliasNorm);
    });
    parenAliases.set(outer, keep);
    for (const a of keep) definedAliasOf.set(normKey(a.toLowerCase().split(/\s+/)), outer);
  }

  // Stage 2 — keep only candidates with real evidence
  const evidenceOf = new Map<string, string[]>();
  const maybeKeys: string[] = [];
  for (const [norm, c] of cands) {
    if (skip.has(triggerId(norm)) || definedAliasOf.has(norm)) continue;
    if (c.words.length === 1 && TITLES.has(c.words[0])) continue;
    if (c.words.length === 1 && c.words[0].length < 2) continue; // grade letters "S", "D"
    if (c.words.some((w) => MODEL_PREFIXES.some((p) => w.startsWith(p)))) continue;
    if (c.words.length === 1 && SHEET_FIELDS.has(c.words[0])) continue;
    if (c.words.every((w) => SHEET_FIELDS.has(w) || COMMON.has(w) || NAME_CONNECTORS.has(w))) continue; // "Story Premise"
    // "Communication Style", "Narrative Hook", "Race Vampire": headings built on a sheet-field word (unless the name is invented)
    if (c.words.length > 1 && (SHEET_FIELDS.has(c.words[0]) || SHEET_FIELDS.has(c.words[c.words.length - 1])) && !isInvented(c, isWord)) continue;
    if (META.has(c.words[c.words.length - 1]) || c.words.every((w) => META.has(w) || COMMON.has(w))) continue;
    const ev: string[] = [];
    if (c.initialism || c.namedPlace || (c.namedEvent && c.count >= minOccurrences)) ev.push("named");
    const single = c.words.length === 1 ? c.words[0] : null;
    const def = defs.get(norm);
    if (def) {
      const single = c.words.length === 1 ? c.words[0] : null;
      const realWord = !!single && (COMMON.has(single) || !!isWord?.(single));
      const repeatedField = (def.times ?? 1) >= 2 && !def.genderMarked && realWord; // "Height:" once per character
      // A one-word real-word term ("Vortex:", "Competitive:") must also be mentioned somewhere outside its own line.
      const mentionedElsewhere = !realWord || def.tierList || def.worldHeading || occurrencesAnywhere(text, [single!, ...c.forms.keys()]) >= 2;
      if (!repeatedField && mentionedElsewhere) ev.push("defined");
    }
    if (c.designation) ev.push(c.designation);
    else if (isInvented(c, isWord)) ev.push("invented");
    if (c.proper) {
      const needCaps = single ? 2 : 1;
      const lower = single ? lowercaseUses.get(single) ?? 0 : 0;
      const last = c.words[c.words.length - 1];
      const realWordOk =
        c.proseCaps >= needCaps &&
        // seen twice, or a long name, or a 2-word place/group name ("Angel Island", "Sol Dimension")
        (c.count >= minOccurrences || c.words.length >= 3 || PLACE_HEADS.has(last) || FACTION_HEADS.has(last)) &&
        // "Shadow" is a name if it's capitalized mid-sentence far more often than written as "shadow"
        !(single && lower >= c.count && c.proseCaps < 3 * lower);
      if (realWordOk) ev.push("prose");
      // "Arcane Magic", "Illusion Magic", "Shadow Arts": a Title Case ability name, even once and even in a list.
      else if (c.words.length >= 2 && c.words.length <= 3 && SKILL_HEADS.has(last) &&
        !c.words.slice(0, -1).some((w) => COMMON.has(w) || SHEET_FIELDS.has(w) || DESCRIPTIVE.has(w))) ev.push("prose");
      // "Shadow the Hedgehog", "Rouge the Bat": the Name-the-Species pattern is itself a naming signal
      const theIdx = c.words.indexOf("the");
      if (theIdx > 0 && theIdx < c.words.length - 1 && c.words[theIdx - 1] !== "of" && c.count >= minOccurrences && !ev.includes("prose")) ev.push("named");
      // "a girl named Ivy": introduced by a naming phrase, even once.
      if (c.cued > 0 && !ev.includes("named") && !nameWords(c).every((w) => COMMON.has(w))) ev.push("named");
      // "Captain Ivy", "Dr. Halvers": a title in front of a capitalized name, even once.
      const nw = nameWords(c);
      if (TITLES.has(c.words[0]) && c.words.length >= 2 && c.words[1] !== "of" && nw.length && !nw.some((w) => COMMON.has(w) || PLACE_HEADS.has(w) || FACTION_HEADS.has(w) || SHEET_FIELDS.has(w) || TITLES.has(w)) && !ev.length) ev.push("titled");
    } else if (includePhrases && c.count >= Math.max(3, minOccurrences) && c.paras.size >= 2 && !c.words.some((w) => DESCRIPTIVE.has(w))) {
      ev.push("phrase");
    }
    if (ev.length) evidenceOf.set(norm, ev);
    else if (maybeName(c, isWord, lowercaseUses, frequencyPerMillion)) maybeKeys.push(norm);
  }

  const groups = mergeAliases(cands, [...evidenceOf.keys()], (k) => defs.has(k));

  const out: KeywordSuggestion[] = groups.map((g) => {
    const c = cands.get(g.primary)!;
    const def = defs.get(g.primary);
    const ev = evidenceOf.get(g.primary)!;
    const best = (k: string) => [...cands.get(k)!.forms].sort((a, b) => b[1] - a[1])[0][0];
    const allKeys = [g.primary, ...g.members];
    const occurrences = allKeys.reduce((a, k) => Math.max(a, cands.get(k)!.count), 0);
    const paras = new Set<number>();
    allKeys.forEach((k) => cands.get(k)!.paras.forEach((p) => paras.add(p)));

    const single = c.words.length === 1 ? c.words[0] : null;
    const strength = (ev.includes("defined") || ev.includes("named") ? 1.5 : 1) * (ev.includes("invented") ? 1.4 : 1) * (c.proper ? 1 : 0.6);
    // An explicit introduction is useful even when the author only writes a name once.
    const explicitName = ev.some((signal) => ["defined", "named", "titled", "unit", "acronym"].includes(signal));
    const evidenceBonus = (explicitName ? 3 : 0) + (ev.includes("invented") ? 2 : 0) + (ev.includes("prose") ? 0.5 : 0);
    const score = Math.log2(1 + occurrences) * (0.6 + paras.size / paraCount) * strength * (c.words.length > 1 ? 1.1 : 1) + 0.2 * g.members.size + evidenceBonus;

    return {
      key: best(g.primary),
      aliases: [...new Set([
        ...[...g.members].map(best),
        ...(def?.aliases ?? []),
        ...allKeys.flatMap((k) => parenAliases.get(k) ?? []),
      ])],
      category: categorize(c, def),
      score: Math.round(score * 100) / 100,
      occurrences,
      evidence: ev,
      caseSensitive: c.proper && !!single && (lowercaseUses.get(single) ?? 0) > 0,
      riskyCommonWord: false,
      section: "suggested" as const,
    };
  });

  // "Maybe" names: seen too rarely to be sure. Skip any already covered by a suggestion ("Ivy" when "Ivy Marens" is in).
  const covered = new Set(out.flatMap((s) => [s.key, ...s.aliases]).flatMap((k) => [k.toLowerCase(), ...k.toLowerCase().split(/\s+/)]));
  const maybes = maybeKeys
    .filter((k) => !k.split(" ").some((w) => covered.has(w)))
    .map((k) => cands.get(k)!)
    .sort((a, b) => b.count - a.count)
    .slice(0, maxMaybe ?? Math.max(5, Math.round(tokens.length / 400)));
  for (const c of maybes) {
    out.push({
      key: [...c.forms].sort((a, b) => b[1] - a[1])[0][0],
      aliases: [],
      category: categorize(c),
      score: Math.round(Math.log2(1 + c.count) * 30) / 100,
      occurrences: c.count,
      evidence: ["maybe"],
      caseSensitive: false,
      riskyCommonWord: false,
      section: "maybe",
    });
  }

  if (frequencyPerMillion && isWord) {
    const cap = maxConcepts ?? Math.max(8, Math.round(tokens.length / 200));
    addConcepts(out, tokens, paraCount, skip, isWord, frequencyPerMillion, conceptRatio, conceptStrength, cap);
  }

  // All alias sources, including inferred concept aliases, have now contributed.
  const retained = out.filter((s) => !skip.has(triggerId(s.key)));
  for (const s of retained) {
    const seen = new Set([triggerId(s.key)]);
    s.aliases = s.aliases.filter((alias) => {
      const id = triggerId(alias);
      if (!id || seen.has(id) || skip.has(id)) return false;
      seen.add(id);
      return true;
    });
    s.riskyKeys = s.section === "concept" ? [] : [s.key, ...s.aliases].filter((key) => isCommonTrigger(key, isWord));
    s.riskyCommonWord = s.riskyKeys.length > 0;
    s.caseSensitive ||= s.riskyCommonWord || [s.key, ...s.aliases].some((key) => ACRONYM.test(key));
  }
  return retained.sort((a, b) => Number(a.section === "maybe") - Number(b.section === "maybe") || b.score - a.score).slice(0, maxResults);
}

// ─────────────────────────── Concepts ───────────────────────────
//
// Stage 7: ordinary dictionary words the card uses far more often than everyday English does.
// "vampire" 15× in a 4k-word card is ~1000× its normal rate → lore. "walked" 15× is normal → prose.
// Names never reach this stage: they're either invented (not dictionary words) or already suggested above.

// Adjective / adverb / participle endings — descriptive words, not lore nouns ("charismatic", "lazily", "conquered").
const DESCRIPTIVE_SUFFIX = /(ly|ive|ous|ful|less|ical|istic|able|ible|ing)$|(?<=.{3})(ed|ic)$/;

function addConcepts(
  out: KeywordSuggestion[], tokens: Token[], paraCount: number, skip: Set<string>,
  isWord: (w: string) => boolean, perMillion: (w: string) => number | undefined,
  minRatio: number, minStrength: number, maxConcepts: number
) {
  const N = tokens.length;
  if (N < 200) return; // too little text to judge what's "unusually frequent"
  const stats = new Map<string, { count: number; caps: number; paras: Set<number>; forms: Map<string, number> }>();
  for (const t of tokens) {
    if (t.allCaps || t.skip) continue;
    let w = t.lower;
    if (!/^\p{L}{3,}$/u.test(w) || COMMON.has(w)) continue;
    // fold plurals ("demons" → "demon") only when the singular is the more common form ("always" stays "always")
    if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) {
      const sing = w.slice(0, -1);
      if ((perMillion(sing) ?? 0) > (perMillion(w) ?? 0) && isWord(sing)) w = sing;
    }
    const st = stats.get(w) ?? { count: 0, caps: 0, paras: new Set<number>(), forms: new Map<string, number>() };
    st.count++;
    if (t.cap && !t.sentenceStart) st.caps++;
    st.paras.add(t.para);
    bump(st.forms, t.raw);
    stats.set(w, st);
  }

  // words already covered by a suggestion's key or alias
  const covered = new Set<string>();
  for (const s of out) for (const f of [s.key, ...s.aliases]) covered.add(f.toLowerCase());

  const concepts: Array<{ w: string; ratio: number; count: number; caps: number; paras: number; form: string }> = [];
  for (const [w, st] of stats) {
    if (st.count < 3 || st.paras.size < 2 && paraCount > 1) continue;
    if (!isWord(w) || skip.has(w) || covered.has(w)) continue;
    if (META.has(w) || SHEET_FIELDS.has(w) || DESCRIPTIVE.has(w) || TITLES.has(w) && st.caps === 0) continue;
    if (MODEL_PREFIXES.some((p) => w.startsWith(p)) || DESCRIPTIVE_SUFFIX.test(w)) continue;
    const pm = Math.max(perMillion(w) ?? 0, 0.3); // words missing from the list count as very rare
    const ratio = st.count / ((N * pm) / 1e6);
    if (ratio < minRatio || Math.log10(ratio) * Math.log2(1 + st.count) < minStrength) continue;
    const form = [...st.forms].sort((a, b) => b[1] - a[1])[0][0];
    concepts.push({ w, ratio, count: st.count, caps: st.caps, paras: st.paras.size, form });
  }

  concepts.sort((a, b) => Math.log10(b.ratio) * Math.log2(1 + b.count) - Math.log10(a.ratio) * Math.log2(1 + a.count));
  for (const c of concepts.slice(0, maxConcepts)) {
    // "guild" when the card already has "Adventurers Guild": attach as an alias of that one suggestion instead
    const heads = out.filter((s) => s.key.toLowerCase().split(/\s+/).length > 1 && s.key.toLowerCase().endsWith(" " + c.w));
    // A frequent generic place word may merit review on its own. It is too broad as a trigger for one named location.
    if (heads.length === 1 && !(heads[0].category === "place" && (PLACE_HEADS.has(c.w) || heads[0].key.includes("&")))) {
      if (heads[0].evidence.includes("unit") && UNIT_HEADS.has(c.w)) continue;
      const head = heads[0].key.split(/\s+/).pop()!;
      const alias = /^\p{Lu}/u.test(head) ? c.form.charAt(0).toUpperCase() + c.form.slice(1) : c.form;
      heads[0].aliases.push(alias);
      continue;
    }
    const display = c.caps * 2 >= c.count ? c.w.charAt(0).toUpperCase() + c.w.slice(1) : c.w;
    out.push({
      key: display,
      aliases: [],
      category: "concept",
      // Mid-sentence capitalization is independent evidence that the author also uses this term as a name.
      score: Math.round(Math.log10(c.ratio) * Math.log2(1 + c.count) * (0.6 + c.paras / paraCount) * 50) / 100 + (c.caps ? 1 : 0),
      occurrences: c.count,
      evidence: ["frequent"],
      caseSensitive: false,
      riskyCommonWord: false, // concepts are ordinary words by definition; whole-word matching is enough
      section: "concept",
    });
  }
}

function occurrencesAnywhere(text: string, forms: string[]): number {
  const words = [...new Set(forms.map((word) => word.toLowerCase()))];
  const alternatives = words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  const re = new RegExp(`(^|[^\\p{L}])(?:${alternatives})(?![\\p{L}])`, "giu");
  return (text.match(re) ?? []).length;
}

/** Turn suggestions into blank lorebook entries ready for the user to fill in. */
export function toLorebookDrafts(suggestions: KeywordSuggestion[]): LorebookEntryDraft[] {
  return suggestions.map((s) => {
    const risky = new Set(s.riskyKeys ?? (s.riskyCommonWord ? [s.key] : []));
    const keys = [s.key, ...s.aliases];
    return {
      keys: [...keys.filter((key) => !risky.has(key)), ...keys.filter((key) => risky.has(key))],
      comment: `${s.key} (${s.category})`,
      content: "",
      caseSensitive: s.caseSensitive,
      matchWholeWords: true,
    };
  });
}

/**
 * The body Lumiverse's `POST /world-books/:id/entries` accepts (a subset of its `CreateWorldBookEntryInput`,
 * src/types/world-book.ts). Only the fields the extractor has an opinion on are set; Lumiverse fills the rest
 * (position, depth, order, probability…) with its own defaults.
 */
export interface LumiverseEntryInput {
  key: string[];
  keysecondary: string[];
  comment: string;
  content: string;
  case_sensitive: boolean;
  match_whole_words: boolean;
  tags: string[];
  extensions: Record<string, any>;
}

/** Turn reviewed suggestions into Lumiverse world book entry bodies, one POST each. */
export function toLumiverseEntries(suggestions: KeywordSuggestion[]): LumiverseEntryInput[] {
  return toLorebookDrafts(suggestions).map((d, i) => {
    const s = suggestions[i];
    return {
      key: d.keys,
      keysecondary: [],
      comment: s.key,
      content: "",
      case_sensitive: d.caseSensitive,
      match_whole_words: d.matchWholeWords,
      tags: [s.category],
      // Kept under our own namespace so the panel can show why an entry was suggested.
      extensions: { lorebook_keywords: { evidence: s.evidence, score: s.score, section: s.section } },
    };
  });
}
