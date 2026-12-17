# Deploy — Supabase Postgres + Vercel

ARISE is a single-user app with no accounts. It needs one Postgres database and one hosting target.
This runbook uses **Supabase Postgres** and **Vercel**; the app uses Supabase only as a plain
Postgres connection through Prisma. There is no `@supabase/supabase-js`, Supabase Auth, Storage, or
Realtime dependency.

Everything below is a one-time setup. After that, normal deploys are a `git push`.

Verified against: Next.js 16.4.6, Prisma 7.10, Node 22.x.

For local-only setup and LAN/phone hosting, see [`local-development.md`](local-development.md).
For why Supabase replaced Neon, see [`database-decision.md`](database-decision.md).

---

## 0. How the connection strings are used

| Variable | Who reads it | Supabase connection to use |
|---|---|---|
| `DATABASE_URL` | App runtime — `lib/db.ts` via `@prisma/adapter-pg` | **Session pooler** on port `5432` (default), or **transaction pooler** on port `6543` with `?pgbouncer=true` if serverless concurrency grows |
| `DIRECT_URL` | Prisma CLI (`migrate`, `studio`, `db:seed`) — `prisma.config.ts` and `prisma/seed.ts` | **Session pooler** on port `5432`, or **direct** connection on port `5432` if your network has IPv6 |

`prisma.config.ts` uses `DIRECT_URL ?? DATABASE_URL`; the seed uses the same preference; the running
app reads only `DATABASE_URL`. For a single-user app, pointing both at the same **session pooler**
URL is the simplest reliable setup.

> Never use the transaction pooler (port `6543`) for `prisma migrate` or `db:seed`. It is for
> request-scoped runtime traffic. If you use it for runtime, add `?pgbouncer=true`.

---

## 1. What you need

