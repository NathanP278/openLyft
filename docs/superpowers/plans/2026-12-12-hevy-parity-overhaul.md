# Hevy Parity Overhaul Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the remaining UX and feature gaps between OpenLyft and Hevy across gym-floor logging polish (Track 4A), post-workout review/calendar/analytics/share cards (Track 4B), and Smart Routine Coach UI + local 14-point body measurements & progress photos (Track 4C).

**Architecture:** Add a non-breaking IndexedDB v2 migration in `src/lib/db/openlyft-db.ts` for `exerciseNotes`, `bodyMeasurements`, and local-only `progressPhotos` (strictly excluded from `SYNC_TABLE_NAMES`). Build pure domain modules (`live-prs.ts`, `divergence.ts`, `streaks.ts`, `main-exercises.ts`, `routine-coach.ts`) and wire them into the existing workout, stats, routines, and body-metrics UIs while reusing Project 1 (`ExerciseDetailSheet`) and Project 2 (`computeMuscleSetDistribution`).

**Tech Stack:** Next.js (App Router, React 19, TypeScript), Dexie (`openlyft-db`), Tailwind CSS, Lucide icons, HTML5 Canvas (WebP compression & share cards), Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-12-hevy-parity-overhaul-design.md`

## Global Constraints

- Preserve local-first offline PWA operation; store Progress Photos as compressed WebP blobs in IndexedDB and exclude `progressPhotos` from `cloud-sync.ts` (`SYNC_TABLE_NAMES`) by default.
- Keep all PR detection rules consistent with Project 1: warmups and 0-rep attempts excluded, requires `>= 1` prior completed session, single peak working set per session.
- Respect `unit` (`kg`/`lb`), `effortScale` (`rir`/`rpe`), `bodyMapSex`, and existing `useDialogA11y` + glassmorphic design tokens.
- Smart Superset Scrolling defaults to `true`, is toggleable in Settings, and is suppressed whenever `KeypadSheet` is open.
- Never overwrite a user's routine template without asking when exercises, set counts, or superset groupings diverged mid-workout.
- No social feed, followers, leaderboards, cloud-hosted user profiles, native Watch apps, B2B Coach portal, or subscription gates.
- **Next.js 16 Docs Gate (`AGENTS.md` + `context7-mcp`):** Check `node_modules/next/dist/docs/` and query `context7-mcp` for Dexie v2 migration and React 19 patterns before editing.
- **UI/UX Craft Gate (`impeccable` + `riff` + `modern-web-guidance`):** Load `modern-web-guidance` before UI/motion/canvas work; apply `impeccable` (+ `riff` for Track 4B) across all new surfaces; run `impeccable-motion-reviewer` after Track 4A and `impeccable-finish-reviewer` after Track 4C.
- **Milestone & Plan Exit Gate (`codebase-cleanup-refactor-clean` + `requesting-code-review` + `verification-before-completion`):** Keep `workout-stage.tsx` and `exercise-card.tsx` lean, run `requesting-code-review`, and end Plan 4 with `npm run lint; npx tsc --noEmit; npm test; npm run build`.

## Review Focus

- Completing sets on an exercise's very first logged session (0 prior sessions), warmup sets, or 0-rep failed attempts must never fire a live PR banner (tested in Task 2).
- Completing a working set inside a superset group while `KeypadSheet` is open or when `smartSupersetScroll` is `false` must not call `scrollIntoView` (tested in Task 2).
- Finishing a routine-backed workout with zero divergence must skip the "Update Routine vs. Keep Original" prompt; diverging and selecting "Keep Original" must leave `db.routines` unchanged (tested in Task 2).
- Active Weekly Streak and Gym Calendar zoom views must handle ISO week boundaries across year rollovers (e.g., Dec 30 -> Jan 2) and logged/scheduled Rest Days without off-by-one resets (tested in Task 3).
- Adding records to `db.progressPhotos` must never include `progressPhotos` in `SYNC_TABLE_NAMES` or cloud-sync push payloads, while `exerciseNotes` and `bodyMeasurements` migrate cleanly in IndexedDB v2 (tested in Task 1 & Task 5).

---

## File Structure

- **Modify:** `src/types/settings.ts`, `src/types/workout.ts`, `src/lib/db/openlyft-db.ts`, `src/components/settings/modules-panel.tsx` — Add `smartSupersetScroll` setting (default `true`), `ExercisePinnedNote`, `BodyMeasurementEntry` (14 points), `ProgressPhotoRecord`, `RestDayEntry`, and IndexedDB `version(2)` stores (excluding `progressPhotos` from `SYNC_TABLE_NAMES`).
- **Create:** `src/lib/db/__tests__/v2-schema-sync.test.ts` — Tests for v2 table access and `progressPhotos` exclusion from cloud sync.
- **Create:** `src/lib/analytics/live-prs.ts` & `src/lib/analytics/__tests__/live-prs.test.ts` — Mid-workout Weight / e1RM / Set Volume PR detector.
- **Create:** `src/lib/routines/divergence.ts` & `src/lib/routines/__tests__/divergence.test.ts` — Routine template divergence detector and routine update builder.
- **Modify:** `src/components/workout/set-row.tsx`, `src/components/workout/exercise-card.tsx`, `src/components/exercises/exercise-picker-sheet.tsx`, `src/components/workout/workout-stage.tsx`, `src/components/workout/finish-sheet.tsx`, `src/components/workout/__tests__/workout-stage.test.tsx` — Track 4A gym-floor logging polish, 3-level notes, inline rest timer, Add Warm-Up Sets, Replace Exercise, Smart Superset Scrolling, Live PR toast, and Finish celebration + routine update prompt.
- **Create:** `src/lib/analytics/streaks.ts` & `src/lib/analytics/__tests__/streaks.test.ts` — Active Weekly Streak and Month/Year/Multi-Year calendar grid builder.
- **Create:** `src/components/workout/workout-detail-sheet.tsx`, `src/components/stats/gym-calendar-panel.tsx`, `src/components/stats/__tests__/gym-calendar-panel.test.tsx` — Completed Workout Detail view and Zoomable Gym Calendar.
- **Create:** `src/lib/analytics/main-exercises.ts`, `src/lib/analytics/__tests__/main-exercises.test.ts`, `src/components/stats/main-exercises-panel.tsx`, `src/components/stats/__tests__/main-exercises-panel.test.tsx` — Main Exercises ranker (`30d`/`3m`/`Year`/`All`) with trend badges & sparklines.
- **Modify:** `src/lib/analytics/share-cards.ts`, `src/components/stats/share-card-carousel.tsx`, `src/app/stats/page.tsx` — 3-slide Monthly Share Card Carousel with background toggle and Stats page wiring.
- **Create:** `src/lib/routines/routine-coach.ts`, `src/lib/routines/__tests__/routine-coach.test.ts`, `src/lib/media/progress-photos.ts` — Smart Routine Coach progression cues and client-side WebP photo compressor.
- **Modify:** `src/components/routines/routine-list.tsx`, `src/components/routines/routine-editor-sheet.tsx`, `src/components/stats/body-metrics-panel.tsx`, `src/components/stats/__tests__/body-metrics-panel.test.tsx` — Track 4C Smart Routine Coach UI, 14-point tape measurements, and local Progress Photos.

---

### Task 1: IndexedDB v2 Schema (`exerciseNotes`, `bodyMeasurements`, `progressPhotos`, `restDays`) & Settings Toggle

**Files:**
- Modify: `src/types/settings.ts`
- Modify: `src/types/workout.ts`
- Modify: `src/lib/db/openlyft-db.ts`
- Modify: `src/components/settings/modules-panel.tsx`
- Create: `src/lib/db/__tests__/v2-schema-sync.test.ts`

**Interfaces:**
- Consumes: `OpenLyftDB`, `SYNC_TABLE_NAMES` from `@/lib/db/openlyft-db`; `createDefaultUserSettings` from `@/types/settings`.
- Produces:
  - `UserSettings.smartSupersetScroll?: boolean` (default `true` in `createDefaultUserSettings`).
  - `export interface ExercisePinnedNote { exerciseId: string; note: string; updatedAt: number; }`
  - `export type MeasurementPoint = 'neck' | 'shoulders' | 'chest' | 'leftBicep' | 'rightBicep' | 'leftForearm' | 'rightForearm' | 'waist' | 'abdomen' | 'hips' | 'leftThigh' | 'rightThigh' | 'leftCalf' | 'rightCalf';`
  - `export interface BodyMeasurementEntry { id: string; date: string; recordedAt: number; unit: 'cm' | 'in'; values: Partial<Record<MeasurementPoint, number>>; note?: string; updatedAt: number; }`
  - `export type ProgressPhotoPose = 'front' | 'side' | 'back';`
  - `export interface ProgressPhotoRecord { id: string; date: string; pose: ProgressPhotoPose; blob: Blob; mimeType: 'image/webp'; width: number; height: number; note?: string; createdAt: number; }`
  - `export interface RestDayEntry { date: string; note?: string; updatedAt: number; }`
  - `OpenLyftDB` v2 tables: `exerciseNotes`, `bodyMeasurements`, `progressPhotos`, `restDays`.

- [ ] **Step 1: Write failing tests in `src/lib/db/__tests__/v2-schema-sync.test.ts`**

- Verify `createDefaultUserSettings(0).smartSupersetScroll === true`.
- Verify `db.exerciseNotes`, `db.bodyMeasurements`, `db.progressPhotos`, and `db.restDays` support put/get round-trips.
- Verify `SYNC_TABLE_NAMES` does **not** include `'progressPhotos'`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/db/__tests__/v2-schema-sync.test.ts`
Expected: FAIL — v2 tables and `smartSupersetScroll` do not exist yet.

