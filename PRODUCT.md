# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary users:** Everyday and dedicated strength/hypertrophy lifters training on the gym floor (phone, often one-handed and under fatigue) and planning splits or reviewing training trends on desktop.
- **Serving spectrum via progressive disclosure:** Starts calm for beginners and general-fitness lifters through the default General Fitness preset, then scales cleanly via opt-in feature modules for intermediate/advanced strength, hypertrophy, powerlifting, and calisthenics lifters.
- **Secondary users:** Privacy-conscious self-hosters and lifters migrating existing workout histories from commercial apps (Hevy, Strong, FitNotes, openGym, GymMane), as well as users pairing openLyft with its sibling nutrition app **openCalory**.

## Product Purpose

openLyft is a 100% free, open-source, offline-first strength and hypertrophy training PWA. It exists to give lifters fast, distraction-free gym-floor logging, reliable progressive-overload tracking, equipment-aware loading math, and 21-muscle recovery insight—with complete ownership of their training data and zero subscriptions, paywalls, or mandatory accounts.

Success means a lifter can start and log a full session in seconds (even in a zero-signal basement gym), see exactly what weight/reps or plates to load next without mental friction, review unlimited historical progress and recovery, and export or self-host their entire history at any time.

## Positioning

Unlike commercial workout trackers that gate analytics, routines, or history behind subscriptions and cloud lock-in, openLyft ships the full progression engine, 900+ offline exercise catalog with 473 vector pose illustrations, bounded-knapsack plate/pin-stack math, 21-muscle ACWR recovery maps, and multi-app importers (including an offline pure-TypeScript FitNotes SQLite reader) completely free under AGPL-3.0, booting straight from local IndexedDB with zero network gate and optional self-hosted sync or sibling **openCalory** integration.

## Operating Context

- **Gym floor (primary mobile scene):** Sweaty hands, one-handed phone use, brief inter-set windows, basement gyms with weak or absent cellular signal, headphones/podcasts playing (audio chimes must respect the silent switch and avoid interrupting media playback), and pocketed phones between sets (Wake Lock + OLED Pocket Lock).
- **Planning & review (mobile + desktop):** Building and adjusting rotation or weekly splits with live 21-muscle volume feedback, checking monthly/quarterly/yearly reports and Rep-Max ladders, logging bodyweight and tape measurements, importing legacy workout histories, and managing gym plate inventories or backups.
- **Self-hosted & companion ecosystem:** Optional Docker deployment (`docker-compose.yml`), local SQLite or Turso (`@libsql/client`) sync, client-direct WebDAV daily backups, and 3-tier **openSuite** handoff/bridge with **openCalory** for bodyweight and training days.

## Capabilities and Constraints

- **Core routes:** Home cockpit (`/`), active workout stage (`/workout`), routines & schedule (`/routines`), progress/stats/recovery/body metrics (`/stats`), exercise library & calisthenics ladders (`/exercises`), and settings (`/settings`).
- **Offline-first storage & zero network boot gate:** All primary data lives in local IndexedDB (`openLyftDB` and `openLyftCacheDB` via Dexie v4) with an installable PWA service worker. Sync, Web Push, and openSuite bridge calls are strictly optional and must never block boot or workout logging.
- **Modular progressive disclosure:** 7 opt-in feature modules (`progression`, `effort`, `equipmentMath`, `unilateral`, `intensifiers`, `recovery`, `calisthenics`) configured via goal presets (`general`, `hypertrophy`, `strength`, `calisthenics`, `power`) or toggled individually in Settings.
- **Domain engines:** Guilt-free rotation queue & weekly calendar scheduler with multi-select exercise picker and per-set routine cards; scientifically audited 256-exercise bodyweight biomechanics engine with transparent `+kg`/`-kg` load tracking; stateless progression engine (%TM waves, double progression, RPE/RIR autoregulation, stall deloads); bounded-knapsack DP plate solver with equipment-first Gym Profiles and pin-stack snapping; 21-muscle ACWR recovery & weekly hard-set landmarks; GitHub-style Month/Quarter/Year training calendar heatmaps; unlimited Monthly/Quarterly/Yearly reports, Rep-Max ladders, and 6-slide 1080×1350 offline Canvas PNG Share Card deck; Garmin `.fit`, formula-safe CSV, JSON, and WebDAV export/backup; Hevy, Strong, FitNotes, openGym, and GymMane importers.
- **Binding scope boundaries (non-goals):**
  - **Web PWA primary:** No separate native iOS/Android rewrite planned.
  - **No nutrition tracking:** Food and macro logging stay strictly in sibling **openCalory**; openLyft only exchanges bodyweight and training-day summaries through the openSuite bridge/handoff.
  - **No commercial paywalls or social noise:** No subscriptions, mandatory accounts, social feeds, guilt-driven streak pressure, or AI coaching hype.
