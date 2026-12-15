import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
  vector,
} from "drizzle-orm/pg-core";

/** Dimension of the default local embedding model (multilingual-e5-small). */
export const EMBEDDING_DIM = 384;

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------
export const accountStatus = pgEnum("account_status", ["active", "suspended", "deleted"]);
export const userRole = pgEnum("user_role", ["member", "moderator", "admin"]);
export const titleKind = pgEnum("title_kind", ["original", "alternate", "translated"]);
export const reviewType = pgEnum("review_type", ["short", "detailed", "first_impression", "rewatch"]);
export const moderationStatus = pgEnum("moderation_status", ["pending", "published", "hidden", "removed"]);
/** PRD 5.13: "verified" may only be set from a viewing_verifications row. */
export const viewingClaim = pgEnum("viewing_claim", ["self_reported", "platform_activity", "verified"]);
export const visibility = pgEnum("visibility", ["private", "public"]);
export const activityType = pgEnum("activity_type", ["watched", "watchlisted", "dismissed", "rewatched"]);
export const reportStatus = pgEnum("report_status", ["open", "actioned", "dismissed"]);

// ---------------------------------------------------------------------------
// Identity
// ---------------------------------------------------------------------------
export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: varchar("email", { length: 320 }).notNull(),
    username: varchar("username", { length: 32 }),
    displayName: varchar("display_name", { length: 80 }),
    passwordHash: text("password_hash"),
    googleSub: varchar("google_sub", { length: 64 }),
    avatarUrl: text("avatar_url"),
    bio: text("bio"),
    preferredLanguage: varchar("preferred_language", { length: 8 }).default("en"),
    accountStatus: accountStatus("account_status").notNull().default("active"),
    profilePublic: boolean("profile_public").notNull().default(true),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("users_email_uq").on(sql`lower(${t.email})`),
    uniqueIndex("users_username_uq").on(sql`lower(${t.username})`),
    uniqueIndex("users_google_sub_uq").on(t.googleSub),
  ],
);

export const userRoles = pgTable(
  "user_roles",
  {
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    role: userRole("role").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.role] })],
);

// ---------------------------------------------------------------------------
// Catalogue
// ---------------------------------------------------------------------------
export const movies = pgTable(
  "movies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Display title in the interface language (English for now). */
    title: varchar("title", { length: 500 }).notNull(),
    originalTitle: varchar("original_title", { length: 500 }).notNull(),
    releaseDate: date("release_date"),
    releaseYear: integer("release_year"),
    runtimeMinutes: integer("runtime_minutes"),
    originalLanguage: varchar("original_language", { length: 8 }),
    countryOfOrigin: varchar("country_of_origin", { length: 8 }),
    synopsis: text("synopsis"),
    tagline: text("tagline"),
    posterPath: text("poster_path"),
    backdropPath: text("backdrop_path"),
    trailerYoutubeKey: varchar("trailer_youtube_key", { length: 32 }),
    /** Provider popularity, used for "Trending" and as a ranking signal. */
    popularity: real("popularity").notNull().default(0),
    /** Provider audience score (TMDB vote average 0-10 and count). A ranking signal only;
     * the Audience Rating shown in the UI comes from movyebox members. */
    providerVoteAvg: real("provider_vote_avg"),
    providerVoteCount: integer("provider_vote_count").notNull().default(0),
    status: varchar("status", { length: 32 }).notNull().default("released"),
    keywords: text("keywords").array().notNull().default(sql`'{}'::text[]`),
    ...timestamps,
  },
  (t) => [
    index("movies_language_idx").on(t.originalLanguage),
    index("movies_year_idx").on(t.releaseYear),
    index("movies_popularity_idx").on(t.popularity),
  ],
);

/** PRD 7.2B: provider IDs are stored with their provider and are not globally unique. */
export const movieExternalIds = pgTable(
  "movie_external_ids",
  {
    movieId: uuid("movie_id").notNull().references(() => movies.id, { onDelete: "cascade" }),
    provider: varchar("provider", { length: 32 }).notNull(),
    externalId: varchar("external_id", { length: 64 }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.provider, t.externalId] }),
    index("movie_external_ids_movie_idx").on(t.movieId),
  ],
);

