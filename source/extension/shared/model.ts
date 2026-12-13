export type RecordValue = Record<string, any>;
// List labels use the source title; the imported character keeps its chat name.
export function captureDisplayName(capture:any):string {
  for(const value of [capture?.siteTitle,capture?.character?.name])if(typeof value==='string'&&value.trim())return value.trim();
  return 'Untitled';
}
export interface Capture extends RecordValue {
  siteTitle?: string;
  id: string; fingerprint: string; ready: boolean; canCapture: boolean;
  character: RecordValue; books: Book[]; notices: string[];
}
export interface Book { id: string; name: string; kind: string; worldInfo: {entries: RecordValue | RecordValue[]} }
export function identifier(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(value)) throw new Error('Invalid capture identifier.');
  return value;
}
const str = (v: unknown) => typeof v === 'string' ? v : '';
function strings(value: unknown): string[] {
  if (value == null) return [];
  if (!Array.isArray(value) || value.some(v => typeof v !== 'string')) throw new Error('A greeting, tag, or lorebook key list is malformed. Review the retrieved card.');
  return [...value];
}

// Janitor also accepts single braces. Keep existing macro syntax and escaped
// literals intact, and defer the choice of persona to Lumiverse at chat time.
function normalizeUserMacro(text: string): string {
  return text.replace(/(?<![\\{])\{user\}(?!\})/gi, '{{user}}');
}

