# ARISE — Personal Leveling System

A single-user, Solo-Leveling-styled operating system for one hunter: daily check-in, a timestamped
timetable, pomodoro slot runner, habit quests and an XP/level/rank engine.

Product plan: [`PLAN.md`](PLAN.md) · technical spec: [`docs/technical-spec.md`](docs/technical-spec.md)

Agent workflow: [`ecc/README.md`](ecc/README.md) — a gated `plan → test → implement → review → verify →
remember → improve` loop with ten specialist agents, run via `node ecc/orchestrator.mjs` and wired into
[`AGENTS.md`](AGENTS.md).

## What exists (v1 core)

| Area | Status |
|---|---|
| Command Center — level, rank, XP bar, Now card, timetable, quests, attributes, last 7 days | ✅ |
| Morning check-in gate (sleep, energy, mood, weight, focus target, load) | ✅ |
| Evening shutdown (top 3 for tomorrow + journal) | ✅ |
| Timetable — 13 seeded blocks, per-day materialization, load switcher | ✅ |
| Slot runner — 50/10 + 25/5 pomodoro rounds, visible-time accounting, break tasks, +XP toasts, level-up overlay | ✅ |
| Habit quests with XP and honest un-tick (reverses the ledger) | ✅ |
| Day heatmap — every block in its colour + 12-week focus grid | ✅ |
| Health — two floors a day, per-set logging, auto-scaling targets | ✅ |
| Buidl — shadow-agent lanes (dispatch → review → merge) and hackathon projects with gated submission | ✅ |
| Report — SDE-1 readiness score, cohort progress, application funnel | ✅ |
| PWA install + web push round-end alerts | ✅ |

## Run locally

```bash
npm install                 # postinstall runs `prisma generate`
cp .env.example .env        # then point DATABASE_URL at a Postgres database
npx web-push generate-vapid-keys   # paste both keys + a CRON_SECRET into .env
npx prisma migrate dev      # create the schema
npm run db:seed             # hunter + habit definitions
npm run dev
```

Page endpoints: `/` (status, redirects to `/checkin` on a fresh day), `/checkin`, `/timetable`,
`/focus`, `/focus/[sessionId]`, `/heatmap`, `/health`, `/buidl`, `/report`, `/login` (only when
`APP_PASSWORD` is set).

Push endpoint: `POST /api/push/round-end` with `Authorization: Bearer $CRON_SECRET` — pings linked
devices when a round's planned time ran out while the tab was closed.

Scripts: `npm run typecheck`, `npm run lint`, `npm run build`, `npm run db:migrate`, `npm run db:seed`,
`npm run db:studio`.

## Deploy to Vercel

Full runbook with Supabase specifics, env-var table and troubleshooting:
[`docs/deploy-vercel-supabase.md`](docs/deploy-vercel-supabase.md). Database choice rationale:
[`docs/database-decision.md`](docs/database-decision.md).

1. Create a Supabase project ([supabase.com](https://supabase.com)). Copy the **session pooler**
   connection string (port `5432`) for `DIRECT_URL` and the runtime pooler URL for `DATABASE_URL`.
2. Run migrations + seed against it once:
   `DIRECT_URL="<session-pooler-url>" npx prisma migrate deploy && DIRECT_URL="<session-pooler-url>" npm run db:seed`
3. Push this repo and import it in Vercel. Set `DATABASE_URL` (pooler), `DIRECT_URL` (5432),
   `APP_TZ` (default
   `Asia/Kolkata`), `APP_PASSWORD`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`,
   `VAPID_SUBJECT` and `CRON_SECRET` in Project → Settings → Environment Variables. Generate fresh
   VAPID keys for production.
4. **Set `APP_PASSWORD`.** It is single-user with no accounts, so the root `proxy.ts` gate is the
   only thing between the internet and every Server Action. With it unset the gate is off (local
   dev); with it set, `/login` issues a 30-day cookie. Do not skip this on a public deployment.

## Notes on the engine

- **XP is an append-only ledger** (`XpLedger`), unique on `(reason, sourceId)` so a double-submitted
  form can never double-pay. `Hunter.totalXp` is a cached sum.
- **Timers derive from absolute timestamps.** A closed tab or a refresh reconstructs the correct
  remaining time instead of drifting; a round counts only when ≥80% of it was spent with the tab
  visible.
- **Days are local-calendar days** in `APP_TZ`, stored as `DATE`.
- **Blocks are materialized per day** from `DAY_TEMPLATE` in `lib/timetable.ts`, so editing one day
  never rewrites history.
- **the health section scales itself.** Starting a floor copies each exercise's current target into per-set
  rows; clearing every set pays 150 XP and raises each fully-hit exercise by its increment (up to a
  cap). Miss a set and that exercise stays where it is. Unlogged sets can be nudged ± before you
  commit, so the plan bends to the body.
- **Shadow lanes are a queue with states, not a chat.** A lane goes `DISPATCHED → RUNNING → REVIEW →
  MERGED`; merging pays 60 XP once per lane, dropping pays nothing. `FLAG ME` marks the ones that
  actually need your hands, which is the only reason to leave your own lane.
- **Hackathon submission is gated.** A project cannot be marked submitted until every checklist item
  is ticked; that pays 400 XP. Phase changes (idea/build/polish) are free.
- **Readiness is computed, never typed.** `lib/readiness.ts` scores cohort days with 60m+ on a 100x
  block (40), submitted projects (35) and applications sent (25).
