# movyebox

A global movie discovery platform: search films from every language, read honest reviews, and ask an AI Advisor that explains its picks.

This repo is the **Sprint 1 scaffold** of the MVP described in the build plan. It is set up to run for **$0** while the product is non-commercial:

| Piece | Now (free) | At launch (paid, switched on by config) |
| --- | --- | --- |
| Movie data | TMDB free developer key (non-commercial) | TMDB commercial licence |
| AI Advisor | Built-in offline advisor (database ranking + explanations from real metadata), or a free local model via Ollama | Claude (`AI_PROVIDER=anthropic`) |
| Embeddings | Local open-source model (`Xenova/multilingual-e5-small`) | same, or hosted |
| Database | PostgreSQL + pgvector in Docker | managed Postgres |

## What's here

```
apps/web      Next.js app: home rails, search + filters, movie pages, AI Advisor, sign in / register, REST API (/api/v1)
apps/worker   TMDB ingestion, daily sync, embedding job (+ integration tests)
packages/db   Drizzle schema, migrations, search and catalogue queries
packages/ai   Advisor pipeline: parse -> retrieve -> rank -> diversify -> explain; pluggable providers
```

## Run it locally

Needs Node 22+, pnpm 10 and Docker.

```bash
cp .env.example .env          # then fill in TMDB_READ_TOKEN and NEXTAUTH_SECRET
pnpm install
pnpm db:up                    # Postgres + pgvector in Docker
pnpm db:migrate
pnpm db:seed                  # genres
pnpm ingest                   # ~2,700 films from TMDB (see flags in apps/worker/src/ingest.ts)
pnpm embed                    # optional: local vectors for better "similar to" picks (downloads ~120 MB once)
pnpm --filter @movyebox/web dev   # http://localhost:3000
```

- **TMDB token:** create a free account, then copy the *API Read Access Token* from https://www.themoviedb.org/settings/api. The free key is for non-commercial use only.
- **NEXTAUTH_SECRET:** `openssl rand -base64 32`.
- **Google sign-in (optional, free):** create an OAuth client in Google Cloud Console with redirect URI `http://localhost:3000/api/auth/callback/google`, then set `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`.
- **Daily sync:** `pnpm --filter @movyebox/worker sync` (refreshes films TMDB changed in the last day).

## AI Advisor providers

Set `AI_PROVIDER` in `.env`:

- `offline` (default, $0): rule-based request parsing, SQL + vector retrieval, transparent scoring, and explanations built only from facts in the database.
- `ollama` ($0): runs a local model on your computer through [Ollama](https://ollama.com) to word the explanations. Falls back to `offline` if Ollama isn't running.
- `anthropic` (paid): uses Claude (`ANTHROPIC_MODEL`, default `claude-sonnet-5-5`) to choose among the retrieved candidates and explain them. Any error or refusal falls back to `offline`.

Whatever the provider, the model can only pick films the database retrieved, so it cannot invent titles.

## Tests

```bash
pnpm typecheck
pnpm test        # parser unit tests + catalogue/search/advisor integration tests (needs `pnpm db:up`)
```

## Attribution

This product uses the TMDB API but is not endorsed or certified by TMDB.
