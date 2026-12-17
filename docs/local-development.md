# Local development & LAN hosting

How to run ARISE on your own machine, point it at Supabase or local Postgres, and open it from your
phone on the same network. For the hosted setup, see
[`deploy-vercel-supabase.md`](deploy-vercel-supabase.md). For the database decision, see
[`database-decision.md`](database-decision.md).

Verified against: Next.js 16.4.6, Prisma 7.10, Node 22.x.

---

## 1. Prerequisites

| Thing | Notes |
|---|---|
| Node.js **22.x** and npm | `package.json` pins `engines.node` to `22.x`; `npm install` generates the Prisma client |
| Git | Standard clone/pull workflow |
| Postgres | Either a Supabase project (cloud) or a local Postgres instance |

No Supabase CLI or Supabase SDK is required. The app connects to Postgres directly through Prisma.

---

## 2. Install and configure

```bash
# from the repo root
npm install
cp .env.example .env
```

Edit `.env`. The minimum needed to boot and read/write data:

```dotenv
DATABASE_URL="postgresql://postgres.<project-ref>:<url-encoded-password>@<pooler-host>:5432/postgres?sslmode=require"
DIRECT_URL="postgresql://postgres.<project-ref>:<url-encoded-password>@<pooler-host>:5432/postgres?sslmode=require"
APP_TZ="Asia/Kolkata"

# Local development: leave empty for open access (no /login gate)
APP_PASSWORD=""
```

Other variables (optional until you test push or the cron endpoint):

```dotenv
NEXT_PUBLIC_VAPID_PUBLIC_KEY=""
VAPID_PRIVATE_KEY=""
VAPID_SUBJECT="mailto:you@example.com"
CRON_SECRET=""
```

Environment rules:

- **`DATABASE_URL`** — read by the app at runtime (`lib/db.ts`).
- **`DIRECT_URL`** — read by Prisma CLI/seed (`prisma.config.ts`, `prisma/seed.ts`). It falls back to
  `DATABASE_URL` if omitted. For Supabase, use port `5432` (session pooler or direct), never `6543`.
- **`APP_TZ`** — defaults to `Asia/Kolkata` in code, but set it explicitly. Use a valid IANA id;
  `Asia/Chennai` is not valid.
- **`APP_PASSWORD`** — empty disables the login gate. Setting any value turns on `/login` and the
  cookie check in `proxy.ts`. Use a long random value if the dev server is reachable by others.
- **`NEXT_PUBLIC_VAPID_PUBLIC_KEY`** is inlined into the client at build/dev start. After changing it,
  restart the dev server or rebuild.
- `.env` is gitignored; never commit real credentials.

---

## 3. Choose a local database

### Option A — use a Supabase project (same as deployment)

Copy the Supabase **session pooler** connection string (port `5432`) and put it in both
`DATABASE_URL` and `DIRECT_URL` in `.env`. Full details for finding and copying that URL are in
[`deploy-vercel-supabase.md`](deploy-vercel-supabase.md) sections 2–3.

Then create the schema and seed:

```bash
npm run db:deploy    # applies the 7 committed migrations
npm run db:seed      # upserts hunter, habits, exercises
npm run db:studio    # optional: inspect tables at http://localhost:5555
```

> If local development and the deployed Vercel app use the same Supabase project, they share the
> **same single-user data**. Use a separate Supabase project for local dev if you want to keep
> experiments out of production data.

### Option B — run Postgres locally

If you already have Postgres installed, create a database (for example `arise_dev`) and point both
variables at it:

```dotenv
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/arise_dev"
DIRECT_URL="postgresql://postgres:postgres@localhost:5432/arise_dev"
APP_TZ="Asia/Kolkata"
APP_PASSWORD=""
```

No `sslmode` is needed for a typical local Postgres socket/TCP setup. Install the client library if
needed (`pg` is already a dependency via `@prisma/adapter-pg`); no Supabase-specific code runs.

Optional Docker example (Docker must be installed):

```bash
docker run --name arise-pg \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=arise_dev \
  -p 5432:5432 \
  -d postgres:17
```

Then run:

```bash
npm run db:deploy
npm run db:seed
```

If you see `P1001: Can't reach database server`, confirm Postgres is running, the port matches, and
the database name/user/password in the URL are correct.

### Creating migrations vs applying them

| Situation | Command |
|---|---|
| Apply existing committed migrations (fresh database or deploy) | `npm run db:deploy` |
| Create a new migration after editing `prisma/schema.prisma` | `npm run db:migrate -- --name <description>` against a **development** database only |
| Inspect data | `npm run db:studio` |
| Seed definitions | `npm run db:seed` (safe to rerun; upserts only) |

`prisma migrate dev` can prompt to reset a database when drift is detected. Never point it at
production or at a Supabase database holding data you care about.

---

## 4. Start the dev server

```bash
npm run dev
```

Open **http://localhost:3000**.

- Change the port if 3000 is busy:

  ```bash
  npm run dev -- -p 3001
  ```

- If `APP_PASSWORD` is empty, `/login` is bypassed and all pages are open. Set a value in `.env` and
  restart to test the login flow locally.
- Next 16 dev `hostname` defaults to `0.0.0.0`; `next.config.ts` already allows LAN dev origins via
  `allowedDevOrigins`, so client assets/HMR work when opened by IP.

---