/** Every searchable title variant: original, alternate and translated. */
export const movieTitles = pgTable(
  "movie_titles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    movieId: uuid("movie_id").notNull().references(() => movies.id, { onDelete: "cascade" }),
    title: varchar("title", { length: 500 }).notNull(),
    languageCode: varchar("language_code", { length: 8 }),
    countryCode: varchar("country_code", { length: 8 }),
    kind: titleKind("kind").notNull(),
  },
  (t) => [
    index("movie_titles_movie_idx").on(t.movieId),
    uniqueIndex("movie_titles_uq").on(t.movieId, t.title, t.kind),
    // Trigram + full-text indexes are created in a custom migration (need pg_trgm / unaccent).
  ],
);

export const movieTranslations = pgTable(
  "movie_translations",
  {
    movieId: uuid("movie_id").notNull().references(() => movies.id, { onDelete: "cascade" }),
    languageCode: varchar("language_code", { length: 8 }).notNull(),
    translatedTitle: varchar("translated_title", { length: 500 }),
    translatedSynopsis: text("translated_synopsis"),
  },
  (t) => [primaryKey({ columns: [t.movieId, t.languageCode] })],
);

export const genres = pgTable("genres", {
  id: integer("id").primaryKey(), // provider genre id (TMDB ids are stable)
  name: varchar("name", { length: 64 }).notNull(),
  slug: varchar("slug", { length: 64 }).notNull().unique(),
});

export const movieGenres = pgTable(
  "movie_genres",
  {
    movieId: uuid("movie_id").notNull().references(() => movies.id, { onDelete: "cascade" }),
    genreId: integer("genre_id").notNull().references(() => genres.id),
    /** Provider order; the first genre is the primary one. */
    position: integer("position").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.movieId, t.genreId] }), index("movie_genres_genre_idx").on(t.genreId)],
);

export const people = pgTable("people", {
  id: uuid("id").primaryKey().defaultRandom(),
  tmdbId: integer("tmdb_id").unique(),
  name: varchar("name", { length: 300 }).notNull(),
  profilePath: text("profile_path"),
  knownFor: varchar("known_for", { length: 64 }),
});

export const movieCast = pgTable(
  "movie_cast",
  {
    movieId: uuid("movie_id").notNull().references(() => movies.id, { onDelete: "cascade" }),
    personId: uuid("person_id").notNull().references(() => people.id, { onDelete: "cascade" }),
    character: varchar("character", { length: 300 }),
    billingOrder: integer("billing_order").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.movieId, t.personId] }), index("movie_cast_person_idx").on(t.personId)],
);

export const movieCrew = pgTable(
  "movie_crew",
  {
    movieId: uuid("movie_id").notNull().references(() => movies.id, { onDelete: "cascade" }),
    personId: uuid("person_id").notNull().references(() => people.id, { onDelete: "cascade" }),
    job: varchar("job", { length: 64 }).notNull(), // Director, Screenplay, Director of Photography, ...
    department: varchar("department", { length: 64 }),
  },
  (t) => [primaryKey({ columns: [t.movieId, t.personId, t.job] }), index("movie_crew_person_idx").on(t.personId)],
);

/** Kept separate from audience and AI scores (PRD 5.4B). Empty until a licensed feed exists. */
export const criticScores = pgTable("critic_scores", {
  id: uuid("id").primaryKey().defaultRandom(),
  movieId: uuid("movie_id").notNull().references(() => movies.id, { onDelete: "cascade" }),
  source: varchar("source", { length: 64 }).notNull(),
  score: numeric("score", { precision: 5, scale: 2 }).notNull(),
  scaleMax: numeric("scale_max", { precision: 5, scale: 2 }).notNull(),
  licenceReference: text("licence_reference").notNull(),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
});

