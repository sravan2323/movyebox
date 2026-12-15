import type { AdvisorContext, Candidate, MatchLabel, ParsedRequest, Recommendation } from "./types";
import { MOOD_GENRES, MOOD_KEYWORDS, type Seed } from "./retrieve";

export const LANGUAGE_NAMES: Record<string, string> = {
  en: "English", ml: "Malayalam", ta: "Tamil", te: "Telugu", kn: "Kannada", hi: "Hindi", bn: "Bengali", mr: "Marathi",
  ko: "Korean", ja: "Japanese", zh: "Chinese", cn: "Cantonese", es: "Spanish", fr: "French", it: "Italian", de: "German",
  pt: "Portuguese", ru: "Russian", tr: "Turkish", fa: "Persian", th: "Thai", id: "Indonesian", sv: "Swedish", da: "Danish",
};
export const languageName = (code: string | null) => (code ? (LANGUAGE_NAMES[code] ?? code.toUpperCase()) : "Unknown language");

const genreSlug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
const hm = (min: number) => `${Math.floor(min / 60)}h ${min % 60}m`;
const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

export function matchLabel(score: number, top: number): MatchLabel {
  const r = top > 0 ? score / top : 0;
  return r >= 0.9 ? "Strong match" : r >= 0.75 ? "Good match" : "Worth a try";
}

/**
 * Free explanations built only from facts in the database, so nothing is invented
 * (PRD 9.3). Every line maps to a field we can show the user.
 */
export function templateExplain(c: Candidate, p: ParsedRequest, ctx: AdvisorContext, seed: Seed | null): { why: string[]; mismatch: string[] } {
  const why: string[] = [];
  const mismatch: string[] = [];
  const slugs = c.genres.map(genreSlug);

  if (seed) {
    const shared = c.genres.filter((g) => seed.genres.includes(genreSlug(g)));
    const sameDir = c.directors.filter((d) => seed.directors.includes(d));
    const themes = c.keywords.filter((k) => seed.keywords.includes(k)).slice(0, 3);
    if (sameDir.length) why.push(`From ${list(sameDir)}, who also directed ${seed.title}.`);
    if (shared.length) why.push(`${shared.length === 1 ? "Same genre" : "Same genres"} as ${seed.title}: ${list(shared)}.`);
    if (themes.length) why.push(`Similar themes: ${themes.join(", ")}.`);
  }
  if (p.languages.length && c.originalLanguage && p.languages.includes(c.originalLanguage)) why.push(`A ${languageName(c.originalLanguage)} film, as you asked.`);
  const askedGenres = c.genres.filter((g) => p.genres.includes(genreSlug(g)));
  if (askedGenres.length) why.push(`${list(askedGenres)}, matching your request.`);
  else if (!p.genres.length && !seed) {
    const fav = c.genres.filter((g) => ctx.favouriteGenreSlugs.includes(genreSlug(g)));
    if (fav.length) why.push(`Fits your taste for ${list(fav).toLowerCase()}.`);
  }
  const moodGenres = c.genres.filter((g) => p.moods.some((m) => MOOD_GENRES[m]?.includes(genreSlug(g))));
  const moodWords = p.moods.filter((m) => MOOD_KEYWORDS[m]?.test(c.keywords.join(" "))).length
    ? c.keywords.filter((k) => p.moods.some((m) => MOOD_KEYWORDS[m]?.test(k))).slice(0, 3)
    : [];
  if (moodWords.length) why.push(`Themes of ${list(moodWords)} suit the mood you described.`);
  else if (moodGenres.length && !askedGenres.length) why.push(`${list(moodGenres)}, which suits the mood you described.`);
  if (p.maxRuntime && c.runtimeMinutes) why.push(`Runs ${hm(c.runtimeMinutes)}, within your ${p.maxRuntime}-minute limit.`);
  if (c.ratingCount >= 5 && c.ratingAvg != null) why.push(`Rated ${c.ratingAvg.toFixed(1)}/5 by ${c.ratingCount} movyebox members.`);
  else if (c.providerVoteAvg != null && c.providerVoteCount >= 100 && c.providerVoteAvg >= 7)
    why.push(`Well liked by audiences: ${c.providerVoteAvg.toFixed(1)}/10 from ${c.providerVoteCount.toLocaleString("en")} votes on TMDB.`);
  if (p.hiddenGems && c.providerVoteCount < 1500) why.push("Less widely seen than its audience scores suggest.");
  if (c.similarity != null && c.similarity > 0.85 && why.length < 2) why.push("Its story and themes closely match what you described.");
  if (!why.length) why.push(`${list(c.genres.slice(0, 2)) || "A film"} that ranks well for your request.`);

  if (c.runtimeMinutes && c.runtimeMinutes >= 150) mismatch.push(`Long runtime (${hm(c.runtimeMinutes)}).`);
  if (c.originalLanguage && c.originalLanguage !== "en" && !p.languages.includes(c.originalLanguage) && !ctx.preferredLanguages.includes(c.originalLanguage))
    mismatch.push(`In ${languageName(c.originalLanguage)}, so you may need subtitles.`);
  if ((p.moods.includes("feel-good") || p.moods.includes("not-depressing")) && slugs.some((g) => ["war", "crime", "thriller"].includes(g)))
    mismatch.push("May have darker or heavier moments than a pure feel-good film.");
  if (p.moods.includes("fast-paced") && /slow|contemplative|meditative/i.test(c.keywords.join(" "))) mismatch.push("Described as slow-paced.");
  if (c.releaseYear && c.releaseYear < 1980 && !p.yearTo) mismatch.push(`An older film (${c.releaseYear}); its pacing may feel different.`);
  if (c.providerVoteCount < 100 && c.ratingCount < 5) mismatch.push("Few audience ratings so far, so its score is less certain.");
  if (seed && !c.genres.some((g) => seed.genres.includes(genreSlug(g)))) mismatch.push(`Different genre from ${seed.title}; the overlap is in tone and themes.`);

  return { why: why.slice(0, 4), mismatch: mismatch.slice(0, 3) };
}

export function buildRecommendations(picks: Candidate[], p: ParsedRequest, ctx: AdvisorContext, seed: Seed | null): Recommendation[] {
  const top = picks[0]?.score ?? 0;
  return picks.map((c) => ({ movie: c, matchLabel: matchLabel(c.score, top), ...templateExplain(c, p, ctx, seed) }));
}
