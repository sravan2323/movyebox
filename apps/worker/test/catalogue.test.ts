import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, getMovie, schema, searchMovies, sqlClient } from "@movyebox/db";
import { recommend } from "@movyebox/ai";
import { mapTmdbMovie } from "../src/map";
import { upsertMovie } from "../src/upsert";
import { COMEDY, DRAMA, FAMILY, HORROR, SCIFI, THRILLER, film } from "./fixtures";

const GENRES = [THRILLER, SCIFI, DRAMA, HORROR, FAMILY, COMEDY];
const ids: Record<string, string> = {};
let films: Record<string, ReturnType<typeof film>> = {};

beforeAll(async () => {
  await db.insert(schema.genres).values(GENRES.map((g) => ({ ...g, slug: g.name.toLowerCase().replace(/ /g, "-") }))).onConflictDoNothing();
  films = {
    mlThriller: film(1, {
      title: "The Quiet Witness",
      original_title: "നിശബ്ദ സാക്ഷി",
      original_language: "ml",
      genres: [THRILLER, DRAMA],
      runtime: 152,
      vote_average: 8.1,
      vote_count: 4000,
      popularity: 40,
      origin_country: ["IN"],
      director: "Asha Menon",
      alternative_titles: { titles: [{ iso_3166_1: "IN", title: "Nishabdha Sakshi", type: "" }] },
      keywords: { keywords: [{ id: 1, name: "murder investigation" }, { id: 2, name: "twist" }] },
    }),
    mlThriller2: film(2, { title: "Monsoon Alibi", original_language: "ml", genres: [THRILLER], runtime: 110, vote_count: 300, popularity: 12, director: "Asha Menon" }),
    space: film(3, { title: "Beyond the Event Horizon", genres: [SCIFI, DRAMA], runtime: 169, vote_average: 8.4, vote_count: 30000, popularity: 90, director: "R. Clarke", keywords: { keywords: [{ id: 3, name: "space travel" }, { id: 4, name: "time dilation" }] } }),
    space2: film(4, { title: "Orbit of Ash", genres: [SCIFI], runtime: 105, vote_count: 2000, popularity: 30, keywords: { keywords: [{ id: 3, name: "space travel" }] } }),
    horror: film(5, { title: "The Hollow House", genres: [HORROR], runtime: 95, popularity: 50 }),
    family: film(6, { title: "Paper Kites", genres: [FAMILY, COMEDY], runtime: 92, popularity: 20 }),
    korean: film(7, { title: "Night Ledger", original_title: "밤의 장부", original_language: "ko", genres: [THRILLER], runtime: 118, vote_average: 7.8, vote_count: 600, popularity: 6 }),
  };
  for (const [k, f] of Object.entries(films)) ids[k] = await upsertMovie(f.id, mapTmdbMovie(f));
});

afterAll(() => sqlClient.end());

describe("ingestion", () => {
  it("is idempotent", async () => {
    const again = await upsertMovie(1, mapTmdbMovie(films.mlThriller!));
    expect(again).toBe(ids.mlThriller);
  });
});

describe("search", () => {
  it("finds films by native-script, alternate and English titles", async () => {
    for (const q of ["നിശബ്ദ സാക്ഷി", "Nishabdha", "quiet witness", "Quiet Witnes"]) {
      const res = await searchMovies({ q });
      expect(res[0]?.id, q).toBe(ids.mlThriller);
    }
  });

  it("finds films by director name", async () => {
    const res = await searchMovies({ q: "Asha Menon" });
    expect(res.map((r) => r.id).sort()).toEqual([ids.mlThriller, ids.mlThriller2].sort());
  });

  it("combines filters", async () => {
    const res = await searchMovies({ genres: ["thriller"], languages: ["ml"], maxRuntime: 120 });
    expect(res.map((r) => r.id)).toEqual([ids.mlThriller2]);
  });

  it("returns movie details", async () => {
    const m = await getMovie(ids.space!);
    expect(m?.title).toBe("Beyond the Event Horizon");
    expect(m?.directors[0]?.name).toBe("R. Clarke");
    expect(m?.trailerYoutubeKey).toBe("yt3");
    expect(m?.genres.map((g) => g.slug)).toContain("science-fiction");
  });
});

describe("offline advisor", () => {
  it("respects language and genre", async () => {
    const r = await recommend("Recommend a good Malayalam thriller");
    expect(r.provider).toBe("offline");
    expect(r.recommendations.length).toBeGreaterThan(0);
    for (const rec of r.recommendations) expect(rec.movie.originalLanguage).toBe("ml");
    expect(r.recommendations[0]!.why.length).toBeGreaterThan(0);
    expect(r.sessionId).toBeTruthy();
  });

  it("uses the named film for 'similar to' and excludes it", async () => {
    const r = await recommend("Suggest something similar to Beyond the Event Horizon");
    const ids_ = r.recommendations.map((x) => x.movie.id);
    expect(ids_).not.toContain(ids.space);
    expect(ids_[0]).toBe(ids.space2);
    expect(r.recommendations[0]!.why.join(" ")).toMatch(/science fiction/i);
  });

  it("applies runtime limits and flags long films as a mismatch", async () => {
    const short = await recommend("a thriller under two hours");
    for (const rec of short.recommendations) expect(rec.movie.runtimeMinutes!).toBeLessThanOrEqual(120);
    const any = await recommend("Malayalam thriller");
    const long = any.recommendations.find((x) => x.movie.id === ids.mlThriller)!;
    expect(long.mismatch.join(" ")).toMatch(/Long runtime/);
  });

  it("keeps horror out of family requests", async () => {
    const r = await recommend("Suggest a movie for a family evening");
    expect(r.recommendations.map((x) => x.movie.id)).toEqual([ids.family]);
  });
});
