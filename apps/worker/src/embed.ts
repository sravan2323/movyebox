/**
 * Embed every movie that has no vector yet (or all with --all), using the free local model.
 *   pnpm embed           # new films only
 *   pnpm embed --all     # re-embed everything (e.g. after changing EMBEDDING_MODEL)
 */
import "./env";
import { embedPassages, embeddingModel, movieEmbeddingText, toPgVector } from "@movyebox/ai";
import { db, sqlClient } from "@movyebox/db";
import { sql } from "drizzle-orm";

const BATCH = 32;

async function main() {
  const all = process.argv.includes("--all");
  const model = embeddingModel();
  const rows = await db.execute<{
    id: string; titles: string[]; genres: string[]; keywords: string[]; directors: string[]; cast: string[];
    language: string | null; year: number | null; synopsis: string | null;
  }>(sql`
    SELECT m.id, m.keywords, m.original_language AS language, m.release_year AS year, m.synopsis,
      COALESCE((SELECT array_agg(DISTINCT t.title) FROM movie_titles t WHERE t.movie_id = m.id), '{}') AS titles,
      COALESCE((SELECT array_agg(g.name) FROM movie_genres mg JOIN genres g ON g.id = mg.genre_id WHERE mg.movie_id = m.id), '{}') AS genres,
      COALESCE((SELECT array_agg(p.name) FROM movie_crew w JOIN people p ON p.id = w.person_id WHERE w.movie_id = m.id AND w.job = 'Director'), '{}') AS directors,
      COALESCE((SELECT array_agg(p.name ORDER BY c.billing_order) FROM movie_cast c JOIN people p ON p.id = c.person_id WHERE c.movie_id = m.id AND c.billing_order < 5), '{}') AS cast
    FROM movies m
    LEFT JOIN movie_embeddings e ON e.movie_id = m.id
    ${all ? sql`` : sql`WHERE e.movie_id IS NULL OR e.model <> ${model}`}
  `);
  console.log(`Embedding ${rows.length} films with ${model}...`);

  for (let i = 0; i < rows.length; i += BATCH) {
    const batch = rows.slice(i, i + BATCH);
    const vectors = await embedPassages(batch.map(movieEmbeddingText));
    if (!vectors) throw new Error("Embedding model could not be loaded; check your network connection for the first download.");
    for (const [j, row] of batch.entries()) {
      await db.execute(sql`
        INSERT INTO movie_embeddings (movie_id, model, embedding, updated_at)
        VALUES (${row.id}, ${model}, ${toPgVector(vectors[j]!)}::vector, now())
        ON CONFLICT (movie_id) DO UPDATE SET model = EXCLUDED.model, embedding = EXCLUDED.embedding, updated_at = now()
      `);
    }
    console.log(`  ${Math.min(i + BATCH, rows.length)}/${rows.length}`);
  }
  console.log("Done");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => sqlClient.end());