export const syncErrors = pgTable("sync_errors", {
  id: uuid("id").primaryKey().defaultRandom(),
  provider: varchar("provider", { length: 32 }).notNull(),
  externalId: varchar("external_id", { length: 64 }),
  message: text("message").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Ratings, reviews, watchlists, activity
// ---------------------------------------------------------------------------
export const movieRatings = pgTable(
  "movie_ratings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    movieId: uuid("movie_id").notNull().references(() => movies.id, { onDelete: "cascade" }),
    rating: numeric("rating", { precision: 2, scale: 1 }).notNull(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("movie_ratings_user_movie_uq").on(t.userId, t.movieId),
    index("movie_ratings_movie_idx").on(t.movieId),
    check("movie_ratings_range", sql`${t.rating} >= 0.5 AND ${t.rating} <= 5 AND (${t.rating} * 2) = floor(${t.rating} * 2)`),
  ],
);

export const movieRatingStats = pgTable("movie_rating_stats", {
  movieId: uuid("movie_id").primaryKey().references(() => movies.id, { onDelete: "cascade" }),
  ratingCount: integer("rating_count").notNull().default(0),
  ratingAvg: numeric("rating_avg", { precision: 3, scale: 2 }),
  /** Bayesian average used for Top-Rated so films with few ratings can't top the chart. */
  bayesianAvg: numeric("bayesian_avg", { precision: 3, scale: 2 }),
  histogram: jsonb("histogram").$type<Record<string, number>>().notNull().default({}),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const reviews = pgTable(
  "reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    movieId: uuid("movie_id").notNull().references(() => movies.id, { onDelete: "cascade" }),
    title: varchar("title", { length: 200 }),
    content: text("content").notNull(),
    languageCode: varchar("language_code", { length: 8 }).notNull(),
    reviewType: reviewType("review_type").notNull().default("short"),
    spoilerFlag: boolean("spoiler_flag").notNull().default(false),
    viewingClaim: viewingClaim("viewing_claim").notNull().default("self_reported"),
    moderationStatus: moderationStatus("moderation_status").notNull().default("pending"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index("reviews_movie_feed_idx").on(t.movieId, t.moderationStatus, t.publishedAt),
    index("reviews_user_idx").on(t.userId),
    index("reviews_language_idx").on(t.movieId, t.languageCode),
  ],
);

export const reviewRevisions = pgTable("review_revisions", {
  id: uuid("id").primaryKey().defaultRandom(),
  reviewId: uuid("review_id").notNull().references(() => reviews.id, { onDelete: "cascade" }),
  title: varchar("title", { length: 200 }),
  content: text("content").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const watchlists = pgTable(
  "watchlists",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 100 }).notNull(),
    visibility: visibility("visibility").notNull().default("private"),
    isDefault: boolean("is_default").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("watchlists_user_idx").on(t.userId)],
);

export const watchlistItems = pgTable(
  "watchlist_items",
  {
    watchlistId: uuid("watchlist_id").notNull().references(() => watchlists.id, { onDelete: "cascade" }),
    movieId: uuid("movie_id").notNull().references(() => movies.id, { onDelete: "cascade" }),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.watchlistId, t.movieId] })],
);

export const userMovieActivity = pgTable(
  "user_movie_activity",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    movieId: uuid("movie_id").notNull().references(() => movies.id, { onDelete: "cascade" }),
    activityType: activityType("activity_type").notNull(),
    activityDate: date("activity_date"),
    source: varchar("source", { length: 32 }).notNull().default("web"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("user_movie_activity_user_idx").on(t.userId, t.activityType)],
);

export const viewingVerifications = pgTable("viewing_verifications", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  movieId: uuid("movie_id").notNull().references(() => movies.id, { onDelete: "cascade" }),
  verificationMethod: varchar("verification_method", { length: 64 }).notNull(),
  verificationStatus: varchar("verification_status", { length: 32 }).notNull(),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  evidenceReference: text("evidence_reference"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Preferences / taste (child tables, not opaque JSON — PRD 7.2J)
// ---------------------------------------------------------------------------
export const userPreferredLanguages = pgTable(
  "user_preferred_languages",
  {
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    languageCode: varchar("language_code", { length: 8 }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.languageCode] })],
);

export const userFavouriteGenres = pgTable(
  "user_favourite_genres",
  {
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    genreId: integer("genre_id").notNull().references(() => genres.id),
  },
  (t) => [primaryKey({ columns: [t.userId, t.genreId] })],
);

export const userFavouriteMovies = pgTable(
  "user_favourite_movies",
  {
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    movieId: uuid("movie_id").notNull().references(() => movies.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.movieId] })],
);

