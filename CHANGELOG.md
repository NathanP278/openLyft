# Changelog

All notable changes to **openLyft** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
