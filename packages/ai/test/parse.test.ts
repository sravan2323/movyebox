import { describe, expect, it } from "vitest";
import { parseRequest } from "../src/parse";

describe("parseRequest", () => {
  it("reads language and genre", () => {
    const p = parseRequest("Recommend a good Malayalam thriller");
    expect(p.languages).toEqual(["ml"]);
    expect(p.genres).toEqual(["thriller"]);
  });

  it("reads 'similar to' titles without treating them as genres", () => {
    const p = parseRequest("Suggest something similar to Interstellar");
    expect(p.similarTo).toEqual(["Interstellar"]);
    expect(p.genres).toEqual([]);
  });

  it("stops the title at a following clause", () => {
    const p = parseRequest("movies like Drishyam but under two hours");
    expect(p.similarTo).toEqual(["Drishyam"]);
    expect(p.maxRuntime).toBe(120);
  });

  it("reads runtime limits in minutes and hours", () => {
    expect(parseRequest("Recommend a movie under two hours").maxRuntime).toBe(120);
    expect(parseRequest("something less than 100 minutes").maxRuntime).toBe(100);
    expect(parseRequest("under 1.5 hours please").maxRuntime).toBe(90);
  });

  it("handles moods and implied exclusions", () => {
    const p = parseRequest("I want an emotional movie without a depressing ending");
    expect(p.moods).toContain("emotional");
    expect(p.moods).toContain("not-depressing");
    expect(p.excludeGenres).toContain("horror");
  });

  it("detects hidden gems and Korean", () => {
    const p = parseRequest("Find underrated Korean thrillers");
    expect(p.hiddenGems).toBe(true);
    expect(p.languages).toEqual(["ko"]);
    expect(p.genres).toEqual(["thriller"]);
  });

  it("detects family requests", () => {
    const p = parseRequest("Suggest a movie for a family evening");
    expect(p.family).toBe(true);
    expect(p.excludeGenres).toContain("horror");
  });

  it("reads decades and explicit exclusions", () => {
    const p = parseRequest("90s Tamil action movies, no romance");
    expect(p.yearFrom).toBe(1990);
    expect(p.yearTo).toBe(1999);
    expect(p.languages).toEqual(["ta"]);
    expect(p.genres).toEqual(["action"]);
    expect(p.excludeGenres).toContain("romance");
  });

  it("does not match words inside other words", () => {
    const p = parseRequest("a story about a gold miner who will not stop");
    expect(p.yearTo).toBeUndefined();
    expect(p.topRated).toBe(false);
  });
});
