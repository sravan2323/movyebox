CREATE INDEX IF NOT EXISTS movie_titles_trgm_idx ON movie_titles USING gin (lower(f_unaccent(title)) gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS people_name_trgm_idx ON people USING gin (lower(f_unaccent(name)) gin_trgm_ops);
