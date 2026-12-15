import type { TmdbMovieDetail } from "./tmdb";

export type MappedMovie = {
  movie: {
    title: string;
    originalTitle: string;
    releaseDate: string | null;
    releaseYear: number | null;
    runtimeMinutes: number | null;
    originalLanguage: string | null;
    countryOfOrigin: string | null;
    synopsis: string | null;
    tagline: string | null;
    posterPath: string | null;
    backdropPath: string | null;
    trailerYoutubeKey: string | null;
    popularity: number;
    providerVoteAvg: number | null;
    providerVoteCount: number;
    status: string;
    keywords: string[];
  };
  titles: { title: string; languageCode: string | null; countryCode: string | null; kind: "original" | "alternate" | "translated" }[];
  translations: { languageCode: string; translatedTitle: string | null; translatedSynopsis: string | null }[];
  genreIds: number[];
  cast: { tmdbId: number; name: string; profilePath: string | null; character: string | null; order: number }[];
  crew: { tmdbId: number; name: string; profilePath: string | null; job: string; department: string }[];
};

const CREW_JOBS = new Set(["Director", "Screenplay", "Writer", "Story", "Director of Photography", "Original Music Composer", "Editor", "Producer"]);

const clean = (s: string | null | undefined) => (s && s.trim() ? s.trim() : null);

export function mapTmdbMovie(d: TmdbMovieDetail): MappedMovie {
  const releaseDate = clean(d.release_date);
  const trailer =
    d.videos?.results.find((v) => v.site === "YouTube" && v.type === "Trailer" && v.official) ??
    d.videos?.results.find((v) => v.site === "YouTube" && v.type === "Trailer");

  // Titles: original + English display title + alternates + translated titles, de-duplicated.
  const titles: MappedMovie["titles"] = [];
  const seen = new Set<string>();
  const add = (title: string | null | undefined, languageCode: string | null, countryCode: string | null, kind: MappedMovie["titles"][number]["kind"]) => {
    const t = clean(title);
    if (!t) return;
    const key = `${kind}|${t.toLowerCase()}`;
    if (seen.has(key) || (kind !== "original" && seen.has(`original|${t.toLowerCase()}`))) return;
    seen.add(key);
    titles.push({ title: t.slice(0, 500), languageCode, countryCode, kind });
  };
  add(d.original_title, d.original_language, null, "original");
  add(d.title, "en", null, "translated");
  for (const a of d.alternative_titles?.titles ?? []) add(a.title, null, a.iso_3166_1 || null, "alternate");
  for (const tr of d.translations?.translations ?? []) add(tr.data.title, tr.iso_639_1, tr.iso_3166_1 || null, "translated");

  const translations = new Map<string, MappedMovie["translations"][number]>();
  for (const tr of d.translations?.translations ?? []) {
    if (!translations.has(tr.iso_639_1) && (clean(tr.data.title) || clean(tr.data.overview)))
      translations.set(tr.iso_639_1, { languageCode: tr.iso_639_1, translatedTitle: clean(tr.data.title), translatedSynopsis: clean(tr.data.overview) });
  }

  const crewSeen = new Set<string>();
  const crew = (d.credits?.crew ?? [])
    .filter((c) => CREW_JOBS.has(c.job))
    .filter((c) => {
      const k = `${c.id}|${c.job}`;
      if (crewSeen.has(k)) return false;
      crewSeen.add(k);
      return true;
    })
    .map((c) => ({ tmdbId: c.id, name: c.name, profilePath: c.profile_path, job: c.job, department: c.department }));

  const castSeen = new Set<number>();
  const cast = (d.credits?.cast ?? [])
    .filter((c) => (castSeen.has(c.id) ? false : (castSeen.add(c.id), true)))
    .slice(0, 30)
    .map((c) => ({ tmdbId: c.id, name: c.name, profilePath: c.profile_path, character: clean(c.character), order: c.order }));

  return {
    movie: {
      title: d.title || d.original_title,
      originalTitle: d.original_title || d.title,
      releaseDate,
      releaseYear: releaseDate ? Number(releaseDate.slice(0, 4)) : null,
      runtimeMinutes: d.runtime || null,
      originalLanguage: d.original_language || null,
      countryOfOrigin: d.origin_country?.[0] ?? d.production_countries?.[0]?.iso_3166_1 ?? null,
      synopsis: clean(d.overview),
      tagline: clean(d.tagline),
      posterPath: d.poster_path,
      backdropPath: d.backdrop_path,
      trailerYoutubeKey: trailer?.key ?? null,
      popularity: d.popularity ?? 0,
      providerVoteAvg: d.vote_count ? (d.vote_average ?? null) : null,
      providerVoteCount: d.vote_count ?? 0,
      status: (d.status || "Released").toLowerCase(),
      keywords: (d.keywords?.keywords ?? []).map((k) => k.name).slice(0, 30),
    },
    titles,
    translations: [...translations.values()],
    genreIds: d.genres.map((g) => g.id),
    cast,
    crew,
  };
}
