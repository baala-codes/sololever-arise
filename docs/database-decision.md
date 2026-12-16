# Database decision — Supabase Postgres

**Status:** decided 16 Dec 2026 · owner: solo dev

## What the app actually needs

ARISE uses Prisma (`@prisma/adapter-pg`) against plain Postgres. It has no auth, storage, realtime,
or generated REST API needs — a single `Hunter` row, a password gate in `proxy.ts`, and web push
through `web-push`. The database is only ever reached through `DATABASE_URL` / `DIRECT_URL`.

## Why Neon was originally chosen

Neon was the lightest fit for those constraints: pure managed Postgres, separate pooled and direct
connection strings for serverless + migrations, database branching for preview work, and no extra
platform surface that would tempt adoption of unused auth/storage/realtime features. See
`docs/technical-spec.md`.

## Current decision: Supabase Postgres

Supabase is also just Postgres, so the app works there unchanged with Prisma. It was chosen for
day-to-day convenience: setup is familiar and the dashboard exposes the connection strings and data
quickly. We use **only the Postgres connection string** — no `@supabase/supabase-js`, Supabase Auth,
Storage, or Realtime — so the app stays as light as it was on Neon.

Connection rules:

- Runtime (Vercel): `DATABASE_URL` — session pooler (port `5432`), or transaction pooler (port
  `6543` with `?pgbouncer=true`) if serverless concurrency grows.
- Migrations and seed: `DIRECT_URL` — session pooler or direct connection on port `5432`.

## When Neon would be the better choice instead

- You want Neon's branching workflow for per-preview databases.
- You want a pure serverless Postgres with no Supabase account/platform around it.
- You prefer Neon's idle/suspend behaviour or free-tier limits for this workload.

Because the code depends only on Prisma + Postgres, switching between them is an environment and
documentation change, not an application rewrite.
