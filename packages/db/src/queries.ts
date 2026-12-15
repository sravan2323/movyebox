import { sql, type SQL } from "drizzle-orm";
import { db } from "./client";

export type MovieCard = {
  id: string;
  title: string;
  originalTitle: string;
  releaseYear: number | null;
  originalLanguage: string | null;
  posterPath: string | null;
  runtimeMinutes: number | null;
  ratingAvg: number | null;
  ratingCount: number;
  genres: string[];
};

export type SearchFilters = {
  q?: string;
  genres?: string[]; // genre slugs
  languages?: string[]; // ISO 639-1
  countries?: string[]; // ISO 3166-1
  yearFrom?: number;
  yearTo?: number;
  minRating?: number;
  maxRuntime?: number;
  excludeIds?: string[];
  /** Minimum provider vote count; keeps obscure films out of "top rated" lists. */
  minProviderVotes?: number;
  sort?: "relevance" | "popularity" | "rating" | "newest";
  limit?: number;
  offset?: number;
};

const cardColumns = sql`
  m.id,
  m.title, m.original_title AS "originalTitle",
  m.release_year AS "releaseYear",
  m.original_language AS "originalLanguage",
  m.poster_path AS "posterPath",
  m.runtime_minutes AS "runtimeMinutes",
  s.rating_avg::float AS "ratingAvg",
  COALESCE(s.rating_count, 0) AS "ratingCount",
  COALESCE((SELECT array_agg(g.name ORDER BY g.name) FROM movie_genres mg JOIN genres g ON g.id = mg.genre_id WHERE mg.movie_id = m.id), '{}') AS genres
`;

function filterClauses(f: SearchFilters): SQL[] {
  const where: SQL[] = [];
  if (f.genres?.length)
    where.push(sql`EXISTS (SELECT 1 FROM movie_genres mg JOIN genres g ON g.id = mg.genre_id WHERE mg.movie_id = m.id AND g.slug IN ${f.genres})`);
  if (f.languages?.length) where.push(sql`m.original_language IN ${f.languages}`);
  if (f.countries?.length) where.push(sql`m.country_of_origin IN ${f.countries}`);
  if (f.yearFrom) where.push(sql`m.release_year >= ${f.yearFrom}`);
  if (f.yearTo) where.push(sql`m.release_year <= ${f.yearTo}`);
  if (f.maxRuntime) where.push(sql`m.runtime_minutes <= ${f.maxRuntime}`);
  if (f.minRating) where.push(sql`s.rating_avg >= ${f.minRating}`);
  if (f.excludeIds?.length) where.push(sql`m.id NOT IN ${f.excludeIds}`);
  if (f.minProviderVotes) where.push(sql`m.provider_vote_count >= ${f.minProviderVotes}`);
  return where;
}

/**
 * Search by original, alternate or translated title, by cast/crew name, plus filters.
 * Uses pg_trgm similarity over unaccented, lower-cased text so native-script and
 * romanised titles both match.
 */
