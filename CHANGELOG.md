# Changelog

All notable changes to **openLyft** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.7.2] — 2026-12-22

Delivers a 100% offline-first PWA architecture (`sw.js` v2 + build-time precache manifest + Offline Vault settings), near-instant `0ms` returning boot & stale-while-revalidate navigation, batched IndexedDB dashboard/workout queries, Lie-Fi network hardening, and native-app UI polish by disabling accidental text selection across chrome.

### Added

- **100% Offline-First PWA Architecture (`public/sw.js`, `scripts/build-sw-precache.ts`, `src/lib/pwa/precache-manifest.ts`, `src/app/sw-manifest.json/route.ts`):**
  - Added a post-build precache manifest generator (`public/sw-precache-manifest.json`, gitignored) and dynamic `GET /sw-manifest.json` route enumerating all 7 routes, core assets, and static Next.js build chunks with a config-aware `buildId`.
  - Upgraded Service Worker to `v2` with isolated versioned caches (`openlyft-shell-v2`, `openlyft-rsc-v2`, `openlyft-art-v2`), atomic build-version swaps, captive-portal HTML/asset poisoning guards, query-parameter route normalization, CSS/HTML subresource discovery, and `WARM_OFFLINE_CACHE` / `GET_OFFLINE_STATUS` messaging.
  - Upgraded `src/app/manifest.ts` and `next.config.ts` with `id`, `scope`, `display_override`, maskable 512px icon, app shortcuts, and `Cache-Control: no-cache` headers for `/sw.js`, `/sw-manifest.json`, and `/manifest.webmanifest`.
- **Offline Readiness Engine & Vault UI (`src/lib/pwa/offline-readiness.ts`, `src/components/settings/offline-art-panel.tsx`, `src/components/shell/pwa-register.tsx`):**
  - Added persistent storage requests (`navigator.storage.persist()`), Service Worker cache health inspection, `beforeinstallprompt` install support, automatic chunk-error recovery, and an upgraded Settings **Offline Vault & Exercise Art** panel with one-tap full offline vault warming.

### Changed

- **Instant `0ms` Boot Screen & Stale-While-Revalidate Navigation (`src/components/shell/app-boot-gate.tsx`, `src/app/boot-splash.css`, `public/sw.js`):**
  - Eliminated artificial splash hold (`MIN_HOLD_MS = 0`, `CONFIRM_MS = 35/20`, `EXIT_MS = 120/60`, `FETCH_TIMEOUT_MS = 1200`) with optimistic `0ms` launch for returning, offline, and Local-Only devices while silently rechecking auth in the background.
  - Switched HTML route navigations in `sw.js` to `0ms` stale-while-revalidate with `1000ms` Lie-Fi network timeouts, and reduced idle catalog warm-up delay in `AppShell` from `1500ms` to `200ms`.
- **Batched IndexedDB Queries & Faster Workout Floor (`src/app/page.tsx`, `src/components/workout/workout-stage.tsx`):**
  - Collapsed 10 separate `useLiveQuery` subscriptions on Home into a single parallel `Promise.all` transaction with in-memory `todayRestEntry` derivation.
  - Batched 5 reference `useLiveQuery` calls in `WorkoutStage` and consolidated `combinedCatalog` + `catalogById` into a single pass.
- **Native-App UI Feel (`src/app/globals.css`):**
  - Disabled accidental UI text selection globally (`user-select: none` on `html, body`) while preserving text selection inside inputs, textareas, `[contenteditable]`, `pre`, and `code`.

### Fixed

- **Offline & Lie-Fi Hardening (`src/lib/exercises/catalog-client.ts`, `src/lib/db/cloud-sync.ts`, `src/lib/suite/auto-sync.ts`, `src/components/settings/modules-panel.tsx`, `src/lib/backup/webdav.ts`):**
  - Added `0ms` offline catalog fast-path (skipping doomed offline `/art/*.json` fetches), immediate offline dirty-flagging with `10s`/`15s` `AbortController` timeouts on cloud sync and WebDAV backups, and `5s` timeouts with `online` auto-reprobe on suite/push status checks.
- **Workout Wake Lock Thrashing (`src/components/workout/workout-stage.tsx`):**
  - Narrowed Wake Lock effect dependencies to `[hasActiveDraft, ...]` instead of re-acquiring on every set/draft mutation.