## 5. Open it from your phone / another device on the LAN

1. Start the server bound to all interfaces (the default, but explicit is fine):

   ```bash
   npm run dev -- -H 0.0.0.0 -p 3000
   ```

2. Find your computer's LAN IP:
   - Linux: `hostname -I` or `ip addr`
   - macOS: `ipconfig getifaddr en0`
   - Windows: `ipconfig` → the IPv4 address of the active adapter
3. Make sure the phone and computer are on the **same Wi-Fi/network**.
4. Open `http://<LAN-IP>:3000` on the phone (for example `http://192.168.1.20:3000`).
5. Allow the port through the computer's firewall if the connection times out. On Linux with ufw:
   `sudo ufw allow 3000/tcp`; on Windows, allow Node.js through Windows Defender Firewall on private
   networks.
6. Do not forward this port from the public internet. The dev server has no production hardening;
   for remote access, deploy to Vercel or put it behind your own authenticated HTTPS tunnel/proxy.

### HTTPS, PWA install, and web push on LAN

Browsers treat `http://localhost` as a secure context, but `http://<LAN-IP>:3000` is **not** a secure
context. Service workers, PWA installation, and Web Push generally require HTTPS (with some
browser-specific exceptions), so on a phone over plain LAN HTTP those features will not work
reliably.

For phone testing:

- Normal pages/data work fine over LAN HTTP.
- For PWA/push testing, use a trusted HTTPS origin — the deployed Vercel app is the simplest option.
- Next has an experimental self-signed HTTPS mode:

  ```bash
  npm run dev -- -H 0.0.0.0 --experimental-https
  ```

  Phones will warn about an untrusted certificate unless you trust it; an untrusted certificate can
  still block service-worker registration. Prefer a trusted certificate or Vercel for real PWA/push
  verification.

### Local login gate caveat

When `NODE_ENV=production` (including `npm run build && npm start`), the login cookie is marked
`Secure` (`app/actions/auth.ts`). Browsers may refuse to store it over plain `http://<LAN-IP>`, which
can cause a login loop. For local HTTP testing, either:
- leave `APP_PASSWORD` empty, or
- use HTTPS/localhost when you need to test the production login path.

---

## 6. Run a production build locally

Useful for checking what Vercel will build:

```bash
npm run typecheck
npm run lint
npm run build      # prisma generate && next build
npm start          # serves the production build at http://localhost:3000
```

Use a different port with:

```bash
npm start -- -p 3001
```

Notes:

- `npm run build` does not need a reachable database; `prisma generate` in `prisma.config.ts` falls
  back to a placeholder URL if no env is set. Runtime pages do need `DATABASE_URL`.
- Run migrations before starting if you are pointing at a fresh database.

---

## 7. Web push API without the UI

You can exercise the server endpoint locally with `CRON_SECRET` from `.env`:

```bash
curl -i -X POST http://localhost:3000/api/push/round-end \
  -H "Authorization: Bearer $CRON_SECRET"
```

Expected: `200` with `{"checked":0,"pinged":0}` (or non-zero when rounds are running), `401` with a
wrong/missing bearer token, `503` if `CRON_SECRET` is unset.

The install/notification control panel (`components/system-link.tsx`) is not mounted in the current
page tree, so the browser-side "Install" and "Enable alerts" controls do not appear in the running
UI. The endpoint, VAPID plumbing, and service worker file exist; mount `SystemLink` on a page if you
want to register the service worker and subscribe devices from the UI.

---

## 8. Common local issues

| Symptom | Fix |
|---|---|
| `DATABASE_URL is not set` | add it to `.env` and restart `npm run dev` |
| `relation "Hunter" does not exist` | run `npm run db:deploy` against that database |
| Login page keeps redirecting / loop | `APP_PASSWORD` is set while you are on plain HTTP LAN; clear it locally or use HTTPS/localhost |
| Page loads on phone but buttons do nothing | ensure you started with `-H 0.0.0.0` and access the exact LAN IP; `allowedDevOrigins` in `next.config.ts` covers IP/local hostnames, then restart after config edits |
| `EADDRINUSE` port 3000 | `npm run dev -- -p 3001` |
| Supabase connection hangs / 6543 errors | use the session pooler (`5432`) for both URLs in local dev |
| Push button/install prompt missing | expected — `SystemLink` is not mounted; see section 7 |
| Styles/client JS fail from phone | confirm `next.config.ts` allows LAN origins (it does) and that the phone can reach the port through the firewall |
| Changes to `.env` ignored | restart `npm run dev` (and rebuild for `NEXT_PUBLIC_*` changes) |

---

## 9. Script reference

| Script | Command | Purpose |
|---|---|---|
| `npm run dev` | `next dev` | Local dev server on port 3000 |
| `npm run build` | `prisma generate && next build` | Production build (same as Vercel) |
| `npm start` | `next start` | Serve the production build |
| `npm run typecheck` | `tsc --noEmit` | Type-check |
| `npm run lint` | `eslint` | Lint |
| `npm run db:deploy` | `prisma migrate deploy` | Apply committed migrations |
| `npm run db:migrate` | `prisma migrate dev` | Create a migration (dev databases only) |
| `npm run db:seed` | `prisma db seed` | Upsert seed definitions |
| `npm run db:studio` | `prisma studio` | Browse data in Prisma Studio |
