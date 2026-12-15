import { db, schema } from "@movyebox/db";
import { and, eq, sql } from "drizzle-orm";
import type { MappedMovie } from "./map";

const { movies, movieExternalIds, movieTitles, movieTranslations, movieGenres, people, movieCast, movieCrew, syncErrors } = schema;

/** Insert or update one movie and all its child rows. Idempotent. Returns the internal movie id. */
export async function upsertMovie(tmdbId: number, m: MappedMovie): Promise<string> {
  // Concurrent ingests can share people rows; retry on deadlock / serialization failure.
  for (let attempt = 0; ; attempt++) {
    try {
      return await upsertOnce(tmdbId, m);
    } catch (err) {
      const code = (err as { code?: string }).code;
      if ((code === "40P01" || code === "40001") && attempt < 4) {
        await new Promise((r) => setTimeout(r, 50 * 2 ** attempt + Math.random() * 50));
        continue;
      }
      throw err;
    }
  }
}

async function upsertOnce(tmdbId: number, m: MappedMovie): Promise<string> {
  return db.transaction(async (tx) => {
    const existing = await tx
      .select({ movieId: movieExternalIds.movieId })
      .from(movieExternalIds)
      .where(and(eq(movieExternalIds.provider, "tmdb"), eq(movieExternalIds.externalId, String(tmdbId))));

    let movieId = existing[0]?.movieId;
    if (movieId) {
      await tx.update(movies).set({ ...m.movie, updatedAt: new Date() }).where(eq(movies.id, movieId));
    } else {
      const [row] = await tx.insert(movies).values(m.movie).returning({ id: movies.id });
      movieId = row!.id;
      await tx.insert(movieExternalIds).values({ movieId, provider: "tmdb", externalId: String(tmdbId) });
    }

    // Replace child collections wholesale: simpler and correct for a full refresh.
    await tx.delete(movieTitles).where(eq(movieTitles.movieId, movieId));
    if (m.titles.length) await tx.insert(movieTitles).values(m.titles.map((t) => ({ ...t, movieId }))).onConflictDoNothing();

    await tx.delete(movieTranslations).where(eq(movieTranslations.movieId, movieId));
    if (m.translations.length) await tx.insert(movieTranslations).values(m.translations.map((t) => ({ ...t, movieId })));

    await tx.delete(movieGenres).where(eq(movieGenres.movieId, movieId));
    if (m.genreIds.length) await tx.insert(movieGenres).values(m.genreIds.map((genreId, position) => ({ movieId, genreId, position }))).onConflictDoNothing();

    // People: upsert by TMDB id, then link.
    const allPeople = new Map<number, { tmdbId: number; name: string; profilePath: string | null; knownFor: string | null }>();
    for (const c of m.cast) allPeople.set(c.tmdbId, { tmdbId: c.tmdbId, name: c.name, profilePath: c.profilePath, knownFor: "Acting" });
    for (const c of m.crew) if (!allPeople.has(c.tmdbId)) allPeople.set(c.tmdbId, { tmdbId: c.tmdbId, name: c.name, profilePath: c.profilePath, knownFor: c.department });
    const idByTmdb = new Map<number, string>();
    if (allPeople.size) {
      const rows = await tx
        .insert(people)
        .values([...allPeople.values()].sort((a, b) => a.tmdbId - b.tmdbId)) // stable lock order
        .onConflictDoUpdate({ target: people.tmdbId, set: { name: sql`excluded.name`, profilePath: sql`excluded.profile_path` } })
        .returning({ id: people.id, tmdbId: people.tmdbId });
      for (const r of rows) idByTmdb.set(r.tmdbId!, r.id);
    }

    await tx.delete(movieCast).where(eq(movieCast.movieId, movieId));
    if (m.cast.length)
      await tx
        .insert(movieCast)
        .values(m.cast.map((c) => ({ movieId: movieId!, personId: idByTmdb.get(c.tmdbId)!, character: c.character, billingOrder: c.order })))
        .onConflictDoNothing();

    await tx.delete(movieCrew).where(eq(movieCrew.movieId, movieId));
    if (m.crew.length)
      await tx
        .insert(movieCrew)
        .values(m.crew.map((c) => ({ movieId: movieId!, personId: idByTmdb.get(c.tmdbId)!, job: c.job, department: c.department })))
        .onConflictDoNothing();

    return movieId;
  });
}

export async function logSyncError(externalId: string | null, err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  await db.insert(syncErrors).values({ provider: "tmdb", externalId, message: message.slice(0, 2000) });
}