export async function searchMovies(f: SearchFilters): Promise<MovieCard[]> {
  const limit = Math.min(f.limit ?? 24, 100);
  const offset = f.offset ?? 0;
  const where = filterClauses(f);
  const q = f.q?.trim();

  if (q) {
    const rows = await db.execute<MovieCard & { score: number }>(sql`
      WITH q AS (SELECT lower(f_unaccent(${q})) AS q),
      title_hits AS (
        SELECT t.movie_id, max(
          similarity(lower(f_unaccent(t.title)), q.q)
          + CASE WHEN lower(f_unaccent(t.title)) = q.q THEN 1.0
                 WHEN lower(f_unaccent(t.title)) LIKE q.q || '%' THEN 0.5
                 WHEN lower(f_unaccent(t.title)) LIKE '%' || q.q || '%' THEN 0.25 ELSE 0 END
        ) AS score
        FROM movie_titles t, q
        WHERE lower(f_unaccent(t.title)) % q.q OR lower(f_unaccent(t.title)) LIKE '%' || q.q || '%'
        GROUP BY t.movie_id
      ),
      people_hits AS (
        SELECT x.movie_id, max(similarity(lower(f_unaccent(p.name)), q.q)) * 0.8 AS score
        FROM people p, q,
        LATERAL (
          SELECT movie_id FROM movie_cast c WHERE c.person_id = p.id AND c.billing_order < 10
          UNION SELECT movie_id FROM movie_crew w WHERE w.person_id = p.id AND w.job IN ('Director', 'Screenplay', 'Writer')
        ) x
        WHERE lower(f_unaccent(p.name)) % q.q
        GROUP BY x.movie_id
      ),
      hits AS (
        SELECT movie_id, max(score) AS score FROM (SELECT * FROM title_hits UNION ALL SELECT * FROM people_hits) u GROUP BY movie_id
      )
      SELECT ${cardColumns}, (h.score + ln(1 + m.popularity) * 0.02)::float AS score
      FROM hits h
      JOIN movies m ON m.id = h.movie_id
      LEFT JOIN movie_rating_stats s ON s.movie_id = m.id
      ${where.length ? sql`WHERE ${sql.join(where, sql` AND `)}` : sql``}
      ORDER BY ${orderBy(f.sort, true)}
      LIMIT ${limit} OFFSET ${offset}
    `);
    return rows as unknown as MovieCard[];
  }

  const rows = await db.execute<MovieCard>(sql`
    SELECT ${cardColumns}
    FROM movies m
    LEFT JOIN movie_rating_stats s ON s.movie_id = m.id
    ${where.length ? sql`WHERE ${sql.join(where, sql` AND `)}` : sql``}
    ORDER BY ${orderBy(f.sort, false)}
    LIMIT ${limit} OFFSET ${offset}
  `);
  return rows as unknown as MovieCard[];
}

function orderBy(sort: SearchFilters["sort"], hasScore: boolean): SQL {
  switch (sort) {
    case "rating":
      // Community score first; until members have rated enough, fall back to the provider score.
      return sql`s.bayesian_avg DESC NULLS LAST, (m.provider_vote_avg * least(1, m.provider_vote_count / 500.0)) DESC NULLS LAST, m.popularity DESC`;
    case "newest":
      return sql`m.release_date DESC NULLS LAST`;
    case "popularity":
      return sql`m.popularity DESC`;
    default:
      return hasScore ? sql`score DESC` : sql`m.popularity DESC`;
  }
}

export type MovieDetail = {
  id: string;
  title: string;
  originalTitle: string;
  tagline: string | null;
  synopsis: string | null;
  releaseDate: string | null;
  releaseYear: number | null;
  runtimeMinutes: number | null;
  originalLanguage: string | null;
  countryOfOrigin: string | null;
  posterPath: string | null;
  backdropPath: string | null;
  trailerYoutubeKey: string | null;
  ratingAvg: number | null;
  ratingCount: number;
  genres: { name: string; slug: string }[];
  alternateTitles: { title: string; languageCode: string | null }[];
  directors: { id: string; name: string }[];
  writers: { id: string; name: string; job: string }[];
  cast: { id: string; name: string; character: string | null; profilePath: string | null }[];
};

