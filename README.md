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
| PWA assets + web push round-end endpoint (browser install/alert controls not mounted) | ✅ |

## Run locally

Requires **Node 22.x** and a Postgres database (Supabase or local). Full guide, including LAN/phone
hosting and PWA caveats: [`docs/local-development.md`](docs/local-development.md).

```bash
npm install                  # postinstall runs `prisma generate`
cp .env.example .env         # set DATABASE_URL, DIRECT_URL, APP_TZ
npm run db:deploy            # apply the 7 committed migrations
npm run db:seed              # hunter, habit and exercise definitions
npm run dev                  # http://localhost:3000
```

Leave `APP_PASSWORD` empty for local HTTP development; setting it enables the `/login` gate and a
secure session cookie. Generate VAPID keys with `npx web-push generate-vapid-keys` only if you are
testing push.

Page endpoints: `/` (status, redirects to `/checkin` on a fresh day), `/checkin`, `/timetable`,
`/focus`, `/focus/[sessionId]`, `/heatmap`, `/health`, `/buidl`, `/report`, `/login` (only when
`APP_PASSWORD` is set).

Push endpoint: `POST /api/push/round-end` with `Authorization: Bearer $CRON_SECRET` — pings linked
devices when a round's planned time ran out while the tab was closed.

Scripts: `npm run typecheck`, `npm run lint`, `npm run build`, `npm run db:deploy`, `npm run db:migrate`,
`npm run db:seed`, `npm run db:studio`.

## Deploy to Vercel

Step-by-step Supabase + Vercel runbook (connection strings, env vars, migrations, data migration,
verification, troubleshooting): [`docs/deploy-vercel-supabase.md`](docs/deploy-vercel-supabase.md).
Database choice and Neon → Supabase switch notes:
[`docs/database-decision.md`](docs/database-decision.md).

Short version:

1. Create a Supabase project ([supabase.com](https://supabase.com)) and copy the **session pooler**
   connection string (port `5432`). Put it in `DATABASE_URL` and `DIRECT_URL`, with
   `?sslmode=require` and the password URL-encoded.
2. From your machine, run `npm run db:deploy` and `npm run db:seed` with those URLs.
3. Push the repo and import it into Vercel. Set **Root Directory** to `./` (or `sololever` if the
   app lives in a subfolder), choose **Node.js 22.x**, and keep the default Next.js build settings.
4. Add `DATABASE_URL`, `DIRECT_URL`, `APP_TZ`, `APP_PASSWORD`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`,
   `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` and `CRON_SECRET` in Vercel → Project → Settings →
   Environment Variables. Generate fresh VAPID keys for production. Prefer a separate Supabase
   project for Preview deployments — otherwise previews write to the same single-user data.
5. **Set `APP_PASSWORD`.** It is single-user with no accounts, so the root `proxy.ts` gate is the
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
