import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getMovie } from "@movyebox/db";
import { languageName } from "@movyebox/ai";
import { backdrop, poster, profile } from "@/lib/images";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const m = await getMovie((await params).id);
  return m ? { title: `${m.title}${m.releaseYear ? ` (${m.releaseYear})` : ""}`, description: m.synopsis ?? undefined } : {};
}

const hm = (min: number) => `${Math.floor(min / 60)}h ${min % 60}m`;

export default async function MoviePage({ params }: Props) {
  const m = await getMovie((await params).id);
  if (!m) notFound();
  const bg = backdrop(m.backdropPath);
  const p = poster(m.posterPath, "w500");
  return (
    <article>
      <div className="relative -mx-4 mt-0 overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {bg && <img src={bg} alt="" className="h-64 w-full object-cover opacity-40 md:h-96" />}
        <div className="absolute inset-0 bg-gradient-to-t from-ink to-transparent" />
      </div>
      <div className={`relative flex flex-col gap-6 md:flex-row ${bg ? "-mt-40" : "mt-8"}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {p && <img src={p} alt={`Poster for ${m.title}`} className="w-48 shrink-0 self-start rounded-xl border border-line md:w-64" />}
        <div className="flex-1">
          <h1 className="text-3xl font-bold md:text-4xl">{m.title}</h1>
          {m.originalTitle !== m.title && <p lang={m.originalLanguage ?? undefined} className="mt-1 text-lg text-muted">{m.originalTitle}</p>}
          {m.tagline && <p className="mt-1 italic text-muted">{m.tagline}</p>}
          <p className="mt-3 text-sm text-muted">
            {[m.releaseYear, m.runtimeMinutes ? hm(m.runtimeMinutes) : null, languageName(m.originalLanguage), m.countryOfOrigin].filter(Boolean).join(" · ")}
          </p>
          <ul className="mt-3 flex flex-wrap gap-2" aria-label="Genres">
            {m.genres.map((g) => (
              <li key={g.slug}><Link href={`/search?genre=${g.slug}`} className="rounded-full border border-line px-3 py-1 text-xs hover:border-accent">{g.name}</Link></li>
            ))}
          </ul>

          <section aria-label="Ratings" className="mt-6 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-line bg-panel p-4">
              <h2 className="text-xs uppercase tracking-wide text-muted">Audience rating</h2>
              <p className="mt-1 text-2xl font-semibold">{m.ratingCount > 0 && m.ratingAvg != null ? `★ ${m.ratingAvg.toFixed(1)}` : "—"}</p>
              <p className="text-xs text-muted">{m.ratingCount > 0 ? `${m.ratingCount} member ratings` : "Be the first to rate it"}</p>
            </div>
            <div className="rounded-xl border border-line bg-panel p-4">
              <h2 className="text-xs uppercase tracking-wide text-muted">Critic rating</h2>
              <p className="mt-1 text-2xl font-semibold">—</p>
              <p className="text-xs text-muted">Not available yet</p>
            </div>
            <div className="rounded-xl border border-line bg-panel p-4">
              <h2 className="text-xs uppercase tracking-wide text-muted">AI analysis</h2>
              <p className="mt-1 text-sm">Not generated yet.</p>
              <Link href={`/advisor?q=${encodeURIComponent(`Suggest something similar to ${m.title}`)}`} className="text-xs text-accent">Find similar films with the AI Advisor →</Link>
            </div>
          </section>

          {m.synopsis && (
            <section className="mt-6">
              <h2 className="text-lg font-semibold">Synopsis</h2>
              <p className="mt-2 max-w-3xl leading-relaxed text-zinc-300">{m.synopsis}</p>
            </section>
          )}
          <dl className="mt-6 grid max-w-3xl grid-cols-[8rem_1fr] gap-y-2 text-sm">
            {m.directors.length > 0 && (<><dt className="text-muted">Director</dt><dd>{m.directors.map((d) => d.name).join(", ")}</dd></>)}
            {m.writers.length > 0 && (<><dt className="text-muted">Writers</dt><dd>{[...new Set(m.writers.map((w) => w.name))].join(", ")}</dd></>)}
            {m.alternateTitles.length > 0 && (<><dt className="text-muted">Also known as</dt><dd>{[...new Set(m.alternateTitles.map((t) => t.title))].slice(0, 6).join(" · ")}</dd></>)}
          </dl>
        </div>
      </div>

      {m.cast.length > 0 && (
        <section className="mt-10" aria-label="Cast">
          <h2 className="mb-3 text-lg font-semibold">Cast</h2>
          <ul className="scrollbar-none flex gap-4 overflow-x-auto pb-2">
            {m.cast.map((c) => (
              <li key={c.id} className="w-28 shrink-0 text-sm">
                <div className="aspect-[2/3] overflow-hidden rounded-lg border border-line bg-panel">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {c.profilePath && <img src={profile(c.profilePath)!} alt="" loading="lazy" className="h-full w-full object-cover" />}
                </div>
                <p className="mt-1 font-medium">{c.name}</p>
                {c.character && <p className="text-xs text-muted">{c.character}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {m.trailerYoutubeKey && (
        <section className="mt-10" aria-label="Trailer">
          <h2 className="mb-3 text-lg font-semibold">Trailer</h2>
          <div className="aspect-video max-w-3xl overflow-hidden rounded-xl border border-line">
            <iframe
              src={`https://www.youtube-nocookie.com/embed/${m.trailerYoutubeKey}`}
              title={`${m.title} trailer`}
              loading="lazy"
              allow="encrypted-media; picture-in-picture"
              allowFullScreen
              className="h-full w-full"
            />
          </div>
        </section>
      )}
    </article>
  );
}
