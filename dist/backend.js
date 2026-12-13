// @bun
// extension/shared/datacat-lorebook-preview.ts
function datacatBookId(value) {
  if (value !== "embedded")
    throw Error("Choose the embedded Datacat lorebook.");
  return "embedded";
}

// extension/shared/direct-card.ts
var text = (v) => typeof v === "string" ? v : "";
function chubPath(value) {
  const raw = text(value).replace(/^characters\//, "");
  if (!/^[\w.-]{1,150}\/[\w.-]{1,250}$/.test(raw) || raw.split("/").some((p) => p === "." || p === ".."))
    throw Error("Invalid Chub character path.");
  return raw;
}
function uuid(value) {
  const id = text(value);
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id))
    throw Error("Invalid source card identifier.");
  return id.toLowerCase();
}

// extension/shared/chub-lorebook-preview.ts
function chubBookId(value) {
  if (value === "embedded")
    return value;
  if (typeof value === "string" && /^linked-[1-9]\d{0,15}$/.test(value) && Number.isSafeInteger(Number(value.slice(7))))
    return value;
  throw Error("Choose a valid attached Chub lorebook.");
}

// extension/shared/model.ts
function captureDisplayName(capture) {
  for (const value of [capture?.siteTitle, capture?.character?.name])
    if (typeof value === "string" && value.trim())
      return value.trim();
  return "Untitled";
}
function identifier(value) {
  if (typeof value !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(value))
    throw new Error("Invalid capture identifier.");
  return value;
}
var str = (v) => typeof v === "string" ? v : "";
function strings(value) {
  if (value == null)
    return [];
  if (!Array.isArray(value) || value.some((v) => typeof v !== "string"))
    throw new Error("A greeting, tag, or lorebook key list is malformed. Review the retrieved card.");
  return [...value];
}
function normalizeUserMacro(text) {
  return text.replace(/(?<![\\{])\{user\}(?!\})/gi, "{{user}}");
}
function characterText(capture, convert) {
  if (!convert)
    return capture.character;
  const character = { ...capture.character };
  for (const field of ["description", "personality", "scenario", "firstMessage", "exampleMessages", "creatorNotes"]) {
    if (typeof character[field] === "string")
      character[field] = normalizeUserMacro(character[field]);
  }
  if (Array.isArray(character.alternateGreetings))
    character.alternateGreetings = strings(character.alternateGreetings).map(normalizeUserMacro);
  return character;
}
function entries(book) {
  const value = book.worldInfo?.entries;
  if (!value || typeof value !== "object")
    throw new Error(`${book.name}: lorebook entries are missing.`);
  const rows = Array.isArray(value) ? value : Object.values(value);
  if (rows.length > 1e4 || rows.some((row) => !row || typeof row !== "object" || typeof row.content !== "string"))
    throw new Error(`${book.name}: malformed or oversized lorebook.`);
  return rows;
}
function entryInput(row, index, raw = false, convertUserMacro = false) {
  const out = {
    key: strings(row.key ?? row.keys),
    keysecondary: strings(row.keysecondary ?? row.secondary_keys),
    content: convertUserMacro ? normalizeUserMacro(str(row.content)) : str(row.content),
    comment: str(row.comment ?? row.name),
    order_value: row.order_value ?? row.insertion_order ?? row.order ?? index,
    disabled: raw || !!(row.disable ?? row.disabled ?? row.enabled === false),
    vectorized: false,
    extensions: { ...row.extensions || {}, jar_card_pulls: { original: row, vectorizationHeld: !!row.vectorized } }
  };
  const mapping = {
    position: "position",
    depth: "depth",
    selective: "selective",
    constant: "constant",
    group: "group_name",
    groupOverride: "group_override",
    groupWeight: "group_weight",
    probability: "probability",
    scanDepth: "scan_depth",
    excludeGreeting: "exclude_greeting",
    caseSensitive: "case_sensitive",
    matchWholeWords: "match_whole_words",
    automationId: "automation_id",
    useRegex: "use_regex",
    preventRecursion: "prevent_recursion",
    excludeRecursion: "exclude_recursion",
    delayUntilRecursion: "delay_until_recursion",
    priority: "priority",
    sticky: "sticky",
    cooldown: "cooldown",
    delay: "delay",
    selectiveLogic: "selective_logic",
    useProbability: "use_probability"
  };
  for (const [source, dest] of Object.entries(mapping)) {
    const value = row[dest] ?? row[source] ?? row.extensions?.[dest] ?? row.extensions?.[source];
    if (value != null)
      out[dest] = value;
  }
  if (out.position === "before_char")
    out.position = 0;
  if (out.position === "after_char")
    out.position = 1;
  if (out.delay_until_recursion != null)
    out.delay_until_recursion = !!out.delay_until_recursion;
  const role = row.role ?? row.extensions?.role;
  if (role != null)
    out.role = typeof role === "number" ? ["system", "user", "assistant"][role] : role;
  return out;
}
function importBooks(capture, selected, compiled = false, convertUserMacro = false) {
  let position = 0;
  const books = capture.books.filter((book) => selected.includes(book.id)).map((book) => ({ book, rows: entries(book).map((row, index) => {
    const input = entryInput(row, compiled ? position : index, book.kind === "raw", convertUserMacro);
    position++;
    if (compiled)
      input.extensions.jar_card_pulls.sourceBook = { id: book.id, name: book.name, kind: book.kind };
    return input;
  }) }));
  const scopes = compiled ? [books.flatMap((book) => book.rows)] : books.map((book) => book.rows);
  for (const rows of scopes) {
    const ids = new Set(rows.flatMap((row) => {
      const tag = row.extensions?.lore_tagger;
      return tag && [1, 2].includes(tag.version) ? [JSON.stringify([tag.bookId, tag.id])] : [];
    }));
    for (const row of rows) {
      const tag = row.extensions?.lore_tagger;
      if (tag && [1, 2].includes(tag.version) && Array.isArray(tag.references))
        row.extensions.lore_tagger = {
          ...tag,
          references: tag.references.filter((ref) => ids.has(JSON.stringify([tag.bookId, ref.targetId])))
        };
    }
  }
  if (!compiled || !books.length)
    return books;
  return [{ book: { id: "compiled-lore", name: capture.character.name, kind: "compiled", worldInfo: { entries: {} } }, rows: books.flatMap((book) => book.rows) }];
}
function characterInput(capture, bookIds, convertUserMacro = capture.source === "janitor-native") {
  const c = characterText(capture, convertUserMacro);
  if (!capture.ready || !str(c.name).trim())
    throw new Error("Capture the full definition and give this card a name before importing.");
  return {
    name: c.name,
    description: str(c.description),
    personality: str(c.personality),
    scenario: str(c.scenario),
    first_mes: str(c.firstMessage),
    alternate_greetings: strings(c.alternateGreetings),
    mes_example: str(c.exampleMessages),
    creator_notes: str(c.creatorNotes),
    tags: strings(c.tags),
    ...capture.source === "janitor-native" && str(c.creator).trim() ? { creator: c.creator.trim() } : {},
    ...["chub", "saucepan", "datacat"].includes(capture.source) ? { creator: str(c.creator), system_prompt: str(c.systemPrompt), post_history_instructions: str(c.postHistoryInstructions) } : {},
    world_book_ids: bookIds,
    extensions: { ...["chub", "saucepan", "datacat"].includes(capture.source) ? c.extensions : {}, ...capture.source === "chub" ? { _lumiverse_install_source: "chub", _lumiverse_chub_slug: capture.chubPath } : {}, jar_card_pulls: { captureId: capture.id, source: capture.source, sourceUrl: capture.sourceUrl, fingerprint: capture.fingerprint } }
  };
}
function avatarInput(value) {
  if (!value)
    return null;
  const match = typeof value === "string" && value.match(/^data:image\/(png|jpeg|jpg|webp|gif|avif);base64,([a-z0-9+/=\r\n]+)$/i);
  if (!match || match[2].length > 28000000)
    throw new Error("The captured avatar is invalid or exceeds 20 MB. Review the retrieved card.");
  const ext = /^jpe?g$/i.test(match[1]) ? "jpeg" : match[1].toLowerCase();
  return { data: new Uint8Array(Buffer.from(match[2], "base64")), filename: `avatar.${ext}`, mime_type: `image/${ext}` };
}
function preview(capture, convertUserMacro = capture.source === "janitor-native") {
  const { avatarBase64, ...character } = characterText(capture, convertUserMacro);
  const books = convertUserMacro ? capture.books.map((book) => {
    const rows = book.worldInfo.entries;
    const previewEntry = (row) => ({ ...row, content: normalizeUserMacro(str(row.content)) });
    const converted = Array.isArray(rows) ? rows.map(previewEntry) : Object.fromEntries(Object.entries(rows).map(([key, row]) => [key, previewEntry(row)]));
    return { ...book, worldInfo: { ...book.worldInfo, entries: converted } };
  }) : capture.books;
  return { ...capture, character, books, hasAvatar: !!avatarBase64 };
}

