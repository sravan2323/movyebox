import type { Mood, ParsedRequest } from "./types";

/** Language names (English and common native spellings) to ISO 639-1. */
const LANGUAGES: [RegExp, string[]][] = [
  [/\bmalayalam|mollywood|മലയാളം/i, ["ml"]],
  [/\btamil|kollywood|தமிழ்/i, ["ta"]],
  [/\btelugu|tollywood|తెలుగు/i, ["te"]],
  [/\bkannada|sandalwood|ಕನ್ನಡ/i, ["kn"]],
  [/\bhindi|bollywood|हिंदी|हिन्दी/i, ["hi"]],
  [/\bbengali|bangla|বাংলা/i, ["bn"]],
  [/\bmarathi\b/i, ["mr"]],
  [/\bkorean|k-?drama|한국/i, ["ko"]],
  [/\bjapanese|anime|日本/i, ["ja"]],
  [/\bchinese|mandarin|cantonese/i, ["zh", "cn"]],
  [/\bspanish|español/i, ["es"]],
  [/\bfrench|français/i, ["fr"]],
  [/\bitalian\b/i, ["it"]],
  [/\bgerman\b/i, ["de"]],
  [/\benglish|hollywood\b/i, ["en"]],
  [/\b(south )?indian (cinema|movie|film)s?\b|\bindian\b/i, ["hi", "ml", "ta", "te", "kn", "bn", "mr"]],
];

const GENRES: [RegExp, string][] = [
  [/\bthrill(er|ers|ing)\b|suspense/i, "thriller"],
  [/\bhorror|scary|haunt/i, "horror"],
  [/\bcomed(y|ies)|funny|hilarious/i, "comedy"],
  [/\bromance|romantic|love story/i, "romance"],
  [/\b(?:sci-?fi|science fiction|space)\b/i, "science-fiction"],
  [/\baction\b/i, "action"],
  [/\bdrama\b/i, "drama"],
  [/\banimat(ed|ion)|cartoon|anime/i, "animation"],
  [/\bcrime|heist|gangster/i, "crime"],
  [/\bmyster(y|ies)|whodunit|detective/i, "mystery"],
  [/\bdocumentar(y|ies)\b/i, "documentary"],
  [/\bwar\b/i, "war"],
  [/\bfantasy\b/i, "fantasy"],
  [/\badventure\b/i, "adventure"],
  [/\bhistor(y|ical)|period drama|biopic/i, "history"],
  [/\b(?:musical|music)\b/i, "music"],
  [/\bwestern\b/i, "western"],
];

const MOODS: [RegExp, Mood][] = [
  [/\bemotional|moving|tear-?jerker|heart-?touching|cry\b/i, "emotional"],
  [/\bfeel-?good|uplifting|heart-?warming|light-?hearted\b/i, "feel-good"],
  [/\b(?:dark|gritty|disturbing)\b/i, "dark"],
  [/\bfunny|hilarious|laugh\b/i, "funny"],
  [/\bmind-?bending|twist|complex|cerebral|psychological\b/i, "mind-bending"],
  [/\bslow-?(paced|burn)\b/i, "slow"],
  [/\bfast-?paced|edge of (my|your) seat|gripping|racy\b/i, "fast-paced"],
  [/\b(without|no|not) (a )?(depressing|sad) (ending|end)|not depressing|happy ending\b/i, "not-depressing"],
  [/\bromantic\b/i, "romantic"],
  [/\bscary|terrifying|creepy\b/i, "scary"],
];

const WORD_NUMBERS: Record<string, number> = { one: 1, two: 2, three: 3, "one and a half": 1.5, "two and a half": 2.5 };

