import Link from "next/link";
import type { MovieCard as Card } from "@movyebox/db";
import { languageName } from "@movyebox/ai";
import { poster } from "@/lib/images";

export function MovieCard({ m, className = "w-36 shrink-0 sm:w-40" }: { m: Card; className?: string }) {
  const src = poster(m.posterPath, "w342");
  return (
    <Link href={`/movie/${m.id}`} className={`group ${className}`}>
      <div className="aspect-[2/3] overflow-hidden rounded-lg border border-line bg-panel">
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt={`Poster for ${m.title}`} loading="lazy" className="h-full w-full object-cover transition group-hover:scale-105" />
        ) : (
          <div className="flex h-full items-center justify-center p-2 text-center text-sm text-muted">{m.title}</div>
        )}
      </div>
      <p className="mt-2 line-clamp-2 text-sm font-medium">{m.title}</p>
      <p className="text-xs text-muted">
        {[m.releaseYear, languageName(m.originalLanguage)].filter(Boolean).join(" · ")}
      </p>
      <p className="text-xs text-muted">
        {m.ratingCount > 0 && m.ratingAvg != null ? `★ ${m.ratingAvg.toFixed(1)} (${m.ratingCount})` : "No ratings yet"}
      </p>
    </Link>
  );
}

export function Rail({ title, movies }: { title: string; movies: Card[] }) {
  if (!movies.length) return null;
  return (
    <section aria-label={title} className="mt-8">
      <h2 className="mb-3 text-lg font-semibold">{title}</h2>
      <div className="scrollbar-none flex gap-4 overflow-x-auto pb-2">
        {movies.map((m) => <MovieCard key={m.id} m={m} />)}
      </div>
    </section>
  );
}