- [ ] **Step 3: Implement types, `OpenLyftDB` `version(2)` migration, and Settings toggle**

*(Skills: `context7-mcp`, `test-driven-development`)* Add the types in `src/types/workout.ts` and `smartSupersetScroll: true` in `src/types/settings.ts`. In `src/lib/db/openlyft-db.ts`, keep `version(1)` intact and add `this.version(2).stores({ ...v1Stores, exerciseNotes: 'exerciseId, updatedAt', bodyMeasurements: 'id, date, recordedAt, updatedAt', progressPhotos: 'id, date, pose, createdAt', restDays: 'date, updatedAt' })`, leaving `progressPhotos` strictly out of `SYNC_TABLE_NAMES` and JSON Backup. Update `src/lib/db/backup.ts` to include `exerciseNotes`, `bodyMeasurements`, and `restDays` (optional on restore so v1 backups remain 100% compatible) while excluding `progressPhotos`, and explicitly align `SYNC_TABLE_NAMES` / `server-db.ts` (keeping `exerciseNotes`/`bodyMeasurements`/`restDays` either synced cleanly or documented local-only in v2 so `server-sync.test.ts` and `backup.test.ts` stay green). Add a `Smart Superset Scrolling` switch to `src/components/settings/modules-panel.tsx`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/lib/db/__tests__/v2-schema-sync.test.ts src/lib/db/__tests__/server-sync.test.ts`
Expected: PASS (all green).

- [ ] **Step 5: Commit**

```powershell
git add src/types/settings.ts src/types/workout.ts src/lib/db/openlyft-db.ts src/components/settings/modules-panel.tsx src/lib/db/__tests__/v2-schema-sync.test.ts; git commit -m "feat(db): add v2 schema for pinned notes, 14-point measurements, rest days, and local-only progress photos"
```

---

### Task 2: Track 4A — Gym-Floor Logging Polish, Live PR Banners, Smart Superset Scrolling & Routine-Divergence Finish Flow

**Files:**
- Create: `src/lib/analytics/live-prs.ts`
- Create: `src/lib/routines/divergence.ts`
- Modify: `src/components/workout/set-row.tsx`
- Modify: `src/components/workout/exercise-card.tsx`
- Modify: `src/components/exercises/exercise-picker-sheet.tsx`
- Modify: `src/components/workout/workout-stage.tsx`
- Modify: `src/components/workout/finish-sheet.tsx`
- Create: `src/lib/analytics/__tests__/live-prs.test.ts`
- Create: `src/lib/routines/__tests__/divergence.test.ts`
- Modify: `src/components/workout/__tests__/workout-stage.test.tsx`

**Interfaces:**
- Consumes: `effectiveSetWeightAndReps`, `estimate1RM` from `@/lib/training/effort`; `generateWarmupRamp` from `@/lib/training/warmups`; `db.exerciseNotes`, `UserSettings.smartSupersetScroll` from Task 1.
- Produces:
  - `export type LivePrKind = 'weight' | 'e1rm' | 'volume';`
  - `export interface LivePrHit { kind: LivePrKind; exerciseId: string; exerciseName: string; valueKg: number; previousBestKg: number; }`
  - `export function detectLiveSetPrs(exercise: WorkoutExercise, completedSet: WorkoutSet, priorSessions: WorkoutSession[], alreadyNotified?: Set<string>): LivePrHit[]`
  - `export function hasRoutineDiverged(routine: Routine, draft: ActiveWorkoutDraft): boolean`
  - `export function buildUpdatedRoutineFromDraft(routine: Routine, draft: ActiveWorkoutDraft, nowMs?: number): Routine`
  - `ExercisePickerSheetProps.initialMuscleFilter?: MuscleSlug | null`

- [ ] **Step 1: Write failing unit & component tests in `live-prs.test.ts`, `divergence.test.ts`, and `workout-stage.test.tsx`**

- `live-prs.test.ts`: assert `detectLiveSetPrs` returns `[]` when `priorSessions` has 0 sessions for the exercise, returns `[]` for warmup sets or `reps === 0` sets, and returns `weight`/`e1rm`/`volume` hits when beating prior bests (suppressing duplicates already in `alreadyNotified`).
- `divergence.test.ts`: assert `hasRoutineDiverged` is `false` when exercises, working set counts, and superset groups match, and `true` when an exercise is replaced/added, working set count changes, or superset group changes; assert `buildUpdatedRoutineFromDraft` updates slots while preserving `routine.id`, `name`, and `folderId`.
- `workout-stage.test.tsx`: assert completed set rows render soft-green tint (`data-completed="true"`) and color-coded `W`/`D`/`F` badges; assert Smart Superset Scrolling calls `scrollIntoView` on the next superset exercise when keypad is closed and does NOT call `scrollIntoView` when keypad is open or `smartSupersetScroll` is `false`; assert completing a PR set displays a gold PR toast banner; assert `FinishSheet` renders "Well Done!" summary and shows "Update Routine" / "Keep Original" only when diverged (leaving `db.routines` untouched on "Keep Original").

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/lib/analytics/__tests__/live-prs.test.ts src/lib/routines/__tests__/divergence.test.ts src/components/workout/__tests__/workout-stage.test.tsx`
Expected: FAIL — `live-prs.ts`, `divergence.ts`, and Track 4A UI enhancements do not exist yet.

