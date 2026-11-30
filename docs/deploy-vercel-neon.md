# Deploy — Neon Postgres + Vercel

ARISE is a single-user app with no accounts. It needs one Postgres database (Neon) and one
hosting target (Vercel). Everything below is a one-time setup; after that, deploys are `git push`.

Verified against: Next.js 16.4.6, Prisma 7.10, Node 20.9+.

---

## 0. What you need

| Thing | Why |
|---|---|
| Repo pushed to GitHub/GitLab/Bitbucket | Vercel deploys from git |
| [Neon](https://neon.tech) account | Hosted Postgres |
| [Vercel](https://vercel.com) account | Hosting |
| Node 20.9+ locally | To run migrations and seed once |

---

## 1. Create the Neon database

1. Sign in to Neon → **New Project**.
2. Fill in:
   - **Project name:** `arise`
   - **Postgres version:** 17 (18 also works)
   - **Region:** the closest to you — for Chennai, `AWS ap-south-1 (Mumbai)` or
     `AWS ap-southeast-1 (Singapore)`. Region cannot be changed later without a new project.
3. On the project dashboard open **Connect** (or *Connection Details*). You need **two** strings:

   | Name | Looks like | Used for |
   |---|---|---|
   | **Pooled** | `postgresql://user:pass@ep-xxx-pooler.ap-south-1.aws.neon.tech/neondb?sslmode=require` | the app at runtime (Vercel `DATABASE_URL`) |
   | **Direct** | `postgresql://user:pass@ep-xxx.ap-south-1.aws.neon.tech/neondb?sslmode=require` | one-off migrations and seed |

   Toggle **Pooled connection** in the Connect panel to get each one. The pooled host always
   contains `-pooler`.

4. Make sure the database name is what you want (`neondb` by default). If you create a database
   named `arise`, the path becomes `/arise`.

> Neon's free tier suspends the compute after ~5 minutes of inactivity. The first request after a
> pause takes ~0.5–2s to wake. That is expected and does not break the app.

---

## 2. Create the schema and seed data (run locally, against Neon)

Use the **direct** URL here. Migrations are DDL and should not go through the pooler.

```bash
# from the repo root
export DIRECT_URL="postgresql://...@ep-xxx.ap-south-1.aws.neon.tech/neondb?sslmode=require"

DATABASE_URL="$DIRECT_URL" npx prisma migrate deploy
DATABASE_URL="$DIRECT_URL" npm run db:seed
```

- `migrate deploy` applies the 7 committed migrations in `prisma/migrations/` in order. It never
  generates new ones and never prompts.
- `db:seed` only upserts (hunter singleton, habit definitions, exercise definitions), so running it
  twice is safe.
- Confirm: `DATABASE_URL="$DIRECT_URL" npx prisma migrate status` should print
  *Database schema is up to date!*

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
git commit -m "deployment: vercel + neon"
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
| `DATABASE_URL` | Neon **pooled** URL | append `?sslmode=require` |
| `APP_TZ` | `Asia/Kolkata` | `Asia/Chennai` is not a valid IANA id |
| `APP_PASSWORD` | a long random string | enables the login gate — set this |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | public key from step 3 | safe to expose; it is `NEXT_PUBLIC_` |
| `VAPID_PRIVATE_KEY` | private key from step 3 | **secret** |
| `VAPID_SUBJECT` | `mailto:you@example.com` | must be a real contact |
| `CRON_SECRET` | a long random string | bearer token for `/api/push/round-end` |

> **Preview deployments share the database.** If you set the same `DATABASE_URL` for *Preview*,
> every preview URL writes to the same single-user data. Either scope `DATABASE_URL` to Production
> only (previews then fail, which is fine), or create a Neon **branch** and point Preview at it.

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
| New migration | `DATABASE_URL="<direct>" npx prisma migrate deploy` after the code is pushed |
| Inspect the DB | `DATABASE_URL="<direct>" npm run db:studio` |
| Rotate the password | change `APP_PASSWORD` in Vercel → redeploy (old cookies stop matching) |

Schema changes are the one thing that must be ordered: apply the migration **before or together
with** the deploy that needs it.

---

## 9. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Build fails: `Cannot find module '@/lib/generated/prisma/client'` | generated client missing | it is gitignored on purpose; ensure `postinstall` ran (`npm install` locally) and that Vercel's build command is the default |
| `PrismaClientInitializationError` / `P1001` at runtime | wrong host, DB paused, or `sslmode` missing | re-copy the **pooled** URL, keep `?sslmode=require` |
| `too many connections` | using the direct URL on Vercel | switch `DATABASE_URL` to the `-pooler` host |
| First request after idle is slow (~1–2s) | Neon free-tier autosuspend | expected; upgrade the plan for always-on compute |
| Every page redirects to `/login` | `APP_PASSWORD` is set and the cookie is missing/expired | log in; cookies last 30 days |
| `/api/push/round-end` returns 401 | header mismatch | exact form: `Authorization: Bearer <CRON_SECRET>` |
| Returns 503 `CRON_SECRET is not set` | env var missing on that deployment | add it and redeploy |
| Push does nothing on iPhone | iOS requires the PWA to be installed to the home screen and 16.4+ | install it first |
| `relation "Hunter" does not exist` | migrations never ran against this database | step 2 (`migrate deploy` + `db:seed`) |
| Dates look off by a day | wrong `APP_TZ` | set `APP_TZ=Asia/Kolkata` and redeploy |

---

## 10. Local development (for reference)

```bash
npm install
cp .env.example .env         # point DATABASE_URL at any Postgres (local or a Neon branch)
npx prisma migrate deploy    # or `npm run db:migrate` while iterating
npm run db:seed
npm run dev
```

- `APP_PASSWORD` empty → gate disabled, all pages open.
- `npm run typecheck`, `npm run lint`, `npm run build` are the checks that mirror what Vercel runs.
  There is no unit-test suite in this repo, so `npm test` does not exist.