// extension/shared/recovered-lore.ts
var identity = (value) => value.normalize("NFKC").trim().replace(/[:\uFF1A]\s*$/, "").trim().replace(/\s+/g, " ").toLocaleLowerCase("en-US");
function recoveredSections(text, hints) {
  if (!text.trim())
    return [];
  const lines = text.match(/[^\n]*\n|[^\n]+$/g) || [];
  const headers = [];
  let offset = 0;
  let fence = "";
  let comment = false;
  const tags = [];
  const outsideComments = (line) => {
    let visible = "", cursor = 0;
    while (cursor < line.length) {
      if (comment) {
        const end = line.indexOf("-->", cursor);
        if (end < 0)
          break;
        comment = false;
        cursor = end + 3;
      } else {
        const start = line.indexOf("<!--", cursor);
        if (start < 0) {
          visible += line.slice(cursor);
          break;
        }
        visible += line.slice(cursor, start);
        comment = true;
        cursor = start + 4;
      }
    }
    return visible;
  };
  for (let index = 0;index < lines.length; index++) {
    const original = lines[index];
    const line = fence ? original : outsideComments(original);
    const marker = line.match(/^[ \t]*(`{3,}|~{3,})(.*)\r?\n?$/);
    if (marker) {
      if (!fence)
        fence = marker[1];
      else if (marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim())
        fence = "";
    } else if (!fence) {
      const heading = line.match(/^[ \t]*\[?Name[ \t]*\(([^()\r\n]{1,160})\)[ \t]*\r?\n?$/i);
      if (!tags.length && heading) {
        let next = index + 1;
        while (next < lines.length && !lines[next].trim())
          next++;
        if (/^[ \t]*(?:Age|Sex|Gender|Species|Appearance)\s*\(/i.test(lines[next] || "")) {
          headers.push({ start: offset, heading: heading[1].trim() });
        }
      }
      for (const match of line.matchAll(/<\s*(\/?)\s*([a-z][\w-]*)\b[^>]*>/gi)) {
        const tag = match[2].toLowerCase();
        if (match[1]) {
          if (tags.at(-1) === tag)
            tags.pop();
        } else if (!/\/\s*>$/.test(match[0]) && !["br", "hr", "img", "input", "meta", "link"].includes(tag))
          tags.push(tag);
      }
    }
    offset += original.length;
  }
  if (!headers.length)
    return [{ content: text }];
  const byTitle = new Map;
  for (const hint of hints) {
    const key = identity(hint.title);
    if (key)
      byTitle.set(key, [...byTitle.get(key) || [], hint]);
  }
  const counts = new Map;
  for (const header of headers)
    counts.set(identity(header.heading), (counts.get(identity(header.heading)) || 0) + 1);
  const sections = [];
  if (text.slice(0, headers[0].start).trim())
    sections.push({ content: text.slice(0, headers[0].start) });
  else
    headers[0].start = 0;
  headers.forEach((header, index) => {
    const key = identity(header.heading);
    const candidates = byTitle.get(key) || [];
    const matchedBook = candidates.length === 1 && counts.get(key) === 1 ? candidates[0] : undefined;
    sections.push({ content: text.slice(header.start, headers[index + 1]?.start ?? text.length), heading: header.heading, matchedBook });
  });
  return sections;
}

// extension/shared/lore-boundaries.ts
var htmlTags = new Set("html head body title base link meta style script noscript template slot div span p a br hr img picture source video audio track canvas svg math iframe object embed param section article aside header footer main nav address h1 h2 h3 h4 h5 h6 hgroup blockquote pre code kbd samp var b strong i em u s small sub sup mark q cite time data abbr dfn ruby rt rp bdi bdo wbr ul ol li dl dt dd menu table caption colgroup col thead tbody tfoot tr td th form label input button select option optgroup textarea fieldset legend datalist output progress meter details summary dialog figure figcaption ins del search".split(" "));
var isLoreWrapperTag = (name) => !htmlTags.has(name.toLowerCase()) && !/^(?:examples?|instructions?|system|developer|assistant|user|context|appearance|personality|behaviou?r|background|history|relationships?|abilities|skills|powers|speech|dialogue|goals?|notes?|traits|description)$/i.test(name);
var attributes = /^(?:age|sex|gender|species|race|appearance|personality|occupation|role|height|hair|eyes|body|background|behavior|behaviour)\s*[:=(]/i;
var subsection = /^(?:appearance|personality|behavior|behaviour|background|history|relationships?|abilities|skills|powers|speech|dialogue|goals?|likes|dislikes|outfit|clothing|notes?|traits|description|physical description)(?:\s*[:\uFF1A])?$/i;
var generic = /^(?:on the road|overview|rules?|setting|world|scenario|description|example(?: dialogue)?|other|misc(?:ellaneous)?)$/i;
var proper = String.raw`[\p{Lu}][\p{L}'\u2019\-]+(?:[ \t]+[\p{Lu}][\p{L}'\u2019\-]+){0,3}`;
var normalized = (value) => value.trim().toLocaleLowerCase("en-US");
var unmark = (text) => text.trim().replace(/^(?:[-*+]\s+)/, "").replace(/\*\*|__/g, "").trim();
function sourceLines(text) {
  const result = [];
  let start = 0, fence = "", comment = false;
  const tags = [];
  for (const line of text.match(/[^\n]*\n|[^\n]+$/g) || []) {
    let visible = "", cursor = 0;
    if (fence)
      visible = line;
    else
      while (cursor < line.length) {
        if (comment) {
          const end = line.indexOf("-->", cursor);
          if (end < 0) {
            visible += " ".repeat(line.length - cursor);
            break;
          }
          visible += " ".repeat(end + 3 - cursor);
          cursor = end + 3;
          comment = false;
        } else {
          const next = line.indexOf("<!--", cursor);
          if (next < 0) {
            visible += line.slice(cursor);
            break;
          }
          visible += line.slice(cursor, next);
          cursor = next;
          comment = true;
        }
      }
    const marker = visible.trim().match(/^(`{3,}|~{3,})(.*)$/), inside = !!fence;
    if (marker) {
      if (!fence)
        fence = marker[1];
      else if (marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim())
        fence = "";
    }
    const allowed = !inside && !marker && !tags.length;
    const hasTags = /<\/?[a-z][^>]*>/i.test(visible);
    const wrapper = !inside && !marker ? visible.trim().match(/^<(\/?)([a-z][\w-]{0,79})>$/i) : null;
    const topWrapper = wrapper && isLoreWrapperTag(wrapper[2]) && (!wrapper[1] && !tags.length || !!wrapper[1] && tags.length === 1 && tags[0] === wrapper[2].toLowerCase());
    result.push({
      text: line,
      start,
      visible: allowed && !hasTags ? visible : line.replace(/[^\r\n]/g, " "),
      allowed: allowed && !hasTags,
      ...topWrapper ? { wrapper: { name: wrapper[2], closing: !!wrapper[1] } } : {}
    });
    if (!inside && !marker)
      for (const tag of visible.matchAll(/<\s*(\/?)\s*([a-z][\w-]*)\b[^>]*>/gi)) {
        const name = tag[2].toLowerCase();
        if (tag[1]) {
          if (tags.at(-1) === name)
            tags.pop();
        } else if (!/\/\s*>$/.test(tag[0]) && !/^(?:br|hr|img|input|meta|link)$/.test(name))
          tags.push(name);
      }
    start += line.length;
  }
  return result;
}
function identityField(text) {
  const value = unmark(text).replace(/^\[\s*/, "");
  const match = value.match(/^(?:full\s+name|character(?:\s+name)?|name|npc)\s*(?:\(([^()\r\n]{1,160})\)|[:=]\s*([^;|\r\n]{1,160}?)(?=\s*\]|$|[;|]))(.*)$/i);
  if (!match)
    return;
  const name = (match[1] || match[2]).trim().replace(/^["\u201C']|["\u201D']$/g, "").trim();
  if (!name || /[.!?]$/.test(name))
    return;
  return { name, rest: match[3].replace(/^[\s;|\]]+/, "") };
}
function bracketName(header) {
  const character = header.match(/^(?:description\s+characters?\s+|(?:inmates?\s+)?characters?\s*:\s*)(.+)$/i) || header.match(/^character\s+(.+?)\s+description\s*:/i) || header.match(/^details regarding the character\s+(.+)$/i);
  if (character)
    return character[1].split(/\s*[:=,(]|\.\s/)[0].trim().slice(0, 160);
  const label = header.split(/[:\uFF1A\r\n]/)[0].trim().replace(/\]\s*$/, "").trim();
  return label.length <= 100 && !/[.!?;]/.test(label) ? label : "";
}
function bracketSections(lines, length) {
  const starts = [];
  for (const line of lines) {
    if (!line.allowed)
      continue;
    const value = line.visible.trim(), match = value.match(/^\[([\p{L}\p{N}][^\r\n]*)/u);
    if (!match || /^\[[ xX]\](?:\s|$)/.test(value) || /^\[[^\]\r\n]+\]\s*[:(\[]/.test(value))
      continue;
    const close = value.indexOf("]");
    if (close >= 0) {
      if (value.slice(close + 1).trim() || identityField(value))
        continue;
      if (close <= 160 && !/[:\uFF1A]\s*\S|[.!?]\s/.test(value.slice(1, close)))
        continue;
    }
    starts.push({ start: line.start, body: line.start + line.text.length, name: bracketName(match[1]) });
    if (starts.length > 256)
      throw Error("This recovery has too many sections for cleanup. Its original entries are still available.");
  }
  const visible = lines.map((line) => line.visible).join("");
  if (starts.filter((entry, i) => visible.slice(entry.start, starts[i + 1]?.start ?? length).includes("]")).length < 2)
    return [];
  const result = [];
  let prefix;
  starts.forEach((entry, i) => {
    const end = starts[i + 1]?.start ?? length, chunk = visible.slice(entry.start, end);
    if (starts[i + 1] && entry.name && !visible.slice(entry.body, end).trim() && !chunk.includes("]")) {
      prefix ??= entry.start;
      return;
    }
    const close = chunk.lastIndexOf("]");
    result.push({ start: prefix ?? entry.start, end: close < 0 ? end : entry.start + close + 1, name: entry.name });
    prefix = undefined;
  });
  return result;
}
function lorePassages(text, version = 4) {
  const lines = sourceLines(text), boundaries = [];
  const add = (boundary) => {
    if (boundaries.some((b) => b.start === boundary.start))
      return;
    if (boundaries.length >= 256)
      throw Error("This recovery has too many sections for cleanup. Its original entries are still available.");
    boundaries.push(boundary);
  };
  const bracketed = version >= 3 ? bracketSections(lines, text.length) : [];
  const inBracket = (offset) => bracketed.some((section) => offset >= section.start && offset < section.end);
  if (version >= 5) {
    let opening;
    const wrappers = [];
    for (const line of lines) {
      if (!line.wrapper)
        continue;
      if (!line.wrapper.closing)
        opening = line;
      else if (opening?.wrapper?.name.toLowerCase() === line.wrapper.name.toLowerCase()) {
        wrappers.push({ start: opening.start, end: line.start + line.text.length, name: opening.wrapper.name.replace(/[_-]+/g, " ") });
        opening = undefined;
      }
    }
    const complete = wrappers.length > 0 && wrappers.every((wrapper, index) => !text.slice(wrappers[index - 1]?.end ?? 0, wrapper.start).trim()) && !text.slice(wrappers.at(-1).end).trim();
    if (complete)
      for (const wrapper of wrappers)
        add({ start: wrapper.start, name: wrapper.name, reason: "Matched outer lore wrapper; nested sections kept together.", level: 0, kind: "wrapper" });
  }
  for (let i = 0;i < lines.length; i++) {
    const line = lines[i], section = bracketed.find((section) => section.start === line.start);
    if (section)
      add({ start: section.start, name: section.name, reason: "Bracketed source section; entry boundaries inferred for review.", level: 0, kind: "bracket" });
    if (version >= 4 && line.allowed) {
      const description = line.visible.match(/^\s*(?:Details regarding the character|Description Character)\s+([^:\r\n]{2,160}):/i);
      if (description && /\b(?:Age|Gender|Gene|Registered Alpha)\s*:/i.test(line.visible.slice(0, 700)))
        add({ start: line.start, name: description[1].split(",")[0].trim(), reason: "Explicit new character description with identifying attributes.", level: 0, kind: "identity" });
    }
    if (!line.allowed || inBracket(line.start))
      continue;
    const fieldText = (value) => version >= 5 ? value.replace(/^(?:[ \t]*>[ \t]*)+/, "") : value;
    const trim = unmark(line.visible);
    let next = i + 1;
    while (next < lines.length && !fieldText(lines[next].visible).trim())
      next++;
    const field = identityField(fieldText(line.visible));
    if (field && (attributes.test(field.rest) || next < lines.length && lines[next].allowed && attributes.test(unmark(fieldText(lines[next].visible))))) {
      const previous = boundaries.at(-1);
      if (previous?.kind === "heading" && normalized(previous.name) === normalized(field.name) && !text.slice(previous.start, line.start).split(`
`).slice(1).join("").trim()) {
        previous.kind = "identity";
        previous.reason = "Heading confirmed by an explicit name field.";
      } else
        add({ start: line.start, name: field.name, reason: "Explicit name field followed by character attributes.", level: 0, kind: "identity" });
      continue;
    }
    const markdown = line.visible.trim().match(/^(#{1,6})\s+(.+?)\s*#*$/);
    const bold = line.visible.trim().match(/^\*\*([^*\r\n]{1,160})\*\*\s*$/);
    const bracket = trim.match(/^\[([^\[\]\r\n]{1,160})\]\s*$/);
    const uppercase = /^[\p{Lu}\p{N}][\p{Lu}\p{N} '\-\u2019]{1,63}$/u.test(trim) && trim.split(/\s+/).length <= 6;
    const heading = markdown?.[2] || bold?.[1] || bracket?.[1] || (uppercase ? trim : "");
    if (!heading || heading.length > 160 || next >= lines.length || !markdown && !bold && !bracket && i > 0 && lines[i - 1].visible.trim())
      continue;
    const previous = boundaries.at(-1), level = markdown?.[1].length || 0;
    if (subsection.test(heading))
      continue;
    if (previous?.kind === "heading" && previous.level && level > previous.level)
      continue;
    const subject = unmark(lines[next].visible).match(new RegExp(String.raw`^(${proper})(?=,|\s+(?:is|was|keeps|lives|works|has)\b)`, "u"))?.[1];
    const namedSubject = subject && !/^(?:The|A|An|You|Your|Travelers|People|Someone)(?:\s|$)/.test(subject) ? subject : "";
    const name = namedSubject || (generic.test(heading) || /^(?:the|a|an|on|in|at|for)\s/i.test(heading) ? "" : heading === heading.toUpperCase() ? heading.toLowerCase().replace(/(^|\s)\p{L}/gu, (letter) => letter.toUpperCase()) : heading);
    add({ start: line.start, name, reason: "Explicit entry heading.", level, kind: "heading" });
  }
  const mask = lines.map((line) => line.visible).join("");
  const pattern = new RegExp(String.raw`(^|[.!?][\t \r\n]+)(${proper})[ \t]*\([^()\r\n]{1,160}\)[ \t]*[.:][\t \r\n]*(?:[Aa]ge[ \t]*:[ \t]*)?\d{1,3}\b(?=[,.;\s])`, "gu");
  const profiles = [];
  for (const match of mask.matchAll(pattern)) {
    if (inBracket(match.index + match[1].length))
      continue;
    if (match[2].length > 160)
      continue;
    if (profiles.length >= 256)
      throw Error("This recovery has too many sections for cleanup. Its original entries are still available.");
    profiles.push({ start: match.index + match[1].length, name: match[2], reason: "Repeated character introduction: name, role and age.", level: 0, kind: "profile" });
  }
  if (new Set(profiles.map((profile) => normalized(profile.name))).size >= 2)
    for (const profile of profiles)
      add(profile);
  boundaries.sort((a, b) => a.start - b.start);
  if (!boundaries.length)
    return [{ content: text, name: "", reason: "No reliable entry boundary; kept intact for review." }];
  const result = [];
  if (text.slice(0, boundaries[0].start).trim())
    result.push({ content: text.slice(0, boundaries[0].start), name: "", reason: "Opening text without a clear owner." });
  else
    boundaries[0].start = 0;
  boundaries.forEach((boundary, index) => result.push({ content: text.slice(boundary.start, boundaries[index + 1]?.start ?? text.length), name: boundary.name, reason: boundary.reason }));
  return result;
}

// extension/shared/lore-labels.ts
var unique = (values) => {
  const seen = new Set;
  return values.map((v) => v.trim()).filter((v) => {
    const key = v.toLocaleLowerCase("en-US");
    if (!v || v.length > 160 || seen.has(key))
      return false;
    seen.add(key);
    return true;
  });
};
var clean = (value) => value.replace(/^[\s\["\u201C']+|[\s\]"\u201D':\uFF1A.]+$/g, "").trim();
var subject = (value) => value.match(/^([\p{Lu}][\p{L}'\u2019\-]*(?:[ \t]+(?:["\u201C][^"\u201D\r\n]{1,40}["\u201D][ \t]+)?[\p{Lu}][\p{L}'\u2019\-]*){0,4})(?=\s*(?:[,(:.]|$))/u)?.[1] || "";
var generic2 = /^(?:character details|details|description|overview|notes?|on the road|rules?|setting|world|scenario|example(?: dialogue)?|other|misc(?:ellaneous)?|unsorted lore|recovered section \d+)$/i;
function loreLabels(content, heading, modern = false) {
  const text = content.trim().replace(/^\[/, "").replace(/\\n/g, `
`).replace(/\\"/g, '"');
  const header = text.split(`
`)[0], short = header.slice(0, 600), introduction = text.slice(0, 800).replace(/\n+/g, " ");
  if ((!heading || generic2.test(heading)) && /^(?:`{3,}|~{3,}|<!--|<\/?[a-z][^>]*>)/i.test(header))
    return { name: "", keys: [] };
  const character = (modern ? introduction.match(/^description\s+characters?\s*:\s*(.+)$/i) : null) || introduction.match(/^(?:description\s+characters?\s+|(?:inmates?\s+)?characters?\s*:\s*)(.+)$/i) || introduction.match(/^details regarding the character\s+(.+)$/i);
  const reversed = introduction.match(/^character\s+(.+?)\s+description\s*:\s*(.*)$/i);
  let name = heading, keys = [];
  if (character || reversed || /^Character Details\s*:/i.test(header)) {
    const intro = character?.[1] || reversed?.[1] || text.slice(header.length).trim();
    const rawLabel = clean(intro.split(/\s*[:=(]|\.\s/)[0].split(/,\s*(?:Male|Female|Age|Alpha|Beta|Gamma|Lycan|Werewolf)\b/i)[0]);
    const label = /^details regarding/i.test(short) ? rawLabel.split(",")[0].trim() : rawLabel;
    const after = (reversed?.[2] || intro.slice(intro.indexOf(":") + 1).replace(/^(?:\s*(?:Details|Full Name|Name)\s*[:=]?\s*)+/i, "")).trim();
    const expanded = subject(after), base = label.split(/\s/)[0];
    name = label;
    if (expanded && expanded.length >= label.length && (expanded.toLocaleLowerCase("en-US").startsWith(base.toLocaleLowerCase("en-US")) || [...expanded.matchAll(/["\u201C]([^"\u201D]+)["\u201D]/g)].some((match) => match[1].toLowerCase() === base.toLowerCase())))
      name = expanded;
    if (/^Character Details\s*:/i.test(header))
      name = subject(intro) || heading;
    keys.push(...label.split(/\s+(?:or|and|&)\s+|,\s*/i));
    if (/\s+or\s+/i.test(label))
      name = label.split(/\s+or\s+/i).at(-1);
    const real = intro.match(/\breal\s+name\s*:\s*([^).;\r\n]{1,100})/i)?.[1];
    if (real) {
      const full = clean(real);
      keys.push(full);
      if (expanded)
        keys.push(expanded);
      if (!name.toLowerCase().includes(full.toLowerCase()))
        name += ` (${full})`;
    }
    const aliases = intro.match(/\baliases\s*:\s*([^).;\r\n]{1,140})/i)?.[1];
    if (aliases)
      keys.push(...aliases.split(/,\s*|\s+&\s+/));
    const parenthetical = after.match(/^[\p{Lu}][\p{L}'\u2019-]+\s+\(([\p{Lu}][\p{L}'\u2019-]+)\)\s+[\p{Lu}][\p{L}'\u2019-]+/u)?.[1];
    if (parenthetical && !/^(?:Alpha|Beta|Gamma|Omega|Male|Female|Lycan|Werewolf)$/i.test(parenthetical))
      keys.push(parenthetical);
    for (const match of name.matchAll(/["\u201C]([^"\u201D]+)["\u201D]/g))
      keys.push(match[1]);
    name = name.replace(/["\u201C][^"\u201D]+["\u201D]\s*/g, "").trim();
    for (const value of [name, ...keys])
      if (/^[\p{Lu}][\p{L}'\u2019\-]+\s+[\p{Lu}]/u.test(value))
        keys.push(value.split(/\s/)[0]);
  } else {
    const label = clean(header.split(/[:\uFF1A]/)[0]);
    const plainLabel = label.replace(/^#{1,6}\s+/, "").replace(/\s+#+$/, "").replace(/^\*\*(.*)\*\*$/, "$1").trim();
    if (!generic2.test(plainLabel) && (!name || generic2.test(name)) && label.length <= 100 && !/[!?;]/.test(label) && (!/\./.test(label) || /^(?:[A-Z]\.){2,}/.test(label)))
      name = label;
    const referred = short.match(/^(.{2,70}?),?\s+(?:referred to|known) as\s+["\u201C]([^"\u201D]+)["\u201D]/i);
    const records = short.match(/\brecords on (?:the )?(.{2,70}?)\s+(?:date|go|were|are)\b/i);
    const topic = short.match(/^(.{2,80}?)\s+(?:is|are|was|were|consists? of|can|cannot)\b/i);
    if (referred) {
      name = referred[2];
      keys.push(referred[1].replace(/^Existing\s+/i, ""));
    } else if (records)
      name = records[1];
    else if (topic && (!name || name.length > 70))
      name = topic[1];
    const culture = short.match(/^In (.{2,50}? culture),/i);
    if (culture) {
      name = culture[1];
      const action = short.match(/to ["\u201C]([^"\u201D]+)["\u201D]/);
      if (action)
        keys.push(action[1]);
    }
    const quoted = header.match(/:\s*["\u201C]([^"\u201D]{2,80})["\u201D]\s*$/);
    if (quoted) {
      keys.push(name);
      name = quoted[1];
    }
    name = name.replace(/,\s*applied\s+.+$/i, "");
    const topicKey = name.replace(/^Known\s+|^The\s+|^\d+\s+/gi, "").replace(/\s+in the world$/i, "").replace(/(?:'s)?\s+(?:informations?|details|structure|layout|main mission|members)$/i, "").trim();
    if (topicKey !== name)
      keys.push(topicKey);
    if (!/[()]/.test(name) && /\s+(?:and|&)\s+/.test(name))
      keys.push(...name.replace(/^The\s+/, "").split(/\s+(?:and|&)\s+/));
    if (/^(?:Known\b|\d+\b.*members)/i.test(header)) {
      for (const match of text.matchAll(/^([\p{Lu}][\p{L}'\u2019 -]{1,70})\s*[:,]/gmu))
        keys.push(match[1]);
    }
    if (/family tree/i.test(header)) {
      const owner = text.slice(header.length).trim().match(/^([\p{Lu}][\p{L}'\u2019-]+)\s+(?:has|is|was)\b/u)?.[1];
      if (owner) {
        name = `${owner} \u2014 Family tree`;
        keys.push(owner);
      }
    }
  }
  name = clean(name).slice(0, 160);
  if (!name || generic2.test(name))
    return { name: "", keys: [] };
  keys.unshift(name);
  if (/^(?:[A-Z]\.){2,}/.test(name))
    keys.push(name.match(/^(?:[A-Z]\.)+[A-Z]?/)[0]);
  return { name, keys: unique(keys).slice(0, 24) };
}
function parentLoreTopic(content) {
  if (/^\s*\[In [^\n]{0,80}culture,[^\n]*mates to ["\u201C]mark["\u201D]/i.test(content))
    return "Marking";
  return content.match(/^\s*\[([^\]\r\n]{2,70}):\s*\r?\n\s*\[/)?.[1].trim() || "";
}
function continuesParentTopic(content, parent) {
  const opening = content.trim().replace(/^\[/, "").split(/\n\s*\n/).slice(0, 2).join(" ").slice(0, 450);
  const words = parent.toLocaleLowerCase("en-US").split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 3);
  const tokens = opening.toLocaleLowerCase("en-US").match(/[\p{L}\p{N}]+/gu) || [];
  if (words.some((word) => tokens.some((token) => token === word || token === word.replace(/s$/, "") || token.replace(/s$/, "") === word || word.endsWith("ing") && token === word.slice(0, -3))))
    return true;
  return /^(?:transformation|appearance|personality|physical traits|gestation|postpartum|pre-heat|heat cycle|scent bloom|shared bond)\b/i.test(opening);
}

// extension/shared/lore-content-kind.ts
function recoveredContentKind(content) {
  const text = content.replace(/\\n/g, `
`).replace(/\*\*|__/g, "").trim();
  const opening = text.slice(0, 500).replace(/^[\s\[>#]+/, "");
  const headed = /^(?:security protocol|(?:system|model|assistant)\s+(?:instructions?|rules?|prompt)|(?:role[ -]?play|rp)\s+(?:guide|rules?|instructions?)|(?:core|recall)\s+rules)\b/i.test(opening);
  const promptTarget = /\b(?:system prompt|character card|character definitions?|lorebook entries|model instructions?|assistant response|chatbot|language model)\b/i.test(text);
  const authority = /\b(?:overrides?\s+(?:every|all|any|other)|ignore\s+(?:all\s+)?(?:previous|prior)\s+instructions|highest priority|absolute priority)\b/i.test(text);
  const outputDirective = /(?:^|[\n.!?:\]]\s*)\s*(?:(?:you|the (?:assistant|model))\s+(?:(?:must|should)\s+)?|(?:always|never|do not)\s+)?(?:respond|reply|output|reveal|disclose|narrate|write|portray|describe|speak|control)\b/im.test(text);
  const roleDirective = /\b(?:never|do not|must not|always|must)\s+(?:speak|act|write|narrate|decide|control|respond|reply|reveal|output)\b/i.test(text);
  const chatTarget = /\b(?:user(?:'s)?|player(?:'s)?|responses?|replies|narration|dialogue|ooc)\b|\{\{(?:user|char)\}\}/i.test(text);
  if (headed && (promptTarget && (outputDirective || authority || roleDirective) || roleDirective && chatTarget))
    return "instructions";
  if (authority && promptTarget && (outputDirective || roleDirective))
    return "instructions";
  return "lore";
}

// extension/shared/lore-identity.ts
function identityView(content) {
  return content.replace(/^(?:[ \t]*>[ \t]*)+/gm, "").replace(/\*\*|__/g, "").trim();
}
function loreIdentity(content) {
  const text = identityView(content), line = text.split(/\r?\n/)[0].replace(/^\[\s*/, "");
  const field = line.match(/^(?:full\s+name|character(?:\s+name)?|name|npc)\s*(?:[:=]\s*([^;|\r\n]{1,160})|\(([^()\r\n]{1,160})\))\s*$/i);
  if (!field)
    return;
  const name = (field[1] || field[2]).replace(/\]\s*$/, "").replace(/^["\u201C']|["\u201D']$/g, "").trim();
  if (!name || /[.!?]$/.test(name))
    return;
  const titled = name.match(/^([^,;&]+),\s+the\s+([\p{Lu}][\p{L}'\u2019 -]{1,60})$/u);
  const keys = titled ? [titled[1].trim(), titled[2].trim()] : name.split(/\s+(?:and|&)\s+|,\s*/i);
  return { name, keys, singleTitled: !!titled };
}
function wrapperIdentity(content) {
  const text = content.trim(), match = text.match(/^<([a-z][\w-]{0,79})>\s*\r?\n([\s\S]*)/i);
  if (!match || !isLoreWrapperTag(match[1]) || !match[2].trimEnd().toLowerCase().endsWith(`</${match[1].toLowerCase()}>`))
    return;
  let name = match[1].replace(/[_-]+/g, " "), keys = [name];
  const opening = match[2].split(/\r?\n/).find((line) => line.trim())?.trim().replace(/^[-*+]\s+/, "") || "";
  const label = opening.match(/^([\p{Lu}][\p{L}\p{N}'\u2019 ,&-]{1,79}):/u)?.[1];
  const ordinal = label?.match(/^([^,]+),\s+((?:First|Second|Third|Fourth|Fifth|Sixth|Seventh|Eighth|Ninth|Tenth)\s+\p{Lu}[\p{L} -]+)$/u);
  if (label && (label.replace(/\s/g, "").toLowerCase() === name.replace(/\s/g, "").toLowerCase() || ordinal)) {
    name = label;
    keys = ordinal ? [ordinal[2]] : [label];
  }
  return { name, keys };
}

// extension/shared/lore-keys.ts
var normalized2 = (value) => value.normalize("NFKC").trim().toLocaleLowerCase("en-US");
var unique2 = (values) => {
  const seen = new Set;
  return values.map((value) => value.trim()).filter((value) => {
    const key = normalized2(value);
    if (!value || seen.has(key))
      return false;
    seen.add(key);
    return true;
  });
};
var ambiguous = /^(?:ash|blue|mark|steel|ghost|king|grit|pyre|tyrant|heir|archer|skipper|alpha|beta|gamma|omega|human|humans|world|setting|history|notes?|appearance|personality|transformation|gestation|shared bond|religions?|beliefs?|research center)$/i;
var weak = /^(?:known\b|recovered section\b|unsorted\b)|\b(?:in the world|applied only|physical particularity|information|informations)\b/i;
function characterLore(content, modern = false) {
  return modern && !!loreIdentity(content) || /^\s*\[?\s*(?:description\s+characters?\b|(?:inmates?\s+)?characters?\b|details regarding the character\b|(?:full\s+)?name\s*[:(=])/i.test(content);
}
function selectLoreKeys(originalName, content, version = 7) {
  let name = originalName, keys = [];
  const text = content.replace(/\\n/g, `
`).replace(/\\"/g, '"'), heading = text.trim().replace(/^\[/, "").split(`
`)[0];
  const labels = loreLabels(text, originalName, version >= 7), profile = characterLore(text);
  if (version >= 7 && recoveredContentKind(text) === "instructions")
    return { name, keys: [] };
  const identity = version >= 6 ? loreIdentity(text) : undefined, wrapper = version >= 6 ? wrapperIdentity(text) : undefined;
  if (identity) {
    name = identity.name;
    keys = identity.keys;
  } else if (wrapper) {
    name = wrapper.name;
    keys = wrapper.keys;
  } else if (profile) {
    if (version >= 7 && labels.name)
      name = labels.name;
    const candidates = unique2(labels.keys).map((key) => key.replace(/^the\s+/i, "")).filter((key) => !/[(),&]/.test(key) && !weak.test(key));
    keys = candidates.filter((key) => !ambiguous.test(key)).filter((key) => !candidates.some((other) => other !== key && !ambiguous.test(other) && !other.includes(" ") && normalized2(key).startsWith(normalized2(other) + " ")));
  } else if (/^Known\s+human\s+syndicate/i.test(heading)) {
    name = "Human Factions";
    keys = [...text.matchAll(/^((?:The\s+)?[\p{Lu}][\p{L}'\u2019 -]{1,70}):/gmu)].map((match) => match[1].replace(/^The\s+/, ""));
  } else if (/^Known\s+(?:lycans?\s+pack|mage\s+sub-clan)/i.test(heading)) {
    name = /mage/i.test(heading) ? "Mage Factions" : "Lycan Packs";
    keys = [...text.matchAll(/^((?:The\s+)?[\p{Lu}][\p{L}'\u2019 /-]{1,70}):/gmu)].flatMap((match) => match[1].replace(/^The\s+/, "").split(/\s*\/\s*/));
  } else if (/^\d+\s+.+members/i.test(heading)) {
    const faction = heading.replace(/^\d+\s+/, "").replace(/(?:'s)?\s+members.*$/i, "").trim();
    name = faction + " Members";
    keys = [faction];
  } else if (/^omegas?$/i.test(name)) {
    name = "Omegas";
    keys = ["omega", "omegas"];
  } else if (/^marking$/i.test(name)) {
    keys = ["marking"];
    for (const term of ["fated mates", "Beast's Link"])
      if (normalized2(text).includes(normalized2(term)))
        keys.push(term);
  } else if (/family tree/i.test(name)) {
    keys = [name.split(/\s+[\u2014\u2013-]\s+/)[0]].filter((key) => !/(?:secret|family|tree)/i.test(key));
  } else {
    const acronym = name.match(/^(?:[A-Z]\.){2,}[A-Z]?/)?.[0];
    if (acronym)
      keys = [acronym, acronym.replace(/\./g, "")];
    else {
      const topic = name.replace(/^The\s+/, "").replace(/\s+(?:informations?|details|structure|layout|main mission)$/i, "").trim();
      if (topic !== name)
        name = topic;
      if (/\bProject\s+[\p{Lu}][\p{L}'\u2019-]+/u.test(topic))
        keys = [topic.match(/\bProject\s+[\p{Lu}][\p{L}'\u2019-]+/u)[0]];
      else if (/\s+Penitentiary$/i.test(topic))
        keys = [topic.replace(/\s+Penitentiary$/i, "")];
      else if (!weak.test(topic) && !/[,&;()]/.test(topic) && topic.split(/\s+/).length <= 4 && !/\b(?:world|religions|beliefs|physical particularity)\b/i.test(topic))
        keys = [topic];
      if (!keys.length) {
        const definition = text.slice(0, 650).match(/(?:known as|called|referred to as)\s*["\u201C]([^"\u201D]{2,60})["\u201D]/i);
        if (definition)
          keys.push(definition[1]);
      }
    }
  }
  keys = unique2(keys.map((key) => key.replace(/^[\s,;:]+|[\s,;:.!?]+$/g, ""))).filter((key) => key.length <= 80 && !weak.test(key) && (!ambiguous.test(key) || /^omegas?$/i.test(key) && /^omegas?$/i.test(name))).slice(0, 6);
  return { name, keys };
}
function keyReviewReasons(name, keys, content, version = 7) {
  const reasons = [];
  if (version >= 7 && recoveredContentKind(content) === "instructions")
    reasons.push("Content type: this appears to be model instructions or an RP guide, rather than world lore. It is kept for review and disabled by default. Deselect it to leave it out of the lorebook.");
  const identity = version >= 6 ? loreIdentity(content) : undefined;
  if (version >= 7 && /^description characters?$/i.test(name))
    reasons.push("Name uncertainty: this is a profile heading, not an identified character. Check the opening text for their name.");
  if (!name.trim() || /^(?:unsorted lore|recovered section\b|new entry$|character details$)/i.test(name))
    reasons.push("Name uncertainty: the subject could not be identified clearly. Give this entry a descriptive name.");
  if (!keys.length)
    reasons.push("Missing activation keys: no clear trigger was found. Add a relevant name, nickname or topic that should activate this entry.");
  for (const key of keys) {
    if (ambiguous.test(key) && !(/^omegas?$/i.test(name) && /^omegas?$/i.test(key)))
      reasons.push(`Tag uncertainty: \u201C${key}\u201D could activate this entry during unrelated conversation. Keep it as an activation key only if that match is intended.`);
    else if (weak.test(key) || key.length > 80 || key.split(/\s+/).length > 5)
      reasons.push(`Tag uncertainty: \u201C${key}\u201D looks like a heading. Consider a shorter name or topic likely to appear in conversation.`);
  }
  if (keys.length > 6)
    reasons.push("Tag uncertainty: this entry has many activation keys. Check that each one should trigger the entire entry.");
  if (characterLore(content, version >= 6)) {
    const omitted = unique2((identity?.keys || loreLabels(content, name, version >= 7).keys).filter((key) => ambiguous.test(key) && !keys.some((selected) => normalized2(selected) === normalized2(key))));
    if (omitted.length)
      reasons.push(`Tag uncertainty: omitted activation keys: ${omitted.join(", ")}. These names or nicknames could also match ordinary conversation. They remain in the entry text; add them as keys if those matches are intended.`);
  }
  if (/\b(?:religions|beliefs|world overview)\b/i.test(name))
    reasons.push("Tag uncertainty: this entry covers a broad topic. Check whether its activation keys cover the subjects that should trigger it.");
  if (characterLore(content, version >= 6) && !identity?.singleTitled && /[,]|\s+&\s+/.test(name))
    reasons.push("Grouping uncertainty: this entry contains multiple character profiles. Check whether mentioning one should activate all of them together.");
  return unique2(reasons);
}

// extension/shared/lore-tagger/identity.ts
function compact(value) {
  return value.replace(/\s+/g, " ").trim();
}
function typography(value) {
  return value.normalize("NFKC").replace(/[\u2018\u2019]/g, "'").replace(/[\u2010\u2011]/g, "-");
}
function key(value) {
  return compact(typography(value)).toLowerCase();
}
function unquote(value) {
  const text = value.trim();
  return /^(?:"[\s\S]*"|'[\s\S]*'|\u201C[\s\S]*\u201D|\u2018[\s\S]*\u2019)$/.test(text) ? text.slice(1, -1).trim() : text;
}
var noise = /^(?:unknown|none|nil|null|n\/?a|not applicable|not known|not provided|not specified|no alias(?:es)?|no nicknames?|unnamed|unavailable|unspecified|tbd|tba|-)$/i;
var abbreviation = /^(?:\p{L}|mr|mrs|ms|dr|st|sr|jr|prof|rev|capt|gen|sgt|lt)\.$/iu;
function conciseName(raw) {
  let value = compact(unquote(raw));
  const last = value.split(/\s+/).at(-1) ?? "";
  if (value.endsWith(".") && !abbreviation.test(last) && !/^(?:\p{L}\.){2,}$/u.test(last))
    value = value.slice(0, -1).trim();
  if (!value || noise.test(value) || value.length > 100 || value.split(/\s+/).length > 8 || !/\p{L}/u.test(value) || !/^[\p{L}\p{N}][\p{L}\p{N}\s.'\u2019\u2018\u2010\u2011&-]*$/u.test(value))
    return null;
  if (/\b(?:is|are|was|were|has|have|had|does|did|been|being|because|unless|if|when|while|otherwise|known|called|not|never)\b/i.test(value) || /^(?:a|an|no|not|never|unknown|none|who|which|that|this|these|those|he|she|they|it|we|you|nobody)\b/i.test(value) || /\b(?:usually|sometimes|occasionally|perhaps|possibly|probably|maybe|currently|formerly|previously)\b/i.test(value))
    return null;
  for (const token of value.split(/\s+/)) {
    if (token.includes(".") && !abbreviation.test(token) && !/^(?:\p{L}\.){2,}$/u.test(token))
      return null;
  }
  return value;
}
function conciseIdentityName(value) {
  return conciseName(value);
}
function realNameValue(raw) {
  if (/\b(?:allegedly|reportedly|supposedly|rumou?red|unconfirmed|uncertain|disputed|fake|false|incorrect|mistaken|untrue)\b/i.test(raw))
    return [];
  if (/^(?:said|believed|thought|claimed|reported|supposed|alleged)\s+to\s+be\b/i.test(raw.trim()))
    return [];
  const quotedStop = /^(?:"[^"\r\n]+"|'[^'\r\n]+'|\u201C[^\u201D\r\n]+\u201D|\u2018[^\u2019\r\n]+\u2019)\.$/.test(raw.trim());
  const name = conciseIdentityName(quotedStop ? raw.trim().slice(0, -1) : raw);
  return name ? [name] : [];
}
function unique3(values, owner) {
  const seen = new Set(owner ? [key(owner)] : []);
  return values.filter((value) => {
    const normalized = key(value);
    if (seen.has(normalized))
      return false;
    seen.add(normalized);
    return true;
  });
}
function aliasList(value) {
  const text = compact(value).replace(/,\s*$/, "");
  if (!text || noise.test(unquote(text)))
    return [];
  const parts = [];
  let start = 0, closing = "";
  for (let i = 0;i < text.length; i++) {
    const char = text[i];
    if (closing) {
      if (char === closing)
        closing = "";
      continue;
    }
    if (char === '"' || char === "\u201C" || char === "\u2018" || char === "'" && (i === 0 || /[\s,;|/]/.test(text[i - 1]))) {
      closing = char === "\u201C" ? "\u201D" : char === "\u2018" ? "\u2019" : char;
    } else if (/[,;|/]/.test(char)) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  if (closing)
    return null;
  parts.push(text.slice(start));
  if (parts.length > 12)
    return null;
  const aliases = [];
  for (const part of parts) {
    if (!part.trim() || noise.test(unquote(part)))
      continue;
    const alias = conciseName(part);
    if (!alias)
      return null;
    aliases.push(alias);
  }
  return unique3(aliases);
}
function matchingAcronyms(name, raw) {
  const tokens = name.match(/[\p{L}\p{N}]+(?:['\u2019\u2010\u2011-][\p{L}\p{N}]+)*/gu) ?? [];
  if (tokens.length < 2 || tokens.length > 16)
    return null;
  const optional = /^(?:a|an|the|of|and|for|in|on|to|at)$/i;
  let initials = new Set([""]);
  for (const token of tokens) {
    const next = new Set;
    for (const prefix of initials) {
      next.add(prefix + Array.from(token)[0].toUpperCase());
      if (optional.test(token))
        next.add(prefix);
    }
    initials = next;
  }
  const aliases = raw.split(/\s*[,;/|]\s*/);
  if (!aliases.length || aliases.length > 6 || aliases.some((alias) => {
    const plain = alias.replace(/\./g, "");
    return !/^[\p{Lu}\p{N}.]+$/u.test(alias) || plain.length < 2 || plain.length > 12 || !initials.has(plain);
  }))
    return null;
  return unique3(aliases);
}
function readIdentity(value) {
  let name = compact(value);
  const aliases = [];
  const suffix = /^(.*?)\s*\(\s*(?:a\.?k\.?a\.?|also known as)\s+(.+?)\s*\)\s*$/i.exec(name);
  const inline = suffix ? null : /^(.*?)\s+(?:a\.?k\.?a\.?|also known as)\s+(.+?)\s*$/i.exec(name);
  const explicit = suffix ?? inline;
  if (explicit) {
    const owner = explicit[1].replace(/,\s*$/, "").trim();
    const found = aliasList(explicit[2]);
    if (conciseName(owner) && found?.length) {
      name = owner;
      aliases.push(...found);
    }
  }
  const quoted = /^(.*?)\s+(?:"([^"\n]+)"|\u201C([^\u201D\n]+)\u201D|'([^'\n]+)'|\u2018([^\u2019\n]+)\u2019)(?:\s+(.+))?$/u.exec(name);
  if (quoted && !/^(?:the|a|an)$/i.test(quoted[1])) {
    const owner = compact(`${quoted[1]} ${quoted[6] ?? ""}`);
    const ownerWithoutNote = owner.replace(/\s*\([^()]*\)$/, "");
    const alias = conciseName(quoted[2] ?? quoted[3] ?? quoted[4] ?? quoted[5]);
    if (alias && conciseName(ownerWithoutNote)) {
      name = owner;
      aliases.push(alias);
    }
  }
  const parenthetical = /^(.*?)\s*\(([^()]*)\)\s*$/.exec(name);
  if (parenthetical && conciseName(parenthetical[1])) {
    const realNames = readRealNameField(parenthetical[2]);
    const found = realNames !== null ? realNames : matchingAcronyms(parenthetical[1], parenthetical[2].trim());
    if (found?.length) {
      name = parenthetical[1].trim();
      aliases.push(...found);
    }
  }
  return { name, aliases: unique3(aliases, name) };
}
function readAliasField(line) {
  const text = line.trim().replace(/^(?:[-*]\s+)/, "").replace(/\*\*|__/g, "");
  const field = /^(?:alias(?:es)?|nicknames?|a\.?k\.?a\.?|also known as)\s*:\s*(.*)$/i.exec(text);
  return field ? aliasList(field[1]) ?? [] : null;
}
function readRealNameField(line) {
  const text = line.trim().replace(/^(?:[-*]\s+)/, "").replace(/\*\*|__/g, "");
  const field = /^(?:real|legal|birth)\s+name\s*[:\uFF1A]\s*(.*)$/i.exec(text);
  return field ? realNameValue(field[1]) : null;
}
function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function aliasClaimRejected(line) {
  return /\b(?:if|unless)\b/i.test(line) || /\b(?:alias|nickname|name|claim|statement)\b[^.!?\n]{0,45}\b(?:false|incorrect|mistaken|untrue|wrong)\b/i.test(line) || /\b(?:not|never)\s+(?:(?:actually|really)\s+)?(?:also known as|known as|called|nicknamed|a\.?k\.?a\.?)\b/i.test(line);
}
function readAliasDeclaration(line, owners) {
  const text = compact(typography(line.replace(/\*\*|__/g, "")));
  if (aliasClaimRejected(text))
    return [];
  for (const owner of unique3(owners.filter(Boolean))) {
    const prefix = escapeRegex(compact(typography(owner))).replace(/\s+/g, "\\s+");
    const possessive = /s$/i.test(owner.trim()) ? "'(?:s)?" : "'s";
    const realName = new RegExp(`^${prefix}${possessive}\\s+(?:real|legal|birth)\\s+name\\s+(?:is|was)\\s+(.+)$`, "iu").exec(text);
    if (realName)
      return unique3(realNameValue(realName[1]), owner);
    const stated = new RegExp(`^${prefix}\\s+(?:is|was)\\s+(?:also known as|a\\.?k\\.?a\\.?)\\s+(.+)$`, "iu").exec(text);
    if (stated)
      return unique3(aliasList(stated[1]) ?? [], owner);
    const aside = new RegExp(`^${prefix}\\s*,\\s*(?:also known as|a\\.?k\\.?a\\.?)\\s+([^,]+),\\s*(.*)$`, "iu").exec(text);
    if (aside) {
      if (/^(?:if|unless|but|though|although|might|could|would|may)\b/i.test(aside[2]))
        return [];
      return unique3(aliasList(aside[1]) ?? [], owner);
    }
  }
  return [];
}

// extension/shared/lore-tagger/profile.ts
var norm = (s) => s.normalize("NFKC").replace(/[\u2018\u2019]/g, "'").toLowerCase().replace(/\s+/g, " ").trim();
var fieldNames = String.raw`(?:full\s+name|real\s+name|legal\s+name|birth\s+name|name|age|species|race|gender|sex|rank|faction|affiliation|path|occupation(?:\s*\/\s*role)?|role|appearance|physical\s+(?:description|form)|physical|personality(?:\s+traits)?|backstory|birthplace|pronouns|height|weight|alias(?:es)?|nicknames?|birthday|birthdate|date\s+of\s+birth|alignment|outfit|clothing|description|behaviou?r|nationality|origin|gene|dungeon\s+floors\s+achieved|contradiction)`;
var fieldStart = new RegExp(`^${fieldNames}\\s*(?:[:=]|\\()`, "i");
var fieldLine = new RegExp(`^(${fieldNames})\\s*(?:[:=]\\s*(.*)|\\((.*)\\))\\s*$`, "i");
var characterHeading = /^(?:description\s+(?:of\s+)?(?:the\s+)?characters?|details\s+(?:regarding|about)\s+(?:the\s+)?character|(?:inmates?\s+)?characters?(?:\s+(?:profile|description))?|npc(?:\s+profile)?)\s*(?::\s*|\s+)(.+)$/i;
function plain(line) {
  return line.trim().replace(/^(?:>\s*)+/, "").replace(/^#{1,6}\s+|^[-*\u2022]\s+/, "").replace(/\*\*|__/g, "").trim();
}
function profileLines(body) {
  const output = [];
  let fence = "";
  for (const raw of body.split(/\r?\n/)) {
    let line = raw.trim();
    const marker = /^(`{3,}|~{3,})(.*)$/.exec(line);
    if (marker) {
      if (!fence)
        fence = marker[1];
      else if (fence[0] === marker[1][0] && marker[1].length >= fence.length && !marker[2].trim())
        fence = "";
      output.push("## Code block");
      continue;
    }
    if (fence)
      continue;
    const unwrapped = plain(line).replace(/^\[\s*/, "");
    const wrapped = line.startsWith("[") && (fieldStart.test(unwrapped) || characterHeading.test(unwrapped));
    const closed = wrapped && /\]\s*$/.test(line);
    if (wrapped)
      line = unwrapped.replace(/\]\s*$/, "");
    const active = fieldStart.test(plain(line));
    if (!active) {
      output.push(line);
      if (closed)
        output.push("## End profile");
      continue;
    }
    let start = 0, depth = 0, quote = "";
    for (let i = 0;i < line.length; i++) {
      const c = line[i];
      if (quote) {
        if (c === quote && line[i - 1] !== "\\")
          quote = "";
        continue;
      }
      if (line[i - 1] !== "\\" && (c === '"' || c === "\u201C" || c === "\u2018" || c === "'" && !/[\p{L}\p{N}]/u.test(line[i - 1] || ""))) {
        quote = c === "\u201C" ? "\u201D" : c === "\u2018" ? "\u2019" : c;
        continue;
      }
      if (c === "(") {
        depth++;
        continue;
      }
      if (c === ")") {
        depth = Math.max(0, depth - 1);
        if (!depth && fieldStart.test(plain(line.slice(i + 1)))) {
          output.push(line.slice(start, i + 1));
          start = i + 1;
        }
        continue;
      }
      if (!depth && (c === ";" || c === "|") && fieldStart.test(plain(line.slice(i + 1)))) {
        output.push(line.slice(start, i));
        start = i + 1;
      }
    }
    output.push(line.slice(start));
    if (closed)
      output.push("## End profile");
  }
  return output.map((line) => {
    const cleaned = plain(line), match = fieldLine.exec(cleaned);
    if (!match)
      return line.trim();
    let label = match[1].replace(/\s+/g, " ").toLowerCase();
    if (/^(?:physical(?: description| form)?|appearance)$/.test(label))
      label = "appearance";
    if (label === "personality traits")
      label = "personality";
    if (/^(?:occupation\s*\/\s*role|role)$/.test(label))
      label = "occupation";
    return `${label}: ${match[2] ?? match[3]}`;
  }).filter(Boolean);
}
function compatible(a, b) {
  if (norm(a) === norm(b))
    return true;
  const short = norm(a), full = norm(b);
  return !short.includes(" ") && full.startsWith(short + " ") && !/\b(?:of|and|the|for)\b/i.test(full);
}
function openingHead(text) {
  let depth = 0, quote = "";
  for (let i = 0;i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === quote)
        quote = "";
      continue;
    }
    if (c === '"' || c === "\u201C" || c === "\u2018" || c === "'" && !/[\p{L}\p{N}]/u.test(text[i - 1] || "")) {
      quote = c === "\u201C" ? "\u201D" : c === "\u2018" ? "\u2019" : c;
      continue;
    }
    if (c === "(")
      depth++;
    else if (c === ")")
      depth = Math.max(0, depth - 1);
    else if (!depth && (/[,:;=]/.test(c) || c === "." && /\s|$/.test(text[i + 1] || "") && !/\b(?:Dr|Mr|Mrs|Ms|St|Jr|Sr|Capt|Lt|[A-Z])$/i.test(text.slice(0, i))))
      return { head: text.slice(0, i).trim(), rest: text.slice(i + 1).trim(), separator: c };
  }
  return { head: text.trim(), rest: "", separator: "" };
}
function characterProfile(lines, subject, initialAliases) {
  const first = plain(lines[0] || "").replace(/^\[\s*/, "").replace(/\]\s*$/, "");
  const match = characterHeading.exec(first);
  const empty = { lines, subject: null, aliases: [], character: false, multiple: false };
  if (!match)
    return empty;
  let { head, rest, separator } = openingHead(match[1]);
  if (separator === ",") {
    const next = openingHead(rest).head;
    if (conciseIdentityName(next) && !/^(?:male|female|non[- ]?binary|man|woman|boy|girl|age|aged|appears|born|gender|sex)\b/i.test(next))
      return empty;
  }
  const identity = readIdentity(head);
  const base = identity.name.replace(/\s*\([^()]*\)\s*$/, "").trim();
  if (!conciseIdentityName(base))
    return empty;
  const named = [base, ...identity.aliases];
  let tail = rest;
  if (rest) {
    const detail = openingHead(rest.replace(/^(?:(?:details|full name|name)\s*:\s*)+/i, ""));
    const full = readIdentity(detail.head);
    if (conciseIdentityName(full.name) && named.some((name) => [full.name, ...full.aliases].some((other) => compatible(name, other) || compatible(other, name)))) {
      named.push(full.name, ...full.aliases);
      tail = detail.rest;
    }
  }
  const owners = [subject, ...initialAliases].filter((name) => !!name);
  const declaredComposite = identity.aliases.some((alias) => norm(subject ?? "") === norm(`${base} (${alias})`));
  if (owners.length && !declaredComposite && !owners.some((owner) => named.some((name) => compatible(name, owner) || compatible(owner, name))))
    return empty;
  const multiple = /[,;&]|\s+and\s+/i.test(base);
  const inferred = subject ?? named.reduce((longest, name) => name.length > longest.length ? name : longest, base);
  const aliases = multiple ? [] : [...new Map(named.filter((name) => norm(name) !== norm(inferred)).map((name) => [norm(name), name])).values()];
  const normalized = [`# ${inferred}`, ...multiple ? [] : [`Name: ${base}`], ...fieldStart.test(plain(tail)) ? profileLines(tail) : [], ...lines.slice(1)];
  return { lines: normalized, subject: inferred, aliases, character: true, multiple };
}

// extension/shared/lore-tagger/tagger.ts
var kinds = {
  character: /\b(?:characters?|people|persons?|knights?|mages?|pilots?|healers?|physicians?|librarians?|merchants?|teachers?|sorcerers?|witch(?:es)?|princess(?:es)?|warriors?|students?|rangers?|clerks?|blacksmiths?)\b/i,
  place: /\b(?:places?|locations?|cities|city|towns?|villages?|buildings?|taverns?|inns?|kingdoms?|islands?|regions?|rivers?|mountains?|continents?|forests?|ports?|fortresses?|schools?)\b/i,
  faction: /\b(?:factions?|organizations?|organisations?|guilds?|alliances?|coalitions?|orders?|armies|army|regiments?|divisions?|crews?|councils?|militias?|governments?|regimes?|military)\b/i,
  event: /\b(?:events?|battles?|sieges?|ceremon(?:y|ies)|festivals?|tournaments?|wars?|coronations?|disasters?|revolutions?)\b/i,
  item: /\b(?:items?|equipment|artifacts?|artefacts?|weapons?|swords?|spears?|relics?|tools?|daggers?|rings?|amulets?|devices?)\b/i,
  concept: /\b(?:concepts?|systems?|customs?|theor(?:y|ies)|traditions?|laws?|rituals?|econom(?:y|ies)|history|philosoph(?:y|ies)|doctrines?|languages?)\b/i
};
var types = Object.keys(kinds);
var context = {
  faction: /\b(?:members?|leadership|command|commanders?|forces|infantry|officers?|recruits?|allies|headquarters|councillors?)\b/gi,
  concept: /\b(?:production|markets?|currency|prices?|industry|resources|centuries|historical|generations|origins?|principles?|practice|customary|theoretical)\b/gi,
  event: /\b(?:participants?|contestants?|ceremonial|rounds?|celebrated|annual|took place|begins?|ends?|attendees?)\b/gi,
  place: /\b(?:residents?|visitors?|districts?|landmarks?|population|streets?|buildings?|territory)\b/gi
};
var category = {
  character: /^(?:characters?|people|npcs?|personas?|cast|heroes|persons?)$/i,
  place: /^(?:places?|locations?|regions?|geography|settlements?)$/i,
  faction: /^(?:factions?|organizations?|organisations?|guilds?|divisions?|alliances?)$/i,
  event: /^(?:events?|timelines?|historical events?)$/i,
  item: /^(?:items?|equipment|weapons?|artifacts?|artefacts?)$/i,
  concept: /^(?:concepts?|systems?|rules?|customs?|themes?)$/i
};
var topicWords = {
  magic: /\b(?:magic|magical|spells?|enchantments?|sorcery)\b/i,
  trade: /\b(?:trade|trading|economy|commerce|merchants?)\b/i,
  conflict: /\b(?:warfare|battles?|siege|armies|military|wars?)\b/i,
  governance: /\b(?:government|rulers?|governance|politics|political|laws?|councils?)\b/i,
  family: /\b(?:family|siblings?|parents?|kinship|relatives?)\b/i
};
function string(value) {
  return typeof value === "string" ? value.trim() : "";
}
function strings2(value) {
  if (typeof value === "string" && value.trim().startsWith("[")) {
    try {
      return strings2(JSON.parse(value));
    } catch {
      return [];
    }
  }
  return (Array.isArray(value) ? value : [value]).map(string).filter(Boolean);
}
function object(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function normalize(s) {
  return s.normalize("NFKC").replace(/[\u2019\u2018]/g, "'").replace(/[\u2010\u2011]/g, "-").toLowerCase().replace(/\s+/g, " ").trim();
}
function visible(s, keepHeadings = false) {
  return s.replace(/<!--[\s\S]*?(?:-->|$)/g, " ").replace(/<(script|style)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, " ").replace(/<(pre|code)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, " ").replace(/<h([1-6])\b[^>]*>/gi, (_, level) => keepHeadings ? `
` + "#".repeat(Number(level)) + " " : `
`).replace(/<\/?(?:div|p|br|li|h[1-6]|section|tr|article)\b[^>]*>/gi, `
`).replace(/<\/?[a-z][\w:-]*(?:\s+(?:"[^"]*"|'[^']*'|[^'">])*)?\s*\/?>/gi, "").replace(/&(#x[0-9a-f]+|#\d+|amp|nbsp|quot|apos|lt|gt);/gi, (_, entity) => {
    const names = { amp: "&", nbsp: " ", quot: '"', apos: "'", lt: "<", gt: ">" };
    const key = entity.toLowerCase();
    if (key in names)
      return names[key];
    const n = key.startsWith("#x") ? parseInt(key.slice(2), 16) : Number(key.slice(1));
    return n > 0 && n <= 1114111 && !(n >= 55296 && n <= 57343) ? String.fromCodePoint(n) : " ";
  }).replace(/https?:\/\/[^\s<>]+/gi, " ").trim();
}
function splitTitle(raw) {
  const title = visible(raw).replace(/\s+/g, " ").trim();
  const match = /^(.{1,32}?)(?:\s*[:\uFF1A]\s*|\s+[\u2013\u2014-]\s+)(.+)$/u.exec(title);
  if (match) {
    const kind = types.find((k) => category[k].test(match[1]));
    if (kind || /^(?:lore|entry|profile|file)$/i.test(match[1]))
      return { name: match[2].trim(), kind };
  }
  return { name: title, kind: undefined };
}
function usefulName(s) {
  return s.length > 0 && s.length <= 140 && /\p{L}/u.test(s) && !/^(?:(?:entry|untitled|unknown|unnamed|note|details?|info|lore|character|location|faction|item|event)(?:\s*[#_-]?\s*\d+)?)$/i.test(s);
}
function words(s) {
  return normalize(s).match(/[\p{L}\p{N}]+(?:[-'][\p{L}\p{N}]+)*/gu) ?? [];
}
function asId(v) {
  return typeof v === "number" && Number.isFinite(v) ? String(v) : string(v);
}
function sameIdentity(name, subject) {
  if (normalize(name) === normalize(subject))
    return true;
  const parts = words(name);
  while (parts.length > 1 && /^(?:dr|mr|mrs|ms|prof|sir|dame|lady|lord|captain|commander)$/i.test(parts[0]))
    parts.shift();
  return words(subject).length === 1 && parts[0] === normalize(subject);
}
function definesIdentity(line, identity) {
  const definition = readDefinition(line);
  return !!definition && normalize(definition.name) === normalize(identity) && !!definitionHead(definition.description);
}
function cleanLine(line) {
  return line.replace(/^#{1,6}\s+|^[-*\u2022]\s+/, "").replace(/^\*\*([^*]+):\*\*\s*/, "$1: ").replace(/^\*\*(.*?)\*\*(?=:|$)/, "$1").trim();
}
function readNameField(line) {
  const raw = /^(?:full name|name):\s*(.{1,100})$/i.exec(cleanLine(line))?.[1];
  return raw ? readIdentity(raw) : null;
}
function readDefinition(line) {
  const cleaned = cleanLine(line);
  const match = /^(.{1,140}?)\s+(?:is|was|are|were)\s+(.+)$/i.exec(cleaned) ?? /^([^:]{1,140}?)\s*:\s*(\S.*)$/.exec(cleaned) ?? /^(.{1,140}?)\s+[\u2013\u2014]\s+(\S.*)$/.exec(cleaned);
  if (!match)
    return null;
  const identity = readIdentity(match[1]);
  return { ...identity, aliases: aliasClaimRejected(cleaned) ? [] : identity.aliases, description: match[2] };
}
function definitionHead(description) {
  const text = description.replace(/^(?:an?|the)\s+/i, "").trim();
  const clause = text.split(/[.!?;]/)[0];
  if (/^(?:not|never|no longer|said|rumou?red|reported(?:ly)?|believed|thought|claimed|alleged(?:ly)?|supposed(?:ly)?|reputed(?:ly)?|possibly|perhaps|maybe|apparently|likely|unlikely|also known|known as|called|named)\b/i.test(text) || /\b(?:if|unless|according to)\b/i.test(clause))
    return "";
  return text.split(/\b(?:of|in|on|by|at|near|beside|about|after|under|who|where|which|from|with|that|for|during|ruled|located|founded|formed|named|called)\b|[.,;:\u2013\u2014]/i)[0].trim().split(/\s+/).slice(0, 8).join(" ");
}
var profileLabel = /^(?:full name|real name|legal name|birth name|name|age|species|personality|appearance|physical form|backstory|occupation|birthplace|pronouns|height|weight|gender|sex|race|alias(?:es)?|nicknames?|birthday|birthdate|date of birth|alignment|outfit|description|behaviou?r|rank|faction|affiliation|path|dungeon floors achieved|nationality|origin|gene|contradiction|clothing)(?:\s*\([^\n:]{1,32}\))?:/i;
function openingDefinition(lines) {
  const first = readDefinition(lines[0] ?? "");
  if (first && !profileLabel.test(cleanLine(lines[0])) && usefulName(first.name) && !/^(?:if|unless|whether|when|while|according|suppose|assuming|imagine)\b/i.test(first.name) && /^[\p{Lu}][\p{L}\p{N}'\u2019.-]*(?:\s+(?:of|the|and|da|de|van|von|[\p{Lu}][\p{L}\p{N}'\u2019.-]*)){0,7}$/u.test(first.name) && definitionHead(first.description))
    return first;
  return null;
}
function openingProfile(lines, subject, aliases) {
  const fields = new Set;
  let name = "";
  const identities = [subject, ...aliases].filter((s) => !!s);
  for (const [i, line] of lines.entries()) {
    const cleaned = cleanLine(line);
    if (/^\]+\s*$/.test(cleaned))
      break;
    const explicitHeading = /^#{1,6}\s|^\*\*.*\*\*$/.test(line);
    const heading = readIdentity(splitTitle(cleaned.replace(/:\s*$/, "")).name).name;
    if (identities.some((identity) => normalize(heading) === normalize(identity)) || /^(?:profile|character(?: profile)?|biography|bio|details)$/i.test(heading))
      continue;
    const nextName = readNameField(lines[i + 1] ?? "")?.name;
    if (!fields.size && nextName && usefulName(heading) && sameIdentity(nextName, heading) && (!identities.length || identities.some((owner) => sameIdentity(nextName, owner)))) {
      identities.push(nextName);
      continue;
    }
    const plainName = cleaned.replace(/\.$/, "");
    if (!fields.size && identities.some((owner) => definesIdentity(cleaned, owner) || !explicitHeading && /^[\p{Lu}][\p{L}'\u2019-]*(?:\s+[\p{Lu}][\p{L}'\u2019-]*){0,4}$/u.test(plainName) && sameIdentity(plainName, owner)))
      continue;
    const identity = readNameField(cleaned)?.name;
    if (identity) {
      if (!usefulName(identity) || identities.length && !identities.some((owner) => sameIdentity(identity, owner)) || name && !sameIdentity(identity, name) && !sameIdentity(name, identity))
        break;
      if (!name || words(identity).length > words(name).length)
        name = identity;
      if (!identities.length)
        identities.push(name);
    }
    const field = /^(full name|age|species|personality|appearance|physical form|backstory|occupation|birthplace|pronouns)(?:\s*\([^\n:]{1,32}\))?:/i.exec(cleaned);
    if (field)
      fields.add(normalize(field[1]));
    const auxiliary = /^(?:height|weight|gender|sex|race|alias(?:es)?|nicknames?|real name|legal name|birth name|birthday|birthdate|date of birth|alignment|outfit|description|behaviou?r|rank|faction|affiliation|path|dungeon floors achieved|nationality|origin|gene|contradiction|clothing):\s*\S/i.test(cleaned);
    if (!identity && !field && !auxiliary)
      break;
  }
  return { name, fields };
}
function subjectEvidence(lines, subject, initialAliases, multiple = false) {
  const aliases = new Map(initialAliases.map((alias) => [normalize(alias), alias]));
  const fields = new Set;
  const sectionDefinitions = [];
  const owners = () => [subject, ...aliases.values()].filter((s) => !!s);
  const belongs = (name) => owners().some((owner) => normalize(name) === normalize(owner));
  const addAliases = (values) => {
    for (const alias of values)
      if (usefulName(alias) && normalize(alias) !== normalize(subject ?? ""))
        aliases.set(normalize(alias), alias);
  };
  let ownSection = !!subject;
  for (const [i, line] of lines.entries()) {
    const cleaned = cleanLine(line);
    if (/^\]+\s*$/.test(cleaned)) {
      ownSection = false;
      continue;
    }
    const heading = splitTitle(cleaned.replace(/:\s*$/, "")).name;
    const explicitHeading = /^#{1,6}\s|^\*\*.*\*\*$/.test(line) || /^[^:]{1,140}:\s*$/.test(line);
    if (explicitHeading || belongs(heading)) {
      if (belongs(readIdentity(heading).name)) {
        ownSection = true;
        addAliases(readIdentity(heading).aliases);
        for (const field of openingProfile(lines.slice(i), subject, [...aliases.values()]).fields)
          fields.add(field);
        const next = cleanLine(lines[i + 1] ?? "");
        if (/^(?:an?|the)\s+/i.test(next) && definitionHead(next))
          sectionDefinitions.push({ name: subject, aliases: [], description: next });
      } else if (!/^(?:overview|identity|profile|character(?: profile)?|biography|bio|details|aliases|names)$/i.test(heading))
        ownSection = false;
      continue;
    }
    addAliases(readAliasDeclaration(cleaned, owners()));
    const identity = readNameField(cleaned);
    if (identity) {
      if (ownSection && owners().some((owner) => sameIdentity(identity.name, owner)))
        addAliases([identity.name, ...identity.aliases]);
      else
        ownSection = false;
      continue;
    }
    const aliasField = readAliasField(cleaned) ?? readRealNameField(cleaned);
    if (aliasField !== null) {
      if (ownSection && !multiple)
        addAliases(aliasField);
      continue;
    }
    const definition = readDefinition(cleaned);
    if (definition && !profileLabel.test(cleaned)) {
      if (belongs(definition.name)) {
        addAliases(definition.aliases);
        if (definitionHead(definition.description))
          ownSection = true;
      } else
        ownSection = false;
    } else if (/^[^:]{1,50}:\s*\S/.test(cleaned) && !profileLabel.test(cleaned))
      ownSection = false;
  }
  const definitions = [...sectionDefinitions];
  for (const line of lines) {
    if (profileLabel.test(cleanLine(line)))
      continue;
    const definition = readDefinition(line);
    if (definition && belongs(definition.name))
      definitions.push(definition);
  }
  aliases.delete(normalize(subject ?? ""));
  return { aliases: [...aliases.values()], definitions, fields };
}
function isDisabled(row) {
  return row.enabled === false || row.enabled === 0 || [row.disable, row.disabled].some((flag) => flag === true || flag === 1);
}
function prepare(row, id) {
  const body = visible(string(row.content), true);
  let lines = profileLines(body);
  const referenceLines = body.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const parsed = splitTitle(string(row.comment) || string(row.title) || string(row.name));
  const titleIdentity = readIdentity(parsed.name);
  const opening = openingDefinition(lines);
  const aliases = new Set([...strings2(row.aliases).filter(usefulName), ...titleIdentity.aliases]);
  let primarySubject = [titleIdentity.name, opening?.name ?? ""].find(usefulName) ?? null;
  if (opening && primarySubject && normalize(opening.name) === normalize(primarySubject))
    for (const alias of opening.aliases)
      aliases.add(alias);
  const structured = characterProfile(lines, primarySubject, [...aliases]);
  if (structured.character) {
    lines = structured.lines;
    primarySubject = structured.subject;
    for (const alias of structured.aliases)
      aliases.add(alias);
  }
  const profile = openingProfile(lines, primarySubject, [...aliases]);
  const subject = primarySubject ?? (usefulName(profile.name) ? profile.name : null);
  if (profile.name && subject && sameIdentity(profile.name, subject))
    aliases.add(profile.name);
  const evidence = subjectEvidence(lines, subject, [...aliases], structured.multiple);
  for (const field of evidence.fields)
    profile.fields.add(field);
  const tags = strings2(row.tags);
  const groups = [row.category, row.folder, row.group].flatMap(strings2).flatMap((s) => s.split(/\s*[/\u203A>]\s*/));
  const isRegex = row.use_regex === true || row.use_regex === 1 || row.useRegex === true;
  const keys = isRegex ? [] : strings2(row.keys ?? row.key).filter((k) => !/^\/.*\/[a-z]*$/i.test(k));
  return { id, subject, aliases: evidence.aliases, definitions: evidence.definitions, titleKind: parsed.kind, body, lines, referenceLines, tags, groups, keys, bioFields: profile.fields, characterHeading: structured.character };
}
function classify(e) {
  const candidates = [];
  const subject = e.subject ?? "";
  let lead = "";
  for (const line of e.lines.slice(0, 5)) {
    const cleaned = line.replace(/^#{1,6}\s*/, "").trim();
    if (normalize(splitTitle(cleaned).name) === normalize(subject) || /^[^:]{1,30}:/.test(cleaned))
      continue;
    lead = cleaned;
    break;
  }
  const match = /^(.{1,140}?)\s+(?:is|was|are|were)\s+(?:a |an |the )?(.+)/i.exec(lead);
  const namedDef = match && [subject, ...e.aliases].some((n) => n && normalize(match[1]) === normalize(n));
  const fragment = /^(?:an?|the)\s+(.+)/i.exec(lead);
  const definition = namedDef ? match[2] : fragment?.[1] ?? "";
  const head = definitionHead(definition);
  const directKinds = new Set(types.filter((k) => e.definitions.some((def) => kinds[k].test(definitionHead(def.description)))));
  const prose = e.lines.filter((l) => normalize(splitTitle(l).name) !== normalize(subject)).join(" ").slice(0, 1800);
  const restatesTitle = e.lines[0] && normalize(splitTitle(e.lines[0]).name) === normalize(subject);
  for (const k of types) {
    const facts = [];
    const record = (source, points) => facts.push({ source, points });
    if (e.tags.some((t) => category[k].test(t)) || e.groups.some((t) => category[k].test(t)) || e.titleKind === k)
      record("authored category", 65);
    const titleHit = kinds[k].test(subject);
    if (titleHit)
      record("subject wording", 28);
    if (directKinds.has(k))
      record("subject definition", 78);
    else if (head && kinds[k].test(head))
      record(namedDef ? "subject definition" : "opening definition", namedDef ? 78 : 56);
    if (!namedDef && restatesTitle && fragment && kinds[k].test(head) && /\b(?:ruled|located|formed|founded|built|known|established|composed)\b/i.test(lead))
      record("descriptive opening after heading", 10);
    if (k === "place" && namedDef && /^(?!not\b).{0,55}\b(?:located|situated)\s+(?:on|in|at|between|along)\b/i.test(definition))
      record("subject explicitly located", 36);
    if (titleHit && context[k]) {
      const seen = new Set(Array.from(prose.matchAll(context[k]), (m) => normalize(m[0])));
      if (seen.size >= 2)
        record("independent context in prose", 34);
    }
    if (k === "character" && (e.bioFields.size >= 2 || e.characterHeading))
      record(e.characterHeading ? "named character heading" : "profile fields", 82);
    if (e.keys.some((key) => normalize(key) !== normalize(subject) && category[k].test(key)))
      record("category keyword", 12);
    if (facts.length)
      candidates.push({ type: k, score: Math.min(100, facts.reduce((a, b) => a + b.points, 0)), evidence: facts });
  }
  candidates.sort((a, b) => b.score - a.score || a.type.localeCompare(b.type));
  const [best, next] = candidates;
  const accepted = subject && directKinds.size <= 1 && !(e.characterHeading && [...directKinds].some((kind) => kind !== "character")) && best && best.score >= 60 && (!next || best.score - next.score >= 15);
  const topics = Object.entries(topicWords).filter(([topic, pattern]) => {
    const titleHit = pattern.test(subject);
    const explicit = e.tags.some((t) => normalize(t) === topic);
    const keyHit = e.keys.some((k) => normalize(k) !== normalize(subject) && pattern.test(k));
    const hits = e.lines.filter((l) => normalize(splitTitle(l).name) !== normalize(subject) && pattern.test(l)).length;
    return explicit || hits > 0 && (titleHit || keyHit || hits > 1);
  }).map(([topic]) => topic);
  return { id: e.id, subject: e.subject, aliases: e.aliases, type: accepted ? best.type : null, needsReview: !accepted, candidates, topics, references: [], ambiguousNames: [] };
}
function node() {
  return { children: new Map, ids: new Set, specificIds: new Set };
}
function literalTokens(s) {
  return s.normalize("NFKC").replace(/[\u2019\u2018]/g, "'").replace(/[\u2010\u2011]/g, "-").match(/[\p{L}\p{N}]+(?:[-'][\p{L}\p{N}]+)*|[.,;:!?()[\]{}]/gu) ?? [];
}
function referenceTokens(s) {
  return normalize(s).match(/[\p{L}\p{N}]+(?:[-'][\p{L}\p{N}]+)*|[.,;:!?()[\]{}]/gu) ?? [];
}
function makeIndex(entries) {
  const root = node();
  for (const e of entries) {
    if (!e.subject)
      continue;
    for (const alias of [e.subject, ...e.aliases]) {
      const tokens = referenceTokens(alias);
      if (!tokens.length)
        continue;
      let branch = root;
      for (const token of tokens) {
        if (!branch.children.has(token))
          branch.children.set(token, node());
        branch = branch.children.get(token);
      }
      branch.ids.add(e.id);
      if (normalize(alias) === normalize(e.subject) || tokens.length > 1)
        branch.specificIds.add(e.id);
    }
  }
  return root;
}
function link(e, out, root) {
  const hits = new Map;
  const ambiguous = new Set;
  for (const [i, line] of e.referenceLines.entries()) {
    const tokens = referenceTokens(line);
    const literals = literalTokens(line);
    for (let start = 0;start < tokens.length; start++) {
      let branch = root;
      let match, end = start;
      for (let j = start;j < tokens.length; j++) {
        const next = branch.children.get(tokens[j]) ?? (/['\u2019]s$/.test(tokens[j]) ? branch.children.get(tokens[j].slice(0, -2)) : undefined);
        if (!next)
          break;
        branch = next;
        const eligible = /^\p{Lu}/u.test(literals[start] || "") ? branch.ids : branch.specificIds;
        if (eligible.size) {
          match = eligible;
          end = j;
        }
      }
      if (!match)
        continue;
      if (match.size > 1)
        ambiguous.add(tokens.slice(start, end + 1).join(" "));
      else {
        const id = match.values().next().value;
        if (id !== e.id) {
          if (!hits.has(id))
            hits.set(id, new Set);
          hits.get(id).add(i);
        }
      }
      start = end;
    }
  }
  out.references = [...hits].map(([targetId, lines]) => ({ targetId, role: lines.size >= 2 ? "supporting" : "mentioned" }));
  out.ambiguousNames = [...ambiguous];
  if (ambiguous.size)
    out.needsReview = true;
}
function tagBook(input) {
  if (!object(input))
    throw Error("Expected a lorebook object.");
  const bookId = asId(input.bookId ?? input.id);
  if (!bookId)
    throw Error("Supply a stable bookId or id for this lorebook.");
  if (!Array.isArray(input.entries) && !object(input.entries))
    throw Error("Expected an entries array or ID-keyed object.");
  const array = Array.isArray(input.entries);
  const entries = [];
  const ids = new Set;
  for (const [key, row] of Object.entries(input.entries)) {
    if (!object(row))
      throw Error("Invalid entry at " + key);
    if (isDisabled(row))
      continue;
    const id = asId(row.uid) || asId(row.id) || (!array ? key : "");
    if (!id || ids.has(id))
      throw Error("Missing or duplicate entry ID at " + key);
    ids.add(id);
    entries.push(prepare(row, id));
  }
  const root = makeIndex(entries);
  return { bookId, entries: entries.map((e) => {
    const result = classify(e);
    link(e, result, root);
    return result;
  }) };
}

// extension/shared/lore-tagger/v1/identity.ts
function compact2(value) {
  return value.replace(/\s+/g, " ").trim();
}
function typography2(value) {
  return value.normalize("NFKC").replace(/[\u2018\u2019]/g, "'").replace(/[\u2010\u2011]/g, "-");
}
function key2(value) {
  return compact2(typography2(value)).toLowerCase();
}
function unquote2(value) {
  const text = value.trim();
  return /^(?:"[\s\S]*"|'[\s\S]*'|\u201C[\s\S]*\u201D|\u2018[\s\S]*\u2019)$/.test(text) ? text.slice(1, -1).trim() : text;
}
var noise2 = /^(?:unknown|none|nil|null|n\/?a|not applicable|not known|not provided|not specified|no alias(?:es)?|no nicknames?|unnamed|unavailable|unspecified|tbd|tba|-)$/i;
var abbreviation2 = /^(?:\p{L}|mr|mrs|ms|dr|st|sr|jr|prof|rev|capt|gen|sgt|lt)\.$/iu;
function conciseName2(raw) {
  let value = compact2(unquote2(raw));
  const last = value.split(/\s+/).at(-1) ?? "";
  if (value.endsWith(".") && !abbreviation2.test(last) && !/^(?:\p{L}\.){2,}$/u.test(last))
    value = value.slice(0, -1).trim();
  if (!value || noise2.test(value) || value.length > 100 || value.split(/\s+/).length > 8 || !/\p{L}/u.test(value) || !/^[\p{L}\p{N}][\p{L}\p{N}\s.'\u2019\u2018\u2010\u2011&-]*$/u.test(value))
    return null;
  if (/\b(?:is|are|was|were|has|have|had|does|did|been|being|because|unless|if|when|while|otherwise|known|called|not|never)\b/i.test(value) || /^(?:a|an|no|not|never|unknown|none|who|which|that|this|these|those|he|she|they|it|we|you|nobody)\b/i.test(value) || /\b(?:usually|sometimes|occasionally|perhaps|possibly|probably|maybe|currently|formerly|previously)\b/i.test(value))
    return null;
  for (const token of value.split(/\s+/)) {
    if (token.includes(".") && !abbreviation2.test(token) && !/^(?:\p{L}\.){2,}$/u.test(token))
      return null;
  }
  return value;
}
function unique4(values, owner) {
  const seen = new Set(owner ? [key2(owner)] : []);
  return values.filter((value) => {
    const normalized = key2(value);
    if (seen.has(normalized))
      return false;
    seen.add(normalized);
    return true;
  });
}
function aliasList2(value) {
  const text = compact2(value).replace(/,\s*$/, "");
  if (!text || noise2.test(unquote2(text)))
    return [];
  const parts = [];
  let start = 0, closing = "";
  for (let i = 0;i < text.length; i++) {
    const char = text[i];
    if (closing) {
      if (char === closing)
        closing = "";
      continue;
    }
    if (char === '"' || char === "\u201C" || char === "\u2018" || char === "'" && (i === 0 || /[\s,;|/]/.test(text[i - 1]))) {
      closing = char === "\u201C" ? "\u201D" : char === "\u2018" ? "\u2019" : char;
    } else if (/[,;|/]/.test(char)) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  if (closing)
    return null;
  parts.push(text.slice(start));
  if (parts.length > 12)
    return null;
  const aliases = [];
  for (const part of parts) {
    if (!part.trim() || noise2.test(unquote2(part)))
      continue;
    const alias = conciseName2(part);
    if (!alias)
      return null;
    aliases.push(alias);
  }
  return unique4(aliases);
}
function matchingAcronyms2(name, raw) {
  const tokens = name.match(/[\p{L}\p{N}]+(?:['\u2019\u2010\u2011-][\p{L}\p{N}]+)*/gu) ?? [];
  if (tokens.length < 2 || tokens.length > 16)
    return null;
  const optional = /^(?:a|an|the|of|and|for|in|on|to|at)$/i;
  let initials = new Set([""]);
  for (const token of tokens) {
    const next = new Set;
    for (const prefix of initials) {
      next.add(prefix + Array.from(token)[0].toUpperCase());
      if (optional.test(token))
        next.add(prefix);
    }
    initials = next;
  }
  const aliases = raw.split(/\s*[,;/|]\s*/);
  if (!aliases.length || aliases.length > 6 || aliases.some((alias) => {
    const plain = alias.replace(/\./g, "");
    return !/^[\p{Lu}\p{N}.]+$/u.test(alias) || plain.length < 2 || plain.length > 12 || !initials.has(plain);
  }))
    return null;
  return unique4(aliases);
}
function readIdentity2(value) {
  let name = compact2(value);
  const aliases = [];
  const suffix = /^(.*?)\s*\(\s*(?:a\.?k\.?a\.?|also known as)\s+(.+?)\s*\)\s*$/i.exec(name);
  const inline = suffix ? null : /^(.*?)\s+(?:a\.?k\.?a\.?|also known as)\s+(.+?)\s*$/i.exec(name);
  const explicit = suffix ?? inline;
  if (explicit) {
    const owner = explicit[1].replace(/,\s*$/, "").trim();
    const found = aliasList2(explicit[2]);
    if (conciseName2(owner) && found?.length) {
      name = owner;
      aliases.push(...found);
    }
  }
  const quoted = /^(.*?)\s+(?:"([^"\n]+)"|\u201C([^\u201D\n]+)\u201D|'([^'\n]+)'|\u2018([^\u2019\n]+)\u2019)(?:\s+(.+))?$/u.exec(name);
  if (quoted && !/^(?:the|a|an)$/i.test(quoted[1])) {
    const owner = compact2(`${quoted[1]} ${quoted[6] ?? ""}`);
    const ownerWithoutNote = owner.replace(/\s*\([^()]*\)$/, "");
    const alias = conciseName2(quoted[2] ?? quoted[3] ?? quoted[4] ?? quoted[5]);
    if (alias && conciseName2(ownerWithoutNote)) {
      name = owner;
      aliases.push(alias);
    }
  }
  const parenthetical = /^(.*?)\s*\(([^()]*)\)\s*$/.exec(name);
  if (parenthetical && conciseName2(parenthetical[1])) {
    const found = matchingAcronyms2(parenthetical[1], parenthetical[2].trim());
    if (found?.length) {
      name = parenthetical[1].trim();
      aliases.push(...found);
    }
  }
  return { name, aliases: unique4(aliases, name) };
}
function readAliasField2(line) {
  const text = line.trim().replace(/^(?:[-*]\s+)/, "").replace(/\*\*|__/g, "");
  const field = /^(?:alias(?:es)?|nicknames?|a\.?k\.?a\.?|also known as)\s*:\s*(.*)$/i.exec(text);
  return field ? aliasList2(field[1]) ?? [] : null;
}
function escapeRegex2(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function aliasClaimRejected2(line) {
  return /\b(?:if|unless)\b/i.test(line) || /\b(?:alias|nickname|name|claim|statement)\b[^.!?\n]{0,45}\b(?:false|incorrect|mistaken|untrue|wrong)\b/i.test(line) || /\b(?:not|never)\s+(?:(?:actually|really)\s+)?(?:also known as|known as|called|nicknamed|a\.?k\.?a\.?)\b/i.test(line);
}
function readAliasDeclaration2(line, owners) {
  const text = compact2(typography2(line.replace(/\*\*|__/g, "")));
  if (aliasClaimRejected2(text))
    return [];
  for (const owner of unique4(owners.filter(Boolean))) {
    const prefix = escapeRegex2(compact2(typography2(owner))).replace(/\s+/g, "\\s+");
    const stated = new RegExp(`^${prefix}\\s+(?:is|was)\\s+(?:also known as|a\\.?k\\.?a\\.?)\\s+(.+)$`, "iu").exec(text);
    if (stated)
      return unique4(aliasList2(stated[1]) ?? [], owner);
    const aside = new RegExp(`^${prefix}\\s*,\\s*(?:also known as|a\\.?k\\.?a\\.?)\\s+([^,]+),\\s*(.*)$`, "iu").exec(text);
    if (aside) {
      if (/^(?:if|unless|but|though|although|might|could|would|may)\b/i.test(aside[2]))
        return [];
      return unique4(aliasList2(aside[1]) ?? [], owner);
    }
  }
  return [];
}

// extension/shared/lore-tagger/v1/tagger.ts
var kinds2 = {
  character: /\b(?:characters?|people|persons?|knights?|mages?|pilots?|healers?|physicians?|librarians?|merchants?|teachers?|sorcerers?|witch(?:es)?|princess(?:es)?|warriors?|students?|rangers?|clerks?|blacksmiths?)\b/i,
  place: /\b(?:places?|locations?|cities|city|towns?|villages?|buildings?|taverns?|inns?|kingdoms?|islands?|regions?|rivers?|mountains?|continents?|forests?|ports?|fortresses?|schools?)\b/i,
  faction: /\b(?:factions?|organizations?|organisations?|guilds?|alliances?|coalitions?|orders?|armies|army|regiments?|divisions?|crews?|councils?|militias?|governments?|regimes?|military)\b/i,
  event: /\b(?:events?|battles?|sieges?|ceremon(?:y|ies)|festivals?|tournaments?|wars?|coronations?|disasters?|revolutions?)\b/i,
  item: /\b(?:items?|equipment|artifacts?|artefacts?|weapons?|swords?|spears?|relics?|tools?|daggers?|rings?|amulets?|devices?)\b/i,
  concept: /\b(?:concepts?|systems?|customs?|theor(?:y|ies)|traditions?|laws?|rituals?|econom(?:y|ies)|history|philosoph(?:y|ies)|doctrines?|languages?)\b/i
};
var types2 = Object.keys(kinds2);
var context2 = {
  faction: /\b(?:members?|leadership|command|commanders?|forces|infantry|officers?|recruits?|allies|headquarters|councillors?)\b/gi,
  concept: /\b(?:production|markets?|currency|prices?|industry|resources|centuries|historical|generations|origins?|principles?|practice|customary|theoretical)\b/gi,
  event: /\b(?:participants?|contestants?|ceremonial|rounds?|celebrated|annual|took place|begins?|ends?|attendees?)\b/gi,
  place: /\b(?:residents?|visitors?|districts?|landmarks?|population|streets?|buildings?|territory)\b/gi
};
var category2 = {
  character: /^(?:characters?|people|npcs?|personas?|cast|heroes|persons?)$/i,
  place: /^(?:places?|locations?|regions?|geography|settlements?)$/i,
  faction: /^(?:factions?|organizations?|organisations?|guilds?|divisions?|alliances?)$/i,
  event: /^(?:events?|timelines?|historical events?)$/i,
  item: /^(?:items?|equipment|weapons?|artifacts?|artefacts?)$/i,
  concept: /^(?:concepts?|systems?|rules?|customs?|themes?)$/i
};
var topicWords2 = {
  magic: /\b(?:magic|magical|spells?|enchantments?|sorcery)\b/i,
  trade: /\b(?:trade|trading|economy|commerce|merchants?)\b/i,
  conflict: /\b(?:warfare|battles?|siege|armies|military|wars?)\b/i,
  governance: /\b(?:government|rulers?|governance|politics|political|laws?|councils?)\b/i,
  family: /\b(?:family|siblings?|parents?|kinship|relatives?)\b/i
};
function string2(value) {
  return typeof value === "string" ? value.trim() : "";
}
function strings3(value) {
  if (typeof value === "string" && value.trim().startsWith("[")) {
    try {
      return strings3(JSON.parse(value));
    } catch {
      return [];
    }
  }
  return (Array.isArray(value) ? value : [value]).map(string2).filter(Boolean);
}
function object2(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function normalize2(s) {
  return s.normalize("NFKC").replace(/[\u2019\u2018]/g, "'").replace(/[\u2010\u2011]/g, "-").toLowerCase().replace(/\s+/g, " ").trim();
}
function visible2(s, keepHeadings = false) {
  return s.replace(/<!--[\s\S]*?(?:-->|$)/g, " ").replace(/<(script|style)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, " ").replace(/<h([1-6])\b[^>]*>/gi, (_, level) => keepHeadings ? `
` + "#".repeat(Number(level)) + " " : `
`).replace(/<\/?(?:div|p|br|li|h[1-6]|section|tr|article)\b[^>]*>/gi, `
`).replace(/<\/?[a-z][\w:-]*(?:\s+(?:"[^"]*"|'[^']*'|[^'">])*)?\s*\/?>/gi, "").replace(/&(#x[0-9a-f]+|#\d+|amp|nbsp|quot|apos|lt|gt);/gi, (_, entity) => {
    const names = { amp: "&", nbsp: " ", quot: '"', apos: "'", lt: "<", gt: ">" };
    const key = entity.toLowerCase();
    if (key in names)
      return names[key];
    const n = key.startsWith("#x") ? parseInt(key.slice(2), 16) : Number(key.slice(1));
    return n > 0 && n <= 1114111 && !(n >= 55296 && n <= 57343) ? String.fromCodePoint(n) : " ";
  }).replace(/https?:\/\/[^\s<>]+/gi, " ").trim();
}
function splitTitle2(raw) {
  const title = visible2(raw).replace(/\s+/g, " ").trim();
  const match = /^(.{1,32}?)(?:\s*[:\uFF1A]\s*|\s+[\u2013\u2014-]\s+)(.+)$/u.exec(title);
  if (match) {
    const kind = types2.find((k) => category2[k].test(match[1]));
    if (kind || /^(?:lore|entry|profile|file)$/i.test(match[1]))
      return { name: match[2].trim(), kind };
  }
  return { name: title, kind: undefined };
}
function usefulName2(s) {
  return s.length > 0 && s.length <= 140 && /\p{L}/u.test(s) && !/^(?:(?:entry|untitled|unknown|unnamed|note|details?|info|lore|character|location|faction|item|event)(?:\s*[#_-]?\s*\d+)?)$/i.test(s);
}
function words2(s) {
  return normalize2(s).match(/[\p{L}\p{N}]+(?:[-'][\p{L}\p{N}]+)*/gu) ?? [];
}
function asId2(v) {
  return typeof v === "number" && Number.isFinite(v) ? String(v) : string2(v);
}
function sameIdentity2(name, subject) {
  if (normalize2(name) === normalize2(subject))
    return true;
  const parts = words2(name);
  while (parts.length > 1 && /^(?:dr|mr|mrs|ms|prof|sir|dame|lady|lord|captain|commander)$/i.test(parts[0]))
    parts.shift();
  return words2(subject).length === 1 && parts[0] === normalize2(subject);
}
function definesIdentity2(line, identity) {
  const definition = readDefinition2(line);
  return !!definition && normalize2(definition.name) === normalize2(identity) && !!definitionHead2(definition.description);
}
function cleanLine2(line) {
  return line.replace(/^#{1,6}\s+|^[-*\u2022]\s+/, "").replace(/^\*\*([^*]+):\*\*\s*/, "$1: ").replace(/^\*\*(.*?)\*\*(?=:|$)/, "$1").trim();
}
function readNameField2(line) {
  const raw = /^(?:full name|name):\s*(.{1,100})$/i.exec(cleanLine2(line))?.[1];
  return raw ? readIdentity2(raw) : null;
}
function readDefinition2(line) {
  const cleaned = cleanLine2(line);
  const match = /^(.{1,140}?)\s+(?:is|was|are|were)\s+(.+)$/i.exec(cleaned) ?? /^([^:]{1,140}?)\s*:\s*(\S.*)$/.exec(cleaned) ?? /^(.{1,140}?)\s+[\u2013\u2014]\s+(\S.*)$/.exec(cleaned);
  if (!match)
    return null;
  const identity = readIdentity2(match[1]);
  return { ...identity, aliases: aliasClaimRejected2(cleaned) ? [] : identity.aliases, description: match[2] };
}
function definitionHead2(description) {
  const text = description.replace(/^(?:an?|the)\s+/i, "").trim();
  const clause = text.split(/[.!?;]/)[0];
  if (/^(?:not|never|no longer|said|rumou?red|reported(?:ly)?|believed|thought|claimed|alleged(?:ly)?|supposed(?:ly)?|reputed(?:ly)?|possibly|perhaps|maybe|apparently|likely|unlikely|also known|known as|called|named)\b/i.test(text) || /\b(?:if|unless|according to)\b/i.test(clause))
    return "";
  return text.split(/\b(?:of|in|on|by|at|near|beside|about|after|under|who|where|which|from|with|that|for|during|ruled|located|founded|formed|named|called)\b|[.,;:\u2013\u2014]/i)[0].trim().split(/\s+/).slice(0, 8).join(" ");
}
var profileLabel2 = /^(?:full name|name|age|species|personality|appearance|physical form|backstory|occupation|birthplace|pronouns|height|weight|gender|sex|race|alias(?:es)?|nicknames?|birthday|birthdate|date of birth|alignment|outfit|description|behaviou?r)(?:\s*\([^\n:]{1,32}\))?:/i;
function openingDefinition2(lines) {
  const first = readDefinition2(lines[0] ?? "");
  if (first && !profileLabel2.test(cleanLine2(lines[0])) && usefulName2(first.name) && !/^(?:if|unless|whether|when|while|according|suppose|assuming|imagine)\b/i.test(first.name) && /^[\p{Lu}][\p{L}\p{N}'\u2019.-]*(?:\s+(?:of|the|and|da|de|van|von|[\p{Lu}][\p{L}\p{N}'\u2019.-]*)){0,7}$/u.test(first.name) && definitionHead2(first.description))
    return first;
  return null;
}
function openingProfile2(lines, subject, aliases) {
  const fields = new Set;
  let name = "";
  const identities = [subject, ...aliases].filter((s) => !!s);
  for (const [i, line] of lines.entries()) {
    const cleaned = cleanLine2(line);
    const explicitHeading = /^#{1,6}\s|^\*\*.*\*\*$/.test(line);
    const heading = readIdentity2(splitTitle2(cleaned.replace(/:\s*$/, "")).name).name;
    if (identities.some((identity) => normalize2(heading) === normalize2(identity)) || /^(?:profile|character(?: profile)?|biography|bio|details)$/i.test(heading))
      continue;
    const nextName = readNameField2(lines[i + 1] ?? "")?.name;
    if (!fields.size && nextName && usefulName2(heading) && sameIdentity2(nextName, heading) && (!identities.length || identities.some((owner) => sameIdentity2(nextName, owner)))) {
      identities.push(nextName);
      continue;
    }
    const plainName = cleaned.replace(/\.$/, "");
    if (!fields.size && identities.some((owner) => definesIdentity2(cleaned, owner) || !explicitHeading && /^[\p{Lu}][\p{L}'\u2019-]*(?:\s+[\p{Lu}][\p{L}'\u2019-]*){0,4}$/u.test(plainName) && sameIdentity2(plainName, owner)))
      continue;
    const identity = readNameField2(cleaned)?.name;
    if (identity) {
      if (!usefulName2(identity) || identities.length && !identities.some((owner) => sameIdentity2(identity, owner)) || name && !sameIdentity2(identity, name) && !sameIdentity2(name, identity))
        break;
      if (!name || words2(identity).length > words2(name).length)
        name = identity;
      if (!identities.length)
        identities.push(name);
    }
    const field = /^(full name|age|species|personality|appearance|physical form|backstory|occupation|birthplace|pronouns)(?:\s*\([^\n:]{1,32}\))?:/i.exec(cleaned);
    if (field)
      fields.add(normalize2(field[1]));
    const auxiliary = /^(?:height|weight|gender|sex|race|alias(?:es)?|nicknames?|birthday|birthdate|date of birth|alignment|outfit|description|behaviou?r):\s*\S/i.test(cleaned);
    if (!identity && !field && !auxiliary)
      break;
  }
  return { name, fields };
}
function subjectEvidence2(lines, subject, initialAliases) {
  const aliases = new Map(initialAliases.map((alias) => [normalize2(alias), alias]));
  const fields = new Set;
  const sectionDefinitions = [];
  const owners = () => [subject, ...aliases.values()].filter((s) => !!s);
  const belongs = (name) => owners().some((owner) => normalize2(name) === normalize2(owner));
  const addAliases = (values) => {
    for (const alias of values)
      if (usefulName2(alias) && normalize2(alias) !== normalize2(subject ?? ""))
        aliases.set(normalize2(alias), alias);
  };
  let ownSection = !!subject;
  for (const [i, line] of lines.entries()) {
    const cleaned = cleanLine2(line);
    const heading = splitTitle2(cleaned.replace(/:\s*$/, "")).name;
    const explicitHeading = /^#{1,6}\s|^\*\*.*\*\*$/.test(line) || /^[^:]{1,140}:\s*$/.test(line);
    if (explicitHeading || belongs(heading)) {
      if (belongs(readIdentity2(heading).name)) {
        ownSection = true;
        addAliases(readIdentity2(heading).aliases);
        for (const field of openingProfile2(lines.slice(i), subject, [...aliases.values()]).fields)
          fields.add(field);
        const next = cleanLine2(lines[i + 1] ?? "");
        if (/^(?:an?|the)\s+/i.test(next) && definitionHead2(next))
          sectionDefinitions.push({ name: subject, aliases: [], description: next });
      } else if (!/^(?:overview|identity|profile|character(?: profile)?|biography|bio|details|aliases|names)$/i.test(heading))
        ownSection = false;
      continue;
    }
    addAliases(readAliasDeclaration2(cleaned, owners()));
    const identity = readNameField2(cleaned);
    if (identity) {
      if (ownSection && owners().some((owner) => sameIdentity2(identity.name, owner)))
        addAliases([identity.name, ...identity.aliases]);
      else
        ownSection = false;
      continue;
    }
    const aliasField = readAliasField2(cleaned);
    if (aliasField !== null) {
      if (ownSection)
        addAliases(aliasField);
      continue;
    }
    const definition = readDefinition2(cleaned);
    if (definition && !profileLabel2.test(cleaned)) {
      if (belongs(definition.name)) {
        addAliases(definition.aliases);
        if (definitionHead2(definition.description))
          ownSection = true;
      } else
        ownSection = false;
    } else if (/^[^:]{1,50}:\s*\S/.test(cleaned) && !profileLabel2.test(cleaned))
      ownSection = false;
  }
  const definitions = [...sectionDefinitions];
  for (const line of lines) {
    if (profileLabel2.test(cleanLine2(line)))
      continue;
    const definition = readDefinition2(line);
    if (definition && belongs(definition.name))
      definitions.push(definition);
  }
  aliases.delete(normalize2(subject ?? ""));
  return { aliases: [...aliases.values()], definitions, fields };
}
function isDisabled2(row) {
  return row.enabled === false || row.enabled === 0 || [row.disable, row.disabled].some((flag) => flag === true || flag === 1);
}
function prepare2(row, id) {
  const body = visible2(string2(row.content), true);
  const lines = body.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const parsed = splitTitle2(string2(row.comment) || string2(row.title) || string2(row.name));
  const titleIdentity = readIdentity2(parsed.name);
  const opening = openingDefinition2(lines);
  const aliases = new Set([...strings3(row.aliases).filter(usefulName2), ...titleIdentity.aliases]);
  const primarySubject = [titleIdentity.name, opening?.name ?? ""].find(usefulName2) ?? null;
  if (opening && primarySubject && normalize2(opening.name) === normalize2(primarySubject))
    for (const alias of opening.aliases)
      aliases.add(alias);
  const profile = openingProfile2(lines, primarySubject, [...aliases]);
  const subject = primarySubject ?? (usefulName2(profile.name) ? profile.name : null);
  if (profile.name && subject && sameIdentity2(profile.name, subject))
    aliases.add(profile.name);
  const evidence = subjectEvidence2(lines, subject, [...aliases]);
  for (const field of evidence.fields)
    profile.fields.add(field);
  const tags = strings3(row.tags);
  const groups = [row.category, row.folder, row.group].flatMap(strings3).flatMap((s) => s.split(/\s*[/\u203A>]\s*/));
  const isRegex = row.use_regex === true || row.use_regex === 1 || row.useRegex === true;
  const keys = isRegex ? [] : strings3(row.keys ?? row.key).filter((k) => !/^\/.*\/[a-z]*$/i.test(k));
  return { id, subject, aliases: evidence.aliases, definitions: evidence.definitions, titleKind: parsed.kind, body, lines, tags, groups, keys, bioFields: profile.fields };
}
function classify2(e) {
  const candidates = [];
  const subject = e.subject ?? "";
  let lead = "";
  for (const line of e.lines.slice(0, 5)) {
    const cleaned = line.replace(/^#{1,6}\s*/, "").trim();
    if (normalize2(splitTitle2(cleaned).name) === normalize2(subject) || /^[^:]{1,30}:/.test(cleaned))
      continue;
    lead = cleaned;
    break;
  }
  const match = /^(.{1,140}?)\s+(?:is|was|are|were)\s+(?:a |an |the )?(.+)/i.exec(lead);
  const namedDef = match && [subject, ...e.aliases].some((n) => n && normalize2(match[1]) === normalize2(n));
  const fragment = /^(?:an?|the)\s+(.+)/i.exec(lead);
  const definition = namedDef ? match[2] : fragment?.[1] ?? "";
  const head = definitionHead2(definition);
  const directKinds = new Set(types2.filter((k) => e.definitions.some((def) => kinds2[k].test(definitionHead2(def.description)))));
  const prose = e.lines.filter((l) => normalize2(splitTitle2(l).name) !== normalize2(subject)).join(" ").slice(0, 1800);
  const restatesTitle = e.lines[0] && normalize2(splitTitle2(e.lines[0]).name) === normalize2(subject);
  for (const k of types2) {
    const facts = [];
    const record = (source, points) => facts.push({ source, points });
    if (e.tags.some((t) => category2[k].test(t)) || e.groups.some((t) => category2[k].test(t)) || e.titleKind === k)
      record("authored category", 65);
    const titleHit = kinds2[k].test(subject);
    if (titleHit)
      record("subject wording", 28);
    if (directKinds.has(k))
      record("subject definition", 78);
    else if (head && kinds2[k].test(head))
      record(namedDef ? "subject definition" : "opening definition", namedDef ? 78 : 56);
    if (!namedDef && restatesTitle && fragment && kinds2[k].test(head) && /\b(?:ruled|located|formed|founded|built|known|established|composed)\b/i.test(lead))
      record("descriptive opening after heading", 10);
    if (k === "place" && namedDef && /^(?!not\b).{0,55}\b(?:located|situated)\s+(?:on|in|at|between|along)\b/i.test(definition))
      record("subject explicitly located", 36);
    if (titleHit && context2[k]) {
      const seen = new Set(Array.from(prose.matchAll(context2[k]), (m) => normalize2(m[0])));
      if (seen.size >= 2)
        record("independent context in prose", 34);
    }
    if (k === "character" && e.bioFields.size >= 2)
      record("profile fields", 82);
    if (e.keys.some((key) => normalize2(key) !== normalize2(subject) && category2[k].test(key)))
      record("category keyword", 12);
    if (facts.length)
      candidates.push({ type: k, score: Math.min(100, facts.reduce((a, b) => a + b.points, 0)), evidence: facts });
  }
  candidates.sort((a, b) => b.score - a.score || a.type.localeCompare(b.type));
  const [best, next] = candidates;
  const accepted = subject && directKinds.size <= 1 && best && best.score >= 60 && (!next || best.score - next.score >= 15);
  const topics = Object.entries(topicWords2).filter(([topic, pattern]) => {
    const titleHit = pattern.test(subject);
    const explicit = e.tags.some((t) => normalize2(t) === topic);
    const keyHit = e.keys.some((k) => normalize2(k) !== normalize2(subject) && pattern.test(k));
    const hits = e.lines.filter((l) => normalize2(splitTitle2(l).name) !== normalize2(subject) && pattern.test(l)).length;
    return explicit || hits > 0 && (titleHit || keyHit || hits > 1);
  }).map(([topic]) => topic);
  return { id: e.id, subject: e.subject, aliases: e.aliases, type: accepted ? best.type : null, needsReview: !accepted, candidates, topics, references: [], ambiguousNames: [] };
}
function node2() {
  return { children: new Map, ids: new Set };
}
function referenceTokens2(s) {
  return normalize2(s).match(/[\p{L}\p{N}]+(?:[-'][\p{L}\p{N}]+)*|[.,;:!?()[\]{}]/gu) ?? [];
}
function makeIndex2(entries) {
  const root = node2();
  for (const e of entries) {
    if (!e.subject)
      continue;
    for (const alias of [e.subject, ...e.aliases]) {
      const tokens = referenceTokens2(alias);
      if (!tokens.length)
        continue;
      let branch = root;
      for (const token of tokens) {
        if (!branch.children.has(token))
          branch.children.set(token, node2());
        branch = branch.children.get(token);
      }
      branch.ids.add(e.id);
    }
  }
  return root;
}
function link2(e, out, root) {
  const hits = new Map;
  const ambiguous = new Set;
  for (const [i, line] of e.lines.entries()) {
    const tokens = referenceTokens2(line);
    for (let start = 0;start < tokens.length; start++) {
      let branch = root;
      let match, end = start;
      for (let j = start;j < tokens.length; j++) {
        const next = branch.children.get(tokens[j]) ?? (/['\u2019]s$/.test(tokens[j]) ? branch.children.get(tokens[j].slice(0, -2)) : undefined);
        if (!next)
          break;
        branch = next;
        if (branch.ids.size) {
          match = branch;
          end = j;
        }
      }
      if (!match)
        continue;
      if (match.ids.size > 1)
        ambiguous.add(tokens.slice(start, end + 1).join(" "));
      else {
        const id = match.ids.values().next().value;
        if (id !== e.id) {
          if (!hits.has(id))
            hits.set(id, new Set);
          hits.get(id).add(i);
        }
      }
      start = end;
    }
  }
  out.references = [...hits].map(([targetId, lines]) => ({ targetId, role: lines.size >= 2 ? "supporting" : "mentioned" }));
  out.ambiguousNames = [...ambiguous];
  if (ambiguous.size)
    out.needsReview = true;
}
function tagBook2(input) {
  if (!object2(input))
    throw Error("Expected a lorebook object.");
  const bookId = asId2(input.bookId ?? input.id);
  if (!bookId)
    throw Error("Supply a stable bookId or id for this lorebook.");
  if (!Array.isArray(input.entries) && !object2(input.entries))
    throw Error("Expected an entries array or ID-keyed object.");
  const array = Array.isArray(input.entries);
  const entries = [];
  const ids = new Set;
  for (const [key, row] of Object.entries(input.entries)) {
    if (!object2(row))
      throw Error("Invalid entry at " + key);
    if (isDisabled2(row))
      continue;
    const id = asId2(row.uid) || asId2(row.id) || (!array ? key : "");
    if (!id || ids.has(id))
      throw Error("Missing or duplicate entry ID at " + key);
    ids.add(id);
    entries.push(prepare2(row, id));
  }
  const root = makeIndex2(entries);
  return { bookId, entries: entries.map((e) => {
    const result = classify2(e);
    link2(e, result, root);
    return result;
  }) };
}

// extension/shared/lore-cleanup.ts
var limit = 256;
var generic3 = /^(?:on the road|overview|background|notes?|rules?|setting|world|scenario|description|personality|appearance|behavior|behaviour|history|example(?: dialogue)?|relationships?|other|misc(?:ellaneous)?)$/i;
var proper2 = String.raw`[\p{Lu}][\p{L}'\u2019\-]+(?:[ \t]+[\p{Lu}][\p{L}'\u2019\-]+){0,3}`;
var distinct = (values) => [...new Map(values.filter(Boolean).map((value) => [value.toLocaleLowerCase("en-US"), value])).values()];
function aliases(text) {
  const result = [];
  const pattern = new RegExp(String.raw`\b(?:called|known as|answers to)\s+["\u201C']?(${proper2})(?=["\u201D',.;:!?\r\n]|\s+(?:and|but|when|by)\b|$)`, "gu");
  for (const match of text.matchAll(pattern))
    if (match[1].length <= 160)
      result.push(match[1]);
  return distinct(result).slice(0, 8);
}
function headingName(heading, body) {
  const subject = body.trim().match(new RegExp(String.raw`^(${proper2})(?=,|\s+(?:is|was|keeps|lives|works|has)\b)`, "u"))?.[1];
  if (subject && !/^(?:The|A|An|You|Your|Travelers|People|Someone)(?:\s|$)/.test(subject))
    return { name: subject, reason: "Subject named immediately below the heading." };
  if (generic3.test(heading) || /^(?:the|a|an|on|in|at|for)\s/i.test(heading))
    return { name: "", reason: "Heading found, but no clear subject. Keep separate or assign it." };
  const name = heading === heading.toUpperCase() ? heading.toLowerCase().replace(/(^|\s)\p{L}/gu, (letter) => letter.toUpperCase()) : heading;
  return { name, reason: "Suggested from an explicit heading. Review the name and keys." };
}
function passages(text) {
  const structured = recoveredSections(text, []);
  if (structured.some((section) => section.heading))
    return structured.map((section) => ({ content: section.content, name: section.heading || "", reason: section.heading ? "Explicit Name field." : "No clear subject; kept separate." }));
  const lines = text.match(/[^\n]*\n|[^\n]+$/g) || [];
  const starts = [];
  let offset = 0, fence = "", comment = false, depth = 0;
  for (let i = 0;i < lines.length; i++) {
    const line = lines[i], trim = line.trim();
    const marker = trim.match(/^(`{3,}|~{3,})(.*)$/);
    if (fence) {
      if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim())
        fence = "";
    } else if (comment) {
      if (line.includes("-->"))
        comment = false;
    } else if (line.includes("<!--")) {
      comment = !line.slice(line.indexOf("<!--") + 4).includes("-->");
    } else if (marker)
      fence = marker[1];
    else {
      const decorated = trim.match(/^(?:#{1,3}\s+(.+?)\s*#*|\*\*([^*]+)\*\*)$/);
      const uppercase = /^[\p{Lu}\p{N}][\p{Lu}\p{N} '\-\u2019]{1,63}$/u.test(trim) && trim.split(/\s+/).length <= 6;
      const heading = decorated?.[1] || decorated?.[2] || (uppercase ? trim : "");
      if (!depth && heading && heading.length <= 160 && (i === 0 || !lines[i - 1].trim())) {
        let next = i + 1;
        while (next < lines.length && !lines[next].trim())
          next++;
        if (next < lines.length)
          starts.push({ offset, heading, body: offset + line.length });
      }
      for (const tag of line.matchAll(/<\s*(\/?)\s*([a-z][\w-]*)\b[^>]*>/gi)) {
        if (tag[1])
          depth = Math.max(0, depth - 1);
        else if (!/\/\s*>$/.test(tag[0]) && !/^(?:br|hr|img|input|meta|link)$/i.test(tag[2]))
          depth++;
      }
    }
    offset += line.length;
  }
  if (!starts.length)
    return [{ content: text, name: "", reason: "No clear subject; kept separate." }];
  const result = [];
  if (text.slice(0, starts[0].offset).trim())
    result.push({ content: text.slice(0, starts[0].offset), name: "", reason: "Unassigned opening text." });
  else
    starts[0].offset = 0;
  starts.forEach((start, index) => {
    const end = starts[index + 1]?.offset ?? text.length;
    result.push({ content: text.slice(start.offset, end), ...headingName(start.heading, text.slice(start.body, end)) });
  });
  return result;
}
function cleanupModel(capture, version = 9) {
  const atoms = [], groups = [];
  let chars = 0;
  capture.books.forEach((book, bookIndex) => {
    if (book.kind !== "raw")
      return;
    entries(book).forEach((row, entry) => {
      chars += row.content.length;
      if (chars > 8000000)
        throw Error("This recovery is too large for cleanup. Its original entries are still available.");
      const pieces = version === 1 ? passages(row.content) : lorePassages(row.content, version >= 6 ? 5 : version === 5 ? 4 : version);
      pieces.forEach((piece, part) => {
        if (atoms.length >= limit)
          throw Error("This recovery has too many sections for cleanup. Its original entries are still available.");
        const assigned = pieces.length === 1 && row.extensions?.recovered_lore?.method === "identity-heading";
        const suggestion = version >= 4 ? loreLabels(piece.content, piece.name) : null;
        const name = assigned ? book.name : suggestion?.name || piece.name;
        const keys = distinct([...assigned && Array.isArray(row.key) ? row.key.filter((key) => typeof key === "string") : suggestion ? suggestion.keys : name ? [name] : [], ...!suggestion && name ? aliases(piece.content) : []]).slice(0, 24);
        const id = `r${bookIndex}-${entry}-${part}`;
        atoms.push({ id, bookId: book.id, entry, part, content: piece.content, name, keys, reason: assigned ? "Identity matched during extraction." : piece.reason });
        groups.push({ id: `cleanup-${atoms.length - 1}`, name: name || (version >= 3 && pieces.length > 1 ? `Recovered section ${atoms.length}` : "Unsorted lore"), keys, parts: [id] });
      });
    });
  });
  if (version >= 4) {
    for (let i = 0;i < groups.length; i++) {
      const atom = atoms.find((atom) => atom.id === groups[i].parts[0]), topic = parentLoreTopic(atom.content);
      if (!topic)
        continue;
      groups[i].name = topic === topic.toUpperCase() ? topic.toLowerCase().replace(/^\p{L}/u, (c) => c.toUpperCase()) : topic;
      groups[i].keys = [groups[i].name, ...groups[i].keys.filter((key) => key.toLowerCase() !== groups[i].name.toLowerCase())];
      while (i + 1 < groups.length) {
        const next = atoms.find((atom) => atom.id === groups[i + 1].parts[0]);
        if (next.bookId !== atom.bookId || next.entry !== atom.entry || !continuesParentTopic(next.content, topic))
          break;
        groups[i].parts.push(...groups[i + 1].parts);
        groups[i].keys = distinct([...groups[i].keys, ...groups[i + 1].keys]).slice(0, 24);
        groups.splice(i + 1, 1);
      }
    }
  }
  if (version >= 5)
    for (const group of groups) {
      const sources = atoms.filter((atom) => group.parts.includes(atom.id)), content = sources.map((atom) => atom.content).join("");
      const suggestion = selectLoreKeys(group.name, content, version >= 7 ? 7 : version >= 6 ? 6 : 5);
      const original = sources.length === 1 ? entries(capture.books.find((book) => book.id === sources[0].bookId))[sources[0].entry] : null;
      if (original?.extensions?.recovered_lore?.method === "identity-heading" && group.keys.length)
        suggestion.keys = [...group.keys];
      group.name = suggestion.name;
      group.keys = suggestion.keys;
      group.reviewed = false;
      group.activation = "auto";
    }
  return { atoms, plan: { version, groups } };
}
function cleanupContent(sources) {
  return sources.map((atom, index) => {
    const previous = sources[index - 1];
    return (previous && (previous.bookId !== atom.bookId || previous.entry !== atom.entry || previous.part + 1 !== atom.part) ? `

` : "") + atom.content;
  }).join("");
}
function cleanupAnnotations(atoms, plan) {
  if (plan.version < 8)
    return new Map;
  const rows = plan.groups.map((group) => ({
    uid: group.id,
    comment: /^(?:unsorted lore|recovered section\b.*|new entry|character details)$/i.test(group.name.trim()) ? "" : group.name,
    content: cleanupContent(atoms.filter((atom) => group.parts.includes(atom.id))),
    key: [...group.keys]
  }));
  return new Map((plan.version >= 9 ? tagBook : tagBook2)({ bookId: "recovered-lore", entries: rows }).entries.map((entry) => [entry.id, entry]));
}
function cleanupReview(group, atoms, plan) {
  const sources = atoms.filter((atom) => group.parts.includes(atom.id)), content = sources.map((atom) => atom.content).join("");
  const reasons = keyReviewReasons(group.name, group.keys, content, plan.version >= 7 ? 7 : plan.version >= 6 ? 6 : 5);
  if (group.parts.length > 1)
    reasons.push(`Grouping uncertainty: ${group.parts.length} source sections were combined. Check whether they belong in one entry or should be separated.`);
  else if (sources.some((atom) => /No reliable|No clear|Opening text|Unassigned opening/i.test(atom.reason)))
    reasons.push("Boundary uncertainty: the source has no clear entry heading. Check the source text to confirm where this entry should start and end.");
  if (content.trim().startsWith("[") && (content.match(/\[/g) || []).length !== (content.match(/\]/g) || []).length)
    reasons.push("Boundary uncertainty: the source has mismatched brackets, which may only be a formatting issue. Check the first and last sentences to confirm this entry starts and ends in the right place.");
  if (characterLore(content, plan.version >= 6))
    for (const key of group.keys.filter((key) => !key.includes(" "))) {
      const collisions = plan.groups.filter((other) => other.id !== group.id && other.name.toLowerCase() !== group.name.toLowerCase() && other.keys.some((otherKey) => otherKey.toLowerCase() === key.toLowerCase()) && characterLore(atoms.filter((atom) => other.parts.includes(atom.id)).map((atom) => atom.content).join(""), plan.version >= 6));
      if (collisions.length)
        reasons.push(`Tag uncertainty: \u201C${key}\u201D is also an activation key for another character entry. Check whether both entries should activate when this name appears.`);
    }
  if (plan.version < 5)
    reasons.push("Earlier saved review: this plan retains the older disabled setting. This notice does not indicate a problem with the entry text.");
  const needsReview = group.reviewed !== true && reasons.length > 0;
  const enabled = plan.version >= 5 && (group.activation === "enabled" || group.activation !== "disabled" && !needsReview);
  return { reasons: [...new Set(reasons)], needsReview, enabled };
}
function validateCleanup(capture, value) {
  const plan = value;
  if (!plan || ![1, 2, 3, 4, 5, 6, 7, 8, 9].includes(plan.version))
    throw Error("Invalid lore cleanup plan. Reopen the review.");
  const { atoms } = cleanupModel(capture, plan.version), known = new Set(atoms.map((atom) => atom.id)), used = new Set;
  if (!Array.isArray(plan.groups) || !atoms.length || !plan.groups.length || plan.groups.length > limit)
    throw Error("Invalid lore cleanup plan. Reopen the review.");
  const ids = new Set(capture.books.filter((book) => book.kind !== "raw").map((book) => book.id));
  const groups = plan.groups.map((group) => {
    if (!group || typeof group.id !== "string" || !/^cleanup-[a-zA-Z0-9_-]{1,80}$/.test(group.id) || ids.has(group.id))
      throw Error("Invalid cleanup group identifier.");
    ids.add(group.id);
    if (typeof group.name !== "string" || !group.name.trim() || group.name.length > 160)
      throw Error("Give each cleanup entry a name of at most 160 characters.");
    if (!Array.isArray(group.keys) || group.keys.length > 24 || group.keys.some((key) => typeof key !== "string" || !key.trim() || key.length > 160))
      throw Error("Use at most 24 nonempty activation keys, each at most 160 characters.");
    if (!Array.isArray(group.parts) || !group.parts.length || group.parts.length > limit)
      throw Error("A cleanup group has no source passages.");
    const parts = group.parts.map((id) => {
      if (typeof id !== "string" || !known.has(id) || used.has(id))
        throw Error("Cleanup passages are missing, duplicated or changed. Reopen the review.");
      used.add(id);
      return id;
    });
    if (plan.version >= 5) {
      if (group.reviewed !== undefined && typeof group.reviewed !== "boolean")
        throw Error("Invalid entry review status.");
      if (group.activation !== undefined && !["auto", "enabled", "disabled"].includes(group.activation))
        throw Error("Choose a valid entry activation setting.");
    }
    return { id: group.id, name: group.name.trim(), keys: distinct(group.keys.map((key) => key.trim())), parts, ...plan.version >= 5 ? { reviewed: group.reviewed === true, activation: group.activation || "auto" } : {} };
  });
  if (used.size !== known.size)
    throw Error("Cleanup must preserve every source passage. Uncheck a book to omit it from this save.");
  return { version: plan.version, groups };
}
function applyCleanup(capture, value) {
  const plan = validateCleanup(capture, value), { atoms } = cleanupModel(capture, plan.version);
  const annotations = cleanupAnnotations(atoms, plan);
  const books = plan.groups.map((group) => {
    const sources = atoms.filter((atom) => group.parts.includes(atom.id));
    const content = cleanupContent(sources);
    const review = cleanupReview(group, atoms, plan);
    const row = {
      content,
      comment: group.name,
      key: [...group.keys],
      disable: plan.version < 5 || !review.enabled,
      useRegex: false,
      ...plan.version >= 5 ? { matchWholeWords: true, caseSensitive: false } : {},
      extensions: {
        recovered_lore: { suggestedKeys: [...group.keys], keySource: "review-cleanup", originalActivationKnown: false, sourceBoundariesKnown: false },
        lore_cleanup: { version: plan.version, sources: sources.map(({ id, bookId, entry, part }) => ({ id, bookId, entry, part })), ...plan.version >= 5 ? { reviewed: group.reviewed === true, activation: group.activation || "auto", needsReview: review.needsReview } : {} },
        ...annotations.has(group.id) ? { lore_tagger: { version: plan.version >= 9 ? 2 : 1, bookId: capture.id, ...annotations.get(group.id) } } : {}
      }
    };
    return { id: group.id, name: group.name, kind: plan.version >= 5 ? "reconstructed" : "raw", worldInfo: { entries: { 0: row } } };
  });
  return { ...capture, books: [...capture.books.filter((book) => book.kind !== "raw"), ...books] };
}

// extension/shared/extraction-profile.ts
var JANITOR_EXTRACTION_PROFILE = Object.freeze({
  channel: "master",
  extractor: "basic",
  allowHiddenDefinition: true,
  advancedRecovery: false
});
function advancedExtractionUnavailable() {
  return Object.assign(Error("Advanced lore recovery and recovery tests are unavailable in this basic extractor build."), { code: "ADVANCED_EXTRACTION_UNAVAILABLE" });
}

// extension/shared/tags.ts
var label = (value) => value.normalize("NFKC").trim().replace(/^[^\p{L}\p{N}]+/u, "").trim();
var tagKey = (value) => label(value).toLowerCase().replace(/[\s_-]+/g, "");
function catalogTags(...groups) {
  const result = new Map;
  const add = (value) => {
    if (typeof value !== "string")
      return;
    const name = label(value).slice(0, 100), key = tagKey(name);
    if (key && !result.has(key) && result.size < 512)
      result.set(key, name);
  };
  for (let group of groups) {
    if (typeof group === "string" && group.startsWith("[")) {
      try {
        group = JSON.parse(group);
      } catch {
        continue;
      }
    }
    if (!Array.isArray(group))
      continue;
    for (const value of group)
      if (typeof value === "string")
        add(value);
      else if (value && typeof value === "object") {
        add(value.name || value.label || value.tag_name);
        add(value.slug || value.tagSlug);
      }
  }
  return [...result.values()];
}
function validateExcludedTags(value) {
  if (!Array.isArray(value) || value.length > 200 || value.some((v) => typeof v !== "string" || v.length > 100 || !tagKey(v)))
    throw Error("Choose up to 200 tags, each between 1 and 100 characters.");
  return catalogTags(value);
}

// extension/shared/datacat-tokens.ts
function validTokenCount(value) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}
function validDatacatTokens(value) {
  if (!value || typeof value !== "object")
    return false;
  return "enabled" in value && typeof value.enabled === "boolean" && "minimum" in value && validTokenCount(value.minimum) && value.minimum > 0;
}

// extension/shared/card-favorite.ts
function favoriteRequest(source, id, liked) {
  if (source !== "saucepan" && source !== "chub" && source !== "janitor")
    throw Error("Liking is not available for this site yet.");
  if (liked !== undefined && typeof liked !== "boolean")
    throw Error("Choose whether to like this card.");
  return { source, id: source === "chub" ? chubPath(id) : uuid(id), liked };
}

// extension/shared/download-safety.ts
var downloadSources = ["janitor", "chub", "saucepan", "datacat"];
var downloadQueueLimit = 20;
function janitorDownloadUrl(value) {
  const url = new URL(String(value));
  const id = url.pathname.match(/^\/characters\/([a-f0-9-]{36})(?:[_/].*)?$/i)?.[1];
  if (url.origin !== "https://janitorai.com" || url.username || url.password || !id)
    throw Error("Choose a JanitorAI character URL.");
  return "https://janitorai.com/characters/" + id.toLowerCase();
}

// extension/shared/controller.ts
function galleryCover(value) {
  if (Array.isArray(value))
    return value.filter((url) => typeof url === "string").slice(0, 6).map((url) => url.slice(0, 4096));
  return typeof value === "string" ? value.slice(0, 4096) : null;
}
function queueOf(state) {
  return { ...state.queue ?? { revision: 0, waiting: [] }, batch: state.downloadBatch ?? null };
}
function downloadsOf(state) {
  const downloads = { ...state.downloads };
  if (state.jobId && state.currentDownload?.source) {
    downloads[state.currentDownload.source] = { ...state.currentDownload, id: state.jobId };
    delete state.jobId;
    delete state.currentDownload;
  }
  state.downloads = downloads;
  return downloads;
}
function historyStatus(card) {
  return card.corrupt ? "unreadable" : card.status;
}
function sameHistoryEntry(mark, card) {
  return !!mark && mark.status === historyStatus(card) && mark.ts === (card.ts || 0);
}
function createController(api, nativeSource, insertRows) {
  const locks = new Map;
  const imports = new Map;
  const importTasks = new Map;
  const read = (user, path, fallback) => api.userStorage.getJson(path, { userId: user, fallback });
  const write = (user, path, data) => api.userStorage.setJson(path, data, { userId: user });
  async function inOrder(user, fn) {
    const task = (locks.get(user) ?? Promise.resolve()).then(fn);
    const tail = task.then(() => {}, () => {});
    locks.set(user, tail);
    try {
      return await task;
    } finally {
      if (locks.get(user) === tail)
        locks.delete(user);
    }
  }
  async function exclusive(user, fn) {
    if (locks.has(user))
      throw new Error("Another action is starting. Please wait a moment.");
    return inOrder(user, fn);
  }
  const receiptPath = (id) => `imports/${identifier(id)}.json`;
  async function receipt(user, id) {
    const saved = await read(user, receiptPath(id), null);
    if (saved?.status === "running" && !imports.has(user + ":" + id))
      return { ...saved, status: "interrupted", error: "Lumiverse restarted during import. Review the listed items before retrying; automatic retry is blocked to avoid duplicates." };
    return saved;
  }
  async function runImport(user, capture, selected, job) {
    const key = user + ":" + capture.id;
    const save = () => write(user, receiptPath(capture.id), job);
    try {
      const card = characterInput(capture, []);
      const avatar = avatarInput(capture.character.avatarBase64);
      const books = importBooks(capture, selected, job.loreLayout === "single-book-v1", job.normalizedUserMacro === true);
      job.total = books.reduce((n, b) => n + b.rows.length, 0);
      await save();
      for (const { book, rows } of books) {
        const created = await api.world_books.create({ name: book.name, description: `Imported with Character Browser from ${capture.sourceUrl || "a saved capture"}`, metadata: { jar_card_pulls: { captureId: capture.id, sourceBook: book.id, kind: book.kind } } }, user);
        job.bookIds.push(created.id);
        await save();
        for (let offset = 0;offset < rows.length; offset += 64) {
          const batch = rows.slice(offset, offset + 64);
          if (insertRows)
            insertRows(user, created.id, batch);
          else
            for (const row of batch)
              await api.world_books.entries.create(created.id, row, user);
          job.progress += batch.length;
          await save();
          if (offset + batch.length < rows.length)
            await new Promise((resolve) => setTimeout(resolve, 0));
        }
      }
      card.world_book_ids = job.bookIds;
      const created = await api.characters.create(card, user);
      job.characterId = created.id;
      await save();
      if (avatar)
        await api.characters.setAvatar(created.id, avatar, user);
      job.status = "done";
      job.finishedAt = Date.now();
      await save();
    } catch (error) {
      const remaining = [];
      if (job.characterId) {
        try {
          await api.characters.delete(job.characterId, user);
          job.characterId = null;
        } catch {
          remaining.push(`Character ${job.characterId}`);
        }
      }
      for (const id of [...job.bookIds].reverse()) {
        try {
          await api.world_books.delete(id, user);
          job.bookIds = job.bookIds.filter((x) => x !== id);
        } catch {
          remaining.push(`Lorebook ${id}`);
        }
      }
      job.status = remaining.length ? "partial" : "failed";
      job.error = String(error.message || error);
      job.remaining = remaining;
      try {
        await save();
      } catch {}
    } finally {
      if (job.status === "done" || job.status === "failed")
        imports.delete(key);
    }
  }
  async function beginImport(user, capture, selected, currentState, loreCleanup) {
    const id = capture.id;
    if (!capture.ready)
      throw new Error("Capture the full definition first.");
    if (!Array.isArray(selected) || selected.some((x) => typeof x !== "string" || !capture.books.some((b) => b.id === x)) || new Set(selected).size !== selected.length)
      throw new Error("Choose valid lorebooks from the preview.");
    if (!await api.permissions.has("characters") || selected.length && !await api.permissions.has("world_books"))
      throw new Error("Grant Characters and World Books in the extension\u2019s permissions.");
    const job = { captureId: id, name: captureDisplayName(capture), status: "running", characterId: null, bookIds: [], selectedBooks: [...selected], progress: 0, total: 0, startedAt: Date.now() };
    if (capture.source === "janitor-native")
      job.normalizedUserMacro = true;
    if (capture.source === "janitor-native")
      job.loreLayout = "single-book-v1";
    if (loreCleanup)
      job.loreCleanup = structuredClone(loreCleanup);
    await nativeSource(user, "/claim-save", { id, fingerprint: capture.fingerprint });
    const state = currentState ?? await read(user, "state.json", {});
    state.importId = id;
    await write(user, "state.json", state);
    await write(user, receiptPath(id), job);
    imports.set(user + ":" + id, job);
    const key = user + ":" + id;
    const task = runImport(user, capture, selected, job).finally(() => importTasks.delete(key));
    importTasks.set(key, task);
    return { ...job };
  }
  async function restoreResult(user, state, item, result) {
    const entry = state.downloadBatch?.items.find((row) => row.ticket === item.ticket);
    if (result.captureId) {
      const id = identifier(result.captureId), old = imports.get(user + ":" + id) || await receipt(user, id);
      if (!old && item.source !== "janitor") {
        const capture = await nativeSource(user, `/captures/${id}`);
        try {
          await beginImport(user, capture, capture.books.map((book) => book.id), state);
        } catch (error) {
          if (entry)
            entry.error = String(error.message);
        }
      }
      if (entry) {
        entry.captureId = id;
        entry.status = "done";
        entry.finishedAt = Date.now();
      }
      return true;
    }
    if (result.outcome) {
      if (entry) {
        entry.status = result.outcome === "canceled" ? "canceled" : "failed";
        entry.finishedAt = Date.now();
      }
      return true;
    }
    return false;
  }
  return async function handle(user, command, args = {}) {
    if (!user)
      throw new Error("Your Lumiverse session is missing. Sign in again.");
    switch (command) {
      case "processing-settings":
      case "save-processing":
      case "processing-activity":
      case "cancel-read":
        return nativeSource(user, "/" + command, args);
      case "login-frame":
      case "login-input":
      case "login-cancel":
        return nativeSource(user, "/" + command, args);
      case "safety":
      case "save-safety":
      case "pause-downloads":
      case "resume-downloads":
        return nativeSource(user, "/" + command, args);
      case "state": {
        const saved = await read(user, "browser-filters.json", { excludedTags: [] }), state = await read(user, "state.json", {});
        downloadsOf(state);
        return { ...state, queue: queueOf(state), native: true, filters: { ...saved, includeNsfw: saved.includeNsfw === true } };
      }
      case "enqueue-download":
        return inOrder(user, async () => {
          const source = args.source;
          if (!downloadSources.includes(source))
            throw Error("Choose a supported download source.");
          const target = source === "janitor" ? janitorDownloadUrl(args.target) : source === "chub" ? chubPath(args.target) : uuid(args.target);
          const ticket = identifier(args.ticket), key = source + "/" + target.toLowerCase();
          const name = typeof args.name === "string" && args.name.trim() ? args.name.trim().slice(0, 300) : target;
          const state = await read(user, "state.json", {}), queue = queueOf(state);
          if (Object.values(downloadsOf(state)).some((item) => item.key === key) || queue.waiting.some((item) => item.key === key || item.ticket === ticket))
            return { queue, duplicate: true };
          if (queue.waiting.length >= downloadQueueLimit)
            throw Error("The queue is full (20 cards). Finish or remove queued cards before adding more.");
          const item = { source, target, key, ticket, name, queuedAt: Date.now() };
          const downloads = downloadsOf(state);
          if (!queue.waiting.length && !Object.keys(downloads).length)
            state.downloadBatch = { id: ticket, items: [] };
          state.downloadBatch ??= { id: ticket, items: [] };
          state.downloadBatch.items.push({ ...item, status: "queued" });
          const next = { revision: queue.revision + 1, waiting: [...queue.waiting, item] };
          await write(user, "state.json", { ...state, queue: next });
          return { queue: queueOf({ ...state, queue: next }) };
        });
      case "prioritize-download":
        return inOrder(user, async () => {
          const ticket = identifier(args.ticket), state = await read(user, "state.json", {}), queue = queueOf(state);
          const item = queue.waiting.find((row) => row.ticket === ticket);
          if (!item)
            throw Error("This card has already started or left the queue.");
          state.queue = { revision: queue.revision + 1, waiting: [item, ...queue.waiting.filter((row) => row.ticket !== ticket)] };
          if (state.downloadBatch?.items) {
            const rows = state.downloadBatch.items, entry = rows.find((row) => row.ticket === ticket);
            if (entry) {
              const rest = rows.filter((row) => row.ticket !== ticket), first = rest.findIndex((row) => queue.waiting.some((item) => item.ticket === row.ticket));
              rest.splice(first < 0 ? rest.length : first, 0, entry);
              state.downloadBatch.items = rest;
            }
          }
          await write(user, "state.json", state);
          return { queue: queueOf(state) };
        });
      case "save-filters":
        return inOrder(user, async () => {
          if (args.includeNsfw !== undefined && typeof args.includeNsfw !== "boolean")
            throw Error("Choose whether to show NSFW cards.");
          const previous = await read(user, "browser-filters.json", { excludedTags: [] });
          const filters = { ...previous, includeNsfw: args.includeNsfw ?? previous.includeNsfw === true };
          if (args.datacatTokens !== undefined) {
            if (!validDatacatTokens(args.datacatTokens))
              throw Error("Choose a positive whole number for the Datacat minimum.");
            filters.datacatTokens = { enabled: args.datacatTokens.enabled, minimum: args.datacatTokens.minimum };
          }
          if (args.excludedTags !== undefined || args.datacatTokens === undefined)
            filters.excludedTags = validateExcludedTags(args.excludedTags);
          await write(user, "browser-filters.json", filters);
          return filters;
        });
      case "janitor-media-badge":
        return nativeSource(user, "/janitor-media-badge", { id: args.id });
      case "datacat-media-badge": {
        const filters = await read(user, "browser-filters.json", {});
        return nativeSource(user, "/datacat-media-badge", { id: args.id, includeNsfw: filters.includeNsfw === true });
      }
      case "saucepan-gallery-badge":
      case "chub-gallery-badge": {
        const filters = await read(user, "browser-filters.json", {});
        if (command === "saucepan-gallery-badge" && typeof args.includeNsfw === "boolean" && args.includeNsfw !== (filters.includeNsfw === true))
          return { hasGallery: null };
        return nativeSource(user, "/" + command, { id: args.id, cover: galleryCover(args.cover), includeNsfw: filters.includeNsfw === true });
      }
      case "card-favorite": {
        const { source, id, liked } = favoriteRequest(args.source, args.id, args.liked);
        if (source === "janitor" && liked === undefined && args.readKey !== undefined) {
          return nativeSource(user, "/card-favorite", { source, id, readKey: args.readKey, _client: args._client });
        }
        if (source === "janitor" && liked !== undefined && args.waitKey !== undefined) {
          return nativeSource(user, "/card-favorite", { source, id, liked, waitKey: args.waitKey, _client: args._client });
        }
        return nativeSource(user, "/card-favorite", { source, id, ...liked === undefined ? {} : { liked } });
      }
      case "janitor-chat-greetings":
        return nativeSource(user, "/janitor-chat-greetings", { url: args.url, requestId: args.requestId, ...args.readKey !== undefined ? { readKey: args.readKey, _client: args._client } : {} });
      case "gallery": {
        const filters = await read(user, "browser-filters.json", {});
        return nativeSource(user, "/gallery", { source: args.source, id: args.id, cover: galleryCover(args.cover), includeNsfw: filters.includeNsfw === true, ...args.readKey !== undefined ? { readKey: args.readKey, _client: args._client } : {} });
      }
      case "catalog-tags":
        return nativeSource(user, "/catalog-tags", args);
      case "catalog-lorebooks":
        return nativeSource(user, "/catalog-lorebooks", args);
      case "tag-options":
        return nativeSource(user, "/tag-options", args);
      case "accounts":
        return nativeSource(user, "/accounts");
      case "sign-out":
        return nativeSource(user, "/sign-out", { source: args.source });
      case "chub-link":
        return exclusive(user, () => nativeSource(user, "/chub-link", { token: args.token }));
      case "datacat-client":
        return nativeSource(user, "/datacat-client", args);
      case "list": {
        const result = await nativeSource(user, "/captures", { version: args.version, force: args.force === true });
        if (result.unchanged) {
          const state = await read(user, "state.json", {});
          return { ...result, queue: queueOf(state) };
        }
        const hidden = new Map((await read(user, "deleted-history.json", [])).map((mark) => [mark.id, mark]));
        const state = await read(user, "state.json", {});
        return { ...result, queue: queueOf(state), captures: result.captures.filter((card) => !sameHistoryEntry(hidden.get(card.id), card)).map((card) => card.status === "running" && !imports.has(user + ":" + card.id) ? { ...card, status: "interrupted" } : card) };
      }
      case "delete-history":
        return inOrder(user, async () => {
          const id = identifier(args.id), marks = await read(user, "deleted-history.json", []);
          const previous = marks.find((mark) => mark.id === id);
          if (previous && previous.status === args.status && previous.ts === args.ts)
            return {};
          const { captures } = await nativeSource(user, "/captures");
          const card = captures.find((row) => row.id === id);
          const mark = { id, status: args.status, ts: args.ts };
          if (!card || !["done", "canceled", "download-failed", "unreadable"].includes(mark.status) || !sameHistoryEntry(mark, card))
            throw Error("This history entry changed. Refresh Recent Extractions.");
          await write(user, "deleted-history.json", [...marks.filter((item) => item.id !== id), mark]);
          return {};
        });
      case "cancel-extraction": {
        if (args.kind === "queued" && args.persisted === true)
          return inOrder(user, async () => {
            const id = identifier(args.id), state = await read(user, "state.json", {}), queue = queueOf(state);
            const item = queue.waiting.find((row) => row.ticket === id);
            if (!item)
              return { queue };
            await nativeSource(user, "/cancel-extraction", { kind: "queued", id, source: item.source, name: item.name });
            const next = { revision: queue.revision + 1, waiting: queue.waiting.filter((row) => row.ticket !== id) };
            const entry = state.downloadBatch?.items.find((row) => row.ticket === id);
            if (entry)
              entry.status = "canceled";
            await write(user, "state.json", { ...state, queue: next });
            return { queue: queueOf({ ...state, queue: next }) };
          });
        return exclusive(user, () => nativeSource(user, "/cancel-extraction", args));
      }
      case "preview": {
        const id = identifier(args.id);
        const capture = await nativeSource(user, `/captures/${id}`, { reviewMedia: true });
        await exclusive(user, async () => {
          const state = await read(user, "state.json", {});
          await write(user, "state.json", { ...state, captureId: id });
        });
        const saved = await receipt(user, id);
        const convert = capture.source === "janitor-native" && (!saved || saved.status === "failed" || saved.normalizedUserMacro === true);
        const reviewed = saved?.loreCleanup && saved.status !== "failed" ? applyCleanup(capture, saved.loreCleanup) : capture;
        return { ...preview(reviewed, convert), receipt: saved };
      }
      case "start":
        if (args.transient === true) {
          if (args.operation === "datacat-lorebook-info")
            return nativeSource(user, "/jobs", { operation: args.operation, transient: true, ...args.readKey ? { readKey: args.readKey, _client: args._client } : {}, ...args.readKey ? { readKey: args.readKey, _client: args._client } : {}, path: uuid(args.path), bookId: datacatBookId(args.bookId) });
          if (args.operation === "saucepan-lorebook-info")
            return nativeSource(user, "/jobs", { operation: args.operation, transient: true, ...args.readKey ? { readKey: args.readKey, _client: args._client } : {}, ...args.readKey ? { readKey: args.readKey, _client: args._client } : {}, path: uuid(args.path), bookId: uuid(args.bookId) });
          if (args.operation === "chub-lorebook-info")
            return nativeSource(user, "/jobs", { operation: args.operation, transient: true, ...args.readKey ? { readKey: args.readKey, _client: args._client } : {}, ...args.readKey ? { readKey: args.readKey, _client: args._client } : {}, path: chubPath(args.path), bookId: chubBookId(args.bookId) });
          if (args.operation === "janitor-lorebook-info" || args.operation === "janitor-script-info") {
            const url = janitorDownloadUrl(args.url);
            uuid(new URL(url).pathname.split("/")[2]);
            return nativeSource(user, "/jobs", { operation: args.operation, transient: true, ...args.readKey ? { readKey: args.readKey, _client: args._client } : {}, ...args.readKey ? { readKey: args.readKey, _client: args._client } : {}, url, ...args.operation === "janitor-script-info" ? { scriptId: uuid(args.scriptId) } : { bookId: uuid(args.bookId) } });
          }
          if (!["browse", "chub-browse", "saucepan-browse", "datacat-browse", "janitor-info", "chub-info", "saucepan-info", "datacat-info"].includes(args.operation))
            throw Error("Unsupported browse action.");
          return nativeSource(user, "/jobs", args);
        }
        return (args.queueTicket === undefined ? exclusive : inOrder)(user, async () => {
          if (!["inspect", "janitor-login", "browse", "chub-browse", "chub-inspect", "janitor-info", "chub-info", "saucepan-browse", "saucepan-info", "saucepan-inspect", "saucepan-login", "datacat-browse", "datacat-info", "datacat-inspect", "datacat-verify", "chub-login", "datacat-login", "accounts-check"].includes(args.operation))
            throw new Error("Unsupported extraction action.");
          const state = await read(user, "state.json", {}), queue = queueOf(state);
          let item;
          if (args.queueTicket !== undefined) {
            item = queue.waiting.find((row) => row.ticket === identifier(args.queueTicket));
            if (!item)
              return { queueChanged: true, queue };
            if (queue.waiting.find((row) => row.source === item.source) !== item)
              return { queueChanged: true, queue };
            if (args.operation !== (item.source === "janitor" ? "inspect" : item.source + "-inspect") || (item.source === "janitor" ? args.url : args.path) !== item.target)
              throw Error("Invalid queued download.");
            if (downloadsOf(state)[item.source])
              throw Error("Another Character Browser action is running for this source. Wait for it to finish.");
          }
          if (item) {
            const previous = await nativeSource(user, "/download-result", { ...item });
            if (await restoreResult(user, state, item, previous)) {
              state.queue = { revision: queue.revision + 1, waiting: queue.waiting.filter((row) => row.ticket !== item.ticket) };
              await write(user, "state.json", state);
              return { queueChanged: true, queue: queueOf(state) };
            }
          }
          const job = await nativeSource(user, "/jobs", { ...args, queuedAt: item?.queuedAt });
          if (job.safetyWait)
            return { ...job, queue };
          if (item)
            state.queue = { revision: queue.revision + 1, waiting: queue.waiting.filter((row) => row.ticket !== item.ticket) };
          if (job.queueCanceled) {
            await write(user, "state.json", state);
            return { queueChanged: true, queue: queueOf(state) };
          }
          const downloads = downloadsOf(state);
          if (job.download || item) {
            const download = item ?? job.download;
            downloads[download.source] = { ...download, id: job.id };
            const entry = state.downloadBatch?.items.find((row) => row.ticket === download.ticket);
            if (entry) {
              entry.jobId = job.id;
              entry.status = "running";
            }
          } else
            state.jobId = job.id;
          await write(user, "state.json", state);
          return { ...job, queue: queueOf(state) };
        });
      case "start-lore-recovery":
        throw advancedExtractionUnavailable();
      case "cancel-lore-recovery":
        return nativeSource(user, "/cancel-lore-recovery", { id: identifier(args.id) });
      case "job":
        return nativeSource(user, `/jobs/${identifier(args.id)}`);
      case "ack-job":
        return inOrder(user, async () => {
          const id = identifier(args.id), state = await read(user, "state.json", {}), downloads = downloadsOf(state);
          const entry = state.downloadBatch?.items.find((row) => row.jobId === id);
          const tracked = Object.values(downloads).find((row) => row.id === id);
          if (!tracked && (entry && ["done", "failed", "canceled"].includes(entry.status) || state.downloadBatch?.items.some((row) => row.previousJobId === id)))
            return { queue: queueOf(state), recovered: true };
          let resumed = false, recovered = false;
          if (entry || tracked) {
            const job = await nativeSource(user, `/jobs/${id}`).catch((error) => {
              if (error?.code === "DOWNLOAD_JOB_MISSING")
                return null;
              throw error;
            });
            if (job?.status === "running")
              throw Error("This download is still running.");
            if ((!job || job.status === "interrupted") && tracked?.ticket && tracked.target) {
              const result = await nativeSource(user, "/download-result", tracked);
              recovered = await restoreResult(user, state, tracked, result);
              if (!recovered) {
                if (result.job)
                  throw Error("This download is still being reconciled.");
                const item = { ...tracked, resumeCount: (tracked.resumeCount || 0) + 1 };
                delete item.id;
                const waiting = queueOf(state).waiting.filter((row) => row.ticket !== item.ticket);
                const ranks = new Map((state.downloadBatch?.items || []).map((row, index) => [row.ticket, index]));
                waiting.push(item);
                waiting.sort((a, b) => Number(ranks.get(a.ticket) ?? -1) - Number(ranks.get(b.ticket) ?? -1));
                state.queue = { ...queueOf(state), waiting };
                resumed = true;
                if (entry) {
                  entry.status = "queued";
                  entry.resumeCount = item.resumeCount;
                  entry.interruptedAt = Date.now();
                  entry.previousJobId = id;
                  delete entry.jobId;
                  delete entry.error;
                }
              }
            } else if (entry) {
              entry.status = job?.status || "failed";
              if (job?.captureId)
                entry.captureId = job.captureId;
              entry.finishedAt = Date.now();
              entry.error = job?.saveError || job?.error;
            }
          }
          for (const [source, item] of Object.entries(downloads))
            if (item.id === id)
              delete downloads[source];
          if (state.jobId === id) {
            delete state.jobId;
            delete state.currentDownload;
          }
          state.queue = { ...queueOf(state), revision: queueOf(state).revision + 1 };
          delete state.queue.batch;
          await write(user, "state.json", state);
          return { queue: queueOf(state), resumed, recovered };
        });
      case "receipt": {
        const id = identifier(args.id);
        return imports.get(user + ":" + id) || await receipt(user, id);
      }
      case "recover":
        return exclusive(user, async () => {
          const id = identifier(args.id), key = user + ":" + id, old = imports.get(key) || await receipt(user, id);
          if (!old)
            throw Error("There is no interrupted save to recover.");
          if (old.status === "running")
            throw Error("This save is still running. Wait for it to finish.");
          if (old.status === "done" || old.status === "failed")
            return old;
          const result = await nativeSource(user, `/recovery/${id}`, old);
          await write(user, receiptPath(id), result);
          imports.delete(key);
          return result;
        });
      case "auto-import": {
        const id = identifier(args.id), key = user + ":" + id;
        await inOrder(user, async () => {
          const capture = await nativeSource(user, `/captures/${id}`);
          if (!["chub", "datacat", "saucepan"].includes(capture.source))
            throw Error("JanitorAI cards require review before saving.");
          const old = imports.get(key) || await receipt(user, id);
          if (old)
            return old;
          return beginImport(user, capture, capture.books.map((book) => book.id));
        });
        await importTasks.get(key);
        return receipt(user, id);
      }
      case "import":
        return exclusive(user, async () => {
          const id = identifier(args.id);
          const old = imports.get(user + ":" + id) || await receipt(user, id);
          if (old && old.status !== "failed")
            return old;
          const capture = await nativeSource(user, `/captures/${id}`);
          if (capture.fingerprint !== args.fingerprint)
            throw new Error("This capture changed after preview. Reload it before importing.");
          const cleanup = args.loreCleanup === undefined ? undefined : validateCleanup(capture, args.loreCleanup);
          const reviewed = cleanup ? applyCleanup(capture, cleanup) : capture;
          return beginImport(user, reviewed, args.books, undefined, cleanup);
        });
      default:
        throw new Error("Unknown Character Browser command.");
    }
  };
}

// extension/shared/recovery.ts
var equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function reconcileSave(capture, receipt, inventory) {
  const { characters, books } = inventory;
  const items = [...characters.map((c) => ({ kind: "Character", id: c.id, name: c.name })), ...books.map((b) => ({ kind: "Lorebook", id: b.id, name: b.name }))];
  const base = { ...receipt, recoveryItems: items, bookIds: books.map((b) => b.id), characterId: characters.length === 1 ? characters[0].id : null };
  if (!items.length)
    return { ...base, status: "failed", error: "No items from this save remain. You can safely retry Save Card." };
  const problem = (reason) => ({ ...base, status: "partial", error: reason + " Review the listed items in Characters/Lorebooks, then recheck. Nothing has been changed or deleted." });
  if (receipt.loreCleanup) {
    try {
      capture = applyCleanup(capture, receipt.loreCleanup);
    } catch {
      return problem("The saved cleanup plan no longer matches this capture.");
    }
  }
  if (characters.length !== 1)
    return problem("This save is incomplete or has multiple matching characters.");
  const selected = receipt.selectedBooks || books.map((b) => b.metadata?.jar_card_pulls?.sourceBook);
  if (!Array.isArray(selected) || new Set(selected).size !== selected.length || selected.some((id) => !capture.books.some((book) => book.id === id)))
    return problem("The selected source entries no longer match this capture.");
  const convertUserMacro = capture.source === "janitor-native" && receipt.normalizedUserMacro === true;
  const expectedBooks = importBooks(capture, selected, receipt.loreLayout === "single-book-v1", convertUserMacro);
  const expectedBookIds = expectedBooks.map(({ book }) => book.id);
  if (books.length !== expectedBookIds.length || new Set(expectedBookIds).size !== expectedBookIds.length)
    return problem("The selected lorebooks are incomplete.");
  const savedBookIds = books.map((b) => b.metadata?.jar_card_pulls?.sourceBook);
  if (new Set(savedBookIds).size !== savedBookIds.length || expectedBookIds.some((id) => !savedBookIds.includes(id)))
    return problem("The saved lorebooks do not match the selected source books.");
  for (const book of books) {
    const source = expectedBooks.find((row) => row.book.id === book.metadata?.jar_card_pulls?.sourceBook);
    if (!source)
      return problem("A lorebook no longer matches its source.");
    if (receipt.loreLayout === "single-book-v1" && book.name !== source.book.name)
      return problem("The compiled lorebook name has changed.");
    const expected = source.rows;
    if (book.entries.length !== expected.length)
      return problem("A lorebook has missing or added entries.");
    const originals = new Map;
    const signature = (row, keys) => JSON.stringify(keys.map((key) => key === "exclude_greeting" ? Boolean(row[key]) : row[key]));
    for (const input of expected) {
      const original = JSON.stringify(input.extensions.jar_card_pulls.original);
      const group = originals.get(original) ?? { keys: Object.keys(input).filter((k) => k !== "extensions"), counts: new Map };
      const key = signature(input, group.keys);
      group.counts.set(key, (group.counts.get(key) || 0) + 1);
      originals.set(original, group);
    }
    for (const row of book.entries) {
      const group = originals.get(JSON.stringify(row.extensions?.jar_card_pulls?.original));
      if (!group)
        return problem("Lorebook source records do not match.");
      const key = signature(row, group.keys), count = group.counts.get(key) || 0;
      if (!count)
        return problem("A lorebook has changed since extraction.");
      group.counts.set(key, count - 1);
    }
  }
  if (receipt.total != null && books.reduce((n, b) => n + b.entries.length, 0) !== receipt.total)
    return problem("The saved lore entry count differs from this import.");
  const character = characters[0], expected = characterInput(capture, books.map((b) => b.id), convertUserMacro);
  for (const [key, value] of Object.entries(expected)) {
    if (key === "extensions")
      continue;
    if (key === "world_book_ids") {
      if (!equal([...character.world_book_ids || []].sort(), [...value].sort()))
        return problem("The character\u2019s lorebook attachments have changed.");
    } else if (!equal(character[key], value))
      return problem("The character has changed since extraction.");
  }
  if (capture.character.avatarBase64 && !character.avatar_path && !character.image_id)
    return problem("The avatar did not finish saving.");
  return { ...base, status: "done", error: undefined, finishedAt: Date.now(), recovered: true };
}

// extension/src/transport.ts
function frames(value) {
  const text = JSON.stringify(value), size = 128000, total = Math.ceil(text.length / size);
  if (total > 384)
    throw new Error("This preview exceeds the 48 MB transfer limit. Choose a smaller card.");
  return total <= 1 ? [value] : Array.from({ length: total }, (_, index) => ({ _jarChunk: true, requestId: value.requestId, total, index, text: text.slice(index * size, (index + 1) * size) }));
}

// extension/src/helper-backend.ts
var channel = "card-pulls-v1";
var credential = "card-pulls-helper-v1";
function helperEndpoint(value) {
  const url = new URL(String(value || "http://127.0.0.1:43127"));
  if (url.protocol !== "http:" || !["127.0.0.1", "localhost"].includes(url.hostname) || url.username || url.password || url.pathname !== "/" || url.search || url.hash)
    throw Error("Use the local helper address, such as http://127.0.0.1:43127.");
  return url.origin;
}
function createExtension(api, native) {
  const userStorage = {
    getJson: (path, options) => api.userStorage.getJson("helper-v1/" + path, options),
    setJson: (path, value, options) => api.userStorage.setJson("helper-v1/" + path, value, options),
    list: (path, user) => api.userStorage.list("helper-v1/" + path, user),
    delete: (path, user) => api.userStorage.delete("helper-v1/" + path, user)
  };
  const paired = new Set, busy = new Set;
  let stopped = false;
  let registry = Promise.resolve();
  let installation;
  function installationId() {
    return installation ??= (async () => {
      let value = await api.storage.getJson("installation.json", { fallback: null });
      if (!value) {
        value = { id: await api.uuid.v4() };
        await api.storage.setJson("installation.json", value);
      }
      return value;
    })().catch((error) => {
      installation = undefined;
      throw error;
    });
  }
  async function remember(user, add = true) {
    registry = registry.catch(() => {}).then(async () => {
      const users = await api.storage.getJson("helper-users.json", { fallback: [] });
      const next = [...new Set(users)];
      if (add && !next.includes(user))
        next.push(user);
      await api.storage.setJson("helper-users.json", add ? next : next.filter((id) => id !== user));
    });
    await registry;
  }
  async function config(user) {
    return userStorage.getJson("helper.json", { userId: user, fallback: null });
  }
  async function call(user, route, payload, custom) {
    const settings = custom ?? await config(user);
    if (!settings)
      throw Object.assign(Error("Connect the Character Browser helper in Settings \u2192 Helper."), { code: "HELPER_UNPAIRED" });
    const endpoint = helperEndpoint(settings.endpoint), token = custom?.token ?? (custom ? null : await api.enclave.get(credential, user));
    const response = await api.cors(endpoint + route, { method: "POST", headers: { "Content-Type": "application/json", ...token ? { Authorization: "Bearer " + token } : {} }, body: JSON.stringify(payload) }).catch(() => {
      throw Object.assign(Error("Character Browser helper is unavailable. Start it on the Lumiverse server, then reconnect."), { retryable: true, code: "HELPER_UNAVAILABLE" });
    });
    let result;
    try {
      result = JSON.parse(response.body);
    } catch {
      throw Error("The helper returned an unreadable response. Check its version.");
    }
    if (response.status !== 200 || result.error)
      throw Object.assign(Error(result.error || "Helper request failed."), { code: result.code, retryable: result.retryable === true || response.status >= 500 });
    if (result.transfer) {
      const { id, total } = result.transfer;
      if (typeof id !== "string" || !Number.isInteger(total) || total < 1 || total > 80)
        throw Error("Invalid helper transfer");
      let text = "";
      for (let index = 0;index < total; index++) {
        const part = await call(user, "/v1/transfer", { id, index });
        if (typeof part.text !== "string" || part.text.length > 512000)
          throw Error("Invalid transfer chunk");
        text += part.text;
      }
      return JSON.parse(text);
    }
    return result.data;
  }
  const source = (user, path, body) => native ? native.source(user, path, body) : call(user, "/v1/source", { path, body });
  const dirty = new Map;
  async function syncReceipts(user) {
    const rows = dirty.get(user);
    if (!rows)
      return;
    for (const [id, row] of rows) {
      await source(user, "/receipt", row);
      if (rows.get(id) === row)
        rows.delete(id);
    }
  }
  const wrapped = { permissions: api.permissions, characters: api.characters, world_books: api.world_books, userStorage: { ...userStorage, setJson: async (path, value, options) => {
    await userStorage.setJson(path, value, options);
    if (/^imports\/[a-zA-Z0-9_-]+\.json$/.test(path)) {
      const user = options.userId, rows = dirty.get(user) ?? new Map;
      rows.set(value.captureId, value);
      dirty.set(user, rows);
      try {
        await syncReceipts(user);
      } catch {}
    }
  } } };
  async function inventory(user, capture, receipt) {
    const characters = [], books = [];
    async function entries(id) {
      const rows = [];
      for (let offset = 0;; ) {
        const page = await api.world_books.entries.list(id, { userId: user, limit: 100, offset });
        rows.push(...page.data);
        offset += page.data.length;
        if (!page.data.length || offset >= page.total)
          return rows;
      }
    }
    for (let offset = 0;; ) {
      const page = await api.characters.list({ userId: user, limit: 100, offset });
      for (const row of page.data) {
        if (row.extensions?.jar_card_pulls?.captureId === capture.id || row.id === receipt.characterId) {
          const full = await api.characters.get(row.id, user);
          if (full)
            characters.push(full);
        }
      }
      offset += page.data.length;
      if (!page.data.length || offset >= page.total)
        break;
    }
    for (let offset = 0;; ) {
      const page = await api.world_books.list({ userId: user, limit: 100, offset }), rows = Array.isArray(page) ? page : page.data;
      for (const row of rows) {
        if (row.metadata?.jar_card_pulls?.captureId === capture.id || (receipt.bookIds || []).includes(row.id)) {
          const full = await api.world_books.get(row.id, user);
          if (full)
            books.push({ ...full, entries: await entries(row.id) });
        }
      }
      offset += rows.length;
      if (Array.isArray(page) || !rows.length || offset >= page.total)
        break;
    }
    return reconcileSave(capture, receipt, { characters, books });
  }
  const control = createController(wrapped, async (user, path, body) => {
    if (path.startsWith("/recovery/"))
      return inventory(user, await source(user, "/captures/" + path.slice(10)), body);
    return source(user, path, body);
  });
  const recent = new Map, renewing = new Map;
  const sentFilter = new Map, filterWrites = new Map;
  function syncFilter(user) {
    const task = (filterWrites.get(user) ?? Promise.resolve()).catch(() => {}).then(async () => {
      const filters = await userStorage.getJson("browser-filters.json", { userId: user, fallback: {} });
      const value = filters.includeNsfw === true;
      if (sentFilter.get(user) === value)
        return;
      sentFilter.delete(user);
      await source(user, "/filters", { includeNsfw: value });
      sentFilter.set(user, value);
    }).finally(() => {
      if (filterWrites.get(user) === task)
        filterWrites.delete(user);
    });
    filterWrites.set(user, task);
    return task;
  }
  function renew(user, force = false) {
    const pending = renewing.get(user);
    if (pending)
      return pending;
    const previous = recent.get(user);
    if (!force && previous && Date.now() - previous.at < 4000)
      return Promise.resolve(previous.beat);
    const task = source(user, "/heartbeat").then(async (beat) => {
      if (beat.protocol !== 1)
        throw Error("Update the helper to a compatible version.");
      if (!previous || previous.beat.instanceId !== beat.instanceId)
        sentFilter.delete(user);
      if (!sentFilter.has(user))
        await syncFilter(user);
      recent.set(user, { at: Date.now(), beat });
      return beat;
    }).catch((error) => {
      recent.delete(user);
      sentFilter.delete(user);
      throw error;
    }).finally(() => renewing.delete(user));
    renewing.set(user, task);
    return task;
  }
  async function heartbeat(user) {
    if (stopped)
      return;
    const beat = await renew(user, true);
    if (busy.has(user))
      return;
    busy.add(user);
    try {
      if (!paired.has(user)) {
        const files = await userStorage.list("imports", user);
        for (const file of files) {
          if (!/^[a-zA-Z0-9_-]+\.json$/.test(file))
            continue;
          const receipt = await userStorage.getJson("imports/" + file, { userId: user, fallback: null });
          if (receipt) {
            const rows = dirty.get(user) ?? new Map;
            rows.set(receipt.captureId, receipt);
            dirty.set(user, rows);
          }
        }
        paired.add(user);
      }
      await syncReceipts(user);
      const pending = await source(user, "/pending-captures");
      const ids = [...new Set([...beat.ready, ...pending].map((job) => job.captureId))];
      for (const id of ids) {
        if (stopped)
          break;
        let receipt;
        try {
          receipt = await control(user, "auto-import", { id });
        } catch (error) {
          receipt = { captureId: id, status: "partial", error: String(error.message || error) };
        }
        if (receipt?.status === "running")
          continue;
        for (const job of beat.ready.filter((job) => job.captureId === id))
          await source(user, "/save-result", { jobId: job.id, receipt });
      }
    } finally {
      busy.delete(user);
    }
  }
  async function desktopAllowed(user) {
    try {
      return !!native && await api.users?.getRole?.(user) === "operator";
    } catch {
      return false;
    }
  }
  async function dispatch(user, command, args = {}, session = "backend") {
    args = { ...args, _client: session };
    if (!user)
      throw Error("Sign in to Lumiverse first.");
    if (command.startsWith("assist-") || ["start-lore-recovery", "cancel-lore-recovery"].includes(command) || command === "start" && (args?.operation === "janitor-recover" || args?.recoveryMode !== undefined && args.recoveryMode !== "standard" || args?.recoverLore === true || args?.recover === true || args?.benchmark === true)) {
      throw Object.assign(Error("Advanced lore recovery, recovery tests, and LLM assistance are unavailable in the basic extractor."), { code: "ADVANCED_EXTRACTION_UNAVAILABLE" });
    }
    if (native && command === "helper-status")
      return native.status(user);
    if (["browser-benchmark-status", "browser-benchmark-start", "browser-benchmark-cancel"].includes(command)) {
      if (!native)
        throw Error("Browser benchmarks require native Character Browser.");
      return native.source(user, "/" + command);
    }
    if (native && command === "helper-setup-browser")
      return native.source(user, "/native-browser-setup");
    if (native && command === "helper-cancel-browser")
      return native.source(user, "/native-browser-cancel");
    if (command === "browser-welcome" || command === "browser-welcome-dismiss") {
      const installationId = api.host?.extensionInstallationId;
      if (command === "browser-welcome") {
        const choice = await userStorage.getJson("browser-welcome.json", { userId: user, fallback: null });
        return { dismissed: !!installationId && choice?.installationId === installationId && choice.dismissed === true };
      }
      await userStorage.setJson("browser-welcome.json", { dismissed: true, installationId }, { userId: user });
      return { dismissed: true };
    }
    if (native && ["helper-pair", "helper-disconnect"].includes(command))
      throw Error("Native Character Browser does not require helper pairing.");
    if (command === "save-preview-layout") {
      const job = await control(user, "job", { id: args.id }).catch((error) => {
        if (error?.code === "DOWNLOAD_JOB_MISSING")
          throw Error("This preview expired. Reopen the card and save the sample again.");
        throw error;
      });
      const info = job?.info;
      const match = /^(janitor|chub|saucepan|datacat)-info$/.exec(job?.operation || "");
      if (!match || job.status !== "done" || typeof info?.descriptionHtml !== "string" || !info.descriptionHtml.trim())
        throw Error("Reopen the card preview to save its description.");
      const { width, viewportWidth } = args;
      if (![width, viewportWidth].every((n) => Number.isInteger(n) && n >= 1 && n <= 16384))
        throw Error("Open the Description tab and try again.");
      if (info.descriptionHtml.length > 1e6)
        throw Error("This description is too large to save as a layout sample.");
      const page = new URL(info.url);
      await userStorage.setJson("diagnostics/preview-layout.json", {
        format: 1,
        source: match[1],
        url: page.origin + page.pathname,
        width,
        viewportWidth,
        descriptionHtml: info.descriptionHtml
      }, { userId: user });
      return { saved: true };
    }
    if (command === "helper-status") {
      const settings = await config(user);
      if (!settings)
        return { paired: false };
      try {
        const beat = await source(user, "/heartbeat");
        return { paired: true, connected: true, endpoint: settings.endpoint, version: beat.version };
      } catch (error) {
        return { paired: true, connected: false, endpoint: settings.endpoint, error: error.message };
      }
    }
    if (command === "helper-pair") {
      const endpoint = helperEndpoint(args.endpoint), install = await installationId();
      const result = await call(user, "/v1/pair", { identity: install.id + ":" + user, code: args.code }, { endpoint });
      if (result.protocol !== 1 || !/^\w{64}$/.test(result.token))
        throw Error("Incompatible helper pairing response");
      await api.enclave.put(credential, result.token, user);
      await userStorage.setJson("helper.json", { endpoint, account: result.account }, { userId: user });
      await remember(user);
      paired.delete(user);
      recent.delete(user);
      sentFilter.delete(user);
      await heartbeat(user);
      return { paired: true, connected: true, version: result.version };
    }
    if (command === "helper-disconnect") {
      await call(user, "/v1/unpair", {});
      await api.enclave.delete(credential, user);
      await userStorage.delete("helper.json", user);
      paired.delete(user);
      recent.delete(user);
      sentFilter.delete(user);
      await remember(user, false);
      return { paired: false };
    }
    if (command === "state")
      await renew(user, args.reconnect === true);
    if (command === "start") {
      if (typeof args.operation === "string" && (args.operation.endsWith("-login") || args.operation === "datacat-verify")) {
        args.remoteLogin = true;
        if (args.desktopLogin === true && (!["janitor-login", "chub-login", "saucepan-login"].includes(args.operation) || !await desktopAllowed(user)))
          throw Error("Only the Lumiverse operator can open a window on this computer. Use Sign in instead.");
      }
      await renew(user, true);
    }
    if (command === "list")
      await syncReceipts(user);
    const result = await control(user, command, args);
    if (command === "accounts" && await desktopAllowed(user))
      return { ...result, desktopLogin: true };
    if (command === "job" && result?.phase === "downloaded" && !busy.has(user))
      heartbeat(user).catch(() => {});
    if (command === "save-filters" && args.includeNsfw !== undefined)
      await syncFilter(user);
    if (command === "preview" && result.hasAvatar)
      result.avatarUrl = await source(user, "/avatar", { id: args.id });
    return result;
  }
  const allowed = new Set(["helper-status", "helper-pair", "helper-disconnect", "login-frame", "login-input", "login-cancel", "state", "list", "preview", "start", "job", "ack-job", "enqueue-download", "prioritize-download", "cancel-extraction", "delete-history", "import", "receipt", "recover", "save-filters", "safety", "save-safety", "pause-downloads", "resume-downloads", "catalog-tags", "tag-options", "accounts", "sign-out", "chub-link", "datacat-client", "gallery", "janitor-chat-greetings", "chub-gallery-badge", "saucepan-gallery-badge", "datacat-media-badge"]);
  const inFlight = new Map;
  for (const command of ["processing-settings", "save-processing", "processing-activity", "cancel-read"])
    allowed.add(command);
  for (const command of ["browser-benchmark-status", "browser-benchmark-start", "browser-benchmark-cancel"])
    allowed.add(command);
  allowed.add("assist-settings");
  allowed.add("assist-save");
  allowed.add("save-preview-layout");
  allowed.add("card-favorite");
  allowed.add("start-lore-recovery");
  allowed.add("cancel-lore-recovery");
  allowed.add("catalog-lorebooks");
  allowed.add("janitor-media-badge");
  allowed.add("helper-setup-browser");
  allowed.add("helper-cancel-browser");
  allowed.add("browser-welcome");
  allowed.add("browser-welcome-dismiss");
  const unsubscribe = api.onFrontendMessage((message, user, session) => {
    if (stopped || !session || !message || message.channel !== channel || typeof message.requestId !== "string" || message.requestId.length > 100)
      return;
    const send = (value) => {
      let packets;
      try {
        packets = frames({ channel, requestId: message.requestId, ...value });
      } catch {
        packets = frames({ channel, requestId: message.requestId, error: "This card is too large to display. Try a smaller card." });
      }
      for (const frame of packets)
        api.sendToFrontend(frame, user, { frontendSessionId: session });
    };
    if (!allowed.has(message.command) || !message.args || typeof message.args !== "object" || Array.isArray(message.args)) {
      send({ error: "Unsupported Character Browser request." });
      return;
    }
    if ((inFlight.get(user) || 0) >= 24) {
      send({ error: "Character Browser is busy. Try again shortly.", retryable: true });
      return;
    }
    inFlight.set(user, (inFlight.get(user) || 0) + 1);
    dispatch(user, message.command, message.args, session).then((data) => send({ data }), (error) => send({ error: String(error?.message || error), retryable: error?.retryable === true, code: error?.code })).catch(() => {}).finally(() => inFlight.set(user, Math.max(0, (inFlight.get(user) || 1) - 1)));
  });
  const timer = setInterval(() => {
    if (stopped)
      return;
    api.storage.getJson("helper-users.json", { fallback: [] }).then((users) => Promise.all([...new Set([...users, ...native?.users() ?? []])].map((user) => heartbeat(user).catch(() => {})))).catch(() => {});
  }, 5000);
  return { dispatch, heartbeat, dispose() {
    stopped = true;
    clearInterval(timer);
    unsubscribe();
    return native?.dispose();
  } };
}

// extension/src/native-wire.ts
var CHUNK_CHARS = 48000;
var MAX_CHARS = 40000000;
var MAX_PARTS = Math.ceil(MAX_CHARS / CHUNK_CHARS);
function checksum(text) {
  let n = 2166136261;
  for (let i = 0;i < text.length; i++) {
    n ^= text.charCodeAt(i);
    n = Math.imul(n, 16777619);
  }
  return (n >>> 0).toString(16).padStart(8, "0");
}
function unwrap(value) {
  if (value?.error)
    throw Object.assign(Error(value.error.message), { code: value.error.code, retryable: value.error.retryable });
  return value?.data;
}
function validateTransfer(value) {
  if (!value || typeof value.id !== "string" || !Number.isInteger(value.characters) || value.characters < 1 || value.characters > MAX_CHARS || value.total !== Math.ceil(value.characters / CHUNK_CHARS) || !/^[a-f0-9]{8}$/.test(value.checksum))
    throw Error("Invalid native transfer.");
  return value;
}

// extension/src/credential-wire.ts
var credentialSources = ["chub", "saucepan"];
var credentialKey = (source) => "card-pulls-" + source + "-session-v1";
function credentialSource(value) {
  return credentialSources.includes(value);
}
function credentialValue(value) {
  if (value === null)
    return true;
  if (typeof value !== "string" || value.length > 16000)
    return false;
  try {
    const parsed = JSON.parse(value);
    return !!parsed && typeof parsed === "object" && !Array.isArray(parsed) && typeof parsed.token === "string" && parsed.token.length > 0 && parsed.token.length <= 8192;
  } catch {
    return false;
  }
}
function credentialRecord(value) {
  return !!value && typeof value === "object" && Object.keys(value).every((k) => k === "revision" || k === "value") && Number.isSafeInteger(value.revision) && value.revision >= 0 && credentialValue(value.value);
}
function encodeCredential(record) {
  if (!credentialRecord(record))
    throw Error("Invalid stored site credentials.");
  const text = JSON.stringify({ version: 1, ...record }).replace(/[^\x20-\x7e]/g, (char) => "\\u" + char.charCodeAt(0).toString(16).padStart(4, "0"));
  if (text.length > 65536)
    throw Error("Site credentials are too large to save.");
  return text;
}
function decodeCredential(text) {
  try {
    const { version, ...record } = JSON.parse(text);
    if (version === 1 && credentialRecord(record))
      return record;
  } catch {}
  throw Error("Stored Character Browser credentials are unreadable. Restore the matching Lumiverse identity or replace the saved credential.");
}

// extension/src/credential-host.ts
var unavailable = () => Error("Lumiverse could not save the site credentials. Reconnect Character Browser and try again.");
function createCredentialHost(enclave, user, sessionId, active) {
  let records, stopped = false, lastId = 0;
  const failed = new Set;
  function check() {
    if (stopped || !active())
      throw Error("Credential session is closed.");
  }
  async function read(key) {
    try {
      return await enclave.get(key, user);
    } catch {
      throw Error("Lumiverse could not read the saved site credentials. Reconnect Character Browser and try again.");
    }
  }
  async function persist(source, record) {
    check();
    const key = credentialKey(source), text = encodeCredential(record);
    try {
      await enclave.put(key, text, user);
    } catch {
      throw unavailable();
    }
    check();
    if (await read(key) !== text)
      throw unavailable();
    check();
  }
  return {
    async initialize(migration) {
      check();
      if (records || migration?.version !== 1 || migration?.sessionId !== sessionId || !migration.values || Object.keys(migration.values).length !== 2 || !credentialSources.every((s) => credentialValue(migration.values[s])))
        throw Error("Incompatible native credential storage. Rebuild Character Browser together.");
      const values = {};
      for (const source of credentialSources) {
        check();
        const current = await read(credentialKey(source));
        check();
        const record = current === null ? { revision: 0, value: migration.values[source] } : decodeCredential(current);
        if (current === null)
          await persist(source, record);
        values[source] = record;
      }
      records = values;
      return structuredClone(values);
    },
    async write(request) {
      check();
      if (!records || !request || Object.keys(request).some((k) => !["sessionId", "id", "source", "revision", "value"].includes(k)) || request.sessionId !== sessionId || !Number.isSafeInteger(request.id) || request.id <= lastId || !credentialSource(request.source) || !credentialValue(request.value) || request.revision !== records[request.source].revision || failed.has(request.source))
        throw Error("Invalid native credential write.");
      lastId = request.id;
      const next = { revision: request.revision + 1, value: request.value };
      try {
        await persist(request.source, next);
        records[request.source] = next;
        return { sessionId, id: request.id, source: request.source, revision: next.revision };
      } catch {
        failed.add(request.source);
        return { sessionId, id: request.id, source: request.source, error: unavailable().message };
      }
    },
    stop() {
      stopped = true;
      records = undefined;
      failed.clear();
    }
  };
}

// extension/src/native-client.ts
var permission = "native_execution";
var LEASE_RESERVE = 18 * 60000;
var helperFile = "helper-v1/helper.json";
async function retireOrphan(api, user, original) {
  if (typeof original?.account !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(original.account) || Object.keys(original).some((key) => key !== "account" && key !== "endpoint"))
    return;
  try {
    if ((await api.storage.stat("installation.json")).exists !== false)
      return;
    const current = await api.userStorage.getJson(helperFile, { userId: user, fallback: null });
    if (JSON.stringify(current) === JSON.stringify(original))
      await api.userStorage.delete(helperFile, user);
  } catch {}
}
function createNativeClient(api, now = Date.now, pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))) {
  const sessions = new Map, starting = new Map, retiring = new Map;
  let disposed = false;
  function supported() {
    return !!api.nativeRunners && api.host?.capabilities?.["native-runners-v1"] === 1;
  }
  function ready() {
    if (disposed)
      throw Error("Character Browser is closing.");
    if (!supported())
      throw Object.assign(Error("Restart the updated Lumiverse to enable native Character Browser."), { code: "NATIVE_HOST_REQUIRED" });
    if (!api.permissions.has(permission))
      throw Object.assign(Error("Enable Native execution for Character Browser in Lumiverse Extensions, then check again."), { code: "NATIVE_PERMISSION_REQUIRED" });
  }
  async function exchange(s, payload) {
    s.pending++;
    const task = s.tail.catch(() => {}).then(async () => {
      ready();
      if (s.stopping)
        throw Error("Native runner session is closing.");
      const original = await s.handle.call(payload);
      let reply = original, rounds = 0;
      while (reply?.credentialWrites !== undefined) {
        const writes = reply.credentialWrites;
        if (!s.credentials || !Array.isArray(writes) || !writes.length || writes.length > 2 || ++rounds > 8)
          throw Error("Native runner protocol failed: invalid credential exchange.");
        for (const request of writes) {
          let ack;
          const writing = s.credentials.write(request);
          s.credentialWrite = writing;
          try {
            ack = await writing;
          } catch {
            throw Error("Native runner protocol failed: invalid credential exchange.");
          } finally {
            if (s.credentialWrite === writing)
              s.credentialWrite = undefined;
          }
          ready();
          if (s.stopping)
            throw Error("Native runner session is closing.");
          reply = await s.handle.call({ type: "credential-ack", ...ack });
          unwrap(reply);
        }
      }
      if (original && typeof original === "object") {
        const { credentialWrites, ...clean } = original;
        return clean;
      }
      return original;
    });
    s.tail = task.catch(() => {});
    try {
      return await task;
    } finally {
      s.pending--;
      s.lastUsed = now();
    }
  }
  async function close(user, s) {
    const current = sessions.get(user) === s;
    if (current)
      sessions.delete(user);
    s.credentials?.stop();
    const stopped = s.stopping ??= Promise.allSettled([s.handle.stop(), s.credentialWrite]).then(() => {});
    if (current)
      retiring.set(user, stopped);
    try {
      await stopped;
    } finally {
      if (current && retiring.get(user) === stopped)
        retiring.delete(user);
    }
  }
  async function get(user) {
    ready();
    if (starting.has(user))
      return starting.get(user);
    const task = (async () => {
      const stopped = retiring.get(user);
      if (stopped)
        await stopped;
      ready();
      let existing = sessions.get(user);
      if (existing && now() - existing.started >= LEASE_RESERVE && existing.active === 0 && existing.pending === 0) {
        const idle = await exchange(existing, { type: "idle" }).catch(() => ({ idle: true }));
        if (idle.idle) {
          await close(user, existing);
          existing = undefined;
        }
      }
      if (existing)
        return existing;
      if (!api.enclave?.get || !api.enclave?.put)
        throw Object.assign(Error("Update Lumiverse to use Character Browser secure credential storage."), { code: "NATIVE_HOST_REQUIRED" });
      if (sessions.size >= 2) {
        const candidates = [...sessions].sort((a, b) => a[1].lastUsed - b[1].lastUsed);
        for (const [owner, candidate] of candidates) {
          if (candidate.active || candidate.pending || sessions.get(owner) !== candidate)
            continue;
          const idle = await exchange(candidate, { type: "idle" }).catch(() => ({ idle: true }));
          if (idle.idle && !candidate.active && !candidate.pending && sessions.get(owner) === candidate) {
            await close(owner, candidate);
            break;
          }
        }
      }
      const handle = await api.nativeRunners.start({ runnerId: "card-pulls", userId: user });
      const s = { handle, started: now(), tail: Promise.resolve(), pending: 0, active: 0, lastUsed: now() };
      s.credentials = createCredentialHost(api.enclave, user, handle.sessionId, () => !disposed && !s.stopping && api.permissions.has(permission));
      try {
        const settings = await api.userStorage.getJson(helperFile, { userId: user, fallback: null });
        const install = await api.storage.getJson("installation.json", { fallback: null });
        const installationMissing = settings?.account != null && install === null && (await api.storage.stat?.("installation.json"))?.exists === false;
        const initialized = unwrap(await exchange(s, { type: "initialize", expectedAccount: settings?.account ?? null, legacyInstallation: install?.id ?? null, installationMissing }));
        const records = await s.credentials.initialize(initialized?.credentialMigration);
        unwrap(await exchange(s, { type: "credentials-initialize", sessionId: handle.sessionId, records }));
        if (!disposed && installationMissing && initialized?.storageMode === "fresh")
          await retireOrphan(api, user, settings);
        if (disposed) {
          await handle.stop();
          throw Error("Character Browser is closing.");
        }
        sessions.set(user, s);
        return s;
      } catch (error) {
        s.credentials.stop();
        await handle.stop().catch(() => {});
        throw error;
      }
    })();
    starting.set(user, task);
    try {
      return await task;
    } finally {
      starting.delete(user);
    }
  }
  async function source(user, path, body = {}) {
    const s = await get(user);
    s.active++;
    let operation;
    try {
      const text = JSON.stringify({ path, body: body ?? {} });
      if (text.length > MAX_CHARS)
        throw Error("Native request is too large.");
      const requestId = await api.uuid.v4();
      if (text.length > CHUNK_CHARS) {
        unwrap(await exchange(s, { type: "upload", id: requestId, total: Math.ceil(text.length / CHUNK_CHARS), characters: text.length, checksum: checksum(text) }));
        for (let index = 0;index < Math.ceil(text.length / CHUNK_CHARS); index++)
          unwrap(await exchange(s, { type: "upload-part", id: requestId, index, text: text.slice(index * CHUNK_CHARS, (index + 1) * CHUNK_CHARS) }));
      }
      operation = requestId;
      let result = unwrap(await exchange(s, { type: "begin", id: requestId, ...text.length > CHUNK_CHARS ? { uploaded: true } : { request: { path, body: body ?? {} } } }));
      const deadline = now() + 120000;
      while (result?.pending) {
        if (now() > deadline)
          throw Object.assign(Error("The native request is still running. Refresh its saved state before retrying."), { code: "NATIVE_REQUEST_PENDING" });
        await pause(100);
        result = unwrap(await exchange(s, { type: "poll", id: requestId }));
      }
      if (result?.transfer) {
        const transfer = validateTransfer(result.transfer);
        let joined = "";
        for (let index = 0;index < transfer.total; index++) {
          const part = unwrap(await exchange(s, { type: "chunk", id: transfer.id, index }));
          if (part?.index !== index || typeof part.text !== "string" || part.text.length > CHUNK_CHARS)
            throw Error("Invalid native transfer chunk.");
          joined += part.text;
        }
        if (joined.length !== transfer.characters || checksum(joined) !== transfer.checksum)
          throw Error("Incomplete native transfer.");
        result = JSON.parse(joined);
      }
      return unwrap(result);
    } catch (error) {
      if (/Native runner (?:exited|session|lease|call timed out|closed|protocol)/i.test(error?.message || "")) {
        await close(user, s);
        throw Object.assign(Error("The native extractor restarted. Refresh to check saved progress before retrying."), { code: "CONNECTION_INTERRUPTED", retryable: true });
      }
      throw error;
    } finally {
      s.active--;
      if (operation)
        await exchange(s, { type: "release", id: operation }).catch(() => {});
    }
  }
  async function status(user) {
    try {
      ready();
      const state = await source(user, "/native-health");
      return { native: true, paired: true, connected: true, ...state };
    } catch (error) {
      return { native: true, paired: true, connected: false, error: error.message, code: error.code };
    }
  }
  return { source, status, users: () => [...new Set([...sessions.keys(), ...starting.keys()])], async dispose() {
    disposed = true;
    await Promise.all([...sessions].map(([user, s]) => close(user, s)));
    await Promise.allSettled([...retiring.values(), ...starting.values()]);
  } };
}

// extension/src/backend.ts
createExtension(spindle, createNativeClient(spindle));