- [ ] **Step 3: Implement Track 4A modules and UI upgrades**

*(Skills: `modern-web-guidance`, `impeccable`, `impeccable-motion-reviewer`)*
1. `src/lib/analytics/live-prs.ts`: compute a lightweight prior-best map for the active draft's `exerciseIds` from **uncapped** `db.workouts` (avoiding false PR banners from `.limit(250)`), using `effectiveSetWeightAndReps` (respecting `dbLoadSnapshot`) and requiring `>= 1` prior completed working session; track `sessionPeakNotified: Map<string, number>` so banners fire only when beating `Math.max(priorBest, sessionPeakNotified)` (preventing uncheck/recheck loops while still celebrating a higher subsequent PR in the same session).
2. `src/lib/routines/divergence.ts`: compare ordered `exerciseId`, working set counts, and `supersetGroupId` between `routine.slots` and `draft.exercises`; implement `buildUpdatedRoutineFromDraft`.
3. `src/components/workout/set-row.tsx`: apply soft-green completed tint (`bg-emerald-500/12` / `data-completed="true"`) when `set.done` is true; color-code set badge button (`W` amber, `D` cobalt, `F` coral, `1..N` neutral) with 44px touch targets.
4. `src/components/workout/exercise-card.tsx` & `exercise-picker-sheet.tsx`: add inline rest timer toggle chip (`Rest Timer: Xm Ys` / `Off`), 3-level notes editor (Pinned Exercise Note saved to `db.exerciseNotes`, Pinned Routine Note, Session Note), one-tap **Add Warm-Up Sets** button calling `generateWarmupRamp` (requiring working weight > 0, showing an inline hint otherwise, and replacing uncompleted warmups instead of duplicating them), color-coded vertical left-edge superset bars, and **Replace Exercise** opening `ExercisePickerSheet` with `initialMuscleFilter={primaryMuscle}`—preserving set **count** only, resetting `done: false`, and pre-filling from the replacement exercise's history.
5. `src/components/workout/workout-stage.tsx`: wire Smart Superset Scrolling (only when `effectiveSettings.smartSupersetScroll !== false && !keypadTarget`, wrapping from the last exercise in a superset back to the first if earlier exercises have incomplete working sets, staying put when all sets are done, and using `behavior: 'auto'` under `prefers-reduced-motion: reduce`) and a non-blocking `aria-live="polite"` gold trophy Live PR toast banner.
6. `src/components/workout/finish-sheet.tsx`: render "Well Done!" celebration card (workout count milestone, duration, volume, sets, PR count) and conditional **Update Routine** vs. **Keep Original** prompt when `hasRoutineDiverged(sourceRoutine, draft)` is true.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/lib/analytics/__tests__/live-prs.test.ts src/lib/routines/__tests__/divergence.test.ts src/components/workout/__tests__/workout-stage.test.tsx`
Expected: PASS (all green).

- [ ] **Step 5: Commit**

```powershell
git add src/lib/analytics/live-prs.ts src/lib/routines/divergence.ts src/components/workout/set-row.tsx src/components/workout/exercise-card.tsx src/components/exercises/exercise-picker-sheet.tsx src/components/workout/workout-stage.tsx src/components/workout/finish-sheet.tsx src/lib/analytics/__tests__/live-prs.test.ts src/lib/routines/__tests__/divergence.test.ts src/components/workout/__tests__/workout-stage.test.tsx; git commit -m "feat(workout): ship Track 4A gym-floor polish, live PR banners, smart superset scroll, and finish divergence prompt"
```

---

### Task 3: Track 4B (Part 1) — Completed Workout Detail Sheet & Zoomable Gym Calendar + Streaks

**Files:**
- Create: `src/lib/analytics/streaks.ts`
- Create: `src/components/workout/workout-detail-sheet.tsx`
- Create: `src/components/stats/gym-calendar-panel.tsx`
- Create: `src/lib/analytics/__tests__/streaks.test.ts`
- Create: `src/components/stats/__tests__/gym-calendar-panel.test.tsx`

**Interfaces:**
- Consumes: `computeMuscleSetDistribution` from `@/lib/muscles/distribution`; `computeExerciseHistory` from `@/lib/analytics/exercise-stats`; `db.restDays`, `db.routines` from `@/lib/db/openlyft-db`; `useDialogA11y` from `@/lib/a11y/use-dialog-a11y`.
- Produces:
  - `export type CalendarZoom = 'month' | 'year' | 'multi-year';`
  - `export interface WeeklyStreakStats { activeWeeklyStreak: number; longestWeeklyStreak: number; thisWeekWorkouts: number; restDaysCount: number; }`
  - `export function computeWeeklyStreak(sessions: WorkoutSession[], restDays: RestDayEntry[], referenceDateIso: string): WeeklyStreakStats`
  - `export function buildCalendarDays(year: number, monthIndex: number, sessions: WorkoutSession[], restDays: RestDayEntry[]): CalendarDayCell[]`
  - `export function WorkoutDetailSheet(props: { session: WorkoutSession | null; allSessions: WorkoutSession[]; catalogById: Map<string, CatalogExercise>; unit: WeightUnit; effortScale?: EffortScale; onEdit: (session: WorkoutSession) => void; onRepeat: (session: WorkoutSession) => void; onSaveAsRoutine: (session: WorkoutSession) => void; onInspectExercise?: (exerciseId: string) => void; onClose: () => void }): React.ReactElement | null`
  - `export function GymCalendarPanel(props: { sessions: WorkoutSession[]; restDays: RestDayEntry[]; referenceDateIso: string; onSelectSession: (session: WorkoutSession) => void; onStartBacklogWorkout: (dateIso: string) => void; onToggleRestDay: (dateIso: string) => void }): React.ReactElement`

- [ ] **Step 1: Write failing tests in `src/lib/analytics/__tests__/streaks.test.ts` and `src/components/stats/__tests__/gym-calendar-panel.test.tsx`**

- `streaks.test.ts`: verify `computeWeeklyStreak` handles consecutive ISO weeks across a year boundary (`2025-12-30` and `2026-01-02` in the same ISO week, `2026-01-06` in the next week), preserves streak when a week is still in progress, and counts logged Rest Days without breaking streaks.
- `gym-calendar-panel.test.tsx`: verify switching between `Month`, `Year`, and `Multi-Year` zoom modes, displaying the Active Weekly Streak counter, tapping a trained day invokes `onSelectSession`, and tapping an empty past day offers `Log workout for this day` (`onStartBacklogWorkout`) and `Mark Rest Day` (`onToggleRestDay`). Verify `WorkoutDetailSheet` renders `Muscle Split %`, zebra-striped set rows with inline gold PR medals, and `Edit Workout`, `Repeat Workout`, and `Save as Routine` buttons.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/lib/analytics/__tests__/streaks.test.ts src/components/stats/__tests__/gym-calendar-panel.test.tsx`
Expected: FAIL — `streaks.ts`, `workout-detail-sheet.tsx`, and `gym-calendar-panel.tsx` do not exist yet.

