# Design: Hevy Parity Overhaul

**Date:** 2026-12-12  
**Status:** Approved  
**Scope:** Project 4 of 4 (Per-exercise history, Body heatmap upgrade, Cross-app import compatibility, Hevy parity overhaul)  
**Depends on:** Projects 1–3 (`2026-12-12-exercise-history-design.md`, `2026-12-12-body-heatmap-design.md`, `2026-12-12-cross-app-import-export-design.md`)

## Intent & Why

Projects 1–3 close the biggest data and visualization gaps between OpenLyft and Hevy (per-exercise history, sculpted body heatmap, and cross-app import/export). This fourth project closes the remaining day-to-day UX and feature gaps observed across Hevy's workout logger, post-workout review, consistency calendar, routine progression cues, and body tracking—while keeping OpenLyft 100% local-first, offline-capable, and free of social-network bloat.

## Goals, Non-Goals, and Anti-Goals

### Goals
- **Track 4A — Gym-Floor Logging & Polish:** Make active set logging feel fast, tactile, and unmistakable with soft-green completed set rows, color-coded `W`/`D`/`F` set badges, inline per-exercise rest timer toggles, 3-level notes (Pinned Exercise, Pinned Routine, Session-only), one-tap Add Warm-Up Sets, color-coded supersets with Smart Superset Scrolling, same-muscle Replace Exercise sheet, live mid-workout PR banners, a "Well Done!" celebration screen, and an "Update Routine vs. Keep Original" prompt when a finished workout diverges from its source template.
- **Track 4B — Workout Detail, Gym Calendar, Streaks, Main Exercises & Share Cards:** Add a dedicated Completed Workout Detail sheet/view (`Muscle Split %`, zebra set tables, inline gold PR medals, Edit/Repeat/Save as Routine), a zoomable Gym Calendar (Month/Year/Multi-Year) with Active Weekly Streak, Rest Days, and tap-to-back-log, a Main Exercises frequency ranker (`30d`/`3m`/`Year`/`All`) with Progressing/Maintaining sparklines, and a 3-slide monthly share card carousel.
- **Track 4C — Smart Routine Coach UI & Local Body Tracking:** Surface trainer-style progression badges (`↗ Weight` / `↘ Reps`, weekly set goals) on every custom routine using `progression.ts`/`schedule.ts`, and expand `BodyMetricsPanel` with opt-in 14-point tape measurements and 100% local Progress Photos.

### Non-Goals
- Social feed, followers, leaderboards, or cloud-hosted user profiles.
- Native Apple Watch / Wear OS companion apps.
- B2B Coach portal or paid subscription gates.
- Uploading Progress Photos to Turso/cloud sync by default.

### Anti-Goals
- Interrupting active set entry with auto-scroll when the numeric keypad is open.
- Firing noisy PR banners on an exercise's very first logged session (requires `>= 1` prior completed session).
- Overwriting a user's routine template without asking when they modified exercises/sets mid-workout.
- Bloating cloud sync payloads with binary photo blobs.

## Constraints
- Preserve local-first offline PWA operation; store Progress Photos as compressed WebP blobs in IndexedDB (excluded from cloud sync by default).
- Keep all PR detection rules consistent with Project 1 (warmups and 0-rep attempts excluded; requires `>= 1` prior completed session; single peak working set per session).
- Respect `unit` (`kg`/`lb`), `effortScale` (`rir`/`rpe`), `bodyMapSex`, and existing `useDialogA11y` + glassmorphic design tokens.
- Smart Superset Scrolling defaults to enabled, is toggleable in Settings, and is suppressed whenever `KeypadSheet` is open.

## Approaches

1. **Approach A — Full 3-Track Parity Overhaul: 4A + 4B + 4C (Chosen)**
   - Deliver gym-floor logging polish (4A), post-workout review/calendar/analytics/share cards (4B), and Smart Routine Coach UI + local body measurements & progress photos (4C) in cleanly separated modules.
2. **Approach B — Tracks 4A + 4B Only (Rejected)**
   - Skips Smart Routine Coach UI and 14-point body metrics/progress photos.
3. **Approach C — Track 4A Only (Rejected)**
   - Only polishes active workout logging without closing calendar, workout detail, or progression UI gaps.

**Decision:** Approach A.

## Detailed Design

### Track 4A: Gym-Floor Logging & Polish
- **Set Row Polish (`src/components/workout/set-row.tsx`):**
  - Soft-green tinted background on completed (`done === true`) set rows for instant visual scan.
  - Color-coded set-type badge button: amber `W` (warmup), cobalt `D` (drop), coral `F` (failure), plus `1..N` working set index.
