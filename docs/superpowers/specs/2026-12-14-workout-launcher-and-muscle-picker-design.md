# Workout Launcher & Tap-a-Muscle Overhaul Design

**Date:** 2026-12-14
**Tracks / Feedback Items:** Track 1 (`#4`, `#5`, `#7`, `#11`)
**Status:** Draft (Pending Builder Check & User Approval)

---

## Intent & Why

Starting a workout on mobile and desktop currently drops the user straight into an empty `/workout` route (`Freestyle Workout`) with zero choice of routines or past sessions, while the Tap-a-Muscle dialog caps selection at 3 muscles, lacks hover/tap muscle name feedback, and auto-generates exercises instead of letting the lifter choose what they actually want to do.

This design turns workout initiation into a calm, frictionless launcher sheet (bottom sheet on mobile, centered modal on desktop) that puts routines and recent workouts one tap away, enters fullscreen `/workout` only once a session is actually started, and upgrades Tap-a-Muscle into an unlimited, visually unmistakable muscle-by-muscle exercise selector.

## Goals, Non-Goals & Anti-Goals

### Goals
- Tapping `+` (mobile bottom nav) or `Start Workout` (desktop top bar) opens a unified `StartWorkoutSheet` (bottom sheet on mobile, centered modal on desktop) rather than navigating directly to `/workout`.
- `StartWorkoutSheet` lists **My Routines first** (all saved routines, 1-tap `Start`), followed by **Recent Workouts** with a 1-tap **`Copy`** button, plus quick triggers for **Empty Workout** and **Tap Muscles to Train**.
- Navigating directly to `/workout` when no active session exists renders the same Routines + Recent Workouts launcher instead of a dead-end `"No active workout"` screen.
- Remove the 3-muscle limit in Tap-a-Muscle; users can select any number of muscles (`1` to `21`).
- Make hovered and selected muscles unmistakably visible on `BodyMap` and display a live floating muscle-name callout pill on hover/focus/tap.
- Replace forced exercise auto-generation in Tap-a-Muscle with a guided muscle-by-muscle multi-select exercise picker (while keeping an optional secondary `"Auto-pick"` shortcut).

### Non-Goals
- Redesigning the active workout logging stage itself (`WorkoutStage`, `SetRow`, `KeypadSheet`).
- Changing how routine scheduling or rotation queues work on `/routines`.
- Rewriting `reopenFinishedWorkout()` (editing past workouts in place remains available inside `WorkoutDetailSheet`).

### Anti-Goals
- Never open stacked modals-on-modals when moving from Launcher → Tap-a-Muscle → Pick Exercises.
- Never silently overwrite an active in-progress workout when the user clicks Start/Copy; always reuse `ActiveSessionConflictDialog` or offer a prominent `Resume Active Workout` banner.
- Never mutate a historical `WorkoutSession` when the user clicks `Copy`.

## Constraints
- Follow the `v0.5.0` **Obsidian Precision** design system (`surface-elevated-sheet`, `surface-glass-card`, `liquid-pill-primary`, `liquid-pill-glass`, `modal-viewport-overlay z-50`, 1px matte borders, tabular numbers).
- Support both Dark and Light themes and viewports from `360×740` up to `1440×900` with zero horizontal overflow and `≥ 44×44px` touch targets on mobile.
- Work 100% offline against Dexie (`db.routines`, `db.workouts`, `db.activeWorkout`, `cacheDb.exercises`, `db.customExercises`).
- Respect active `GymProfile` equipment filtering once Track 3 ships (accept an optional gym equipment filter with 1-tap override in the Tap-a-Muscle exercise picker).
- Preserve accessibility via `useDialogA11y`, keyboard navigation, and `aria-live` announcements for muscle selection.

## Approaches Considered

