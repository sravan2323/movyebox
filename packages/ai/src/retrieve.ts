import { db } from "@movyebox/db";
import { sql, type SQL } from "drizzle-orm";
import { toPgVector } from "./embed";
import type { AdvisorContext, Candidate, Mood, ParsedRequest } from "./types";

export type Seed = { id: string; title: string; genres: string[]; directors: string[]; keywords: string[]; vector: number[] | null };

/** Resolve "similar to X" to a catalogue film (best title match). */
export async function findSeed(title: string): Promise<Seed | null> {
  const rows = await db.execute<Seed & { vector: string | null }>(sql`
    WITH q AS (SELECT lower(f_unaccent(${title})) AS q)
    SELECT m.id, m.title, m.original_title AS "originalTitle", m.keywords,
      COALESCE((SELECT array_agg(g.slug ORDER BY mg.position) FROM movie_genres mg JOIN genres g ON g.id = mg.genre_id WHERE mg.movie_id = m.id), '{}') AS genres,
      COALESCE((SELECT array_agg(p.name) FROM movie_crew w JOIN people p ON p.id = w.person_id WHERE w.movie_id = m.id AND w.job = 'Director'), '{}') AS directors,
      e.embedding::text AS vector
    FROM movie_titles t JOIN movies m ON m.id = t.movie_id LEFT JOIN movie_embeddings e ON e.movie_id = m.id, q
    WHERE lower(f_unaccent(t.title)) % q.q OR lower(f_unaccent(t.title)) = q.q
    ORDER BY similarity(lower(f_unaccent(t.title)), q.q) DESC, m.popularity DESC
    LIMIT 1
  `);
  const r = rows[0];
  if (!r) return null;
  return { ...r, vector: r.vector ? (JSON.parse(r.vector) as number[]) : null };
}

/** Step 2-4 of the pipeline: hard filters in SQL, then vector similarity (when available). */
export async function retrieveCandidates(p: ParsedRequest, ctx: AdvisorContext, vector: number[] | null, seed: Seed | null, limit = 200): Promise<Candidate[]> {
  const where: SQL[] = [sql`m.status = 'released'`];
  if (p.languages.length) where.push(sql`m.original_language IN ${p.languages}`);
  // When the user named a film, its genres are a soft signal, not a hard filter.
  if (p.genres.length)
    where.push(sql`EXISTS (SELECT 1 FROM movie_genres mg JOIN genres g ON g.id = mg.genre_id WHERE mg.movie_id = m.id AND g.slug IN ${p.genres})`);
  if (p.excludeGenres.length)
    where.push(sql`NOT EXISTS (SELECT 1 FROM movie_genres mg JOIN genres g ON g.id = mg.genre_id WHERE mg.movie_id = m.id AND g.slug IN ${p.excludeGenres})`);
  if (p.maxRuntime) where.push(sql`m.runtime_minutes <= ${p.maxRuntime}`);
  if (p.minRuntime) where.push(sql`m.runtime_minutes >= ${p.minRuntime}`);
  if (p.yearFrom) where.push(sql`m.release_year >= ${p.yearFrom}`);
  if (p.yearTo) where.push(sql`m.release_year <= ${p.yearTo}`);
  if (p.family) where.push(sql`EXISTS (SELECT 1 FROM movie_genres mg WHERE mg.movie_id = m.id AND mg.genre_id IN (10751, 16))`);
  const exclude = [...ctx.watchedIds, ...ctx.dismissedIds, ...(seed ? [seed.id] : [])];
  if (exclude.length) where.push(sql`m.id NOT IN ${exclude}`);
  if (!p.hiddenGems) where.push(sql`m.provider_vote_count >= 20`);

  const vec = vector ? sql`${toPgVector(vector)}::vector` : null;
  const rows = await db.execute<Omit<Candidate, "score">>(sql`
    SELECT
      m.id, m.title, m.original_title AS "originalTitle", m.release_year AS "releaseYear", m.original_language AS "originalLanguage",
      m.poster_path AS "posterPath", m.runtime_minutes AS "runtimeMinutes",
      s.rating_avg::float AS "ratingAvg", COALESCE(s.rating_count, 0) AS "ratingCount",
      COALESCE((SELECT array_agg(g.name ORDER BY g.name) FROM movie_genres mg JOIN genres g ON g.id = mg.genre_id WHERE mg.movie_id = m.id), '{}') AS genres,
      m.synopsis, m.keywords, m.popularity,
      m.provider_vote_avg AS "providerVoteAvg", m.provider_vote_count AS "providerVoteCount",
      s.bayesian_avg::float AS "bayesianAvg",
      COALESCE((SELECT array_agg(p.name) FROM movie_crew w JOIN people p ON p.id = w.person_id WHERE w.movie_id = m.id AND w.job = 'Director'), '{}') AS directors,
      ${vec ? sql`(1 - (e.embedding <=> ${vec}))::float` : sql`NULL::float`} AS similarity
    FROM movies m
    LEFT JOIN movie_rating_stats s ON s.movie_id = m.id
    LEFT JOIN movie_embeddings e ON e.movie_id = m.id
    WHERE ${sql.join(where, sql` AND `)}
    ORDER BY ${vec ? sql`e.embedding <=> ${vec} NULLS LAST` : sql`m.popularity DESC`}
    LIMIT ${limit}
  `);
  return (rows as unknown as Omit<Candidate, "score">[]).map((r) => ({ ...r, score: 0 }));
}

