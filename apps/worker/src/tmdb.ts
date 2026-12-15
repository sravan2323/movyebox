/**
 * Minimal TMDB v3 client. Free developer keys are for NON-COMMERCIAL use only;
 * a commercial licence is required before launch (see the build plan).
 * Attribution: "This product uses the TMDB API but is not endorsed or certified by TMDB."
 */
const BASE = "https://api.themoviedb.org/3";

export type TmdbGenre = { id: number; name: string };

export type TmdbMovieDetail = {
  id: number;
  title: string;
  original_title: string;
  original_language: string;
  overview: string | null;
  tagline: string | null;
  release_date: string | null; // "YYYY-MM-DD" or ""
  runtime: number | null;
  popularity: number;
  vote_average?: number;
  vote_count?: number;
  poster_path: string | null;
  backdrop_path: string | null;
  status: string;
  imdb_id: string | null;
  genres: TmdbGenre[];
  origin_country?: string[];
  production_countries?: { iso_3166_1: string; name: string }[];
  credits?: {
    cast: { id: number; name: string; character: string | null; order: number; profile_path: string | null; known_for_department?: string }[];
    crew: { id: number; name: string; job: string; department: string; profile_path: string | null; known_for_department?: string }[];
  };
  alternative_titles?: { titles: { iso_3166_1: string; title: string; type: string }[] };
  translations?: {
    translations: { iso_639_1: string; iso_3166_1: string; data: { title: string; overview: string } }[];
  };
  videos?: { results: { site: string; type: string; key: string; official: boolean }[] };
  keywords?: { keywords: { id: number; name: string }[] };
};

export class TmdbClient {
  constructor(
    private token: string,
    private maxConcurrent = 8,
  ) {
    if (!token) throw new Error("TMDB_READ_TOKEN is not set. Get a free API Read Access Token at https://www.themoviedb.org/settings/api");
  }

  private active = 0;
  private queue: (() => void)[] = [];

  private async slot<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= this.maxConcurrent) await new Promise<void>((r) => this.queue.push(r));
    this.active++;
    try {
      return await fn();
    } finally {
      this.active--;
      this.queue.shift()?.();
    }
  }

  async get<T>(path: string, params: Record<string, string | number | undefined> = {}): Promise<T> {
    const url = new URL(BASE + path);
    for (const [k, v] of Object.entries(params)) if (v !== undefined) url.searchParams.set(k, String(v));
    return this.slot(async () => {
      for (let attempt = 0; ; attempt++) {
        const res = await fetch(url, { headers: { Authorization: `Bearer ${this.token}`, Accept: "application/json" } });
        if (res.ok) return (await res.json()) as T;
        if ((res.status === 429 || res.status >= 500) && attempt < 5) {
          const wait = Number(res.headers.get("retry-after")) * 1000 || 500 * 2 ** attempt;
          await new Promise((r) => setTimeout(r, wait));
          continue;
        }
        throw new Error(`TMDB ${res.status} on ${url.pathname}: ${await res.text()}`);
      }
    });
  }

  genres() {
    return this.get<{ genres: TmdbGenre[] }>("/genre/movie/list", { language: "en" }).then((r) => r.genres);
  }

  /** One page (20 results) of films, most popular first, optionally for one original language. */
  discover(page: number, originalLanguage?: string) {
    return this.get<{ page: number; total_pages: number; results: { id: number }[] }>("/discover/movie", {
      sort_by: "popularity.desc",
      include_adult: "false",
      include_video: "false",
      "vote_count.gte": originalLanguage ? 5 : 50,
      with_original_language: originalLanguage,
      page,
    });
  }

  movie(id: number) {
    return this.get<TmdbMovieDetail>(`/movie/${id}`, {
      language: "en-US",
      append_to_response: "credits,alternative_titles,translations,videos,keywords",
    });
  }

  /** IDs of films changed in a date window (max 14 days). */
  changes(startDate: string, endDate: string, page = 1) {
    return this.get<{ results: { id: number; adult: boolean | null }[]; total_pages: number }>("/movie/changes", {
      start_date: startDate,
      end_date: endDate,
      page,
    });
  }
}

export const IMAGE_BASE = "https://image.tmdb.org/t/p";
