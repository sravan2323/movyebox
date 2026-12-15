/**
 * Initial catalogue load from TMDB.
 *   pnpm ingest                       # defaults: 25 global pages + 10 pages per language
 *   pnpm ingest --global 100 --per-language 40
 * Each page is 20 films. Defaults load about 2,700 films; the plan's 20,000 target is roughly
 * --global 250 --per-language 70. Re-running is safe (upserts).
 */
import "./env";
import { db, schema, sqlClient } from "@movyebox/db";
import { sql } from "drizzle-orm";
import { mapTmdbMovie } from "./map";
import { TmdbClient } from "./tmdb";
import { logSyncError, upsertMovie } from "./upsert";

/** Review languages from PRD section 13 (English is covered by the global list). */
export const CATALOGUE_LANGUAGES = ["ml", "ta", "te", "kn", "hi", "bn", "ko", "ja", "es", "fr"];

function arg(name: string, fallback: number) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? Number(process.argv[i + 1]) : fallback;
}

const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");

async function main() {
  const tmdb = new TmdbClient(process.env.TMDB_READ_TOKEN ?? "");
  const globalPages = arg("global", 25);
  const perLanguage = arg("per-language", 10);

  const genres = await tmdb.genres();
  await db
    .insert(schema.genres)
    .values(genres.map((g) => ({ id: g.id, name: g.name, slug: slugify(g.name) })))
    .onConflictDoUpdate({ target: schema.genres.id, set: { name: sql`excluded.name` } });

  const ids = new Set<number>();
  const collect = async (pages: number, lang?: string) => {
    for (let page = 1; page <= pages; page++) {
      const res = await tmdb.discover(page, lang);
      res.results.forEach((r) => ids.add(r.id));
      if (page >= res.total_pages) break;
    }
  };
  await collect(globalPages);
  for (const lang of CATALOGUE_LANGUAGES) await collect(perLanguage, lang);
  console.log(`Collected ${ids.size} film ids; fetching details...`);

  let done = 0;
  let failed = 0;
  await Promise.all(
    [...ids].map(async (id) => {
      try {
        await upsertMovie(id, mapTmdbMovie(await tmdb.movie(id)));
      } catch (err) {
        failed++;
        await logSyncError(String(id), err);
      }
      if (++done % 100 === 0) console.log(`  ${done}/${ids.size}`);
    }),
  );
  console.log(`Ingested ${done - failed} films, ${failed} failed (see sync_errors). Next: pnpm embed`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => sqlClient.end());
