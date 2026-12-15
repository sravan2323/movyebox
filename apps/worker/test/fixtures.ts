import type { TmdbMovieDetail } from "../src/tmdb";

/** Fictional films for tests only. */
let nextPerson = 1000;
export function film(id: number, o: Partial<TmdbMovieDetail> & { director?: string; castNames?: string[] }): TmdbMovieDetail {
  const director = o.director ?? `Director ${id}`;
  return {
    id,
    title: o.title ?? `Film ${id}`,
    original_title: o.original_title ?? o.title ?? `Film ${id}`,
    original_language: o.original_language ?? "en",
    overview: o.overview ?? "A test synopsis.",
    tagline: null,
    release_date: o.release_date ?? "2019-05-01",
    runtime: o.runtime ?? 120,
    popularity: o.popularity ?? 10,
    vote_average: o.vote_average ?? 7,
    vote_count: o.vote_count ?? 500,
    poster_path: null,
    backdrop_path: null,
    status: "Released",
    imdb_id: null,
    genres: o.genres ?? [{ id: 18, name: "Drama" }],
    origin_country: o.origin_country ?? ["US"],
    credits: {
      cast: (o.castNames ?? [`Actor ${id}`]).map((name, i) => ({ id: nextPerson++, name, character: `Role ${i}`, order: i, profile_path: null })),
      crew: [{ id: 900000 + id, name: director, job: "Director", department: "Directing", profile_path: null }],
    },
    alternative_titles: o.alternative_titles ?? { titles: [] },
    translations: o.translations ?? { translations: [] },
    videos: { results: [{ site: "YouTube", type: "Trailer", key: `yt${id}`, official: true }] },
    keywords: o.keywords ?? { keywords: [] },
  };
}

export const THRILLER = { id: 53, name: "Thriller" };
export const SCIFI = { id: 878, name: "Science Fiction" };
export const DRAMA = { id: 18, name: "Drama" };
export const HORROR = { id: 27, name: "Horror" };
export const FAMILY = { id: 10751, name: "Family" };
export const COMEDY = { id: 35, name: "Comedy" };
