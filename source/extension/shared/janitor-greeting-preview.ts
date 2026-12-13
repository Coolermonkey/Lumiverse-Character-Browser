// This runs in the already-open public character page. Return only greeting
// fields from its own card record. Never navigate, open a chat, or run page code.
export function pageGreetingRecords(id:string) {
  const location = document.location;
  if (location.protocol !== 'https:' || !['janitorai.com','www.janitorai.com'].includes(location.hostname)) return [];
  if (!new RegExp('^/characters/'+id+'(?:[_/]|$)', 'i').test(location.pathname)) return [];
  const records:Record<string,unknown>[] = [];
  let remaining = 8_000_000;
  for (const script of document.scripts) {
    if (script.hasAttribute('src')) continue;
    const source = script.textContent?.trim() || '';
    if (!source.startsWith('window.mbxM.push(') || source.length > remaining) continue;
    remaining -= source.length;
    const start = /^window\.mbxM\.push\(\s*JSON\.parse\(\s*/.exec(source);
    const end = /\)\s*\)\s*;?$/.exec(source);
    if (!start || !end || source[start[0].length] !== '"') continue;
    let store;
    try { store = JSON.parse(JSON.parse(source.slice(start[0].length,end.index))); } catch { continue; }
    if (!store || typeof store !== 'object') continue;
    for (const entry of [store, ...Object.values(store)] as any[]) {
      if (!entry || typeof entry !== 'object') continue;
      const card = [entry.character, entry, ...(Array.isArray(entry.characters) ? entry.characters : [])]
        .find(item => typeof item?.id === 'string' && item.id.toLowerCase() === id.toLowerCase());
      if (!card || card.is_deleted || card.is_force_remove) continue;
      const fields:Record<string,unknown> = {};
      for (const key of ['first_message','first_mes','firstMessage','first_messages','firstMessages','alternate_greetings','alternateGreetings']) {
        if (Object.hasOwn(card,key)) fields[key] = card[key];
      }
      if (Object.keys(fields).length) records.push(fields);
    }
  }
  return records;
}

/** Fill missing text only when the two accounts of the card agree on its order. */
export function reconcilePageGreetings(metadata:string[], page:string[]):string[] {
  if (!page[0]?.trim() || metadata[0]?.trim()) return metadata;
  if (!metadata.length) return page;
  const normalized = (list:string[]) => list.map(s => s.trim()).filter(Boolean);
  const known = normalized(metadata), published = normalized(page);
  // Some responses put the blank at the beginning of a list that the page
  // publishes with a trailing blank. Require every written greeting to match.
  if (metadata.length === page.length && known.length === published.length &&
      known.every((text,index) => text === published[index])) return page;
  // The last scenario may contain a written invitation instead of being empty.
  // A run of matching greetings confirms that the metadata is shifted by one.
  if (metadata.length === page.length && metadata.length >= 3 &&
      metadata.slice(1).every((text,i) => text.trim() && text.trim() === page[i].trim())) return page;
  if (metadata.slice(1).some(text => text.trim() === page[0].trim())) return metadata;
  if (page.length === 1) return [page[0], ...metadata.slice(1)];
  if (metadata.slice(1).some((text,i) => text.trim() && page[i+1]?.trim() && text.trim() !== page[i+1].trim())) return metadata;
  return Array.from({length:Math.max(metadata.length, page.length)}, (_, i) =>
    metadata[i]?.trim() ? metadata[i] : page[i] ?? metadata[i]);
}
