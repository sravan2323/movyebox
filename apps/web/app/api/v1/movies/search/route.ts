import { searchMovies } from "@movyebox/db";
import { NextResponse } from "next/server";
import { z } from "zod";
import { clientKey, rateLimit } from "@/lib/rate-limit";

const list = z.string().transform((s) => s.split(",").map((x) => x.trim()).filter(Boolean)).optional();
const Query = z.object({
  q: z.string().max(200).optional(),
  genre: list,
  lang: list,
  country: list,
  yearFrom: z.coerce.number().int().min(1870).max(2100).optional(),
  yearTo: z.coerce.number().int().min(1870).max(2100).optional(),
  minRating: z.coerce.number().min(0.5).max(5).optional(),
  maxRuntime: z.coerce.number().int().min(1).max(600).optional(),
  sort: z.enum(["relevance", "popularity", "rating", "newest"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  offset: z.coerce.number().int().min(0).max(10_000).optional(),
});

/** GET /api/v1/movies/search — PRD 5.2 */
export async function GET(req: Request) {
  const rl = rateLimit(`search:${clientKey(req)}`, 120, 60_000);
  if (!rl.ok) return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429, headers: { "retry-after": String(rl.retryAfter) } });
  const parsed = Query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
  const { genre, lang, country, ...rest } = parsed.data;
  const results = await searchMovies({ ...rest, genres: genre, languages: lang, countries: country });
  return NextResponse.json({ results });
}