- **Service Worker Unmount Safety (`src/components/shell/pwa-register.tsx`):**
  - Guarded `navigator.serviceWorker` access and listener cleanup on insecure origins and test environments.

## [0.7.1] — 2026-12-21

Adds **Neck** (`neck`) as the 22nd trainable muscle across the entire anatomy map, recovery engine, catalog, import/export pipelines, and UI, along with 17 curated neck exercises and edge-case fixes for non-bodyweight equipment labels, Garmin `.fit` classification, and recovery panel selection.

### Added

- **22-Muscle Model with Neck (`MUSCLES_22`, `src/types/exercise.ts`, `src/lib/muscles/`):**
  - Added `'neck'` to `MUSCLES_22`, `MUSCLE_METADATA` (`label: 'Neck'`, `region: 'pull'`, `weeklyTargetSets: 6`, `recoveryHalfLifeHours: 24`, `isMinor: true`), `MUSCLE_REGIONS.pull`, and `RADAR_AXES` (`back`).
  - Promoted `neck` out of `INERT_BODY_PARTS` so existing front and back SVG contours render as an interactive, heat-mapped muscle on both male and female silhouettes across `<BodyMap />` and share-card Canvas exports.
- **17 Curated Neck Exercises & Biomechanics (`public/data/exercises-v1.json.gz`, `public/data/catalog-manifest.json`, `src/lib/training/bodyweight-biomechanics.ts`):**
  - Added 17 neck exercises spanning plate, neck harness, cable, resistance band, dumbbell (`dbLoadDefault: 'total'`), 4-way machine, bodyweight, isometric hold, and wrestler's neck bridge (917 total exercises, zero name/alias collisions, refreshed manifest checksum).
  - Added de Leva (1996) bodyweight load entries for supine/prone/side-lying bodyweight neck lifts (~8% BW) and neck bridge (~55% BW), with `isometric-neck-hold` excluded from rep-tonnage.
- **Import / Export & Unilateral Support:**
  - Added FitNotes CSV export (`'Neck'`), Garmin `.fit` export (`26`), CSV/FitNotes import hints (`neck`, `neck flexors`, `neck extensors`, `cervical`, `sternocleidomastoid`, `splenius`), `'harness'` / `'neck harness'` equipment matching, and unilateral detection for lateral/side-lying neck lifts.

### Fixed

- **Non-Bodyweight Equipment Labels (`src/lib/exercises/format.ts`, `set-row.tsx`, `workout-detail-sheet.tsx`, `exercise-detail-sheet.tsx`, `session-metrics.ts`):**
  - Added `isBodyweightEquipment(equipment)` so `band` and `other` (plate/harness) exercises logged without external weight render as `N reps` / `Unweighted` instead of `"BW × N"` / `"Bodyweight"`.
- **Garmin `.fit` Neck Curl Classification (`src/lib/export/fit-export.ts`):**
  - Prevented `/curl/` from hijacking neck curls into Bicep Curl (`7`) by matching neck lifts (excluding behind-neck pulldowns/presses) to `26`.
- **Recovery Panel Minor Muscle Selection (`src/components/stats/muscle-recovery-panel.tsx`):**
  - Tapping a minor or unranked muscle like Neck on the `<BodyMap />` while `Show all` is collapsed now immediately reveals and highlights its recovery card in the grid.

### Changed

- Updated analytics, recovery, routine muscle maps, Zod backup schemas, UI filters/pickers, metadata copy, tests, and `README.md` from `MUSCLES_21` / `21-muscle` to `MUSCLES_22` / `22-muscle`.

## [0.7.0] — 2026-12-21

Major workout-floor ergonomics and history release introducing a dedicated Hevy-style **Sessions** feed with 21-muscle granularity, automatic unilateral L/R tracking, an audible non-overtime editable rest timer, reliable unconditional set-type controls across active workouts and routines, compact drag/arrow exercise reordering, routine exercise replacement, and a dark-mode-safe post-workout streak flame badge.

### Added

