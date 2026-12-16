# Deploy — Supabase Postgres + Vercel

ARISE is a single-user app with no accounts. It needs one Postgres database (Supabase) and one
hosting target (Vercel). Everything below is a one-time setup; after that, deploys are `git push`.

Verified against: Next.js 16.4.6, Prisma 7.10, Node 20.9+.

---

## 0. What you need

| Thing | Why |
|---|---|
| Repo pushed to GitHub/GitLab/Bitbucket | Vercel deploys from git |
| [Supabase](https://supabase.com) account | Hosted Postgres |
| [Vercel](https://vercel.com) account | Hosting |
| Node 20.9+ locally | To run migrations and seed once |

---

## 1. Create the Supabase database

1. Sign in to Supabase → **New project**.
2. Fill in:
   - **Name:** `arise`
   - **Database password:** generate a strong one and save it
   - **Region:** the closest to you — for Chennai, Mumbai (`ap-south-1`) or Singapore
3. Open **Connect** (or **Project Settings → Database → Connection string**). You need two strings:

   | Name | Looks like | Used for |
   |---|---|---|
   | **Session pooler** | `postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres` | `DATABASE_URL` at runtime **and** `DIRECT_URL` for migrations/seed |
   | **Direct** | `postgresql://postgres:<password>@db.<project-ref>.supabase.co:5432/postgres` | alternative for `DIRECT_URL` if your network supports IPv6 |

   Use the **session pooler** URL for `DIRECT_URL` (port `5432`) because it works over IPv4 and
   Prisma Migrate needs a stable session. For serverless traffic you can instead point
   `DATABASE_URL` at the **transaction pooler** (port `6543`) and append `?pgbouncer=true` — see
   Supabase's Prisma guide. For this single-user app the session pooler is the simpler default.

4. Append `?sslmode=require` to both strings if Supabase does not include it.

> Supabase free projects pause after a period of inactivity; the first request after a pause wakes
> the database and can take a few seconds. That is expected and does not break the app.

---

## 2. Create the schema and seed data (run locally, against Supabase)

Use the session/direct URL (port `5432`) here. Migrations are DDL and should not go through the
transaction pooler.

```bash
# from the repo root
export DIRECT_URL="postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require"
export DATABASE_URL="$DIRECT_URL"

npx prisma migrate deploy
npm run db:seed
```

- `migrate deploy` applies the 7 committed migrations in `prisma/migrations/` in order. It never
  generates new ones and never prompts.
- `db:seed` only upserts (hunter singleton, habit definitions, exercise definitions), so running it
  twice is safe.
- Confirm: `npx prisma migrate status` should print *Database schema is up to date!*

### Verify quickly

```bash
psql "$DIRECT_URL" -c 'select count(*) from "Hunter";'   # 1
```

---

## 3. Generate production VAPID keys (web push)

Do **not** reuse the local keys — anyone with the private key can push to your devices.

```bash
npx web-push generate-vapid-keys
```

It prints a public and a private key. Keep them for step 5.

---

## 4. Push the repo

```bash
git add -A
git commit -m "deployment: vercel + supabase"
git push
```

Nothing secret is committed: `.env*` is gitignored, and the Prisma client in `lib/generated/` is
regenerated on install by `postinstall` → `prisma generate`.

---

## 5. Import the project into Vercel

1. Vercel dashboard → **Add New… → Project** → pick the repo → **Import**.
2. Framework preset: **Next.js** (auto-detected). Leave build settings at their defaults — the
   `build` script already runs `prisma generate && next build`, so the generated client exists
   before type-checking.
3. Node.js version: **20.x or 22.x** (anything ≥ 20.9). Do not pick 18.
4. Open **Environment Variables** and add these for *Production* (and *Preview* if you want the
   same DB there — see the warning below):

| Variable | Value | Notes |
|---|---|---|
| `DATABASE_URL` | Supabase pooler URL (port 5432 session, or 6543 transaction with `?pgbouncer=true`) | append `?sslmode=require` |
| `DIRECT_URL` | Supabase session/direct URL (port 5432) | used by Prisma CLI/seed; safe to store here |
| `APP_TZ` | `Asia/Kolkata` | `Asia/Chennai` is not a valid IANA id |
| `APP_PASSWORD` | a long random string | enables the login gate — set this |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | public key from step 3 | safe to expose; it is `NEXT_PUBLIC_` |
| `VAPID_PRIVATE_KEY` | private key from step 3 | **secret** |
| `VAPID_SUBJECT` | `mailto:you@example.com` | must be a real contact |
| `CRON_SECRET` | a long random string | bearer token for `/api/push/round-end` |

> **Preview deployments share the database.** If you set the same `DATABASE_URL` for *Preview*,
> every preview URL writes to the same single-user data. Either scope `DATABASE_URL` to Production
> only (previews then fail, which is fine), or create a separate Supabase project for previews.

5. Click **Deploy**.

---

## 6. After the first deploy

1. Open `https://<project>.vercel.app` — you should land on `/login` and get in with `APP_PASSWORD`.
2. Check `/health`, `/timetable`, `/buidl`, `/heatmap`, `/report` render (they all hit the DB).
3. Install the PWA from the browser menu, then use the push toggle on `/checkin` to register the
   device.
4. Optional smoke test of the push endpoint:

   ```bash
   curl -sS -X POST https://<project>.vercel.app/api/push/round-end \
     -H "Authorization: Bearer $CRON_SECRET"
   # {"checked":0,"pinged":0}
   ```

---

## 7. Push reminders every minute (optional)

Round-end notifications while the tab is closed need a 1-minute scheduler. Vercel's own cron is
daily on the Hobby plan, so use an external one:

- **cron-job.org** (free) → new cron job:
  - URL: `https://<project>.vercel.app/api/push/round-end`
  - Schedule: every minute
  - Method: `POST`
  - Header: `Authorization: Bearer <CRON_SECRET>`
- Or a GitHub Actions schedule with `curl` and the same header.

Without it, in-tab notifications and toasts still work; only the closed-tab push is lost.

---

## 8. Ongoing workflow

| Task | Command |
|---|---|
| Regular deploy | `git push` (Vercel builds and deploys) |
| New migration | `DIRECT_URL="<session/direct>" npx prisma migrate deploy` after the code is pushed |
| Inspect the DB | `DIRECT_URL="<session/direct>" npm run db:studio` |
| Rotate the password | change `APP_PASSWORD` in Vercel → redeploy (old cookies stop matching) |

Schema changes are the one thing that must be ordered: apply the migration **before or together
with** the deploy that needs it.

---

## 9. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Build fails: `Cannot find module '@/lib/generated/prisma/client'` | generated client missing | it is gitignored on purpose; ensure `postinstall` ran (`npm install` locally) and that Vercel's build command is the default |
| `PrismaClientInitializationError` / `P1001` at runtime | wrong host, project paused, or `sslmode` missing | re-copy the Supabase pooler URL, keep `?sslmode=require` |
| `prepared statement "s0" already exists` | transaction pooler with prepared statements | add `?pgbouncer=true` to the port-6543 URL, or use the session pooler (port 5432) |
| `too many connections` / `MaxClientsInSessionMode` | session pooler with many serverless instances | switch runtime `DATABASE_URL` to the transaction pooler (port 6543) with `?pgbouncer=true`, or cap connections |
| First request after idle is slow | Supabase free project pause/wake | expected; keep the project active or upgrade |
| Every page redirects to `/login` | `APP_PASSWORD` is set and the cookie is missing/expired | log in; cookies last 30 days |
| `/api/push/round-end` returns 401 | header mismatch | exact form: `Authorization: Bearer <CRON_SECRET>` |
| Returns 503 `CRON_SECRET is not set` | env var missing on that deployment | add it and redeploy |
| Push does nothing on iPhone | iOS requires the PWA to be installed to the home screen and 16.4+ | install it first |
| `relation "Hunter" does not exist` | migrations never ran against this database | step 2 (`migrate deploy` + `db:seed`) |
| Dates look off by a day | wrong `APP_TZ` | set `APP_TZ=Asia/Kolkata` and redeploy |
| Migration hangs against port 6543 | Prisma CLI pointed at the transaction pooler | use port 5432 in `DIRECT_URL` |

---

## 10. Local development (for reference)

```bash
npm install
cp .env.example .env         # point DATABASE_URL/DIRECT_URL at Supabase or local Postgres
npx prisma migrate deploy    # or `npm run db:migrate` while iterating
npm run db:seed
npm run dev
```

- `APP_PASSWORD` empty → gate disabled, all pages open.
- `npm run typecheck`, `npm run lint`, `npm run build` are the checks that mirror what Vercel runs.
  There is no unit-test suite in this repo, so `npm test` does not exist.
