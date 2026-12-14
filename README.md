<div align="center">

<img src="public/icons/icon-192.png" alt="openLyft logo" width="84" height="84" />

# openLyft

**100% free, open-source, offline-first strength and hypertrophy training PWA.**

Zero subscriptions · Zero paywalls · Zero mandatory accounts · Full data ownership

[![CI](https://github.com/NathanP278/openLyft/actions/workflows/ci.yml/badge.svg)](https://github.com/NathanP278/openLyft/actions/workflows/ci.yml)
[![License: AGPL-3.0](https://img.shields.io/badge/License-AGPL--3.0--or--later-blue.svg)](LICENSE)
[![Next.js 16](https://img.shields.io/badge/Next.js-16-black?logo=next.js)](https://nextjs.org/)
[![React 19](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)](https://react.dev/)
[![TypeScript 5](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![PWA Offline-First](https://img.shields.io/badge/PWA-Offline--First-4caf79)](#offline-first-pwa--gym-floor-ergonomics)

[Features](#features) · [Screenshots](#screenshots) · [One-Click Deploy](#one-click-deployment) · [Run Locally](#how-to-run-locally) · [Self-Hosting](docs/DEPLOYMENT.md) · [openSuite](#opensuite-integration-opencalory) · [Contributing](CONTRIBUTING.md)

<br />

<img src="docs/images/home-desktop.png" alt="openLyft Dashboard Cockpit in Dark Liquid Glass" width="100%" />

</div>

---

## Why openLyft?

Most strength trackers lock routine limits, progression charts, muscle recovery, or workout history behind recurring subscriptions and proprietary clouds. **openLyft** gives you the entire training stack for free under **AGPL-3.0**:

- **Instant & Offline-First:** Boots directly from local IndexedDB (`openLyftDB` & `openLyftCacheDB`) with zero network gate—log workouts reliably in zero-signal basement gyms.
- **Calm by Default, Deep on Demand:** Starts uncluttered with a General Fitness preset, then unlocks 7 modular systems (progression waves, RPE/RIR autoregulation, DP barbell plate math, unilateral L/R tracking, intensifiers, 21-muscle ACWR recovery, and calisthenics ladders) whenever you want them.
- **Complete Data Sovereignty:** Lossless import from Hevy, Strong, FitNotes (including offline pure-TypeScript SQLite reading), openGym, and GymMane; export anytime to CSV, Garmin `.fit`, JSON, or your own WebDAV server.
- **Self-Hostable & Sync-Ready:** Run locally in your browser forever, or deploy on Vercel, Render, Railway, or Docker with local SQLite or Turso Cloud sync.

---

## Screenshots

### Active Workout Stage & Equipment Math
*Barbell plate-per-side DP solver, progression recommendations, transparent bodyweight effective load (`%BW + added kg`), RIR/RPE tracking, and floating rest timer.*

<img src="docs/images/workout-desktop.png" alt="openLyft Active Workout Stage with plate math, bodyweight load engine, and rest timer" width="100%" />

### 21-Muscle ACWR Recovery & Weekly Volume
*Interactive front & back anatomical SVG body maps with fatigue decay, readiness percentages, and per-muscle weekly hard-set targets.*

<img src="docs/images/stats-recovery-desktop.png" alt="openLyft 21-Muscle ACWR Recovery Map and Weekly Volume" width="100%" />

### GitHub-Style Training Calendar & Unlimited Reports

| Month / Quarter / Year Intensity Heatmap | Monthly Reports, 6-Month Trends & PR Feed |
| :---: | :---: |
| <img src="docs/images/stats-calendar-desktop.png" alt="openLyft Quarter Training Calendar Heatmap and Streaks" width="100%" /> | <img src="docs/images/stats-overview-desktop.png" alt="openLyft Monthly Report Overview and Personal Records" width="100%" /> |

### Offline 6-Slide Share Card Deck & Dual-Theme Liquid Glass

| 1080×1350 Offline Canvas PNG Share Cards | Daylight Light Mode Parity |
| :---: | :---: |
| <img src="docs/images/share-card-desktop.png" alt="openLyft 6-Slide Offline Canvas Share Card Deck" width="100%" /> | <img src="docs/images/home-light-desktop.png" alt="openLyft Dashboard in Daylight Light Mode" width="100%" /> |

### Routines, Starter Programs & 900-Exercise Offline Catalog

| Routines, Rotation Queue & Starter Programs | 900+ Exercises & 473 Vector Pose Illustrations |
| :---: | :---: |
| <img src="docs/images/routines-desktop.png" alt="openLyft Routines and Rotation Scheduler" width="100%" /> | <img src="docs/images/exercises-desktop.png" alt="openLyft Offline Exercise Library with CC BY-SA Vector Pose Art" width="100%" /> |

### Built for One-Handed Gym-Floor Mobile Use

| Home Cockpit | Active Workout Stage | 21-Muscle Recovery |
| :---: | :---: | :---: |
| <img src="docs/images/mobile-home.png" alt="openLyft Mobile Home Cockpit" width="260" /> | <img src="docs/images/mobile-workout.png" alt="openLyft Mobile Active Workout" width="260" /> | <img src="docs/images/mobile-recovery.png" alt="openLyft Mobile Muscle Recovery Map" width="260" /> |

---

## Features

### Active Workout Engine
- **Fast Gym-Floor Logging:** Collapsible exercise cards, tap-to-copy `PREV` sets, thumb-friendly 3×4 numeric keypad (`±` steppers, instant `kg`/`lb` toggle, `1p / 2p / 3p` barbell plate shortcuts), and full physical keyboard entry.
- **Advanced Set Types & Intensifiers:** Warm-up ramps, drop sets, rest-pause / myo-reps, cluster sets, failure sets (`0`-rep attempts), tempo cues, lengthened partials, and superset / jump-set grouping.
- **Unilateral & Live Swaps:** Independent Left/Right set logging with automatic switch-sides countdown timers, paired-dumbbell `2×` load toggle, and mid-session exercise swaps without losing history.
- **Bodyweight Biomechanics Engine:** Scientifically audited 256-exercise bodyweight classification with accurate `%BW` load factors, transparent `+kg` / `-kg` assisted load display, per-exercise percentage overrides, and snapshotted effective load across volume, e1RM, and PR analytics.
- **Flexible Session Editing:** Pause/resume clock, finish-date/time editor (supporting overnight & DST-safe sessions), and reopen completed workouts anytime.

### Routines, Scheduling & Equipment Math
- **Guilt-Free Scheduling:** Switch between a rolling **Rotation Queue** (never punishes missed days) or a **Weekly Calendar Plan**, with routine folders, multi-select exercise picker, workout-style per-set targets, and live 21-muscle routine heatmaps.
- **6 Built-In Starter Programs:** Full Body 3-Day, Upper / Lower 4-Day, Push / Pull / Legs, StrongLifts 5×5, 5/3/1 Wave, and Calisthenics Levels 1–5.
- **Stateless Progression Engine:** Linear, Greyskull, double progression, volume progression, `%TM` wave blocks, RPE/RIR effort caps, Tuchscherer RPE e1RM tables, and automatic stall deload cues.
- **Gym Profiles & Plate Math:** Per-gym equipment availability filters, bounded-knapsack DP barbell plate solver with condensed load/unload deltas, custom dumbbell racks, and machine pin-stack snapping.

### Exercise Library & Calisthenics Ladders
- **900 Offline Exercises:** Bundled compressed catalog (`~100 KB` gzipped) with primary/secondary muscle mappings, equipment filters, instructions, favorites, pinned notes, and custom exercise creation with compressed progress/reference photos.
- **473 CC BY-SA 4.0 Vector Pose Packs:** Crisp monochrome animated 2-frame SVG illustrations tinted dynamically to match dark and light themes—zero proprietary media.
- **31-Step Calisthenics Ladders:** Built-in bodyweight skill progressions (push-ups, pull-ups, dips, rows, squats, handstands, levers, planche) and timed isometric hold clocks.

### Analytics, Recovery & Share Cards
- **21-Muscle ACWR Recovery:** Interactive front/back SVG anatomy maps showing muscle readiness %, hours to full recovery, weekly hard-set landmarks, and untrained muscle highlights.
- **GitHub-Style Calendar Heatmaps:** Month, Quarter, and Year contribution matrices with 4 intensity tiers, logged rest days, active weekly streaks, and full keyboard arrow navigation.
- **Unlimited Historical Reports:** Month, Quarter, and Year reports with period-over-period deltas, 6-month trend bars, Rep-Max ladders, Main Exercises e1RM charts, and bodyweight + 14-point tape measurement tracking.
- **6-Slide Offline Share Card Deck:** Swipeable 1080×1350 PNG recap and period cards rendered 100% locally via HTML Canvas (Dark, Light, and Transparent modes) with BodyMap compositing, native Web Share, PNG download, and clipboard copy.

### Offline-First PWA & Gym-Floor Ergonomics
- **Zero-Network Reliability:** Installable Service Worker (`public/sw.js`), Screen Wake Lock, OLED Pocket Lock (prevents accidental pocket taps), and music-safe Web Audio chimes that respect your device's silent switch without interrupting podcasts or Spotify.
- **Optional Background Web Push:** Self-hosted VAPID push notifications alert you when rest timers finish even while your phone screen is locked.
- **Keyboard & Accessibility:** WCAG 2.1 Level AA target, `⌘K` / `Ctrl+K` Command Palette, `UndoToast` (`Ctrl/⌘+Z`) on all destructive actions, and full `prefers-reduced-motion` support.

### Import, Export & Backups
- **Guided Importers (with exercise mapping preview):** Hevy CSV, Strong CSV, FitNotes (CSV + offline pure-TypeScript `.fitnotes` SQLite3 B-tree reader), openGym, and GymMane.
- **Exporters & Backups:** Formula-injection-safe CSV, Garmin `.fit` binary export, Zod-validated JSON full backup/restore, shareable routine JSON import/export, and client-direct WebDAV backups.

---

## One-Click Deployment

openLyft runs **100% offline-first out of the box** on any host with zero required environment variables. Add optional **Turso** or **local SQLite** credentials anytime to unlock multi-device cloud sync.

| Platform | Deploy | Notes |
| --- | --- | --- |
| **Vercel** | [![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FNathanP278%2FopenLyft&project-name=openlyft&repository-name=openlyft) | Instant HTTPS PWA. Add `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN` for multi-device sync (serverless; Web Push requires a persistent host). |
| **Render** | [![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/NathanP278/openLyft) | Uses [`render.yaml`](render.yaml) + `Dockerfile` on Render's free tier. Supports Turso sync or persistent disk (`/app/data`) + Web Push. |
| **Railway** | [![Deploy on Railway](https://railway.com/button.svg)](https://railway.com/template?referralCode=&url=https://github.com/NathanP278/openLyft) | Uses [`railway.json`](railway.json) + `Dockerfile`. Attach a Volume at `/app/data` for local SQLite or connect Turso Cloud + Web Push. |
| **Docker Compose** | `docker compose up -d --build` | Recommended self-hosted setup with persistent `./data/openlyft.db` SQLite volume and full Web Push support. |

> See the complete **[Deployment & Self-Hosting Guide](docs/DEPLOYMENT.md)** for Caddy/Nginx HTTPS reverse proxies, Turso Cloud setup, VAPID Web Push keys, and openSuite configuration.

---

## How to Run Locally

### Prerequisites
- **Node.js 20+** (Node.js 22 LTS recommended) and **npm**
- **Git** (or **Docker** for containerized self-hosting)

### 1. Local Development

```bash
git clone https://github.com/NathanP278/openLyft.git
cd openLyft
npm install
npm run dev
```

Open **[http://localhost:3000](http://localhost:3000)** in your browser. No `.env` file or database setup is required—everything runs locally in IndexedDB immediately.

### 2. Production Build (Node.js)

```bash
npm ci
npm run build
npm start
```

### 3. Self-Host with Docker Compose

```bash
git clone https://github.com/NathanP278/openLyft.git
cd openLyft
cp .env.example .env
# Optional: edit .env to configure SYNC_ACCESS_KEY, Turso, VAPID keys, or PORT
docker compose up -d --build
```

openLyft will be available at `http://localhost:3000` (configurable via `PORT`) with persistent local SQLite sync data stored in `./data/openlyft.db`.

### 4. Installing as a Mobile / Desktop PWA

Once hosted over **HTTPS** (or `localhost`):
- **iOS (Safari):** Tap **Share → Add to Home Screen**.
- **Android (Chrome / Brave):** Tap **Menu → Install app** (or the install banner).
- **Desktop (Chrome / Edge):** Click the **Install** icon in the address bar.

---

## Configuration (Environment Variables)

All environment variables are **optional**. Copy [`.env.example`](.env.example) to `.env` to enable cloud sync, passphrase protection, Web Push, or openSuite integration:

| Variable | Description |
| --- | --- |
| `TURSO_DATABASE_URL` | Turso `libsql://...` URL or local SQLite file path (e.g. `file:/app/data/openlyft.db`). `DATABASE_URL` is also supported. |
| `TURSO_AUTH_TOKEN` | Auth token for Turso Cloud (`DATABASE_AUTH_TOKEN` also supported). |
| `SYNC_ACCESS_KEY` | Optional passphrase protecting `/api/db/sync`, `/api/suite/*`, and `/api/auth/sync-session` on new devices. |
| `OPENLYFT_PUBLIC_ORIGIN` | Canonical HTTPS origin (e.g. `https://lyft.example.com`) for strict Origin/Referer CSRF checks behind reverse proxies. |
| `LOCAL_ONLY` / `NEXT_PUBLIC_LOCAL_ONLY` | Set to `1` or `true` to disable cloud sync server-wide and lock pure Local-Only Mode. |
| `OPENCALORY_URL` / `OPENCALORY_BRIDGE_KEY` | Peer URL and shared key for Tier 2 REST bridge sync with a separate openCalory instance. |
| `OPENCALORY_ALLOW_PRIVATE_URL` | Set to `1` to allow `OPENCALORY_URL` on private/LAN/localhost networks (Docker / Tailscale). |
| `OPENSUITE_WEIGHT_SOURCE_OPENLYFT` | Set to `1` only if your shared openCalory DB accepts `source: "openlyft"` in `weight_logs`. |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` | VAPID credentials for background rest-timer Web Push notifications (`npx web-push generate-vapid-keys`). |
| `PUSH_ALLOWED_HOSTS` | Optional comma-separated allowlist of extra Web Push endpoint hostnames. |
| `PORT` | Host port exposed by `docker-compose.yml` (default: `3000`). |

---

## openSuite Integration (`openCalory`)

openLyft stays focused on strength, hypertrophy, and recovery, while nutrition and macro tracking live in its sibling open-source PWA, [**openCalory**](https://github.com/NathanP278/openCalory). They integrate across three optional tiers:

1. **Tier 1 — Shared Turso Database *(Recommended)*:** Point both apps at the same `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN` for zero-config bidirectional bodyweight sync, training-day summaries, and onboarding hints (tombstone-isolated via `ol_tombstones`).
2. **Tier 2 — SSRF-Guarded REST Bridge:** Connect separate databases via `OPENCALORY_URL` + `OPENCALORY_BRIDGE_KEY`.
3. **Tier 3 — Offline Handoff:** Zero-server JSON/CSV import/export and deep-link weigh-in handoff.

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#7-connecting-opensuite-openlyft--opencalory) and [docs/opensuite-opencalory-pr.md](docs/opensuite-opencalory-pr.md) for setup details.

---

## Tech Stack & Scripts

- **Framework:** Next.js 16 (App Router, Turbopack) & React 19
- **Language:** TypeScript 5 (strict)
- **Styling & UI:** Tailwind CSS v4, `@base-ui/react`, Lucide Icons, Motion (Two-Tier Liquid Glass — see [DESIGN.md](DESIGN.md))
- **Local-First Storage & Validation:** Dexie v4 (IndexedDB), Zustand, Zod v4
- **Optional Sync Backend:** `@libsql/client` (local SQLite or Turso Cloud)
- **Testing:** Vitest, Testing Library, fast-check, fake-indexeddb (68 test suites / 395 tests)

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Next.js development server (`http://localhost:3000`) |
| `npm run build` | Build the optimized production bundle |
| `npm start` | Start the production Next.js server |
| `npm run lint` | Run ESLint across the codebase |
| `npm test` | Run the full Vitest test suite once |
| `npm run test:watch` | Run Vitest in interactive watch mode |
| `npm run exercise-db:build` | Rebuild the compressed 900-exercise catalog (`public/data/exercises-v1.json.gz`) |
| `npm run exercise-art:build` | Rebuild the 473 CC BY-SA 4.0 vector pose art packs (`public/art/` & `public/data/exercise-art-pack.json.gz`) |

---

## Documentation & Community

- [Deployment & Self-Hosting Guide](docs/DEPLOYMENT.md) — Vercel, Render, Railway, Docker Compose, HTTPS, Turso, Web Push, and openSuite
- [Changelog](CHANGELOG.md) — Release history
- [Design System](DESIGN.md) — Two-Tier Liquid Glass tokens, typography, and component architecture
- [Product Principles](PRODUCT.md) — Product scope, progressive disclosure, and non-goals
- [Contributing Guide](CONTRIBUTING.md) — Local dev workflow, verification checklist, and asset hygiene rules
- [Code of Conduct](CODE_OF_CONDUCT.md) — Community standards
- [Security Policy](SECURITY.md) — Private vulnerability reporting and security architecture
- [Accessibility Statement](ACCESSIBILITY.md) — WCAG 2.1 Level AA commitments
- [Third-Party Notices](NOTICE.md) & [Artwork & Dataset Credits](CREDITS.md) — Verbatim licenses and upstream attributions

---

## License & Attribution

- **Source Code:** Licensed under the **GNU Affero General Public License v3.0 or later (`AGPL-3.0-or-later`)**. See [LICENSE](LICENSE) for the full text.
- **Exercise Vector Illustrations:** The 473 monochrome SVG pose illustrations in `public/art/` remain licensed under **[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)** (sourced from Workout Guide, Everkinetic, and Open Exercise Art).
- **Upstream Projects & Datasets:** Full attributions and verbatim MIT/GPL/AGPL notices for openGym, GymMane, MuscleMap, ExerciseDB v1, and openCalory are documented in [NOTICE.md](NOTICE.md) and [CREDITS.md](CREDITS.md).