/** Free, deterministic request parser. Good enough for the MVP; an LLM provider can replace it. */
export function parseRequest(raw: string): ParsedRequest {
  const q = raw.trim();
  const out: ParsedRequest = { languages: [], genres: [], excludeGenres: [], moods: [], similarTo: [], hiddenGems: false, family: false, topRated: false };

  for (const [re, codes] of LANGUAGES) if (re.test(q)) for (const c of codes) if (!out.languages.includes(c)) out.languages.push(c);

  // "similar to X" / "like X" — capture the title, stop at punctuation or a following clause.
  const sim = q.match(/\b(?:similar to|something like|movies? like|films? like|like)\s+["“']?([^"”',.?!]+?)["”']?(?=\s+(?:but|with|without|under|in|from|that|which|for)\b|[,.?!]|$)/i);
  if (sim?.[1] && !/^(a|an|to|the)\s*$/i.test(sim[1])) out.similarTo.push(sim[1].trim());
  const qNoTitle = sim?.[1] ? q.replace(sim[1], " ") : q;

  for (const [re, slug] of GENRES) if (re.test(qNoTitle) && !out.genres.includes(slug)) out.genres.push(slug);
  for (const [re, mood] of MOODS) if (re.test(qNoTitle) && !out.moods.includes(mood)) out.moods.push(mood);

  // Exclusions: "no horror", "not a comedy", "without romance"
  for (const m of qNoTitle.matchAll(/\b(?:no|not a|not|without|except)\s+([a-z-]+(?:\s+[a-z-]+)?)/gi)) {
    for (const [re, slug] of GENRES)
      if (re.test(m[1] ?? "")) {
        out.excludeGenres.push(slug);
        out.genres = out.genres.filter((g) => g !== slug);
      }
  }

  // Runtime: "under two hours", "less than 120 minutes", "short"
  const rt = qNoTitle.match(/\b(?:under|less than|below|shorter than|max(?:imum)?|within)\s+(\d+(?:\.\d+)?|one and a half|two and a half|one|two|three)\s*(hours?|hrs?|h|minutes?|mins?|m)\b/i);
  if (rt) {
    const n = WORD_NUMBERS[rt[1]!.toLowerCase()] ?? Number(rt[1]);
    out.maxRuntime = /^h/i.test(rt[2]!) ? Math.round(n * 60) : Math.round(n);
  } else if (/\bshort\b/i.test(qNoTitle)) out.maxRuntime = 100;
  if (/\b(long|epic)\b/i.test(qNoTitle)) out.minRuntime = 150;

  // Era: "90s", "1990s", "from the 2010s", "recent", "classic", "after 2015"
  const decade = qNoTitle.match(/\b(?:19|20)?(\d)0'?s\b/);
  if (decade) {
    const d = Number(decade[1]);
    const full = qNoTitle.match(/\b(19|20)\d0'?s\b/) ? Number(decade[0].slice(0, 4)) : d >= 3 ? 1900 + d * 10 : 2000 + d * 10;
    out.yearFrom = full;
    out.yearTo = full + 9;
  }
  const after = qNoTitle.match(/\b(?:after|since|from)\s+((?:19|20)\d\d)\b/i);
  if (after) out.yearFrom = Number(after[1]);
  const before = qNoTitle.match(/\b(?:before|until|pre)\s+((?:19|20)\d\d)\b/i);
  if (before) out.yearTo = Number(before[1]) - 1;
  if (/\b(?:recent|new|latest|this year)\b/i.test(qNoTitle)) out.yearFrom = Math.max(out.yearFrom ?? 0, new Date().getFullYear() - 3);
  if (/\b(?:classic|old)\b/i.test(qNoTitle) && !out.yearTo) out.yearTo = 1995;

  out.hiddenGems = /\b(?:underrated|hidden gems?|lesser[- ]known|under the radar|overlooked)\b/i.test(qNoTitle);
  out.family = /\b(?:family|kids|children|all ages)\b/i.test(qNoTitle);
  out.topRated = /\b(?:best|top|greatest|excellent|masterpiece|highly rated)\b/i.test(qNoTitle);

  if (out.family) for (const g of ["horror"]) if (!out.excludeGenres.includes(g)) out.excludeGenres.push(g);
  if (out.moods.includes("not-depressing") && !out.excludeGenres.includes("horror")) out.excludeGenres.push("horror");

  return out;
}