- **Hevy-Style Sessions Feed (`src/app/sessions/page.tsx`, `src/components/sessions/`, `src/lib/sessions/session-metrics.ts`):**
  - Added a dedicated `/sessions` feed page with reverse-chronological session preview cards displaying KPIs, vs. last-time volume delta pills, 21-muscle horizontal split bars paired with a compact `BodyMap`, clamped session notes, exercise preview rows with best-set & PR badges, and quick actions (`Repeat`, `Share Recap`, `Edit`, `Delete`).
  - Added `SessionFiltersBar` with search (workout/exercise/note), `All` / `PRs Only` toggle, **21-muscle granular filter** (matching both primary and secondary worked muscles), and routine filtering with 20-card pagination.
  - Added single-set Volume PR tracking (`isPrVolume`) in `computeExerciseHistory` and upgraded `WorkoutDetailSheet` with 21-muscle horizontal split bars (`Show N more` / `Show less`), exercise art & notes, zebra-striped `SET / WEIGHT & REPS` rows with inline `@ RPE` / `@ RIR`, `Weight` / `Volume` / `1RM` PR medals, violet `Superset` / `Jump Set` pills, and historical `Share Recap` parity across `/sessions` and `/stats`.
- **Shared Workout & Routine Primitives (`src/components/workout/`):**
  - Added `SetOptionsSheet` (all 6 set types — `Normal`, `Warmup (W)`, `Drop (D)`, `Failure (F)`, `Rest-Pause (RP)`, `Cluster (C)` — plus Duplicate, Move Up/Down, Delete Set) shared by active workouts and routine editing without any hidden Settings gating.
  - Added `ExerciseReorderSheet` (`motion/react` `Reorder.Group` with `layoutScroll` + accessible Up/Down controls) shared by active workouts and routine editing, plus a **Replace Exercise** button on every routine slot handling rep ↔ hold conversions cleanly.
  - Added `RestDurationPicker` (`Off`, `30s`–`5m` presets + custom minutes/seconds) wired to both `ExerciseCard`'s rest chip and the active `RestBar`.
- **Automatic Unilateral Tracking (`src/lib/training/unilateral.ts`):**
  - Single-side exercises (`eachSideDefault` or single-side name patterns) now automatically initialize with `L/R` sets across routines, freestyle adds, muscle-picker workouts, and mid-workout swaps, alongside an on-card `L/R` toggle that preserves already-completed sets and remembers per-exercise overrides.

### Changed

- **Navigation & Streamlined Dashboard (`src/components/shell/`, `src/app/page.tsx`):**
  - Removed `Recent Sessions` from the Dashboard and rebalanced the Home bento layout with a `"View Sessions"` link; removed the 60-session cap on Dashboard Weekly Streak calculation.
  - Updated mobile bottom navigation to `Home · Sessions · [+] · Routines · Stats`, added a 1-tap `Exercises` button beside `Settings` in the mobile top header, and added `Sessions` to the desktop sidebar, `ROUTE_ORDER`, and Command Palette.
- **Audible, Non-Overtime Rest Timer & Safari Audio Hardening (`src/lib/pwa/timer-store.ts`, `src/lib/pwa/sound.ts`, `src/components/workout/rest-bar.tsx`, `src/components/shell/app-shell.tsx`):**
  - Switched default rest chimes to bypass silent mode using `'transient'` audio session (ducking Spotify/Apple Music without pausing), recovered Safari `'interrupted'` `AudioContext` states with gesture-time silent-buffer unlock, removed the 2.5s late-chime cutoff, and added off-`/workout` background timer expiry chimes in `AppShell`.
  - Eliminated `+overtime` display across `RestBar`, `PocketLock`, `LiveSessionPill`, and `DesktopTopBar`; timers now display `"Rest complete · 0:00"` and auto-clear cleanly, with accurate `holdEndsAt` / `Hold` label persistence when adjusting hold timers.
- **Routine Per-Set Types & Divergence Integrity (`src/types/workout.ts`, `src/lib/db/backup.ts`, `src/lib/routines/divergence.ts`):**
  - Added additive, backward-compatible `RoutineSetTarget.type?: SetType` across routines, backups, `startWorkoutFromRoutine`, `buildRoutineFromSession`, and `buildUpdatedRoutineFromDraft` (preserving per-set types and coalesced swap set counts when updating a routine post-workout).