const MOOD_KEYWORDS: Partial<Record<Mood, RegExp>> = {
  "feel-good": /friendship|family|coming of age|feel-good|heartwarming|hope|road trip|underdog/i,
  emotional: /grief|loss|love|relationship|father|mother|sacrifice|tragedy|emotional/i,
  "mind-bending": /twist|psychological|time travel|mind|dream|nonlinear|puzzle|conspiracy|identity/i,
  dark: /revenge|murder|serial killer|violence|corruption|noir|dark/i,
  funny: /comedy|satire|parody|buddy/i,
  "fast-paced": /chase|heist|race against time|survival|escape|action/i,
  slow: /slow cinema|contemplative|meditative|minimalism/i,
  romantic: /love|romance|wedding|relationship/i,
  scary: /supernatural|ghost|haunted|possession|slasher|monster/i,
};

/** Genres that usually fit a mood; used as a soft boost and in explanations. */
export const MOOD_GENRES: Partial<Record<Mood, string[]>> = {
  emotional: ["drama", "romance", "family"],
  "feel-good": ["comedy", "family", "romance", "animation", "music"],
  "not-depressing": ["comedy", "family", "romance", "animation", "music", "adventure"],
  dark: ["crime", "thriller", "horror"],
  funny: ["comedy"],
  scary: ["horror"],
  "mind-bending": ["mystery", "science-fiction", "thriller"],
  romantic: ["romance"],
  "fast-paced": ["action", "thriller"],
};
/** Genres that usually clash with a mood; a soft penalty. */
const MOOD_CLASH: Partial<Record<Mood, string[]>> = {
  "not-depressing": ["war", "crime", "horror"],
  "feel-good": ["war", "crime", "horror", "thriller"],
};

export { MOOD_KEYWORDS };

const genreSlug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-");

/** Transparent score (PRD 9.2 step 5): similarity, genre fit, quality, popularity, preferences. */
export function scoreCandidates(cands: Candidate[], p: ParsedRequest, ctx: AdvisorContext, seed: Seed | null): Candidate[] {
  const maxPop = Math.max(1, ...cands.map((c) => c.popularity));
  const wantGenres = p.genres.length ? p.genres : seed?.genres.length ? seed.genres : ctx.favouriteGenreSlugs;
  for (const c of cands) {
    const slugs = c.genres.map(genreSlug);
    const genreFit = wantGenres.length ? slugs.filter((g) => wantGenres.includes(g)).length / wantGenres.length : 0.5;
    const providerQ = c.providerVoteAvg != null ? (c.providerVoteAvg / 10) * Math.min(1, c.providerVoteCount / 300) : 0.3;
    const communityQ = c.bayesianAvg != null ? c.bayesianAvg / 5 : null;
    const quality = communityQ != null ? 0.5 * communityQ + 0.5 * providerQ : providerQ;
    const pop = Math.log1p(c.popularity) / Math.log1p(maxPop);
    const text = `${c.keywords.join(" ")} ${c.synopsis ?? ""}`;
    const moodHits = p.moods.filter((m) => MOOD_KEYWORDS[m]?.test(text)).length;
    const moodGenre = p.moods.some((m) => MOOD_GENRES[m]?.some((g) => slugs.includes(g))) ? 1 : 0;
    const moodClash = p.moods.some((m) => MOOD_CLASH[m]?.some((g) => slugs.includes(g))) ? 1 : 0;
    const seedKeywordOverlap = seed ? c.keywords.filter((k) => seed.keywords.includes(k)).length : 0;
    const sameDirector = seed ? c.directors.some((d) => seed.directors.includes(d)) : false;
    // The seed's first-listed genre is usually its primary one (TMDB orders by relevance).
    const sharesPrimary = seed?.genres[0] ? slugs.includes(seed.genres[0]) : false;
    const prefLang = !p.languages.length && c.originalLanguage && ctx.preferredLanguages.includes(c.originalLanguage) ? 1 : 0;

    c.score =
      (c.similarity != null ? 0.4 * c.similarity : 0) +
      (c.similarity == null ? 0.3 : 0.2) * genreFit +
      (sharesPrimary ? 0.08 : 0) +
      (p.topRated ? 0.35 : 0.25) * quality +
      (p.hiddenGems ? -0.15 * pop + (providerQ > 0.2 ? 0.1 : 0) : 0.1 * pop) +
      0.05 * Math.min(moodHits, 2) +
      0.1 * moodGenre -
      0.12 * moodClash +
      0.04 * Math.min(seedKeywordOverlap, 3) +
      (sameDirector ? 0.05 : 0) +
      0.05 * prefLang;
  }
  return cands.sort((a, b) => b.score - a.score);
}

/** Maximal marginal relevance over genre sets, so five picks are not five near-duplicates. */
export function diversify(cands: Candidate[], k: number, lambda = 0.15): Candidate[] {
  const picked: Candidate[] = [];
  const pool = cands.slice(0, 60);
  const jaccard = (a: string[], b: string[]) => {
    if (!a.length && !b.length) return 0;
    const sa = new Set(a);
    const inter = b.filter((x) => sa.has(x)).length;
    return inter / new Set([...a, ...b]).size;
  };
  while (picked.length < k && pool.length) {
    let bestIdx = 0;
    let best = -Infinity;
    pool.forEach((c, i) => {
      const overlap = picked.length ? Math.max(...picked.map((p) => jaccard(p.genres, c.genres) + (p.directors.some((d) => c.directors.includes(d)) ? 0.5 : 0))) : 0;
      const v = c.score - lambda * overlap;
      if (v > best) {
        best = v;
        bestIdx = i;
      }
    });
    picked.push(pool.splice(bestIdx, 1)[0]!);
  }
  return picked;
}