| Thing | Why |
|---|---|
| Repo pushed to GitHub/GitLab/Bitbucket | Vercel deploys from git |
| [Supabase](https://supabase.com) account | Hosted Postgres |
| [Vercel](https://vercel.com) account | Hosting |
| Node **22.x** and npm locally | To install, generate the Prisma client, and run migrations/seed once |
| `pg_dump` / `pg_restore` (optional) | Only if you are migrating existing rows from Neon or another database |

---

## 2. Create the Supabase project

1. Sign in to Supabase → **New project**.
2. Fill in:
   - **Name:** `arise` (or anything you like)
   - **Database password:** generate a strong password and save it in a password manager
   - **Region:** closest to you — for Chennai, Mumbai (`ap-south-1`) or Singapore are reasonable
3. Create the project and wait until it is fully provisioned.
4. You do **not** need to create tables in the Supabase dashboard. Prisma migrations create them.
   You also do not need Supabase Auth, Storage, or RLS policies — the app connects directly as the
   Postgres user.

> Supabase free projects pause after inactivity. The first request after a pause wakes the database
> and may take a few seconds. That is expected.

---

## 3. Copy the right connection strings

Open the project's **Connect** dialog (or **Project Settings → Database → Connection string**).

You need two kinds of URL:

| Type | Port | Host / user shape | Use |
|---|---|---|---|
| **Session pooler** | `5432` | `postgres.<project-ref>@<pooler-host>.pooler.supabase.com` | Best default for `DATABASE_URL` and `DIRECT_URL`; works over IPv4 |
| **Transaction pooler** | `6543` | `postgres.<project-ref>@<pooler-host>.pooler.supabase.com` | Optional runtime `DATABASE_URL` for high concurrency; append `?pgbouncer=true` |
| **Direct** | `5432` | `postgres@db.<project-ref>.supabase.co` | Alternative `DIRECT_URL` if your network supports IPv6 |

Steps:

1. Choose **Session pooler** and copy the URI. It looks roughly like:

   ```text
   postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres
   ```

   The exact pooler host and region prefix are shown in the dashboard — copy them verbatim rather
   than guessing them.

2. Replace `<password>` (or `[YOUR-PASSWORD]`) with your database password.
3. **URL-encode the password** if it contains characters such as `@`, `:`, `/`, `#`, `%`, or `?`.
   For example, with Node:

   ```bash
   node -e "console.log(encodeURIComponent(process.argv[1]))" 'your-raw-password'
   ```

   Paste the encoded result into the URL.
4. Make sure the URL ends with `?sslmode=require` (the Supabase URI usually already includes it).
5. Keep this URL for `DATABASE_URL` and `DIRECT_URL`. If you later switch runtime traffic to the
   transaction pooler, keep `DIRECT_URL` on port `5432`.

### Why session pooler is the default here

Prisma Migrate needs a stable session, and `@prisma/adapter-pg` with Vercel functions can exhaust
session connections if traffic grows. The session pooler is IPv4-friendly and has been the least
surprising choice for this single-user app. If you see connection pressure, move only
`DATABASE_URL` to the transaction pooler and keep `DIRECT_URL` on the session pooler.

---

## 4. Create the schema and seed data against Supabase

Run these from a local clone, using the **session pooler** URL for both variables.

```bash
# 1. Install dependencies (postinstall runs `prisma generate`)
npm install

# 2. Create your local env file, then edit it
cp .env.example .env
```

Fill at least these values in `.env`:

```dotenv
DATABASE_URL="postgresql://postgres.<project-ref>:<url-encoded-password>@<pooler-host>:5432/postgres?sslmode=require"
DIRECT_URL="postgresql://postgres.<project-ref>:<url-encoded-password>@<pooler-host>:5432/postgres?sslmode=require"
APP_TZ="Asia/Kolkata"

# Local only: leave empty to disable the login gate
APP_PASSWORD=""

# Optional locally for now; required for push
NEXT_PUBLIC_VAPID_PUBLIC_KEY=""
VAPID_PRIVATE_KEY=""
VAPID_SUBJECT="mailto:you@example.com"
CRON_SECRET=""
```

Then apply the committed migrations and seed:

```bash
npm run db:deploy      # same as `npx prisma migrate deploy`
npm run db:seed        # upserts hunter singleton + habits + exercises
```

What to expect:

- `db:deploy` applies the 7 committed migrations in `prisma/migrations/` in order. It never generates
  migrations and never prompts.
- `db:seed` only upserts seed rows, so running it twice is safe.
- Confirm migration state:

  ```bash
  npx prisma migrate status
  # → Database schema is up to date!
  ```

- Verify a row exists, either in **Supabase → Table Editor → `Hunter`**, with `npm run db:studio` in a
  second terminal, or with `psql` if installed:

  ```bash
  psql "$DIRECT_URL" -c 'select count(*) from "Hunter";'   # expect 1
  ```

> `npm run db:migrate` (`prisma migrate dev`) is for creating new migrations against a development
> database. Do **not** run it against the production Supabase project.

### If you do not need existing data

This is the fresh-start path: the steps above are all you need. Skip section 9.

---

## 5. Generate production secrets

Generate fresh values for production; do not copy local VAPID keys.

```bash
# APP_PASSWORD and CRON_SECRET — run twice for two long random strings
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"

# Web Push keys
npx web-push generate-vapid-keys
```

Notes:

- `APP_PASSWORD` is the **only** auth on a public deployment. The login page issues a 30-day
  `httpOnly` cookie; with `APP_PASSWORD` empty, the gate is completely disabled.
- `VAPID_SUBJECT` should be a real contact, e.g. `mailto:you@example.com`.
- `APP_TZ` must be a valid IANA id. Use `Asia/Kolkata` — `Asia/Chennai` is not valid.
- `CRON_SECRET` protects `POST /api/push/round-end` (and `GET`, which uses the same handler).

---

## 6. Push the repository

Commit only the intended changes and push the branch you deploy:

```bash
git status
git add <files>
git commit -m "deployment: supabase + vercel"
git push origin main
```

Nothing secret is committed: `.env*` is gitignored, and the generated Prisma client in
`lib/generated/` is regenerated by `postinstall` → `prisma generate`.

`package.json` is at the repository root for this project. If you later move the app into a
subfolder of a monorepo, set Vercel's **Root Directory** to that subfolder.

---

## 7. Import and configure the project in Vercel

1. Vercel dashboard → **Add New… → Project** → pick the repository → **Import**.
2. **Root Directory:** `./` when this repo is the project root. If the app lives under a subfolder,
   choose that subfolder (for example `sololever`).
3. **Framework Preset:** Next.js (auto-detected).
4. **Build & Development Settings:** leave defaults.
   - Install Command: default (`npm install`) — `postinstall` generates Prisma.
   - Build Command: default (`npm run build`) — runs `prisma generate && next build`.
   - Output Directory: default (`.next`).
5. **Node.js Version:** **22.x**. This matches `engines.node` in `package.json` and avoids the
   deprecation window for older Node versions. Next.js 16 needs Node ≥ 20.9, but this project pins
   22.x.
6. Open **Environment Variables** and add the following.

| Variable | Value | Production | Preview | Notes |
|---|---|---|---|---|
| `DATABASE_URL` | Supabase session pooler URL, or transaction pooler URL with `?pgbouncer=true` | ✅ Required | Optional* | Append `?sslmode=require` |
| `DIRECT_URL` | Supabase session/direct URL on port `5432` | ✅ Recommended | Optional | Not read by the running app, but keeps Prisma CLI/seed usable if run from Vercel's environment |
| `APP_TZ` | `Asia/Kolkata` | ✅ | ✅ | Valid IANA timezone |
| `APP_PASSWORD` | long random string | ✅ Required | ✅ | Sets the `/login` gate; empty disables it |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | public key from step 5 | ✅ | ✅ | Public by design (`NEXT_PUBLIC_`) |
| `VAPID_PRIVATE_KEY` | private key from step 5 | ✅ | ✅ | Secret |
| `VAPID_SUBJECT` | `mailto:you@example.com` | ✅ | ✅ | Real contact |
| `CRON_SECRET` | long random string | ✅ | ✅ | Bearer token for the push endpoint |

\* **Preview deployments share whatever database URL you give them.** Because ARISE stores one
single user's data, pointing Preview at the same `DATABASE_URL` as Production lets preview URLs
write to real data. Either:
- scope `DATABASE_URL` to **Production only** (previews may deploy but fail at runtime), or
- create a separate Supabase project/database for Preview and use those URLs there.

7. Apply environment variables to the environments you need. If you edit a variable later, you must
   **redeploy** for the new value to take effect.
8. Click **Deploy** and wait for the build to finish.

---

## 8. Verify the deployment

Replace `<your-domain>` with `https://<project>.vercel.app` or your custom domain.

1. **Login gate:** open the site. You should land on `/login`. Enter `APP_PASSWORD`. After login,
   `/` should load.
2. **Database-backed pages:** check these render without a server error:
   - `/` — dashboard
   - `/checkin`
   - `/timetable`
   - `/focus`
   - `/heatmap`
   - `/health`
   - `/buidl`
   - `/report`
3. **Write check:** submit a check-in or tick a habit, then confirm the row appears in Supabase's
   Table Editor (or via `npm run db:studio` using the Supabase URL). This proves runtime
   `DATABASE_URL` is reaching the database, not just that pages render.
4. **Push endpoint auth:**

   ```bash
   curl -i -X POST "https://<your-domain>/api/push/round-end" \
     -H "Authorization: Bearer $CRON_SECRET"
   ```

   Expected outcomes:
   - valid secret: HTTP `200` with JSON such as `{"checked":0,"pinged":0}` (numbers depend on
     running rounds)
   - wrong secret: HTTP `401` `{"error":"unauthorized"}`
   - missing `CRON_SECRET` on the deployment: HTTP `503` `{"error":"CRON_SECRET is not set"}`

5. **Logs:** if something fails, open Vercel → your project → **Deployments → (latest) → Logs**.
   Runtime connection errors usually point to a wrong URL, a paused Supabase project, or missing
   `sslmode=require`.

### PWA / push UI note

The repository contains `public/manifest.webmanifest`, `public/sw.js`, and the server push
endpoint. The install/notification control panel (`components/system-link.tsx`, which registers the
service worker and exposes Install/Alerts actions) is **not currently mounted** in the page tree.
So for this deployment, verify the pages, database write path, and the push endpoint above. Mount
`SystemLink` somewhere in the UI if you want browser-side install and push-subscription controls.

### Custom domains and push subscriptions

Push subscriptions are tied to the origin (scheme + host). If you later move from
`https://<project>.vercel.app` to a custom domain, devices must subscribe again under the new
origin. No app-code change is needed for the domain itself.

---

## 9. Migrating existing data from Neon (or another Postgres)

The app code does not change; only the connection strings do. For a fresh database, skip this and
keep the schema/seed from section 4.

If you have existing rows to preserve, do this **before** creating tables on Supabase, and stop the
app from writing to the old database while you copy:

1. Take a logical backup from the old database using a direct/unpooled connection string:

   ```bash
   pg_dump "$OLD_DIRECT_URL" \
     --schema=public \
     --no-owner \
     --no-privileges \
     --format=custom \
     --file=arise.dump
   ```

   `--schema=public` limits the dump to the app's tables, including Prisma's
   `_prisma_migrations` history.

2. Restore into a **fresh, empty Supabase project** using its session/direct URL:

   ```bash
   pg_restore \
     --no-owner \
     --no-privileges \
     --schema=public \
     --dbname="$SUPABASE_DIRECT_URL" \
     arise.dump
   ```

   If the new project's `public` schema already exists and `pg_restore` reports a schema-exists
   error, make sure the project really is empty and restore only the app objects (or use Supabase's
   migration tooling). Do not drop schemas in a database that already holds data you need.

3. Verify Prisma sees the full migration history and the seed singleton:

   ```bash
   DIRECT_URL="$SUPABASE_DIRECT_URL" npx prisma migrate status
   psql "$SUPABASE_DIRECT_URL" -c 'select count(*) from "Hunter";'
   ```

   `migrate status` should say the schema is up to date. Do **not** run `prisma migrate deploy`
   against a restored database before checking this — the dump already includes
   `_prisma_migrations`.

4. Optionally run `npm run db:seed` (it only upserts) if the old database was missing seed rows.

5. Point local `.env` and Vercel's `DATABASE_URL` / `DIRECT_URL` at Supabase, redeploy, and run the
   verification in section 8. Keep the old database untouched until you have confirmed the copy.

---

## 10. Push reminders every minute (optional)

Round-end notifications while the tab is closed need a 1-minute scheduler. Vercel's built-in cron
on the Hobby plan is daily-only, so use an external scheduler if you want prompt pings:

- **cron-job.org** (or similar) → new cron job:
  - URL: `https://<your-domain>/api/push/round-end`
  - Schedule: every minute
  - Method: `POST`
  - Header: `Authorization: Bearer <CRON_SECRET>`
- Or a GitHub Actions scheduled workflow that runs `curl` with the same header.

The endpoint accepts `GET` or `POST` and checks the bearer token itself. Without a scheduler,
in-tab behaviour still works; only closed-tab round-end pushes are lost.

---

## 11. Ongoing workflow

| Task | Command / action |
|---|---|
| Regular deploy | `git push` on the branch connected to Vercel |
| Apply migrations to production | `DIRECT_URL="<session/direct>" npm run db:deploy` |
| Seed/refresh definitions | `DIRECT_URL="<session/direct>" npm run db:seed` |
| Inspect the DB | `DIRECT_URL="<session/direct>" npm run db:studio` |
| Rotate `APP_PASSWORD` | change it in Vercel → redeploy; old login cookies stop matching |
| Rotate `CRON_SECRET` | update Vercel and the scheduler header → redeploy |
| Rotate VAPID keys | generate new keys → update Vercel → redeploy; devices must re-subscribe |
| Migrate schema change | create migration locally, commit it, apply `db:deploy` to Supabase **before or together with** the code deploy |

Vercel builds do **not** run migrations. A schema change is the one thing that must be ordered:
apply the migration to Supabase first (or make it backward-compatible and deploy alongside), then
let Vercel build the new code.

For creating a new migration locally against a development database:

```bash
npm run db:migrate -- --name add_some_field
# review and commit the new SQL under prisma/migrations/
npm run db:deploy    # apply it to any other database, including production
```

---

## 12. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Build fails: `Cannot find module '@/lib/generated/prisma/client'` | generated client missing | ensure install ran (`postinstall` → `prisma generate`) and Vercel's Build Command is the default `npm run build` |
| Runtime: `DATABASE_URL is not set` | env var missing from that Vercel environment | add `DATABASE_URL` to Production, then **redeploy** |
| `PrismaClientInitializationError` / `P1001` | wrong host, project paused, wrong password encoding, or missing SSL | recopy the Supabase session pooler URL, URL-encode the password, keep `?sslmode=require` |
| Auth error / `password authentication failed` | password not URL-encoded or wrong user | use `postgres.<project-ref>` for pooler URLs and encode special characters |
| `prepared statement "s0" already exists` | transaction pooler (6543) without PgBouncer mode | add `?pgbouncer=true` to the 6543 URL or use the session pooler (5432) |
| `too many connections` / `MaxClientsInSessionMode` | many serverless instances using session mode | move runtime `DATABASE_URL` to transaction pooler (6543 + `?pgbouncer=true`), keep `DIRECT_URL` on 5432 |
| Migration hangs | `DIRECT_URL` points at the transaction pooler (6543) | change `DIRECT_URL` to port 5432 session/direct |
| First request after idle is slow | Supabase free project pause/wake | expected; keep the project active or upgrade |
| `relation "Hunter" does not exist` | migrations never ran against this database | run section 4 (`npm run db:deploy` + `npm run db:seed`) |
| Every page redirects to `/login` | `APP_PASSWORD` is set and cookie is missing/expired | log in at `/login`; cookies last 30 days |
| `/api/push/round-end` returns 401 | bearer header mismatch | exact header: `Authorization: Bearer <CRON_SECRET>` |
| Push endpoint returns 503 `CRON_SECRET is not set` | var missing on that deployment | add `CRON_SECRET` and redeploy |
| Push says VAPID keys missing | keys not set on deployment, or `NEXT_PUBLIC_VAPID_PUBLIC_KEY` was changed without redeploy | set both keys and redeploy (public key is baked into the client build) |
| Push does nothing on iPhone | iOS requires the PWA to be installed to the Home Screen (16.4+) | install first; also note the UI controls are not mounted (section 8) |
| Dates look off by a day | wrong `APP_TZ` | set `APP_TZ=Asia/Kolkata` and redeploy |
| Build passes but preview URL fails at runtime | `DATABASE_URL` scoped to Production only | expected if you chose that isolation; otherwise give Preview its own database |
| Env change has no effect | Vercel only applies env changes on a new deployment | redeploy after editing variables |

---

## 13. Quick checklist

- [ ] Supabase project created; **session pooler** URL copied and password URL-encoded
- [ ] Both URLs end with `?sslmode=require`
- [ ] `DATABASE_URL` and `DIRECT_URL` set in local `.env`
- [ ] `npm run db:deploy` and `npm run db:seed` succeeded; `npx prisma migrate status` is clean
- [ ] Fresh `APP_PASSWORD`, `CRON_SECRET`, and production VAPID keys generated
- [ ] Repo pushed
- [ ] Vercel imported with Root Directory `./` (or actual subfolder), Node 22.x, default build
- [ ] All 8 env vars added; `DATABASE_URL` scoped carefully for Preview
- [ ] Deploy succeeded; `/login` works; `/` and the other pages load; a write reaches Supabase
- [ ] Push endpoint returns 200 with the correct bearer token
- [ ] Optional 1-minute scheduler configured for `/api/push/round-end`