- **Unified Dumbbell `ea`, Timed Hold & Recap Parity (`src/lib/analytics/workout-recap.ts`, `src/lib/sessions/session-metrics.ts`):**
  - Unified `dbLoadSnapshot === 'each'` display (`20 kg ea × 10`), weighted timed-hold display, unilateral `L + R` set volume PR calculations, and chronological historical `Share Recap` anchoring.

### Fixed

- **Post-Workout Weekly Streak Fire Badge (`src/components/share/streak-flame-badge.tsx`, `src/components/workout/workout-recap-sheet.tsx`, `src/lib/analytics/share-cards.ts`):**
  - Rebuilt `StreakFlameBadge` without CSS `drop-shadow` inside the `ShareDeckShell` scroll-snap layer, using unique `useId()` SVG `<linearGradient>` fills, explicit dimensions, high-contrast HTML numeric overlay across `dark`/`light`/`transparent` themes, and explicit per-theme milestone progress bar tracks.
- **Active Workout Mobile Hitboxes & Stacked Dialog Accessibility (`src/components/workout/set-row.tsx`, `src/components/workout/workout-detail-sheet.tsx`, `src/app/sessions/page.tsx`, `src/app/stats/page.tsx`):**
  - Fixed mobile set-row `.touch-target::after` overlap by widening the SET column and mounting `SetOptionsSheet` via portal; fixed stacked `ExerciseDetailSheet` over `WorkoutDetailSheet` focus-trap and `Escape` handling on both `/sessions` and `/stats`.

## [0.6.5] — 2026-12-15

Comprehensive codebase-wide performance overhaul delivering **8.35× faster pure-compute throughput** (with individual hot paths up to **119.4× faster**), verified with deterministic Fast Anything v3 profiling, per-call replay, fuzzing, and 95%-CI benchmarks, alongside zero-rerender workout clock isolation and batched IndexedDB materialization.

### Added

- **Deterministic Benchmark & Profiling Harness (`fast.toml`, `scripts/bench/`, `package.json`):**
  - Added 6 deterministic Fast Anything v3 workloads (`full-app`, `catalog-search`, `analytics`, `recovery`, `import-export`, `plates-progression`) backed by the real 900+ exercise catalog and a seeded 420-session multi-year workout fixture.
  - Added `npm run bench` (in-process median timings across 13 subsystems) and `npm run bench:full` scripts.

### Changed

- **Search, Import & Export Engines (`src/lib/exercises/`, `src/lib/import/`, `src/lib/export/`):**
  - **Import Exercise Matcher (119.4× faster):** Replaced quadratic token-set scoring with a `WeakMap`-cached inverted token posting index and reusable `Int32Array` overlap counters, plus per-batch source-name memoization.
  - **Exercise Catalog Search (18.9× faster):** Added `WeakMap`-cached per-catalog/per-exercise indexes, pre-sorted integer `nameRank` (eliminating `localeCompare` in hot loops), lazy bigram/character posting lists, and O(N) bucket sorting for empty queries.
  - **CSV, SQLite & FIT Pipelines (2.1×–2.6× faster):** Rewrote `parseDelimitedRows` as a slice-based RFC-4180 scanner, hoisted `parseFlexibleDate` regexes, added 1–4 byte SMI fast paths to `sqlite-reader` avoiding `BigInt` allocations, switched Garmin `.FIT` encoding to a single growable `Uint8Array`, and streamlined CSV row serialization.
  - **Batched Import Persistence (`src/lib/workout/training-days.ts`, `src/lib/import/commit-import.ts`):** Added batched `materializeTrainingDays` (replacing N sequential IndexedDB queries/puts with a single bulk read + transaction) and `WeakMap`-cached duplicate workout detection.