export const userPreferences = pgTable("user_preferences", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  preferredMaxRuntime: integer("preferred_max_runtime"),
  personalisationEnabled: boolean("personalisation_enabled").notNull().default(true),
  recommendationSettings: jsonb("recommendation_settings").$type<Record<string, unknown>>().notNull().default({}),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// AI
// ---------------------------------------------------------------------------
export const movieEmbeddings = pgTable(
  "movie_embeddings",
  {
    movieId: uuid("movie_id").primaryKey().references(() => movies.id, { onDelete: "cascade" }),
    model: varchar("model", { length: 128 }).notNull(),
    embedding: vector("embedding", { dimensions: EMBEDDING_DIM }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("movie_embeddings_hnsw").using("hnsw", t.embedding.op("vector_cosine_ops"))],
);

export const userTasteProfiles = pgTable("user_taste_profiles", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  model: varchar("model", { length: 128 }).notNull(),
  embedding: vector("embedding", { dimensions: EMBEDDING_DIM }),
  statements: jsonb("statements").$type<string[]>().notNull().default([]),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const aiRecommendationSessions = pgTable("ai_recommendation_sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  query: text("query").notNull(),
  parsedFilters: jsonb("parsed_filters").notNull(),
  provider: varchar("provider", { length: 32 }).notNull(),
  modelId: varchar("model_id", { length: 64 }),
  promptVersion: varchar("prompt_version", { length: 32 }).notNull(),
  latencyMs: integer("latency_ms"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const aiRecommendationItems = pgTable(
  "ai_recommendation_items",
  {
    sessionId: uuid("session_id").notNull().references(() => aiRecommendationSessions.id, { onDelete: "cascade" }),
    movieId: uuid("movie_id").notNull().references(() => movies.id, { onDelete: "cascade" }),
    rank: integer("rank").notNull(),
    matchLabel: varchar("match_label", { length: 32 }),
    why: jsonb("why").$type<string[]>().notNull().default([]),
    mismatch: jsonb("mismatch").$type<string[]>().notNull().default([]),
    feedback: varchar("feedback", { length: 16 }), // saved | dismissed | liked | disliked
  },
  (t) => [primaryKey({ columns: [t.sessionId, t.movieId] })],
);

export const aiUsageEvents = pgTable("ai_usage_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  feature: varchar("feature", { length: 64 }).notNull(),
  provider: varchar("provider", { length: 32 }).notNull(),
  modelId: varchar("model_id", { length: 64 }),
  inputTokens: integer("input_tokens").notNull().default(0),
  outputTokens: integer("output_tokens").notNull().default(0),
  cacheReadTokens: integer("cache_read_tokens").notNull().default(0),
  costUsd: numeric("cost_usd", { precision: 10, scale: 6 }).notNull().default("0"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const aiMovieAnalyses = pgTable("ai_movie_analyses", {
  id: uuid("id").primaryKey().defaultRandom(),
  movieId: uuid("movie_id").notNull().references(() => movies.id, { onDelete: "cascade" }),
  modelId: varchar("model_id", { length: 64 }).notNull(),
  promptVersion: varchar("prompt_version", { length: 32 }).notNull(),
  content: jsonb("content").notNull(),
  inputRefs: jsonb("input_refs").$type<string[]>().notNull().default([]),
  limitations: text("limitations"),
  generatedAt: timestamp("generated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Moderation
// ---------------------------------------------------------------------------
export const contentReports = pgTable("content_reports", {
  id: uuid("id").primaryKey().defaultRandom(),
  reporterId: uuid("reporter_id").references(() => users.id, { onDelete: "set null" }),
  targetType: varchar("target_type", { length: 32 }).notNull(), // review | comment | user | movie
  targetId: uuid("target_id").notNull(),
  reason: varchar("reason", { length: 64 }).notNull(),
  details: text("details"),
  status: reportStatus("status").notNull().default("open"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const moderationActions = pgTable("moderation_actions", {
  id: uuid("id").primaryKey().defaultRandom(),
  moderatorId: uuid("moderator_id").references(() => users.id, { onDelete: "set null" }),
  targetType: varchar("target_type", { length: 32 }).notNull(),
  targetId: uuid("target_id").notNull(),
  action: varchar("action", { length: 32 }).notNull(), // hide | restore | remove | suspend | warn
  reason: text("reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
