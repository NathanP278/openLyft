# openLyft

**100% free, open-source, offline-first strength and hypertrophy training PWA.**

Built with Next.js, React, TypeScript, and Dexie (IndexedDB), openLyft gives you full ownership of your training data with Liquid Glass precision, 21-muscle recovery maps, equipment-aware loading math, and optional self-hosted sync—without subscriptions, paywalls, or mandatory accounts.

## Features

- **Offline-First PWA**: All workouts, routines, and metrics live locally in IndexedDB (`openLyftDB` & `openLyftCacheDB`) with an installable service worker, Wake Lock, OLED Pocket Lock, music-safe Web Audio rest/hold timers, and optional self-hosted Web Push.
- **Active Workout Engine**: Collapsible exercise cards, thumb-friendly keypad, unilateral set tracking, live exercise swaps, warm-up ramps, and an active Context Strip.
- **Routines & Scheduling**: Rotation and weekly schedulers, starter programs, routine folders, and live 21-muscle routine heatmaps.
- **Exercise Library & Calisthenics Ladders**: Curated exercise catalog, custom exercises, CC BY-SA 4.0 vector pose illustrations, and calisthenics progression ladders.
- **Progression & Equipment Math**: Tuchscherer RPE 1RM tables, stateless progression engine (%TM waves, RPE caps, assisted progression), bounded-knapsack DP plate solver with condensed deltas, pin-stack snapping, and Gym Profiles.
- **21-Muscle Recovery & Analytics**: ACWR fatigue decay, weekly hard-set landmarks, Rep-Max ladders, unlimited historical Monthly Reports, body metrics tracking, and Canvas PNG share cards.
- **Import, Export & Backup**:
  - **Importers** (with mapping preview): Hevy, Strong, FitNotes (including an offline pure-TypeScript SQLite3 B-tree reader), openGym, and GymMane.
  - **Exporters & Backups**: Formula-safe CSV export, Garmin `.fit` binary export, validated JSON backup/restore, and client-direct WebDAV backup.
- **Optional Self-Hosted Sync & openSuite Bridge**: Sync across devices using local SQLite or Turso (`@libsql/client`), and connect to companion openSuite apps (such as openCalory) through the SSRF-guarded 3-tier bridge.

## Tech Stack

- **Framework**: Next.js 16 (App Router) & React 19
- **Language**: TypeScript 5
- **Styling & UI**: Tailwind CSS v4, Base UI, Lucide Icons, Motion
- **Local Storage & State**: Dexie v4 (IndexedDB), Zustand, Zod
- **Optional Sync Backend**: `@libsql/client` (local SQLite or Turso Cloud)
- **Testing**: Vitest, Testing Library, fast-check, fake-indexeddb

## Getting Started

### Prerequisites

- Node.js 20+ and npm

### Local Development

```bash
git clone https://github.com/NathanP278/openLyft.git
cd openLyft
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### Production Build

```bash
npm run build
npm start
```

### Self-Hosting with Docker

```bash
docker compose up -d --build
```

By default, `docker-compose.yml` exposes port `3000` (configurable via `PORT`) and persists the optional sync SQLite database in `./data/openlyft.db`. You can configure environment variables in a `.env` file:

- `PORT` — Host port to bind (default: `3000`)
- `TURSO_DATABASE_URL` — Local SQLite file path (`file:/app/data/openlyft.db`) or a Turso `libsql://` URL
- `OPENLYFT_LOG_FILE` — Optional path for rotating metadata-only server diagnostics logs (disabled when unset)

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Next.js development server |
| `npm run build` | Create an optimized production build |
| `npm start` | Run the production server |
| `npm run lint` | Run ESLint across the codebase |
| `npm test` | Run the Vitest test suite once |
| `npm run test:watch` | Run Vitest in watch mode |
| `npm run exercise-db:build` | Rebuild the bundled exercise catalog |
| `npm run exercise-art:build` | Rebuild the bundled exercise vector art pack |

## Documentation & Community

- [Contributing Guide](CONTRIBUTING.md)
- [Code of Conduct](CODE_OF_CONDUCT.md)
- [Security Policy](SECURITY.md)
- [Accessibility Statement](ACCESSIBILITY.md)
- [Third-Party Notices](NOTICE.md)
- [Artwork & Dataset Credits](CREDITS.md)

## License

openLyft is free software licensed under the **GNU Affero General Public License v3.0 or later (AGPL-3.0-or-later)**. See [LICENSE](LICENSE) for the full text, and [NOTICE.md](NOTICE.md) and [CREDITS.md](CREDITS.md) for upstream attributions.
