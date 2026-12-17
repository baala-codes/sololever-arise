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

- Runtime (Vercel and local): `DATABASE_URL` — session pooler (port `5432`), or transaction pooler
  (port `6543` with `?pgbouncer=true`) if serverless concurrency grows.
- Migrations and seed: `DIRECT_URL` — session pooler or direct connection on port `5432`. Never the
  transaction pooler.
- `prisma.config.ts` and `prisma/seed.ts` prefer `DIRECT_URL` and fall back to `DATABASE_URL`;
  `lib/db.ts` reads only `DATABASE_URL`.

Step-by-step setup lives in [`deploy-vercel-supabase.md`](deploy-vercel-supabase.md) (Vercel +
Supabase) and [`local-development.md`](local-development.md) (local/LAN).

## Switching from Neon (or another Postgres) to Supabase

No application code changes are required — the schema, Prisma client, and migrations are portable.
The switch is an environment + data move:

1. **Create the Supabase project** and copy the **session pooler** URI (port `5432`). Keep
   `?sslmode=require` and URL-encode the password.
2. **Set the two URLs** in local `.env` and in Vercel:
   - `DATABASE_URL` — session pooler (or transaction pooler `6543` + `?pgbouncer=true` for runtime)
   - `DIRECT_URL` — session pooler/direct on `5432`
3. **Create the schema**:
   - Fresh database with no old rows: `npm run db:deploy`, then `npm run db:seed`.
   - Existing rows to preserve: stop writes, take a `pg_dump` backup of the old database, restore it
     into a fresh Supabase project, then confirm `npx prisma migrate status`. See
     [`deploy-vercel-supabase.md` §9](deploy-vercel-supabase.md#9-migrating-existing-data-from-neon-or-another-postgres)
     for the commands.
4. **Update local and Vercel env vars** and redeploy. Do not leave old Neon variables in either
   place.
5. **Verify**: `/login` → dashboard → one write reaches Supabase → `npx prisma migrate status` is up
   to date → `POST /api/push/round-end` returns `200` with the correct `CRON_SECRET`.
6. **Decommission the old database** only after the copy has been verified.

Because the app depends only on Prisma + Postgres, switching back to Neon (or to any other managed
Postgres) is the same environment-and-data move in reverse.

## When Neon would be the better choice instead

- You want Neon's branching workflow for per-preview databases.
- You want a pure serverless Postgres with no Supabase account/platform around it.
- You prefer Neon's idle/suspend behaviour or free-tier limits for this workload.

Because the code depends only on Prisma + Postgres, switching between them is an environment and
documentation change, not an application rewrite.