- **Licensing & attribution constraints:** Code is licensed under **GNU AGPL-3.0-or-later** (`LICENSE`). Bundled exercise pose vectors remain **CC BY-SA 4.0** (`CREDITS.md`, `NOTICE.md`); upstream attributions (Workout Guide, Everkinetic, Open Exercise Art, openGym, GymMane, MuscleMap, ExerciseDB v1, openCalory) must be preserved and no proprietary Gym Visual media may be added.

## Brand Commitments

- **Name:** `openLyft` (monogram `oL`, sibling app to `openCalory` in the openSuite family).
- **Voice:** Calm, terse, gym-floor precision—clear action verbs, plain-language defaults, and domain terminology surfaced progressively when opted into. Avoid hype, guilt mechanics, or promotional fluff.
- **Assets:** Bundled monochrome vector exercise pose library (`public/art/`, 473 CC BY-SA 4.0 illustrations) and 21-muscle anatomical body maps (`src/components/muscles/body-map.tsx`).

## Evidence on Hand

- **Live runnable web application:** Next.js 16 App Router (`src/app/`), verified by 68 Vitest test suites (395 tests via `npm test`), ESLint (`npm run lint`), and production build (`npm run build`).
- **Bundled offline datasets & assets:**
  - Exercise catalog (`public/data/`, 900 exercises built via `scripts/build-exercise-catalog.ts`)
  - Vector exercise pose art (`public/art/`, 473 CC BY-SA 4.0 pose packs built via `scripts/build-exercise-art.ts`)
  - PWA icons (`public/icons/icon-192.png`, `public/icons/icon-512.png`) and service worker (`public/sw.js`)
  - Product screenshots (`docs/images/`, captured from the live production app in dark, light, and mobile viewports)
- **Project documentation:** [README.md](README.md), [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md), [CHANGELOG.md](CHANGELOG.md), [DESIGN.md](DESIGN.md), [ACCESSIBILITY.md](ACCESSIBILITY.md), [CREDITS.md](CREDITS.md), [NOTICE.md](NOTICE.md), [SECURITY.md](SECURITY.md), [CONTRIBUTING.md](CONTRIBUTING.md).
- **Explicit absences (do not fabricate):** No customer testimonials, user counts, third-party press quotes, App Store/Play Store listings, or pricing tiers exist.

## Product Principles

1. **Calm by default, deep on demand:** First-run and core logging stay uncluttered; advanced strength, hypertrophy, and calisthenics mechanics unlock cleanly through opt-in modules.
2. **Offline-first, zero-gate reliability:** Every workout action completes instantaneously against local IndexedDB with zero network dependency; cloud sync, WebDAV, and openSuite stay strictly optional.
3. **Gym-floor ergonomics first:** Prioritize one-handed reachability, forgiving touch targets, undoable destructive actions, and instant keyboard/keypad input over visual clutter.
4. **Full user data ownership:** Open formats, lossless import/export, self-hosted sync options, and AGPL-3.0 licensing guarantee zero lock-in.
5. **Respect the openSuite boundary:** Own strength, hypertrophy, recovery, and bodyweight handoff; leave nutrition tracking to **openCalory**.

## Accessibility & Inclusion

- **Target standard:** **WCAG 2.1 Level AA** across all core flows (documented in [ACCESSIBILITY.md](ACCESSIBILITY.md)).
- **Product-specific requirements:**
  - Pinch-to-zoom enabled and readable text contrast in both dark and light themes; never rely on color alone for recovery, PR, or set-completion status.
  - Full keyboard operability (`Tab`/`Shift+Tab`, `Escape`, `Enter`/`Space`, `⌘K`/`Ctrl+K`, and direct numeric typing on the workout keypad) with focus trapping in modals and visible focus indicators (including forced-colors mode).
  - Generous one-handed touch targets (`>= 44px` hit areas on coarse pointers) for gym-floor use under fatigue.
  - Non-audio visual/push alternatives alongside music-safe Web Audio timer chimes, and full `prefers-reduced-motion` support across transitions and exercise animations.
