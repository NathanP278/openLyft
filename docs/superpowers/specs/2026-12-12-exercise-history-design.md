# Design: Per-Exercise History & Unified Exercise Detail Sheet

**Date:** 2026-12-12  
**Status:** Approved  
**Scope:** Project 1 of 4 (Per-exercise history, Body heatmap upgrade, Cross-app import compatibility, Hevy parity overhaul)

## Intent & Why

Lifters need to check what they lifted on an exercise in their most recent session, see how those numbers compare against previous sessions, and review their full session-by-session history—from wherever they interact with an exercise (the Exercises list, an active workout card, Stats, or the Routine editor) without leaving their current screen.

Today, exercise details are split across two disconnected modals:
- `src/app/exercises/page.tsx` renders an inline modal with exercise art, a muscle map, and form cues, but no history or stats.
- `src/components/stats/exercise-detail-sheet.tsx` only opens from `src/app/stats/page.tsx` and only shows all-time PRs, a static e1RM sparkline, and a rep-max ladder—with no recent-session stats and no session-by-session set log.
- During an active workout, the exercise title in `src/components/workout/exercise-card.tsx` is not clickable.

Unifying these into a single 3-tab `ExerciseDetailSheet` (**Summary**, **History**, **About**) gives every exercise one consistent, fast-to-scan popup.

## Goals, Non-Goals, and Anti-Goals

### Goals
- Open the same `ExerciseDetailSheet` popup when tapping an exercise from:
  1. The **Exercises** page (`src/app/exercises/page.tsx`),
  2. An **active workout** card's exercise name (`src/components/workout/exercise-card.tsx` / `workout-stage.tsx`),
  3. The **Stats** page (`src/app/stats/page.tsx`), and
  4. A **Routine editor** slot (`src/components/routines/routine-editor-sheet.tsx`).
- Present three separate tabs inside the popup:
  - **Summary (landing tab when the user has >= 1 completed session):** Most recent session stats (Top Weight, Best e1RM, Session Volume, Total Reps / Working Sets) with deltas vs. the immediately preceding session, an interactive trend comparison graph for those same stats, plus All-Time PRs and the Rep-Max Records Ladder.
  - **History (separate tab):** Full reverse-chronological session-by-session log with every completed set (weight, reps, partial reps, duration/distance, RIR/RPE, warmup/drop/failure/rest-pause/cluster tags, unilateral L/R sets, exercise notes, and PR badges).
  - **About (landing tab when the user has 0 sessions):** Exercise art, muscle map, primary/secondary muscle tags, and form cues.
- Default to **About** when an exercise has zero logged sessions, and **Summary** once at least one completed session exists.

