import "./env";
import { db, sqlClient } from "./client";
import { genres } from "./schema";

// TMDB movie genre ids (stable). The ingestion job also upserts these from the API.
const TMDB_GENRES: [number, string][] = [
  [28, "Action"], [12, "Adventure"], [16, "Animation"], [35, "Comedy"], [80, "Crime"],
  [99, "Documentary"], [18, "Drama"], [10751, "Family"], [14, "Fantasy"], [36, "History"],
  [27, "Horror"], [10402, "Music"], [9648, "Mystery"], [10749, "Romance"], [878, "Science Fiction"],
  [10770, "TV Movie"], [53, "Thriller"], [10752, "War"], [37, "Western"],
];

export const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");

await db
  .insert(genres)
  .values(TMDB_GENRES.map(([id, name]) => ({ id, name, slug: slugify(name) })))
  .onConflictDoNothing();

console.log(`Seeded ${TMDB_GENRES.length} genres`);
await sqlClient.end();