- [ ] **Step 3: Implement `streaks.ts`, `WorkoutDetailSheet`, and `GymCalendarPanel`**

- `streaks.ts`: compute ISO-8601 week keys (`YYYY-Www`) safely across year rollovers, calculate active and longest consecutive weekly streaks (at least 1 workout per ISO week), and build calendar day cells.
- `WorkoutDetailSheet`: modal sheet with header stats (date, duration, total volume, total sets, PR count), `Muscle Split %` horizontal bar/chips via `computeMuscleSetDistribution`, zebra-striped per-exercise set tables with inline gold PR medals (matching Project 1 PR rules), clickable exercise titles (`onInspectExercise`), and **Edit Workout**, **Repeat Workout**, and **Save as Routine** action buttons.
- *(Skills: `riff`, `impeccable`, `modern-web-guidance`)* `GymCalendarPanel`: `Month | Year | Multi-Year` zoom switcher with accessible grid navigation, Active Weekly Streak + Rest Days header, cobalt trained-day circles, muted rest-day badges, and day popover/drawer to inspect workouts on that date, toggle a Rest Day, or back-log a workout for that date. Reuse `reopenFinishedWorkout` and `ActiveSessionConflictDialog` whenever Edit, Repeat, or Back-log is triggered while an active draft exists, and verify `FinishSheet` preserves back-logged `draft.date` verbatim.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/lib/analytics/__tests__/streaks.test.ts src/components/stats/__tests__/gym-calendar-panel.test.tsx`
Expected: PASS (all green).

- [ ] **Step 5: Commit**

```powershell
git add src/lib/analytics/streaks.ts src/components/workout/workout-detail-sheet.tsx src/components/stats/gym-calendar-panel.tsx src/lib/analytics/__tests__/streaks.test.ts src/components/stats/__tests__/gym-calendar-panel.test.tsx; git commit -m "feat(stats): add Completed Workout Detail sheet and zoomable Gym Calendar with streaks"
```

---

### Task 4: Track 4B (Part 2) — Main Exercises Ranker & 3-Slide Monthly Share Card Carousel

**Files:**
- Create: `src/lib/analytics/main-exercises.ts`
- Create: `src/components/stats/main-exercises-panel.tsx`
- Modify: `src/lib/analytics/share-cards.ts`
- Modify: `src/components/stats/share-card-carousel.tsx`
- Modify: `src/app/stats/page.tsx`
- Create: `src/lib/analytics/__tests__/main-exercises.test.ts`
- Create: `src/components/stats/__tests__/main-exercises-panel.test.tsx`

**Interfaces:**
- Consumes: `computeExerciseSummary` from `@/lib/analytics/exercise-stats`; `ExerciseDetailSheet` from Project 1; `GymCalendarPanel`, `WorkoutDetailSheet` from Task 3.
- Produces:
  - `export type MainExercisesRange = '30d' | '3m' | 'year' | 'all';`
  - `export interface MainExerciseRankRow { exerciseId: string; name: string; artSlug?: string; sessionCount: number; trend: 'progressing' | 'maintaining'; sparkline: number[]; latestE1rmKg: number | null; }`
  - `export function computeMainExercises(sessions: WorkoutSession[], catalogById: Map<string, CatalogExercise>, range: MainExercisesRange, referenceNowMs?: number): MainExerciseRankRow[]`
  - `export function MainExercisesPanel(props: { sessions: WorkoutSession[]; catalogById: Map<string, CatalogExercise>; onInspectExercise: (exerciseId: string) => void; referenceNowMs?: number }): React.ReactElement`
  - `renderShareCardPng(slide: ShareSlideKind, report: MonthlyReport, options?: { transparentBg?: boolean }): Promise<Blob>`

- [ ] **Step 1: Write failing tests in `main-exercises.test.ts` and `main-exercises-panel.test.tsx`**

- `main-exercises.test.ts`: verify ranking descending by session count within `30d`, `3m`, `year`, and `all`; verify `trend: 'progressing'` when recent e1RM beats earlier e1RM in the window and `'maintaining'` when flat/single-session.
- `main-exercises-panel.test.tsx`: verify timeframe switcher (`30d`, `3m`, `Year`, `All`), `Progressing` / `Maintaining` badges, inline SVG sparkline, and tapping a row calls `onInspectExercise(exerciseId)`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/lib/analytics/__tests__/main-exercises.test.ts src/components/stats/__tests__/main-exercises-panel.test.tsx`
Expected: FAIL — `main-exercises.ts` and `main-exercises-panel.tsx` do not exist yet.