- **Analytics, Recovery & Training Math (`src/lib/analytics/`, `src/lib/training/`, `src/lib/muscles/`, `src/lib/routines/`, `src/lib/workout/`):**
  - **Live PR Detection (34.1× faster) & Main Exercises (24.0× faster):** Added `WeakMap`-cached prior-history and per-session exercise summary indexes turning per-set live PR checks during active workouts into O(1) lookups and eliminating O(E × S log S) rescans.
  - **Plate Solver (19.6× faster) & Effort Lookup:** Upgraded `solvePlates` to typed-array parent-pointer DP with `WeakMap` + signature-LRU full-inventory caching for O(1) repeated solves, zero-allocation `snapToEquipment`, 2-pointer `plateDelta`, and flattened `Float64Array(96)` Tuchscherer RPE lookup.
  - **21-Muscle Recovery (9.4× faster), Distribution & Routine Maps (3.0× faster):** Vectorized muscle aggregation onto flat `Float64Array(21)` buffers and 21-bit bitmasks, skipped 90-day e1RM anchor scans when recent sets already carry explicit RIR, and eliminated intermediate `Set`/object allocations.
  - **Progression, Reports, Recaps & Streaks (2.4×–7.0× faster):** Added `WeakMap`-indexed history in `extractExerciseHistory` and `findLastExerciseSets`, single-pass period/6-month bucketing in `monthly-report` and `period-prs`, target-exercise filtering in `workout-recap`, and pure-arithmetic Howard Hinnant `isoToEpochDays` streak calculations.
- **Active Workout UI & IndexedDB Queries (`src/components/workout/`, `src/app/page.tsx`):**
  - Isolated the 1-second workout elapsed clock into `LiveElapsedClock` inside `WorkoutStageHeader`, eliminating 60 full-tree `WorkoutStage` re-renders per minute during active workouts.
  - Replaced full-table `db.weightLogs.toArray()` + sort on the Home dashboard with an indexed `db.weightLogs.orderBy('date').reverse().first()` query and removed redundant history sorting in `buildPrevHintsMap`.

## [0.6.3] — 2026-12-15

Comprehensive motion architecture overhaul delivering asymmetric Operate-mode physics, zero-rerender 60fps gauges, reduced-motion fidelity, and unified sheet/navigation transitions across the entire app.

### Added

- **Operate-Mode Motion Primitives & Reduced-Motion Invariants (`src/lib/motion.ts`, `src/app/globals.css`, `src/lib/__tests__/motion.test.ts`):**
  - Added calibrated springs (`SPRING_SNAPPY`, `SPRING_PILL`, `SPRING_SHEET`), exponential arrival (`EASE_OUT_EXPO`), and fast exit (`EASE_EXIT`) curves alongside reduced-motion-safe variant factories (`OVERLAY_BACKDROP_VARIANTS`, `SHEET_PANEL_VARIANTS`, `DIALOG_PANEL_VARIANTS`, `POPOVER_VARIANTS`, `FLOATING_BAR_VARIANTS`, `TAB_PANEL_VARIANTS`, `STEP_PANEL_VARIANTS`, `PR_BANNER_VARIANTS`) that eliminate exit teleport jumps under `prefers-reduced-motion: reduce`.
  - Added `usePillLayoutId()` so shared-element tab/navigation pills glide smoothly in normal motion and switch cleanly in place under reduced motion.
  - Added compositor-only `@keyframes set-lock-sweep`, `live-dot-pulse`, `.bar-chart-rect` GPU `scaleY` transitions, `.bm-muscle-layer path` fill transitions, `scrollbar-gutter: stable`, and automated Vitest regression coverage enforcing asymmetric timing, reduced-motion purity, and zero `transition-all` usage.
- **Tactile Set-Completion Detent & 60fps Workout Gauges (`src/components/workout/`):**
  - Engineered immediate frame-1 set completion via synchronous optimistic draft updates in `WorkoutStage` before IndexedDB persistence, paired with a unified emerald color/border detent, spring press, SVG checkmark path draw, and compositor-only lock sweep in `SetRow`.
  - Upgraded `RestBar` and `PocketLock` progress indicators to 60fps `requestAnimationFrame` DOM-ref sweeps with zero React re-renders, and added animated presence to `livePrToast`, `LiveSessionPill`, `PocketLock`, and `ExerciseCard` Notes.

### Changed

