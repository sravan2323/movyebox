"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { AdvisorResult } from "@movyebox/ai";

const EXAMPLES = [
  "Recommend a good Malayalam thriller",
  "Suggest something similar to Interstellar",
  "An emotional movie without a depressing ending",
  "A movie under two hours for a family evening",
  "Find underrated Korean thrillers",
];

const LANG: Record<string, string> = { en: "English", ml: "Malayalam", ta: "Tamil", te: "Telugu", kn: "Kannada", hi: "Hindi", bn: "Bengali", ko: "Korean", ja: "Japanese", es: "Spanish", fr: "French" };
const img = (p: string | null) => (p ? `https://image.tmdb.org/t/p/w185${p}` : null);

export function AdvisorClient() {
  const sp = useSearchParams();
  const [query, setQuery] = useState(sp.get("q") ?? "");
  const [result, setResult] = useState<AdvisorResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const ran = useRef(false);

  async function ask(q: string) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/ai/recommendations", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: q }) });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Something went wrong");
      setResult(body);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const q = sp.get("q");
    if (q && !ran.current) {
      ran.current = true;
      void ask(q);
    }
  }, [sp]);

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="mt-8 text-2xl font-bold">AI Movie Advisor</h1>
      <p className="mt-1 text-sm text-muted">Describe what you&apos;re in the mood for. Picks come from the movyebox catalogue, with reasons and honest caveats.</p>
      <form
        className="mt-5 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (query.trim().length >= 2) void ask(query.trim());
        }}
      >
        <label htmlFor="advisor-q" className="sr-only">What would you like to watch?</label>
        <input id="advisor-q" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="e.g. a slow-burn Tamil mystery from the 2010s" className="flex-1 rounded-lg border border-line bg-panel px-3 py-3" />
        <button disabled={loading} className="rounded-lg bg-accent px-4 font-medium text-ink disabled:opacity-60">{loading ? "Thinking…" : "Ask"}</button>
      </form>
      <div className="mt-3 flex flex-wrap gap-2">
        {EXAMPLES.map((ex) => (
          <button key={ex} onClick={() => { setQuery(ex); void ask(ex); }} className="rounded-full border border-line px-3 py-1 text-xs text-muted hover:border-accent hover:text-white">{ex}</button>
        ))}
      </div>

      <div aria-live="polite">
        {error && <p className="mt-6 rounded-lg border border-red-900 bg-red-950/40 p-3 text-sm">{error}</p>}
        {result?.note && <p className="mt-6 text-sm text-muted">{result.note}</p>}
        {result && !result.recommendations.length && <p className="mt-6 text-muted">I couldn&apos;t find films that fit. Try loosening the request.</p>}
        <ol className="mt-6 space-y-4">
          {result?.recommendations.map((r) => (
            <li key={r.movie.id} className="flex gap-4 rounded-xl border border-line bg-panel p-4">
              <Link href={`/movie/${r.movie.id}`} className="w-24 shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {img(r.movie.posterPath) ? <img src={img(r.movie.posterPath)!} alt={`Poster for ${r.movie.title}`} className="rounded-lg" /> : <div className="aspect-[2/3] rounded-lg bg-line" />}
              </Link>
              <div className="flex-1">
                <div className="flex flex-wrap items-baseline gap-2">
                  <Link href={`/movie/${r.movie.id}`} className="text-lg font-semibold hover:text-accent">{r.movie.title}</Link>
                  <span className="text-sm text-muted">{[r.movie.releaseYear, LANG[r.movie.originalLanguage ?? ""] ?? r.movie.originalLanguage, r.movie.genres.slice(0, 3).join(", ")].filter(Boolean).join(" · ")}</span>
                  <span className="ml-auto rounded-full bg-accent/15 px-2 py-0.5 text-xs text-accent">{r.matchLabel}</span>
                </div>
                <h3 className="mt-2 text-xs uppercase tracking-wide text-muted">Why it fits</h3>
                <ul className="list-disc pl-5 text-sm">{r.why.map((w) => <li key={w}>{w}</li>)}</ul>
                {r.mismatch.length > 0 && (
                  <>
                    <h3 className="mt-2 text-xs uppercase tracking-wide text-muted">You might not enjoy it if</h3>
                    <ul className="list-disc pl-5 text-sm text-zinc-300">{r.mismatch.map((w) => <li key={w}>{w}</li>)}</ul>
                  </>
                )}
              </div>
            </li>
          ))}
        </ol>
        {result && (
          <p className="mt-4 text-xs text-muted">
            AI-generated suggestions ({result.provider === "offline" ? "built-in advisor" : result.provider}). An estimate of fit, not a promise you&apos;ll enjoy it.
          </p>
        )}
      </div>
    </div>
  );
}