export async function getMovie(id: string): Promise<MovieDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const rows = await db.execute<MovieDetail>(sql`
    SELECT
      m.id, m.title, m.original_title AS "originalTitle", m.tagline, m.synopsis,
      m.release_date::text AS "releaseDate", m.release_year AS "releaseYear",
      m.runtime_minutes AS "runtimeMinutes", m.original_language AS "originalLanguage",
      m.country_of_origin AS "countryOfOrigin", m.poster_path AS "posterPath",
      m.backdrop_path AS "backdropPath", m.trailer_youtube_key AS "trailerYoutubeKey",
      s.rating_avg::float AS "ratingAvg", COALESCE(s.rating_count, 0) AS "ratingCount",
      COALESCE((SELECT json_agg(json_build_object('name', g.name, 'slug', g.slug) ORDER BY g.name)
        FROM movie_genres mg JOIN genres g ON g.id = mg.genre_id WHERE mg.movie_id = m.id), '[]') AS genres,
      COALESCE((SELECT json_agg(json_build_object('title', t.title, 'languageCode', t.language_code))
        FROM movie_titles t WHERE t.movie_id = m.id AND t.kind <> 'original'), '[]') AS "alternateTitles",
      COALESCE((SELECT json_agg(json_build_object('id', p.id, 'name', p.name))
        FROM movie_crew w JOIN people p ON p.id = w.person_id WHERE w.movie_id = m.id AND w.job = 'Director'), '[]') AS directors,
      COALESCE((SELECT json_agg(json_build_object('id', p.id, 'name', p.name, 'job', w.job))
        FROM movie_crew w JOIN people p ON p.id = w.person_id WHERE w.movie_id = m.id AND w.job IN ('Screenplay', 'Writer', 'Story')), '[]') AS writers,
      COALESCE((SELECT json_agg(x ORDER BY x."order") FROM (
        SELECT p.id, p.name, c.character, p.profile_path AS "profilePath", c.billing_order AS "order"
        FROM movie_cast c JOIN people p ON p.id = c.person_id WHERE c.movie_id = m.id ORDER BY c.billing_order LIMIT 15) x), '[]') AS cast
    FROM movies m
    LEFT JOIN movie_rating_stats s ON s.movie_id = m.id
    WHERE m.id = ${id}
  `);
  return (rows[0] as MovieDetail | undefined) ?? null;
}

/** Generic homepage rails for guests (PRD 5.1). */
export async function getHomeRails() {
  const [trending, newReleases, topRated, indian, international] = await Promise.all([
    searchMovies({ sort: "popularity", limit: 20 }),
    searchMovies({ sort: "newest", limit: 20, yearFrom: new Date().getFullYear() - 1 }),
    searchMovies({ sort: "rating", limit: 20, minProviderVotes: 300 }),
    searchMovies({ sort: "popularity", limit: 20, languages: ["hi", "ml", "ta", "te", "kn", "bn", "mr"] }),
    searchMovies({ sort: "popularity", limit: 20, languages: ["ko", "ja", "es", "fr", "it", "de", "zh"] }),
  ]);
  return [
    { key: "trending", title: "Trending movies", movies: trending },
    { key: "new", title: "New releases", movies: newReleases },
    { key: "indian", title: "Popular Indian cinema", movies: indian },
    { key: "international", title: "International cinema", movies: international },
    { key: "top", title: "Top-rated by the community", movies: topRated },
  ];
}

export async function listGenres() {
  return db.execute<{ id: number; name: string; slug: string }>(sql`SELECT id, name, slug FROM genres ORDER BY name`);
}

/** Recompute rating stats for one movie. Bayesian prior: C = global mean, m = 10 ratings. */
export async function refreshRatingStats(movieId: string) {
  await db.execute(sql`
    WITH g AS (SELECT COALESCE(avg(rating), 3.5) AS c FROM movie_ratings),
    r AS (SELECT count(*)::int AS n, avg(rating) AS a FROM movie_ratings WHERE movie_id = ${movieId}),
    h AS (SELECT COALESCE(jsonb_object_agg(rating::text, cnt), '{}') AS hist
          FROM (SELECT rating, count(*) AS cnt FROM movie_ratings WHERE movie_id = ${movieId} GROUP BY rating) x)
    INSERT INTO movie_rating_stats (movie_id, rating_count, rating_avg, bayesian_avg, histogram, updated_at)
    SELECT ${movieId}, r.n, r.a, CASE WHEN r.n = 0 THEN NULL ELSE (r.n * r.a + 10 * g.c) / (r.n + 10) END, h.hist, now()
    FROM r, g, h
    ON CONFLICT (movie_id) DO UPDATE SET rating_count = EXCLUDED.rating_count, rating_avg = EXCLUDED.rating_avg,
      bayesian_avg = EXCLUDED.bayesian_avg, histogram = EXCLUDED.histogram, updated_at = now()
  `);
}