### Non-Goals
- Editing or deleting past workout sessions from inside this sheet.
- Creating a separate `/exercises/[id]` page route.
- Redesigning the `BodyMap` SVG component itself (covered in Design #2).
- Changing workout import parsers (covered in Design #3).

### Anti-Goals
- Mixing the full set-by-set history list into the Summary landing page (Summary stays focused on most-recent stats + comparison graph + PRs; History is its own tab).
- Interrupting an active workout, losing unsaved set inputs, or resetting the rest timer when inspecting an exercise mid-session.
- Duplicating IndexedDB or catalog queries when the parent screen already holds them.

## Constraints
- Respect user preferences: `unit` (`kg`/`lb`), `effortScale` (`rir`/`rpe`), `bodyMapSex` (`male`/`female`), and per-exercise `dbLoadSnapshot`.
- Handle all `WorkoutSet` variants cleanly: weighted, bodyweight, timed (`durationSec`), distance (`distanceM`), unilateral (`sides: { L, R }`), failed attempts (`reps: 0`), lengthened partials (`partialReps`), and warmup vs. working sets.
- Match existing glassmorphic UI primitives (`surface-elevated-sheet`, `surface-glass-card`, `liquid-pill-glass`, `touch-target`, `tabular-nums`) and accessibility standards (`useDialogA11y`, `role="tablist"`/`tab`/`tabpanel`, keyboard-focusable controls).
- Support clean stacking when opened on top of another modal sheet (such as `RoutineEditorSheet`).

## Approaches

1. **Approach A — Unified `ExerciseDetailSheet` wired into each entry point (Chosen)**
   - Extend `src/lib/analytics/exercise-stats.ts` with session-by-session history and recent-session delta helpers.
   - Rebuild `src/components/stats/exercise-detail-sheet.tsx` into the 3-tab modal and pass data from each calling page (`exercises/page.tsx`, `workout-stage.tsx`, `stats/page.tsx`, `routine-editor-sheet.tsx`).
   - *Trade-offs:* Requires light prop wiring at 4 entry points, in exchange for zero duplicate IndexedDB/catalog subscriptions, predictable modal stacking, and simple isolated unit/component tests.

2. **Approach B — Global sheet mounted once in `AppShell` via `useUiStore` (Rejected)**
   - Any component triggers `openExerciseDetail(exerciseId)` and the sheet queries IndexedDB and catalog itself.
   - *Trade-offs:* Less prop wiring, but duplicates live queries already active on parent pages and complicates focus-trap and z-index coordination when opened over nested sheets.

3. **Approach C — Dedicated `/exercises/[id]` route (Ruled Out)**
   - Navigating away during an active workout disrupts set logging and rest timers.

**Decision:** Approach A.

## Detailed Design

### 1. Analytics & History Data Layer (`src/lib/analytics/exercise-stats.ts`)

Extend the existing analytics module with pure, memoizable functions:

- **Extended `ExerciseHistoryPoint`:** Add `workoutName: string`, `finishedAt: number`, `workingSets: number`, `totalReps: number`, `bestDurationSec: number | null`, `totalDurationSec: number`, and `totalDistanceM: number` alongside existing `date`, `workoutId`, `bestE1rmKg`, `topWeightKg`, and `sessionVolumeKg`.
- **`ExerciseSessionSetEntry`:** Normalized per-set record for display in History, preserving `id`, `phase`, `type`, `weightKg`, `reps`, `partialReps`, `durationSec`, `distanceM`, `rir`, `sides`, `drops`, `clusters`, `tempo`, `note`, plus computed `isPrWeight` and `isPrE1rm` flags.
- **`ExerciseSessionLogEntry`:** Per-session record containing `workoutId`, `date`, `finishedAt`, `workoutName`, `isDeload`, `note`, `dbLoadSnapshot`, `unitSnapshot`, `workingSets`, `totalReps`, `topWeightKg`, `bestE1rmKg`, `sessionVolumeKg`, `bestDurationSec`, `totalDurationSec`, `totalDistanceM`, and `sets: ExerciseSessionSetEntry[]` (only completed sets where `done === true`).
- **`RecentSessionComparison`:**
  - `latest: ExerciseSessionLogEntry`
  - `previous: ExerciseSessionLogEntry | null`
  - `deltas`: signed numeric differences (`topWeightKg`, `bestE1rmKg`, `sessionVolumeKg`, `totalReps`, `bestDurationSec`, `totalDurationSec`) when `previous` exists, `null` otherwise.
- **`computeExerciseHistory(exerciseId, sessions)`:**
  - **Session inclusion *(agent call)*:** Only sessions with at least 1 completed working set (`done === true && phase !== 'warmup'`) are included in `entries`, `summary.sessionCount`, and the `History ({N})` badge so counts stay consistent across Summary and History; warmup-only sessions are excluded.
  - **PR tagging *(agent call)*:** Walks sessions chronologically. The exercise's very first session acts as the baseline (no PR badges on session 1). In subsequent sessions, only the single peak working set per session that strictly beats the prior all-time best weight or best e1RM receives `isPrWeight` / `isPrE1rm` (warmups and 0-rep attempts excluded), preventing noisy badges on intermediate ramp sets.
  - **Deload comparison *(agent call)*:** `recentComparison` always compares `latest` against the immediately preceding session (including deloads) and surfaces a `Deload` badge on the Summary card header whenever `latest.isDeload` or `previous?.isDeload` is true so any dip is transparent.
  - **Partial reps *(agent call)*:** `partialReps` are displayed in History rows (e.g., `10 + 3`) but excluded from `totalReps`, e1RM, and rep-max calculations, matching `effectiveSetWeightAndReps`.
  - **Units & dumbbell load mode *(agent call)*:** All weights in Summary, charts, and History are formatted in the user's current `unit` setting (`kg`/`lb`) for apples-to-apples comparison (`unitSnapshot` is retained on the record only as metadata). Calculations (`topWeightKg`, `bestE1rmKg`, `sessionVolumeKg`, PRs) use canonical effective load (doubled when `dbLoadSnapshot === 'each'`, matching `effectiveSetWeightAndReps` and `computeWorkingVolumeKg`), while History set rows display the raw logged per-hand weight with an `ea` suffix (e.g., `20 kg ea × 10`) when `dbLoadSnapshot === 'each'` so rows match what the lifter logged on `ExerciseCard`.
  - **Timed, distance, and bodyweight exercises *(agent call)*:** When an exercise has no weighted working sets across its history, Summary dynamically adapts its tiles and chart metric pills—showing `Best Duration`, `Total Duration`, and `Working Sets` (with `Duration` as the default chart metric) for timed exercises, or `Bodyweight`, `Best Set Reps`, `Total Reps`, and `Working Sets` (with `Reps` as the default chart metric) for unweighted rep exercises.
  - Returns `entries` sorted reverse-chronologically (most recent first) and `recentComparison`.

### 2. Unified `ExerciseDetailSheet` (`src/components/stats/exercise-detail-sheet.tsx`)

- **Props:** `exerciseId`, `catalogById`, `sessions`, `unit`, `effortScale` (default `'rir'`), `bodyMapSex` (default `'male'`), optional `isFavorite` + `onToggleFavorite`, optional `zIndexClass` (for nested stacking over `RoutineEditorSheet`), and `onClose`.
- **Header:**
  - `ExerciseArt` (48px), exercise name, subtitle (`{Primary Muscle} · {Equipment} · {N} sessions`), optional favorite star toggle, and close button.
- **Tab Bar (3 tabs):**
  - `Summary` | `History ({sessionCount})` | `About`
  - **Default tab:** `'summary'` if `summary.sessionCount > 0`, otherwise `'about'` (re-evaluated whenever `exerciseId` changes).

#### Tab 1: Summary (Landing tab when >= 1 session)
- **Most Recent Session card:**
  - Header with relative date (e.g., `4 days ago` / `Today`), formatted date, and workout name.
  - 2×2 (or 4-column on wider screens) stat grid:
    1. **Top Weight** (heaviest working set weight, or bodyweight/duration fallback)
    2. **Best e1RM** (estimated 1RM from working sets)
    3. **Session Volume** (total working volume)
    4. **Total Reps** (with `{workingSets} working sets` sub-label)
  - Each stat tile shows a signed delta pill against the immediately preceding session (emerald positive, coral negative, muted zero; omitted when there is only 1 session).
- **Trend Comparison chart:**
  - Metric switcher pills: **Top Weight**, **e1RM**, **Volume**, **Reps** (matching the 4 recent-session stats).
  - Interactive SVG line chart with subtle area fill, Y-axis min/max labels, X-axis start/end dates, highlighted latest data point, and tappable/focusable points. Selecting any point displays its exact value, date, and workout name in a compact readout bar above the chart (defaults to the most recent session).
- **All-Time PRs & Rep-Max Ladder:**
  - Existing 4-tile All-Time PR grid (Best e1RM, Heaviest, Best Session, Most Reps) and Rep-Max Records Ladder (1RM–12RM) below the chart.
- **Empty state** (if the user manually switches to Summary with 0 sessions): clean message explaining that logging a completed set unlocks recent stats and trend charts.

#### Tab 2: History (Separate tab)
- **Filter bar *(builder/agent call)*:** "Working sets only" toggle (defaults to off so warmups are visible with a distinct `W` badge, and can be hidden in one tap).
- **Session list:** Reverse-chronological cards, one per session containing completed sets for this exercise.
  - Card header: date + relative date, workout name, optional `Deload` pill, and compact summary (`Vol`, `e1RM`).
  - Set rows: set number (`W` for warmup, `1..N` for working), set-type tag (`Drop`, `Fail`, `RP`, `Cluster`) when non-normal, weight × reps (including `+N` partials, `L / R` unilateral breakdown, or duration/distance), effort badge (`RIR 2` or `RPE 8` per `effortScale`), and a subtle PR trophy badge on PR sets.
  - Exercise note displayed beneath the sets if present.
- **Pagination *(builder/agent call)*:** Show the most recent 20 sessions initially with a "Show older sessions" button when more exist, keeping large imported histories snappy.

#### Tab 3: About
- Animated `ExerciseArt` + `BodyMap` (primary muscle = `1.0`, secondary muscles = `0.45`), muscle tags, and numbered Form Cues (`instructions`).

### 3. Entry Point Integration
- **`src/app/exercises/page.tsx`:** Replace the inline exercise modal with `ExerciseDetailSheet`, passing `sessions` (via `useLiveQuery(() => db.workouts.toArray())`), `unit`, `effortScale`, `bodyMapSex`, `isFavorite`, and `onToggleFavorite`.
- **`src/components/workout/exercise-card.tsx` & `src/components/workout/workout-stage.tsx`:** Add `onInspectExercise?: () => void` to `ExerciseCard` and make the exercise header (art + title) a `<button>` when provided (with a subtle visual hover/chevron cue). `WorkoutStage` stores `inspectExerciseId` state and renders `ExerciseDetailSheet`.
- **`src/app/stats/page.tsx`:** Pass `effortScale` and `bodyMapSex` to the upgraded `ExerciseDetailSheet`.
- **`src/components/routines/routine-editor-sheet.tsx`:** Make each slot's exercise name clickable to open `ExerciseDetailSheet` (with higher z-index so it layers cleanly above the routine editor sheet).
- **Uncapped history consistency *(agent call)*:** `WorkoutStage` (`.limit(250)`) and `routines/page.tsx` (`.limit(60)`) cap their live workout queries for background performance. To guarantee identical All-Time PRs, Rep-Max Ladders, and session counts from every entry point without duplicating background subscriptions, `ExerciseDetailSheet` accepts `sessions?: WorkoutSession[]`: when passed by `exercises/page.tsx` and `stats/page.tsx` (which already load full `db.workouts.toArray()`), it uses them directly; when omitted (from `WorkoutStage` and `RoutineEditorSheet`), the sheet runs an on-demand `useLiveQuery(() => db.workouts.toArray())` **only while `exerciseId !== null`** (and reads `unit`/`effortScale`/`bodyMapSex` from passed props).

## What's Left to the Builder
- Exact SVG chart dimensions, padding, and hit-target radii (ensuring comfortable touch selection on mobile).
- Relative date formatting helper (`Today`, `Yesterday`, `N days ago`, `N weeks ago`, falling back to `MMM D, YYYY`).
- Unit tests for `computeExerciseHistory` (deltas, PR tagging, warmup exclusion, unilateral & bodyweight sets) and component tests for `ExerciseDetailSheet` (default tab behavior for 0 vs >= 1 sessions, Summary chart metric switching, History warmup toggle, and `ExerciseCard` title click in `WorkoutStage`).
