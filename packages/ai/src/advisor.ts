import { db, schema } from "@movyebox/db";
import { eq, inArray, sql } from "drizzle-orm";
import { embedQuery } from "./embed";
import { buildRecommendations, matchLabel } from "./explain";
import { parseRequest } from "./parse";
import { PROMPT_VERSION, providerFromEnv } from "./providers";
import { diversify, findSeed, retrieveCandidates, scoreCandidates } from "./retrieve";
import type { AdvisorContext, AdvisorProvider, AdvisorResult, Recommendation } from "./types";

const EMPTY_CTX: AdvisorContext = { preferredLanguages: [], favouriteGenreSlugs: [], watchedIds: [], dismissedIds: [], tasteEmbedding: null };

/** Load what we know about a signed-in user for personalisation (PRD 5.7). */
export async function loadContext(userId?: string): Promise<AdvisorContext> {
  if (!userId) return EMPTY_CTX;
  const [langs, genres, activity, taste] = await Promise.all([
    db.select({ code: schema.userPreferredLanguages.languageCode }).from(schema.userPreferredLanguages).where(eq(schema.userPreferredLanguages.userId, userId)),
    db
      .select({ slug: schema.genres.slug })
      .from(schema.userFavouriteGenres)
      .innerJoin(schema.genres, eq(schema.genres.id, schema.userFavouriteGenres.genreId))
      .where(eq(schema.userFavouriteGenres.userId, userId)),
    db
      .select({ movieId: schema.userMovieActivity.movieId, type: schema.userMovieActivity.activityType })
      .from(schema.userMovieActivity)
      .where(sql`${schema.userMovieActivity.userId} = ${userId} AND ${inArray(schema.userMovieActivity.activityType, ["watched", "dismissed"])}`),
    db.select({ embedding: schema.userTasteProfiles.embedding }).from(schema.userTasteProfiles).where(eq(schema.userTasteProfiles.userId, userId)),
  ]);
  return {
    userId,
    preferredLanguages: langs.map((l) => l.code),
    favouriteGenreSlugs: genres.map((g) => g.slug),
    watchedIds: activity.filter((a) => a.type === "watched").map((a) => a.movieId),
    dismissedIds: activity.filter((a) => a.type === "dismissed").map((a) => a.movieId),
    tasteEmbedding: taste[0]?.embedding ?? null,
  };
}

/** Blend two unit vectors and re-normalise. */
function blend(a: number[] | null, b: number[] | null, wb = 0.3): number[] | null {
  if (!a) return b;
  if (!b) return a;
  const v = a.map((x, i) => (1 - wb) * x + wb * (b[i] ?? 0));
  const n = Math.hypot(...v) || 1;
  return v.map((x) => x / n);
}

/**
 * The AI Movie Advisor pipeline (PRD 9.2):
 * parse -> retrieve with hard filters -> rank -> diversify -> explain -> log.
 * Works fully offline; a model provider only improves parsing and wording.
 */
export async function recommend(query: string, opts: { userId?: string; provider?: AdvisorProvider; count?: number } = {}): Promise<AdvisorResult> {
  const started = Date.now();
  const provider = opts.provider ?? providerFromEnv();
  const count = opts.count ?? 5;
  const ctx = await loadContext(opts.userId);

  const parsed = (provider.parse ? await provider.parse(query).catch(() => null) : null) ?? parseRequest(query);
  const seed = parsed.similarTo[0] ? await findSeed(parsed.similarTo[0]) : null;

  // Vector: the named film's vector, else the request text; blended with the user's taste.
  const requestVec = seed?.vector ?? (await embedQuery(query).catch(() => null));
  const vector = blend(requestVec, ctx.tasteEmbedding, seed ? 0.15 : 0.3);

  let candidates = await retrieveCandidates(parsed, ctx, vector, seed);
  let note: string | undefined;
  // Relax the strictest filters if nothing matched.
  if (!candidates.length && (parsed.genres.length || parsed.yearFrom || parsed.yearTo)) {
    candidates = await retrieveCandidates({ ...parsed, genres: [], yearFrom: undefined, yearTo: undefined }, ctx, vector, seed);
    note = "No exact matches, so I relaxed the genre and year filters.";
  }
  if (parsed.similarTo[0] && !seed) note = `I couldn't find "${parsed.similarTo[0]}" in the catalogue, so these are based on the rest of your request.`;

  const ranked = scoreCandidates(candidates, parsed, ctx, seed);
  const shortlist = diversify(ranked, Math.max(count, 15));
  let recommendations: Recommendation[] = buildRecommendations(shortlist.slice(0, count), parsed, ctx, seed);

  if (provider.explain && shortlist.length) {
    const picks = await provider.explain(query, parsed, shortlist, ctx);
    const byId = new Map(shortlist.map((c) => [c.id, c]));
    // Reject any id the model invented; keep the model's order and wording.
    const valid = (picks ?? []).filter((p) => byId.has(p.id)).slice(0, count);
    if (valid.length) {
      const top = byId.get(valid[0]!.id)!.score;
      recommendations = valid.map((p) => {
        const movie = byId.get(p.id)!;
        return { movie, matchLabel: matchLabel(movie.score, Math.max(top, movie.score)), why: p.why.slice(0, 3), mismatch: p.mismatch.slice(0, 2) };
      });
    }
  }

  let sessionId: string | null = null;
  try {
    const [session] = await db
      .insert(schema.aiRecommendationSessions)
      .values({ userId: opts.userId ?? null, query, parsedFilters: parsed, provider: provider.name, modelId: provider.modelId ?? null, promptVersion: PROMPT_VERSION, latencyMs: Date.now() - started })
      .returning({ id: schema.aiRecommendationSessions.id });
    sessionId = session!.id;
    if (recommendations.length)
      await db.insert(schema.aiRecommendationItems).values(
        recommendations.map((r, i) => ({ sessionId: sessionId!, movieId: r.movie.id, rank: i + 1, matchLabel: r.matchLabel, why: r.why, mismatch: r.mismatch })),
      );
  } catch (err) {
    console.warn(`[advisor] could not log session: ${(err as Error).message}`);
  }

  return { sessionId, parsed, recommendations, provider: provider.name, note };
}