- [ ] **Step 3: Implement `main-exercises.ts`, `MainExercisesPanel`, 3-slide `ShareCardCarousel`, and wire Stats page**

1. `src/lib/analytics/main-exercises.ts` & `src/components/stats/main-exercises-panel.tsx`: filter sessions by range (`30d`, `90d`, `365d`, `all`), rank exercises by completed working session count, compute e1RM sparkline + `Progressing` / `Maintaining` badge, and open `ExerciseDetailSheet` on row tap.
2. `src/lib/analytics/share-cards.ts` & `src/components/stats/share-card-carousel.tsx` *(Skills: `riff`, `impeccable`, `modern-web-guidance`)*: preserve `'muscles'` compatibility in `ShareSlideKind` (keeping `monthly-report-view.test.tsx` green), deliver Hevy's 3 core monthly slides — Slide 1 Monthly Workouts (Workouts, Duration, Volume, Sets + month-over-month deltas), Slide 2 Monthly Personal Records (exercise art + gold Weight / 1RM medals), Slide 3 Monthly Workout Days Log calendar grid — with a **Background** toggle (`light`/`dark`/`transparent`), guarded `<canvas>` art drawing that never taints on missing/offline images, and PNG export/share.
3. `src/app/stats/page.tsx`: integrate `GymCalendarPanel`, `MainExercisesPanel`, and `WorkoutDetailSheet` (with Edit / Repeat / Save as Routine wired to `openlyft-db` and router navigation).

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/lib/analytics/__tests__/main-exercises.test.ts src/components/stats/__tests__/main-exercises-panel.test.tsx src/components/stats/__tests__/monthly-report-view.test.tsx`
Expected: PASS (all green).

- [ ] **Step 5: Commit**

```powershell
git add src/lib/analytics/main-exercises.ts src/components/stats/main-exercises-panel.tsx src/lib/analytics/share-cards.ts src/components/stats/share-card-carousel.tsx src/app/stats/page.tsx src/lib/analytics/__tests__/main-exercises.test.ts src/components/stats/__tests__/main-exercises-panel.test.tsx; git commit -m "feat(stats): add Main Exercises ranker, 3-slide monthly share cards, and Stats wiring"
```

---

### Task 5: Track 4C — Smart Routine Coach UI, 14-Point Body Measurements & Local Progress Photos

**Files:**
- Create: `src/lib/routines/routine-coach.ts`
- Create: `src/lib/media/progress-photos.ts`
- Modify: `src/components/routines/routine-list.tsx`
- Modify: `src/components/routines/routine-editor-sheet.tsx`
- Modify: `src/components/stats/body-metrics-panel.tsx`
- Create: `src/lib/routines/__tests__/routine-coach.test.ts`
- Create: `src/components/stats/__tests__/body-metrics-panel.test.tsx`

**Interfaces:**
- Consumes: `nextPrescription` from `@/lib/training/progression`; `computeMuscleSetDistribution` from `@/lib/muscles/distribution`; `db.bodyMeasurements`, `db.progressPhotos`, `MeasurementPoint`, `ProgressPhotoPose` from Task 1.
- Produces:
  - `export type CoachCueKind = 'up_weight' | 'adjust_reps' | 'hold';`
  - `export interface RoutineSlotCoachCue { slotId: string; exerciseId: string; kind: CoachCueKind; label: string; targetWeightKg: number | null; targetReps: number; }`
  - `export function computeRoutineSlotCues(routine: Routine, sessions: WorkoutSession[], configsById: Map<string, ExerciseConfig>, catalogById: Map<string, CatalogExercise>, unit: WeightUnit): RoutineSlotCoachCue[]`
  - `export async function compressImageToWebp(file: File, maxDimension?: number, quality?: number): Promise<{ blob: Blob; width: number; height: number; mimeType: 'image/webp' }>`

- [ ] **Step 1: Write failing tests in `routine-coach.test.ts` and `body-metrics-panel.test.tsx`**

- `routine-coach.test.ts`: verify `computeRoutineSlotCues` returns `↗ Weight` (`up_weight`) when `nextPrescription` increases weight over the previous session, `↘ Reps` (`adjust_reps`) when reps adjust, and `Hold` when unchanged, working on any custom routine.
- `body-metrics-panel.test.tsx`: verify toggling the opt-in 14-point tape measurements form renders all 14 measurement inputs (`Neck`, `Shoulders`, `Chest`, `Left Bicep`, `Right Bicep`, `Left Forearm`, `Right Forearm`, `Waist`, `Abdomen`, `Hips`, `Left Thigh`, `Right Thigh`, `Left Calf`, `Right Calf`) and saves to `db.bodyMeasurements`; verify the Progress Photos section displays the local-only notice, filters by `front`/`side`/`back`, and supports side-by-side comparison of two saved photo dates.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/lib/routines/__tests__/routine-coach.test.ts src/components/stats/__tests__/body-metrics-panel.test.tsx`
Expected: FAIL — `routine-coach.ts`, `progress-photos.ts`, and expanded `BodyMetricsPanel` do not exist yet.