### Approach A — Unified Multi-View Sheet with Muscle Stepper *(Selected)*
- One `StartWorkoutSheet` hosted at the `AppShell` level (and callable from Home's `Tap-a-Muscle` trigger) transitions smoothly across views inside the same sheet (`launcher` → `muscle-select` → `muscle-exercises`):
  - **View 1 (`launcher`):** Optional `Resume Active Workout` banner (if a draft is live), **My Routines** list (`Start`), **Recent Workouts** list (`Copy`), and footer/quick actions (`Empty Workout`, `Tap Muscles to Train`).
  - **View 2 (`muscle-select`):** Interactive `BodyMap` (`Front | Back | Both`), unlimited muscle selection, vivid selected/hover highlighting, floating callout pill showing hovered/last-tapped muscle name + state (`"Quads · Selected"` / `"Hamstrings · Tap to add"`), removable chips, and `Choose Exercises (N) →` CTA.
  - **View 3 (`muscle-exercises`):** Horizontal scrollable muscle progress tabs (`Quads (2)`, `Hamstrings (0)`, …), search input auto-scoped to the active muscle, primary-only default with an `Include secondary` toggle, multi-select exercise rows (showing `ExerciseArt`, equipment, and checkmark), `Next: <Muscle> →` button, optional quiet `Auto-pick` link, and `Start Workout (N exercises)` primary CTA.
- **Trade-offs:** Slightly richer internal view state inside one sheet, but eliminates jarring modal stacking and lets lifters hop freely between muscles before launching.

### Approach B — Separate Launcher Sheet + Chained Full-Screen Pickers
- Launcher opens `MuscleFocusDialog`, which then opens `ExercisePickerSheet` once per muscle in sequence.
- **Trade-offs:** Reuses `ExercisePickerSheet` with less view-switching state, but becomes awkward with 4+ muscles and makes returning to a previous muscle clunky.

**Why Approach A was chosen:** It keeps the entire pre-workout flow inside one cohesive, fast bottom sheet on mobile (and modal on desktop), matching the user's request for a smooth bottom-sheet launcher that transitions fullscreen only once the workout starts.

## Decisions Made

### 1. Launcher Entry Points & Active Session Handling
- Mobile `BottomNav` center `+` button and desktop top bar `Start Workout` button open `StartWorkoutSheet` in `launcher` mode instead of calling `startFreestyleWorkout()` immediately.
- Home's `Tap-a-Muscle` button opens `StartWorkoutSheet` directly in `muscle-select` mode (replacing the standalone `MuscleFocusDialog` flow so there is a single source of truth).
- If `db.activeWorkout.get('current')` exists:
  - The top of `launcher` displays a highlighted **Resume Active Workout** banner (`{draft.name} · elapsed · N sets`) that closes the sheet and navigates straight to `/workout`.
  - Clicking `Start`, `Copy`, `Empty Workout`, or `Start Targeted Workout` while a draft exists triggers `ActiveSessionConflictDialog` (Resume current vs Discard & start new), matching existing conflict protection.

### 2. Launcher Order & Copy Recent Workout
- **Order inside `launcher`:**
  1. `Resume Active Workout` banner *(only when active draft exists)*
  2. Quick actions row: `Empty Workout` and `Tap Muscles`
  3. **My Routines** *(all saved routines, sorted by schedule/recency, each with exercise preview and 1-tap `Start`)*
  4. **Recent Workouts** *(up to 10 most recent completed sessions, showing title, date, set count, and 1-tap `Copy`)*
- **`copyWorkoutToDraft(session, opts)`** (new pure helper in `src/lib/workout/session-starters.ts`):
  - Creates a brand-new `ActiveWorkoutDraft` with `id: 'current'`, `date: toLocalDateIso(now)`, `startedAt: now`, `reopenedFromWorkoutId: null`, `routineId: session.routineId ?? null`, `name: session.name`, and fresh generated IDs for every `WorkoutExercise` and `WorkoutSet`.
  - Copies all exercises, supersets, set phases (`warmup`/`work`), set types (`normal`/`drop`/`myo`/`rest-pause`/`cluster`), and previous `weightKg` / `reps` / `durationSec` / `sides` **with `done: false`** and `weightOrigin: 'last'`.
  - Never mutates the source `WorkoutSession`.
- **Home's `Recent Sessions` section:** Adds a `Copy` action alongside `Continue` (or lets users copy directly from Home rows as well as `WorkoutDetailSheet`).

### 3. `/workout` Empty State Parity
- If a user visits `/workout` directly when no active workout exists, `EmptyWorkoutView` renders the same Routines list (`Start`), Recent Workouts list (`Copy`), `Empty Workout`, and `Tap Muscles` launcher inline so there is no dead-end screen.

### 4. BodyMap Highlighting & Live Muscle Callout
- Enhance `BodyMap` (`src/components/muscles/body-map.tsx`) with an optional `selectionMode?: boolean` (or interactive callout support even without `valueLabels`):
  - Selected regions render with a vivid cobalt fill (`95%` intensity), `2.25px` high-contrast border (`var(--foreground)`), and crisp glow so highlighted muscles stand out immediately on both Dark and Light themes.
  - Unselected regions show a clear hover/focus highlight (`cobalt/25` fill + `1.25px` `cobalt/70` stroke) instead of an invisible `opacity-90` change.
  - Hovering, focusing, or tapping any muscle updates a visible floating callout pill above/beside the silhouette showing the muscle's human label and state (e.g., `Quads · Selected` or `Hamstrings · Tap to select`). On touch devices, tapping a muscle toggles selection AND displays the callout for that muscle until another muscle is tapped.
- Remove the `slice(-2)` 3-muscle limit everywhere; `selectedMuscles` accepts all 21 muscles (`MuscleSlug[]`) with a `"Clear all"` control when `>= 2` are selected.

### 5. Muscle-by-Muscle Multi-Select Exercise Picker
- From `muscle-select`, tapping `Choose Exercises (N) →` moves to `muscle-exercises` initialized on `selectedMuscles[0]`.
- Top strip shows clickable muscle tabs in selection order with per-muscle picked counts (`Quads (2)`, `Hamstrings (0)`).
- Search bar filters exercises for the active muscle tab; defaults to `ex.primaryMuscle === activeMuscle`, with an inline `Include secondary` toggle (`ex.secondaryMuscles.includes(activeMuscle)`).
- Tapping an exercise row toggles it in a deduplicated ordered selection list (an exercise picked under one muscle shows as already selected if encountered under another muscle's secondary matches).
- Primary footer button:
  - If there is a next unvisited/subsequent muscle tab, offers `Next: <NextMuscle> →` alongside `Start Workout (M)` (enabled as soon as `M >= 1`).
  - On the last muscle tab, `Start Workout (M)` is the sole primary CTA.
- A quiet secondary `Auto-pick` button lets users in a hurry run the existing frequency-ranked suggestion (updated to support `> 3` muscles cleanly) and pre-populate checkboxes rather than immediately launching blindly — so the user can still inspect/tweak before tapping `Start Workout`.
- **`startSelectedExercisesWorkout(exercises, muscles, history, opts)`** (new helper in `src/lib/workout/session-starters.ts`): creates the `ActiveWorkoutDraft` with 3 default working sets per selected exercise (pre-filled from last history if available, `done: false`), named after the selected muscles (e.g., `"Quads & Hamstrings"` for 1–2 muscles, `"Targeted Workout"` for 3+).

## What's Left to the Builder
- Exact transition animation timing between sheet sub-views (`launcher` ↔ `muscle-select` ↔ `muscle-exercises`), following `SPRING_SHEET` / `reducedMotion`.
- Exact cap on visible recent workouts before showing a subtle `"Show more"` expansion (default 8–10).
- Whether Home's `Tap-a-Muscle` tile calls a context hook from `AppShell` (`useWorkoutLauncher()`) or dispatches a shared launcher state provider.
