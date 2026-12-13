// Loads an English word list so the extractor can tell invented names ("Noxis")
// from capitalized real words ("Regal"). Uses the `word-list` npm package (~274k words).
// In a Lumiverse extension, ship a trimmed list (e.g. the 50–80k most common words) instead.
import { readFileSync } from "fs";
import { join } from "path";
const wordListPath = join(__dirname, "data", "words.txt");

// Ordinary words the `word-list` package leaves out (mostly profanity and anatomy). Without these,
// roleplay cards full of such words would have them flagged as invented names.
const EXTRA_WORDS =
  "sex sexy ass asses boob boobs breast breasts genital genitals genitalia penis vagina nipple nipples butt butts " +
  "fuck fucking shit damn damnit crap hell bitch bastard dick cock pussy slut whore horny lewd nude naked cum " +
  "bloody sadistic sadism masochistic domination dominant submissive smut asshole christ proactively prostitution " +
  "cultist classmate tsundere yandere kuudere dandere deredere himedere isekai omegaverse " +
  "japanese chinese korean english french german russian spanish italian american british european";

let cache: Set<string> | null = null;
export function loadDictionary(): (w: string) => boolean {
  if (!cache) {
    cache = new Set(readFileSync(wordListPath, "utf8").split("\n"));
    for (const w of EXTRA_WORDS.split(/\s+/)) cache.add(w);
  }
  return (w) => cache!.has(w);
}

// Everyday-English word frequencies (per million words) from the OpenSubtitles 2018 top-50k list
// (github.com/hermitdave/FrequencyWords, CC BY-SA 4.0 — see THIRD_PARTY_NOTICES.md). Used for concept detection.
let freq: Map<string, number> | null = null;
export function loadFrequency(path = join(__dirname, "data", "en_50k.txt")): (w: string) => number | undefined {
  if (!freq) {
    const counts = new Map<string, number>();
    let total = 0;
    for (const line of readFileSync(path, "utf8").split("\n")) {
      const [w, c] = line.trim().split(" ");
      if (w && c) { counts.set(w, +c); total += +c; }
    }
    freq = new Map([...counts].map(([w, c]) => [w, (c / total) * 1e6]));
  }
  return (w) => freq!.get(w);
}