- [ ] **Step 3: Implement `routine-coach.ts`, `progress-photos.ts`, and Track 4C UI updates**

*(Skills: `impeccable`, `modern-web-guidance`, `impeccable-finish-reviewer`, `codebase-cleanup-refactor-clean`)*
1. `src/lib/routines/routine-coach.ts`: wrap `nextPrescription` for every `RoutineSlot` on any custom routine—synthesizing a default double-progression `ExerciseConfig` from `slot.repsMin`/`slot.repsMax` whenever no saved `db.exerciseConfigs` row exists—to emit compact progression cue badges (`↗ Weight`, `↘ Reps`, `Hold`) and weekly muscle goal progress chips.
2. `src/components/routines/routine-list.tsx` & `src/components/routines/routine-editor-sheet.tsx`: render progression cue pills and weekly muscle goal chips on custom routine cards and slots.
3. `src/lib/media/progress-photos.ts`: decode uploaded images with `createImageBitmap` (with `Image` fallback) so mobile EXIF orientation is preserved, resize on an offscreen `<canvas>` (default `maxDimension = 1280`, `quality = 0.82`) into `image/webp` `Blob` with automatic `'image/jpeg'` fallback when WebP encoding returns `null`, and catch `QuotaExceededError` cleanly.
4. `src/components/stats/body-metrics-panel.tsx`: add collapsible opt-in **Tape Measurements (14 points)** logger/history (using `db.bodyMeasurements`) and **Progress Photos (Local Only)** section with `Front` / `Side` / `Back` pose tags, WebP/JPEG compression, delete control, side-by-side date comparison viewer, and `URL.revokeObjectURL` cleanup in `useEffect` on unmount/change.

- [ ] **Step 4: Run targeted tests and full project verification**

Run (`verification-before-completion` + `requesting-code-review` + `impeccable-finish-reviewer`): `npm run lint; npx tsc --noEmit; npm test; npm run build` (plus targeted `npx vitest run src/lib/routines/__tests__/routine-coach.test.ts src/components/stats/__tests__/body-metrics-panel.test.tsx src/lib/db/__tests__/v2-schema-sync.test.ts src/lib/db/__tests__/backup.test.ts src/lib/db/__tests__/server-sync.test.ts`)
Expected: PASS (all green).

- [ ] **Step 5: Commit**

```powershell
git add src/lib/routines/routine-coach.ts src/lib/media/progress-photos.ts src/components/routines/routine-list.tsx src/components/routines/routine-editor-sheet.tsx src/components/stats/body-metrics-panel.tsx src/lib/routines/__tests__/routine-coach.test.ts src/components/stats/__tests__/body-metrics-panel.test.tsx; git commit -m "feat(coach,metrics): add Smart Routine Coach UI, 14-point measurements, and local progress photos"
```
