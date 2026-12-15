/**
 * Daily sync: refresh films that TMDB reports as changed in the last N days (default 1, max 14).
 * Only films already in the catalogue are refreshed. Run from cron: `pnpm --filter @movyebox/worker sync`.
 */
import "./env";
import { db, schema, sqlClient } from "@movyebox/db";
import { eq } from "drizzle-orm";
import { mapTmdbMovie } from "./map";
import { TmdbClient } from "./tmdb";
import { logSyncError, upsertMovie } from "./upsert";

async function main() {
  const days = Math.min(Number(process.argv[2] ?? 1), 14);
  const tmdb = new TmdbClient(process.env.TMDB_READ_TOKEN ?? "");
  const end = new Date();
  const start = new Date(end.getTime() - days * 864e5);
  const fmt = (d: Date) => d.toISOString().slice(0, 10);

  const known = new Set(
    (await db.select({ id: schema.movieExternalIds.externalId }).from(schema.movieExternalIds).where(eq(schema.movieExternalIds.provider, "tmdb"))).map((r) => Number(r.id)),
  );

  const changed: number[] = [];
  for (let page = 1; ; page++) {
    const res = await tmdb.changes(fmt(start), fmt(end), page);
    for (const r of res.results) if (known.has(r.id)) changed.push(r.id);
    if (page >= res.total_pages) break;
  }

  let failed = 0;
  await Promise.all(
    changed.map(async (id) => {
      try {
        await upsertMovie(id, mapTmdbMovie(await tmdb.movie(id)));
      } catch (err) {
        failed++;
        await logSyncError(String(id), err);
      }
    }),
  );
  console.log(`Refreshed ${changed.length - failed} changed films, ${failed} failed`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => sqlClient.end());
