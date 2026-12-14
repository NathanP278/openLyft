# Deployment & Self-Hosting Guide

**openLyft** is **offline-first by default** — every workout, routine, exercise, and metric runs directly against local IndexedDB (`openLyftDB`) in your browser with zero mandatory accounts or backend dependencies.

Adding a server database (local SQLite or Turso) enables optional **multi-device cloud sync**, **background Web Push rest-timer notifications**, and **openSuite** integration with sibling nutrition app [**openCalory**](https://github.com/NathanP278/openCalory).

---

## Hosting Matrix

| Platform | Offline PWA | Multi-Device Sync | Local SQLite Disk | Background Web Push | Setup Effort |
| --- | :---: | :---: | :---: | :---: | --- |
| **Vercel** (One-Click) | Yes | Yes (with Turso) | No (ephemeral `/tmp`) | No (serverless) | ~1 min |
| **Render** (One-Click) | Yes | Yes (Turso or Paid Disk) | Optional (Starter+) | Yes (with VAPID keys) | ~2 min |
| **Railway** (One-Click) | Yes | Yes (Turso or Volume) | Yes (attach `/app/data`) | Yes (with VAPID keys) | ~2 min |
| **Docker Compose** (Self-Hosted) | Yes | Yes (SQLite or Turso) | Yes (`./data`) | Yes (with VAPID keys) | ~2 min |
| **Local Node.js** | Yes | Yes (SQLite or Turso) | Yes (`./openlyft.db`) | Yes (with VAPID keys) | ~2 min |

---

## 1. Vercel (One-Click Cloud Deploy)

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FNathanP278%2FopenLyft&project-name=openlyft&repository-name=openlyft)

