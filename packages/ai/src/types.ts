import type { MovieCard } from "@movyebox/db";

/** Structured form of a natural-language advisor request (PRD 9.2 step 2). */
export type ParsedRequest = {
  languages: string[]; // ISO 639-1
  genres: string[]; // genre slugs to include (any of)
  excludeGenres: string[];
  maxRuntime?: number;
  minRuntime?: number;
  yearFrom?: number;
  yearTo?: number;
  moods: Mood[];
  similarTo: string[]; // titles the user named
  hiddenGems: boolean;
  family: boolean;
  topRated: boolean;
};

export type Mood = "emotional" | "feel-good" | "dark" | "funny" | "mind-bending" | "slow" | "fast-paced" | "not-depressing" | "romantic" | "scary";

export type Candidate = MovieCard & {
  synopsis: string | null;
  keywords: string[];
  directors: string[];
  popularity: number;
  providerVoteAvg: number | null;
  providerVoteCount: number;
  bayesianAvg: number | null;
  similarity: number | null; // cosine similarity to the request/taste vector, 0..1
  score: number;
};

export type MatchLabel = "Strong match" | "Good match" | "Worth a try";

export type Recommendation = {
  movie: Candidate;
  matchLabel: MatchLabel;
  why: string[];
  mismatch: string[];
};

export type AdvisorContext = {
  userId?: string;
  preferredLanguages: string[];
  favouriteGenreSlugs: string[];
  watchedIds: string[];
  dismissedIds: string[];
  tasteEmbedding: number[] | null;
};

export type AdvisorResult = {
  sessionId: string | null;
  parsed: ParsedRequest;
  recommendations: Recommendation[];
  provider: string;
  note?: string;
};

/**
 * A pluggable model provider. Both methods are optional and may return null; the
 * advisor then falls back to the free rule-based parser and template explanations.
 */
export interface AdvisorProvider {
  name: string;
  modelId?: string;
  parse?(query: string): Promise<ParsedRequest | null>;
  explain?(query: string, parsed: ParsedRequest, candidates: Candidate[], ctx: AdvisorContext): Promise<{ id: string; why: string[]; mismatch: string[] }[] | null>;
}
