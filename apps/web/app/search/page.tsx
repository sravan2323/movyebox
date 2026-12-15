import type { Metadata } from "next";
import { listGenres, searchMovies } from "@movyebox/db";
import { LANGUAGE_NAMES } from "@movyebox/ai";
import { MovieCard } from "@/components/MovieCard";

export const metadata: Metadata = { title: "Discover" };
export const dynamic = "force-dynamic";

type SP = Record<string, string | undefined>;
const LANGS = ["en", "ml", "ta", "te", "kn", "hi", "bn", "ko", "ja", "es", "fr"];

export default async function SearchPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const num = (v?: string) => (v && /^\d+$/.test(v) ? Number(v) : undefined);
  const [genres, results] = await Promise.all([
    listGenres(),
    searchMovies({
      q: sp.q?.slice(0, 200),
      genres: sp.genre ? [sp.genre] : undefined,
      languages: sp.lang ? [sp.lang] : undefined,
      yearFrom: num(sp.from),
      yearTo: num(sp.to),
      maxRuntime: num(sp.runtime),
      sort: (["popularity", "rating", "newest"] as const).find((s) => s === sp.sort),
      limit: 48,
    }),
  ]);
  const select = "rounded-lg border border-line bg-panel px-3 py-2 text-sm";
  return (
    <>
      <h1 className="mt-8 text-2xl font-bold">{sp.q ? `Results for “${sp.q}”` : "Discover movies"}</h1>
      <form className="mt-4 flex flex-wrap gap-3" aria-label="Filters">
        <label className="sr-only" htmlFor="q">Search</label>
        <input id="q" name="q" defaultValue={sp.q} placeholder="Title, actor or director" className={`${select} min-w-56 flex-1`} />
        <label className="sr-only" htmlFor="genre">Genre</label>
        <select id="genre" name="genre" defaultValue={sp.genre ?? ""} className={select}>
          <option value="">Any genre</option>
          {genres.map((g) => <option key={g.slug} value={g.slug}>{g.name}</option>)}
        </select>
        <label className="sr-only" htmlFor="lang">Language</label>
        <select id="lang" name="lang" defaultValue={sp.lang ?? ""} className={select}>
          <option value="">Any language</option>
          {LANGS.map((l) => <option key={l} value={l}>{LANGUAGE_NAMES[l]}</option>)}
        </select>
        <label className="sr-only" htmlFor="runtime">Runtime</label>
        <select id="runtime" name="runtime" defaultValue={sp.runtime ?? ""} className={select}>
          <option value="">Any length</option>
          <option value="90">Under 90 min</option>
          <option value="120">Under 2 hours</option>
          <option value="150">Under 2.5 hours</option>
        </select>
        <label className="sr-only" htmlFor="from">From year</label>
        <input id="from" name="from" inputMode="numeric" defaultValue={sp.from} placeholder="From year" className={`${select} w-28`} />
        <label className="sr-only" htmlFor="to">To year</label>
        <input id="to" name="to" inputMode="numeric" defaultValue={sp.to} placeholder="To year" className={`${select} w-28`} />
        <label className="sr-only" htmlFor="sort">Sort</label>
        <select id="sort" name="sort" defaultValue={sp.sort ?? ""} className={select}>
          <option value="">{sp.q ? "Best match" : "Most popular"}</option>
          <option value="rating">Top rated</option>
          <option value="newest">Newest</option>
        </select>
        <button className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-ink">Apply</button>
      </form>
      {results.length ? (
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6">
          {results.map((m) => <MovieCard key={m.id} m={m} className="" />)}
        </div>
      ) : (
        <p className="mt-10 text-muted">No movies match. Try fewer filters, or a different spelling.</p>
      )}
    </>
  );
}