1. Click **Deploy with Vercel** above (or import `NathanP278/openLyft` in your Vercel dashboard).
2. **Offline-only mode (fastest):** Leave all environment variables blank (or set `LOCAL_ONLY=1`) and click **Deploy**. Your instance is live immediately over HTTPS and installable as a PWA on iOS, Android, and desktop.
3. **With multi-device cloud sync (recommended):**
   - Create a free database on [Turso](https://turso.tech/) and generate an auth token.
   - Add these environment variables in Vercel Project Settings:
     - `TURSO_DATABASE_URL` — `libsql://<your-db>.turso.io`
     - `TURSO_AUTH_TOKEN` — your Turso read/write token
     - `SYNC_ACCESS_KEY` — a strong passphrase protecting sync API routes on new devices
4. Redeploy. On first load, openLyft prompts for your `SYNC_ACCESS_KEY` (with a fallback to continue in Local-Only Mode).

> **Note on Vercel:** Serverless functions cannot persist local SQLite files across invocations or run persistent background Web Push timers. Set `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN` for persistent sync on Vercel, or host via Docker / Railway / Render if you want local SQLite or background Web Push rest timers.

---

## 2. Render (One-Click Blueprint)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/NathanP278/openLyft)

openLyft ships with [`render.yaml`](../render.yaml) configured for Docker deployment on Render's free tier:

1. Click **Deploy to Render** above.
2. Optionally supply `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, and `SYNC_ACCESS_KEY` during setup (or leave blank for pure offline PWA mode).
3. To use **local SQLite** instead of Turso on Render, upgrade the service to Starter+ and attach a Persistent Disk mounted at `/app/data` with `TURSO_DATABASE_URL=file:/app/data/openlyft.db`.

---

## 3. Railway (One-Click Docker Deploy)

[![Deploy on Railway](https://railway.com/button.svg)](https://railway.com/template?referralCode=&url=https://github.com/NathanP278/openLyft)

openLyft ships with [`railway.json`](../railway.json) and a multi-stage [`Dockerfile`](../Dockerfile):

1. Click **Deploy on Railway** (or **New Project → Deploy from GitHub Repo → `NathanP278/openLyft`**).
2. Choose your sync storage:
   - **Local SQLite:** Attach a Railway Volume mounted at `/app/data` and set `TURSO_DATABASE_URL=file:/app/data/openlyft.db`.
   - **Turso Cloud:** Set `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`.
3. Set `SYNC_ACCESS_KEY` to protect your sync endpoints, and optionally add `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` for background rest-timer push notifications.

---

## 4. Self-Hosting with Docker Compose

Docker Compose is the recommended way to self-host openLyft with persistent local SQLite storage and full Web Push support.

```bash
git clone https://github.com/NathanP278/openLyft.git
cd openLyft
cp .env.example .env
# Edit .env to set SYNC_ACCESS_KEY (and optional Turso / VAPID / openCalory variables)
docker compose up -d --build
```

- openLyft listens on `http://localhost:3000` (override host port via `PORT` in `.env`).
- By default, SQLite persists in `./data/openlyft.db` via the mounted `./data:/app/data` volume.
- To update later:
  ```bash
  git pull
  docker compose up -d --build
  ```

### Running Behind HTTPS (Required for PWA & Web Push)

Browsers require **HTTPS** (or `localhost`) for Service Worker installation, Wake Lock, and Web Push. Put openLyft behind a reverse proxy such as Caddy, Nginx, Traefik, or Tailscale Serve:

**Caddyfile example:**
```caddyfile
lyft.example.com {
    reverse_proxy 127.0.0.1:3000
}
```

When running behind a reverse proxy, set:
```env
OPENLYFT_PUBLIC_ORIGIN=https://lyft.example.com
```
This locks Origin/Referer CSRF validation on sync routes to your canonical domain.

---

## 5. Self-Hosting with Node.js

Requires **Node.js 20+** (Node.js 22 LTS recommended).

```bash
git clone https://github.com/NathanP278/openLyft.git
cd openLyft
npm ci
cp .env.example .env
npm run build
npm start
```

---

## 6. Enabling Background Rest-Timer Web Push

On persistent Node.js / Docker / Railway / Render hosts, openLyft can fire background push notifications when your rest timer finishes even while your phone screen is locked:

1. Generate a VAPID key pair:
   ```bash
   npx web-push generate-vapid-keys
   ```
2. Add the keys to `.env`:
   ```env
   VAPID_PUBLIC_KEY=<your-public-key>
   VAPID_PRIVATE_KEY=<your-private-key>
   VAPID_SUBJECT=mailto:you@example.com
   ```
3. Serve over HTTPS and enable **Rest Timer Push Alerts** in **Settings → Workout & Audio**.

---

## 7. Connecting openSuite (openLyft + openCalory)

openLyft pairs cleanly with its sibling nutrition PWA, [**openCalory**](https://github.com/NathanP278/openCalory), across three progressive tiers:

| Tier | Setup | What Syncs |
| --- | --- | --- |
| **Tier 1 — Shared Turso DB** *(Recommended)* | Point both openLyft and openCalory at the **same** `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN`. | Automatic bidirectional bodyweight sync, training-day summaries, and unit/weight onboarding prefill with zero tombstone collisions (`ol_tombstones`). |
| **Tier 2 — REST Bridge** | Separate databases: set `OPENCALORY_URL` and `OPENCALORY_BRIDGE_KEY` in openLyft (plus `OPENCALORY_ALLOW_PRIVATE_URL=1` for LAN/Docker/Tailscale). | SSRF-guarded server-to-server weight and training-day sync. |
| **Tier 3 — Offline Handoff** | Zero server config required. | JSON/CSV export & deep-link weight handoff between apps. |

For details on upgrading an existing openCalory instance with full `training_days` Diary badges and `source: "openlyft"` support, see [`docs/opensuite-opencalory-pr.md`](opensuite-opencalory-pr.md).

---

## 8. Complete Environment Variable Reference

All variables are optional. See [`.env.example`](../.env.example) for a copy-ready template.

| Variable | Default | Description |
| --- | --- | --- |
| `TURSO_DATABASE_URL` | Local SQLite (`file:./openlyft.db` or `file:/app/data/openlyft.db`) | LibSQL / Turso URL (`libsql://...`) or local SQLite file URL (`file:...`). `DATABASE_URL` is also accepted as an alias. |
| `TURSO_AUTH_TOKEN` | *(unset)* | Auth token for Turso Cloud (`DATABASE_AUTH_TOKEN` also accepted). |
| `SYNC_ACCESS_KEY` | *(unset)* | Optional passphrase protecting `/api/db/sync`, `/api/suite/*`, and `/api/auth/sync-session`. |
| `OPENLYFT_PUBLIC_ORIGIN` | *(auto-detected)* | Canonical HTTPS origin (e.g. `https://lyft.example.com`) for strict Origin/Referer validation behind reverse proxies. |
| `LOCAL_ONLY` / `NEXT_PUBLIC_LOCAL_ONLY` | *(unset)* | Set to `1` or `true` to disable cloud sync server-wide and lock the app into pure offline mode. |
| `OPENCALORY_URL` | *(unset)* | Peer openCalory base URL for Tier 2 REST bridge sync. |
| `OPENCALORY_BRIDGE_KEY` | *(unset)* | Shared secret matching openCalory's bridge key. |
| `OPENCALORY_ALLOW_PRIVATE_URL` | *(unset)* | Set to `1` to allow `OPENCALORY_URL` on private/LAN/localhost addresses (Docker / Tailscale). |
| `OPENSUITE_WEIGHT_SOURCE_OPENLYFT` | *(unset)* | Set to `1` only when sharing a DB with an openCalory instance that accepts `source: "openlyft"` in `weight_logs`. |
| `VAPID_PUBLIC_KEY` | *(unset)* | Web Push VAPID public key (persistent hosts only). |
| `VAPID_PRIVATE_KEY` | *(unset)* | Web Push VAPID private key (persistent hosts only). |
| `VAPID_SUBJECT` | *(unset)* | VAPID contact URI (`mailto:...` or `https://...`). |
| `PUSH_ALLOWED_HOSTS` | *(unset)* | Optional comma-separated allowlist of extra Web Push endpoint hostnames. |
| `PORT` | `3000` | Host port exposed by `docker-compose.yml` and Node server. |