function characterText(capture: Capture, convert: boolean): RecordValue {
  if (!convert) return capture.character;
  const character = {...capture.character};
  for (const field of ['description', 'personality', 'scenario', 'firstMessage', 'exampleMessages', 'creatorNotes']) {
    if (typeof character[field] === 'string') character[field] = normalizeUserMacro(character[field]);
  }
  if (Array.isArray(character.alternateGreetings)) character.alternateGreetings = strings(character.alternateGreetings).map(normalizeUserMacro);
  return character;
}
export function entries(book: Book): RecordValue[] {
  const value = book.worldInfo?.entries;
  if (!value || typeof value !== 'object') throw new Error(`${book.name}: lorebook entries are missing.`);
  const rows = Array.isArray(value) ? value : Object.values(value);
  if (rows.length > 10000 || rows.some(row => !row || typeof row !== 'object' || typeof row.content !== 'string')) throw new Error(`${book.name}: malformed or oversized lorebook.`);
  return rows;
}
// Keep unsupported source metadata for review, without silently executing it.
export function entryInput(row: RecordValue, index: number, raw = false, convertUserMacro = false): RecordValue {
  const out: RecordValue = {
    key: strings(row.key ?? row.keys), keysecondary: strings(row.keysecondary ?? row.secondary_keys),
    content: convertUserMacro ? normalizeUserMacro(str(row.content)) : str(row.content), comment: str(row.comment ?? row.name),
    order_value: row.order_value ?? row.insertion_order ?? row.order ?? index,
    disabled: raw || !!(row.disable ?? row.disabled ?? (row.enabled === false)),
    vectorized: false,
    extensions: {...(row.extensions || {}), jar_card_pulls: { original: row, vectorizationHeld: !!row.vectorized }},
  };
  const mapping: Record<string, string> = {
    position:'position', depth:'depth', selective:'selective', constant:'constant', group:'group_name',
    groupOverride:'group_override', groupWeight:'group_weight', probability:'probability', scanDepth:'scan_depth',
    excludeGreeting:'exclude_greeting', caseSensitive:'case_sensitive', matchWholeWords:'match_whole_words',
    automationId:'automation_id', useRegex:'use_regex', preventRecursion:'prevent_recursion',
    excludeRecursion:'exclude_recursion', delayUntilRecursion:'delay_until_recursion', priority:'priority',
    sticky:'sticky', cooldown:'cooldown', delay:'delay', selectiveLogic:'selective_logic', useProbability:'use_probability',
  };
  for (const [source, dest] of Object.entries(mapping)) {
    const value = row[dest] ?? row[source] ?? row.extensions?.[dest] ?? row.extensions?.[source];
    if (value != null) out[dest] = value;
  }
  if (out.position === 'before_char') out.position = 0;
  if (out.position === 'after_char') out.position = 1;
  if (out.delay_until_recursion != null) out.delay_until_recursion = !!out.delay_until_recursion;
  const role = row.role ?? row.extensions?.role;
  if (role != null) out.role = typeof role === 'number' ? ['system', 'user', 'assistant'][role] : role;
  return out;
}
/** Share the exact output layout between saving and interrupted-save recovery. */
export function importBooks(capture:Capture,selected:string[],compiled=false,convertUserMacro=false){
  let position=0;
  const books=capture.books.filter(book=>selected.includes(book.id)).map(book=>({book,rows:entries(book).map((row,index)=>{
    const input=entryInput(row,compiled?position:index,book.kind==='raw',convertUserMacro);position++;
    if(compiled)input.extensions.jar_card_pulls.sourceBook={id:book.id,name:book.name,kind:book.kind};
    return input;
  })}));
  // Advisory references use stable analysis IDs, not host entry IDs. Never
  // retain a link to an entry the user left out of this compiled lorebook.
  const scopes=compiled?[books.flatMap(book=>book.rows)]:books.map(book=>book.rows);
  for(const rows of scopes){
    const ids=new Set(rows.flatMap(row=>{
      const tag=row.extensions?.lore_tagger;
      return tag&&[1,2].includes(tag.version)?[JSON.stringify([tag.bookId,tag.id])]:[];
    }));
    for(const row of rows){
      const tag=row.extensions?.lore_tagger;
      if(tag&&[1,2].includes(tag.version)&&Array.isArray(tag.references))row.extensions.lore_tagger={...tag,
        references:tag.references.filter((ref:any)=>ids.has(JSON.stringify([tag.bookId,ref.targetId])))};
    }
  }
  if(!compiled||!books.length)return books;
  return [{book:{id:'compiled-lore',name:capture.character.name,kind:'compiled',worldInfo:{entries:{}}} as Book,rows:books.flatMap(book=>book.rows)}];
}
export function characterInput(capture: Capture, bookIds: string[], convertUserMacro = capture.source === 'janitor-native'): RecordValue {
  const c = characterText(capture, convertUserMacro);
  if (!capture.ready || !str(c.name).trim()) throw new Error('Capture the full definition and give this card a name before importing.');
  return {
    name: c.name, description: str(c.description), personality: str(c.personality), scenario: str(c.scenario),
    first_mes: str(c.firstMessage), alternate_greetings: strings(c.alternateGreetings),
    mes_example: str(c.exampleMessages), creator_notes: str(c.creatorNotes), tags: strings(c.tags),
    ...(capture.source==='janitor-native'&&str(c.creator).trim()?{creator:c.creator.trim()}:{}),
    ...(['chub','saucepan','datacat'].includes(capture.source)?{creator:str(c.creator),system_prompt:str(c.systemPrompt),post_history_instructions:str(c.postHistoryInstructions)}:{}),
    world_book_ids: bookIds,
    extensions: {...(['chub','saucepan','datacat'].includes(capture.source)?c.extensions:{}),...(capture.source==='chub'?{_lumiverse_install_source:'chub',_lumiverse_chub_slug:capture.chubPath}:{}),jar_card_pulls: {captureId: capture.id, source: capture.source, sourceUrl: capture.sourceUrl, fingerprint: capture.fingerprint}},
  };
}
export function avatarInput(value: unknown): {data: Uint8Array; filename: string; mime_type: string} | null {
  if (!value) return null;
  const match = typeof value === 'string' && value.match(/^data:image\/(png|jpeg|jpg|webp|gif|avif);base64,([a-z0-9+/=\r\n]+)$/i);
  if (!match || match[2].length > 28_000_000) throw new Error('The captured avatar is invalid or exceeds 20 MB. Review the retrieved card.');
  const ext = /^jpe?g$/i.test(match[1]) ? 'jpeg' : match[1].toLowerCase();
  return {data: new Uint8Array(Buffer.from(match[2], 'base64')), filename: `avatar.${ext}`, mime_type: `image/${ext}`};
}
export function preview(capture: Capture, convertUserMacro = capture.source === 'janitor-native'): Capture {
  const { avatarBase64, ...character } = characterText(capture, convertUserMacro);
  const books = convertUserMacro ? capture.books.map(book => {
    const rows = book.worldInfo.entries;
    const previewEntry = (row: RecordValue) => ({...row, content: normalizeUserMacro(str(row.content))});
    const converted = Array.isArray(rows) ? rows.map(previewEntry)
      : Object.fromEntries(Object.entries(rows).map(([key, row]) => [key, previewEntry(row)]));
    return {...book, worldInfo: {...book.worldInfo, entries: converted}};
  }) : capture.books;
  return {...capture, character, books, hasAvatar: !!avatarBase64};
}