- **Unified Asymmetric Overlay Physics (All 19 Sheets & Dialogs):** Added missing `<AnimatePresence>` transitions to `ShareCardCarousel`, `WorkoutDetailSheet`, `ExerciseDetailSheet`, `ExercisePickerSheet`, `RoutineEditorSheet`, `GymProfileSheet`, `ImportWizardSheet`, and `PhotoLightbox`, and upgraded all remaining modals/sheets (`CommandPalette`, `UndoToast`, `StartWorkoutSheet`, `FinishSheet`, `KeypadSheet`, `WorkoutRecapSheet`, `CustomExerciseSheet`, `MuscleDistributionSheet`, `MuscleFocusDialog`, `ActiveSessionConflictDialog`, `OnboardingWizard`) to fast asymmetric exits.
- **Navigation, Segmented Controls & Data Visualization Continuity:** Added shared-element `usePillLayoutId` indicators across `DesktopSidebar`, `BottomNav`, `Stats`, `Exercises`, `MuscleRecoveryPanel`, `GymCalendarPanel`, `MonthlyReportView`, `ScheduleSwitcher`, `BodyMetricsPanel`, and `ExerciseDetailSheet`; isolated `truncate` to inner text spans and locked consistent tab font weights to eliminate pill clipping and width jitter; replaced `transition-all` width animation in `ShareDeckShell` with compositor-only `scale-x` transitions; and upgraded `GlassSwitch` thumb easing.

## [0.6.2] — 2026-12-15

Responsive layout, visual density, and data-visualization polish across every primary screen, accompanied by refreshed desktop and mobile README screenshots.

### Added

- **Dashboard Top Muscles Breakdown (`src/app/page.tsx`):** Added an interactive 7-day **Top Muscles** bar breakdown alongside the Home `BodyMap`, stretched bento columns flush, equalized KPI card heights, and consolidated the scheduled session action row.
- **6-Month Chart Axis & Value Labels (`src/components/stats/monthly-report-view.tsx`):** Added compact Y-axis grid ticks (`0`, mid, max) and per-bar value labels to the 6-Month Comparison chart, and aligned Overview + Main Exercises panels cleanly.
- **Calendar Period Session Feed (`src/components/stats/gym-calendar-panel.tsx`):** Added a **Logged in Period** quick-jump list to the desktop Month and Quarter summary rails and bumped calendar axis typography for readability.
- **Weekly Sets Summary & Untrained Muscles (`src/components/stats/muscle-recovery-panel.tsx`):** Added a 3-metric KPI strip (`Weighted Sets`, `Sessions`, `Muscles Hit`) and clickable **Untrained Major Muscles** pills in the Weekly Sets view.
- **Bodyweight Chart Axes & Side-by-Side Progress Photos (`src/components/stats/body-metrics-panel.tsx`):** Paired Bodyweight tracking beside Progress Photos on desktop, added current weight/delta header and Y-axis ticks to the trend chart, and expanded the 14-point tape grid to 4 columns on large screens.

### Changed

- **Active Workout Ergonomics (`src/components/workout/exercise-card.tsx`, `src/components/workout/set-row.tsx`):** Moved Rest Timer and Notes triggers into the unified `ExerciseCard` header toolbar and widened desktop `SetRow` input columns.
- **Exercise Library & Routines Density (`src/app/exercises/page.tsx`, `src/components/routines/`):** Upgraded the Exercise Library to a single-row search/filter toolbar and responsive 1/2/3-column hairline grid; updated Routines to a 3-column desktop grid with a dedicated rotation queue row.
- **Settings Full-Width Grid (`src/app/settings/page.tsx`, `src/components/settings/`):** Expanded Settings to full width with equal-height paired cards and a 2-column Import/Export layout in `BackupPanel`.
- **Desktop Sidebar & Navigation (`src/components/shell/desktop-sidebar.tsx`, `src/components/shell/app-shell.tsx`):** Streamlined desktop sidebar navigation grouping and refined keyboard shortcut hint sizing.
- **README Photography (`docs/images/`):** Refreshed all 12 high-DPI desktop and mobile product screenshots to reflect the `v0.6.2` UI.

## [0.6.11] — 2026-12-14

Open-source release polish on top of `v0.6.1`, adding a flagship README with live product photography, one-click cloud deployments, self-hosting documentation, and GitHub CI/community workflows.

### Added

