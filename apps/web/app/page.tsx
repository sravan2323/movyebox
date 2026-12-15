import Link from "next/link";
import { getHomeRails } from "@movyebox/db";
import { Rail } from "@/components/MovieCard";

// Rendered per request so builds never need a database. Add caching once traffic needs it.
export const dynamic = "force-dynamic";

export default async function Home() {
  const rails = await getHomeRails();
  const empty = rails.every((r) => !r.movies.length);
  return (
    <>
      <section className="mt-8 rounded-2xl border border-line bg-panel p-6 md:p-10">
        <h1 className="text-2xl font-bold md:text-4xl">Find a film you&apos;ll actually love tonight.</h1>
        <p className="mt-2 max-w-2xl text-muted">Search cinema from every language, or tell the AI Advisor what you&apos;re in the mood for.</p>
        <Link href="/advisor" className="mt-5 inline-block rounded-lg bg-accent px-4 py-2 font-medium text-ink">Ask the AI Advisor</Link>
      </section>
      {empty ? (
        <p className="mt-10 rounded-lg border border-dashed border-line p-6 text-muted">
          The catalogue is empty. Add your free TMDB token to <code>.env</code> and run <code>pnpm ingest</code>.
        </p>
      ) : (
        rails.map((r) => <Rail key={r.key} title={r.title} movies={r.movies} />)
      )}
    </>
  );
}