- **Exercise Card Enhancements (`src/components/workout/exercise-card.tsx`):**
  - Inline per-exercise rest timer toggle/chip (`Rest Timer: 1min 30s` / `Off`) directly under the exercise header.
  - 3-level notes UI: **Pinned Exercise Note** (persisted per `exerciseId`), **Pinned Routine Note** (from the routine slot), and **Session Note** (this workout only).
  - One-tap **Add Warm-Up Sets** action using `src/lib/training/warmups.ts`.
  - Color-coded vertical left-edge superset bars matching `supersetGroupId`.
  - **Replace Exercise** action opening `ExercisePickerSheet` pre-filtered to the current exercise's `primaryMuscle`, preserving completed/planned set count.
- **Smart Superset Scrolling (`src/components/workout/workout-stage.tsx` & Settings):**
  - When completing a working set in a superset group, automatically smooth-scroll to the next exercise in that superset cycle—unless `KeypadSheet` is open or the user disabled `smartSupersetScroll` in Settings (defaults to `true`).
- **Live PR Banners (`src/lib/analytics/live-prs.ts` & `workout-stage.tsx`):**
  - On set completion, check Weight PR, e1RM PR, and Set Volume PR against prior sessions (requires `>= 1` prior completed session; excludes warmups and 0-rep sets) and display a non-blocking gold trophy toast/banner.
- **Finish Flow (`src/components/workout/finish-sheet.tsx`):**
  - Show a "Well Done!" celebration summary card (workout count milestone, duration, volume, sets, PR count).
  - If the workout started from a routine and its exercises, set counts, or superset groupings diverged, prompt **Update Routine** vs. **Keep Original** before closing.

### Track 4B: Workout Detail, Gym Calendar, Streaks, Main Exercises & Share Cards
- **Completed Workout Detail (`src/components/workout/workout-detail-sheet.tsx`):**
  - Header with date, duration, total volume, total sets, and PR count.
  - `Muscle Split %` bar/chips derived from `computeMuscleSetDistribution`.
  - Zebra-striped per-exercise set tables with inline gold PR medals.
  - Action buttons: **Edit Workout**, **Repeat Workout**, and **Save as Routine**.
- **Zoomable Gym Calendar & Streaks (`src/components/stats/gym-calendar-panel.tsx` & `src/lib/analytics/streaks.ts`):**
  - Month, Year, and Multi-Year zoom modes showing trained days (cobalt highlight), scheduled/logged Rest Days, Active Weekly Streak counter, and tap-on-day to inspect logged workouts or start a back-logged workout for that date.
- **Main Exercises Ranker (`src/components/stats/main-exercises-panel.tsx`):**
  - Ranks most-performed exercises across `30d`, `3m`, `Year`, and `All` timeframes with session counts, Progressing / Maintaining trend badge, and inline mini sparkline; tapping any row opens `ExerciseDetailSheet` (Project 1).
- **3-Slide Monthly Share Card Carousel (`src/components/stats/share-card-carousel.tsx` & `src/lib/analytics/share-cards.ts`):**
  - Slide 1: Monthly Workouts summary (Workouts, Duration, Volume, Sets with month-over-month deltas).
  - Slide 2: Monthly Personal Records list (exercise art + gold Weight / 1RM medals).
  - Slide 3: Monthly Workout Days Log calendar grid.
  - Export/share PNG with background toggle.

### Track 4C: Smart Routine Coach UI & Local Body Tracking
- **Smart Routine Coach UI (`src/components/routines/routine-list.tsx` & `routine-editor-sheet.tsx`):**
  - Compute next-session progression cues (`↗ Weight`, `↘ Reps`, `Hold`) on every custom routine slot using `src/lib/training/progression.ts` and display weekly muscle goal progress chips.
- **14-Point Body Measurements & Local Progress Photos (`src/components/stats/body-metrics-panel.tsx` & `src/lib/db/openlyft-db.ts`):**
  - Opt-in 14-point tape measurements (Neck, Shoulders, Chest, Left/Right Bicep, Left/Right Forearm, Waist, Abdomen, Hips, Left/Right Thigh, Left/Right Calf) stored in IndexedDB.
  - 100% local Progress Photos (front/side/back tags, client-side WebP compression, side-by-side date comparison) stored in a dedicated IndexedDB table excluded from `cloud-sync.ts` by default.

## What's Left to the Builder
- Exact IndexedDB schema version bump and migration for `exerciseNotes`, `bodyMeasurements`, and `progressPhotos` tables.
- Exact visual polish tokens for soft-green completed rows, zebra tables, and 3-slide share card canvas rendering.
- Unit and component tests covering live PR detection, routine divergence detection, streak/calendar calculations, Main Exercises ranking, Smart Superset Scrolling suppression when keypad is open, and cloud-sync exclusion of `progressPhotos`.