- **Flagship Open-Source README & Live Product Photography (`README.md`, `docs/images/`):**
  - Rebuilt `README.md` with logo, CI/license/stack badges, complete feature breakdown, one-click deploy table, local/Docker/PWA instructions, environment variable reference, and openSuite guide.
  - Added 12 high-DPI (`2×`) product screenshots captured from the live production app across dark mode, light mode, desktop (`1440×900`), and mobile (`390×844`) viewports (Home Cockpit, Active Workout Stage, 21-Muscle Recovery Map, Quarter Calendar Heatmap, Monthly Reports, 6-Slide Share Card Deck, Routines, and Exercise Library).
- **One-Click Cloud Deployments & Self-Hosting Guide (`docs/DEPLOYMENT.md`):**
  - Added ready-to-use deployment blueprints for **Vercel** (`vercel.json`), **Render** (`render.yaml`), and **Railway** (`railway.json`), plus `.dockerignore` for leaner container builds.
  - Added comprehensive `docs/DEPLOYMENT.md` covering platform hosting matrix, Caddy HTTPS reverse proxy, Turso Cloud, VAPID Web Push keys, `SYNC_ACCESS_KEY`, `LOCAL_ONLY`, and 3-tier openSuite (`openCalory`) setup.
- **GitHub CI/CD & Community Templates (`.github/`):**
  - Added GitHub Actions workflows for continuous lint, test, and build verification (`.github/workflows/ci.yml`) and Docker image builds / GHCR tag publishing (`.github/workflows/docker.yml`).
  - Added structured YAML issue templates (`bug_report.yml`, `feature_request.yml`, `exercise_catalog.yml`, `config.yml`) and a pull request checklist (`PULL_REQUEST_TEMPLATE.md`).
- **Release & Package Metadata:**
  - Added `CHANGELOG.md` and populated open-source metadata (`description`, `repository`, `homepage`, `bugs`, `keywords`) in `package.json`.

### Changed

- Updated `PRODUCT.md`, `CONTRIBUTING.md`, `SECURITY.md`, `ACCESSIBILITY.md`, `.env.example`, `docker-compose.yml`, and `.gitignore` to match the full `v0.6.x` feature set, remove unused `OPENLYFT_LOG_FILE` references, document `DATABASE_URL` / `DATABASE_AUTH_TOKEN` aliases, and ignore `.openidea/`.

## [0.6.1] — 2026-12-14

- **Swipeable Share Card Decks:** Redesigned post-workout recap (`WorkoutRecapSheet`) and Stats period/year-in-review (`ShareCardCarousel`) into 6-slide swipeable decks backed by a unified offline `1080×1350` HTML Canvas PNG exporter with anatomical `BodyMap` compositing and Dark/Light/Clear themes.
- **Mobile Sheet Scrolling & Large-Screen Calendar Polish:** Fixed `.modal-viewport-sheet` Tailwind v4 cascade overflow bug, paired Quarter/Month/Year GitHub intensity calendars with desktop summary rails and arrow-key keyboard navigation, and aligned `DesktopTopBar` on ultrawide monitors.

## [0.6.0] — 2026-12-14

- Scientifically audited 256-exercise bodyweight biomechanics engine with transparent `+kg` / `-kg` load math, multi-select routine builder, Gym Profiles, workout launcher & muscle picker, finish date/time editing, and Month/Quarter/Year GitHub intensity calendar heatmaps.

## [0.5.0] — 2026-12-13

- Obsidian Precision / Two-Tier Liquid Glass UI architecture redesign with dual Dark/Light theme parity.

## [0.4.0] – [0.4.7] — 2026-12-11 – 2026-12-13

- Multi-app importers (Hevy, Strong, FitNotes offline pure-TS SQLite3 reader, openGym, GymMane), formula-safe CSV, Garmin `.fit`, JSON backup/restore, WebDAV backups, 3-tier openSuite bridge with openCalory, shared Turso boot gate, 4-step onboarding, unified 3-tab Exercise Detail Sheet, and 21-muscle body heatmap.

## [0.1.0] – [0.3.0] — 2026-12-11

- Initial foundation: offline-first IndexedDB storage (`openLyftDB` / `openLyftCacheDB`), 900-exercise offline catalog, 473 CC BY-SA 4.0 vector pose packs, active workout engine, routines & schedulers, progression engine, DP plate math, ACWR recovery, and PWA gym-floor ergonomics.
