# Decision Council OS

A single-user decision tool: frame a decision, let a four-seat AI council (advocate, skeptic, risk,
pragmatist) argue it, get a weighted assessment, record your choice with a prediction, then review
the outcome against that prediction when it is due.

The app lives in [`apps/web`](apps/web) (Next.js 15 App Router, Neon Postgres via Drizzle, cookie
sessions). Pure decision logic is in `src/domain`, the LLM port and adapters in
`src/infrastructure/llm`.

## Setup

Requires Node 22+ (CI uses Node 24).

```bash
cd apps/web
npm install
cp .env.example .env.local   # then fill in values
```

## Environment

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | yes | Postgres connection string (Neon in production). |
| `SESSION_SECRET` | yes | 16+ random characters for signing session cookies. |
| `OPENAI_API_KEY` | no | Enables the real council and assessment. Without it a **labelled stub** is used. |
| `OPENAI_MODEL` | no | Defaults to `gpt-4o-mini`. Must support structured outputs (json_schema). |
| `OPENAI_BASE_URL` | no | OpenAI-compatible API root. Defaults to `https://api.openai.com/v1`. |
| `DATABASE_DRIVER` | no | Force `neon-http` or `pg`. Auto-detected from the URL host. |
| `TEST_DATABASE_URL` | tests | Isolated database for integration tests. Never point it at production. |

## Database migrations

SQL migrations live in `apps/web/src/db/migrations` and are applied in order, each in a transaction,
tracked in a `schema_migrations` table. All migrations are idempotent.

```bash
npm run db:migrate -- --dry-run   # list what would be applied, change nothing
npm run db:migrate                # apply pending migrations to DATABASE_URL
npm run db:verify                 # read-only: confirm tables, columns and the immutability trigger
```

## Test

```bash
npm run lint
npm run typecheck
npm test                    # unit tests (domain logic, LLM adapter with mocked HTTP)
TEST_DATABASE_URL=... npm run test:integration   # full spine against an isolated database
```

Integration tests apply migrations to `TEST_DATABASE_URL` and create test rows there. Use a
throwaway Neon branch or a local Postgres (`docker run -e POSTGRES_PASSWORD=postgres -p 5432:5432 postgres:17`).
They are skipped when `TEST_DATABASE_URL` is not set.

## Run

```bash
npm run dev      # http://localhost:3000
```

## Deploy (Vercel + Neon)

1. Apply migrations to the production database **before** deploying code that needs them:
   `DATABASE_URL=<prod> npm run db:migrate -- --dry-run`, then without `--dry-run`, then `npm run db:verify`.
2. Create a Vercel project with root directory `apps/web` (framework: Next.js).
3. Set `DATABASE_URL`, `SESSION_SECRET` and (optionally) `OPENAI_API_KEY` in the Vercel project.
4. Deploy. `/api/health` should return OK.

## CI

The workflow is kept at [`ci/github-actions-ci.yml`](ci/github-actions-ci.yml); move it to
`.github/workflows/ci.yml` to enable it. It runs lint, typecheck, unit tests and build, plus the
integration tests against a Postgres 17 service container (no secrets needed).
