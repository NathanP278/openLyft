# Workout Launcher & Tap-a-Muscle Overhaul Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace direct `/workout` blank starts with a unified mobile bottom-sheet / desktop modal `StartWorkoutSheet` (Routines first → Recent Workouts with 1-tap `Copy` → Empty Workout & Tap-a-Muscle), and upgrade Tap-a-Muscle to unlimited muscle selection, clear highlights with a live muscle-name callout, and a guided muscle-by-muscle multi-select exercise picker.

**Architecture:** Extract pure workout-starting helpers (`copyWorkoutToDraft`, `startSelectedExercisesWorkout`) in `src/lib/workout/session-starters.ts`, add interactive highlight & selection callout mode to `BodyMap`, build a single multi-view `StartWorkoutSheet` (`launcher` | `muscle-select` | `muscle-exercises`) mounted via a lightweight `WorkoutLauncherContext` in `AppShell`, and reuse the same launcher view inside `/workout`'s empty state and Home's Tap-a-Muscle trigger.

**Tech Stack:** Next.js 16 (App Router, React 19), TypeScript, Tailwind CSS v4 (Obsidian Precision matte tokens), Dexie + `dexie-react-hooks`, `motion/react`, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-14-workout-launcher-and-muscle-picker-design.md`

## Global Constraints

- Work directly on `main`; never stage or commit `.openidea/`.
- Follow the `v0.5.0` **Obsidian Precision** matte design system (`surface-elevated-sheet`, `surface-glass-card`, `liquid-pill-primary`, `liquid-pill-glass`, `modal-viewport-overlay z-50`, 1px borders, tabular numbers).
- Support Dark & Light themes and viewports `360×740` through `1440×900` with zero horizontal overflow and `≥ 44×44px` mobile touch targets.
- Operate 100% offline against Dexie (`db.routines`, `db.workouts`, `db.activeWorkout`, `cacheDb.exercises`, `db.customExercises`).
- Never open stacked modals-on-modals for Launcher → Tap-a-Muscle → Pick Exercises; transition views inside `StartWorkoutSheet`.
- Never silently overwrite an active `db.activeWorkout`; reuse `ActiveSessionConflictDialog` or show a prominent `Resume Active Workout` banner.
- Never mutate a historical `WorkoutSession` when copying.

## Review Focus

1. **Copying a recent workout with unilateral (`sides`), warm-up, and drop/cluster sets** — all copied sets must reset `done: false` (including `sides.L.done` and `sides.R.done`), receive fresh `id`s, keep `reopenedFromWorkoutId: null`, and leave the source session untouched in Dexie.
2. **Selecting an exercise across multiple muscle tabs via `Include secondary`** — picking an exercise on `Quads` and encountering it again as a secondary mover on `Glutes` must show it as already checked and must never duplicate it in the final workout draft.
3. **Switching or unselecting muscles after picking exercises** — returning from `muscle-exercises` to `muscle-select`, deselecting a muscle, and advancing again must keep the active tab valid (never blank/undefined) and preserve still-selected exercises cleanly.
4. **Starting or copying a workout from `StartWorkoutSheet` when a live draft already exists** — must trigger `ActiveSessionConflictDialog` instead of overwriting `db.activeWorkout`, while clicking `Resume Active Workout` navigates directly to `/workout`.
5. **Touching a muscle on mobile (`360px`) in `BodyMap` selection mode** — tapping toggles selection AND displays the floating callout pill with the human muscle label (`Quads · Selected` / `Quads · Removed`) without requiring mouse hover or `valueLabels`.

## File Structure

- Modify: `src/lib/workout/session-starters.ts` — add `copyWorkoutToDraft` and `startSelectedExercisesWorkout`; remove 3-muscle cap in `startMuscleWorkout` (kept as the `Auto-pick` suggestion helper).
- Test: `src/lib/workout/__tests__/session-starters.test.ts` — unit tests for copying workouts, selected-exercise starters, and unlimited-muscle auto-pick suggestions.
- Modify: `src/components/muscles/body-map.tsx` — add `selectionMode?: boolean` with high-contrast selected/hover styling and always-active floating callout pill on hover/focus/tap.
- Test: `src/components/muscles/__tests__/body-map.test.tsx` — selection-mode callout, tap feedback, and highlight classes.
- Create: `src/components/workout/workout-launcher-context.tsx` — `WorkoutLauncherProvider` & `useWorkoutLauncher()` (`openLauncher`, `openMusclePicker`).
- Create: `src/components/workout/start-workout-sheet.tsx` — unified 3-view sheet (`launcher` | `muscle-select` | `muscle-exercises`) + exported reusable `WorkoutLauncherContent` for `/workout` empty state.
- Test: `src/components/workout/__tests__/start-workout-sheet.test.tsx` — launcher order, Copy workflow, conflict dialog, unlimited muscles, muscle-by-muscle multi-select + dedup + `Include secondary`.
- Modify: `src/components/shell/app-shell.tsx` — host `WorkoutLauncherProvider` + `<StartWorkoutSheet />`; wire `BottomNav` `+` and desktop top-bar `Start Workout` to `openLauncher()`.
- Modify: `src/components/workout/workout-stage-bars.tsx` & `src/app/workout/page.tsx` — render `WorkoutLauncherContent` inside `EmptyWorkoutView` when no workout is active.
- Modify: `src/app/page.tsx` — wire Home's `Tap-a-Muscle` trigger to `openMusclePicker()` (removing the 3-muscle `slice(-2)` cap and standalone `MuscleFocusDialog` state) and add 1-tap `Copy` on `Recent Sessions` rows.
- Modify: `src/components/shell/__tests__/shell.test.tsx` — verify `+` / `Start Workout` opens `StartWorkoutSheet` instead of immediately creating a freestyle draft.

---

### Task 1: Pure Workout-Starter Helpers (`copyWorkoutToDraft` & `startSelectedExercisesWorkout`)

**Files:**
- Modify: `src/lib/workout/session-starters.ts:170-235`
- Test: `src/lib/workout/__tests__/session-starters.test.ts`

**Interfaces:**
- Consumes: `ActiveWorkoutDraft`, `WorkoutSession`, `CatalogExercise`, `MuscleSlug`, `generateId`, `toLocalDateIso`
- Produces:
  - `copyWorkoutToDraft(session: WorkoutSession, opts?: { gymId?: string | null; now?: number }): ActiveWorkoutDraft`
  - `startSelectedExercisesWorkout(exercises: CatalogExercise[], muscles: MuscleSlug[], history: WorkoutSession[], opts?: { gymId?: string | null; now?: number }): ActiveWorkoutDraft`
  - `suggestExercisesForMuscles(muscles: MuscleSlug[], catalog: CatalogExercise[], history: WorkoutSession[], opts?: { limitPerMuscle?: number; maxTotal?: number }): CatalogExercise[]`

- [ ] **Step 1: Write the failing tests**

Create/extend `src/lib/workout/__tests__/session-starters.test.ts` asserting:
```ts
it('copyWorkoutToDraft clones exercises, supersets, unilateral sides, drops, and warmups unchecked with fresh IDs', () => {
  const draft = copyWorkoutToDraft(sourceSession, { gymId: 'gym-1', now: 1_765_000_000_000 });
  expect(draft.id).toBe('current');
  expect(draft.reopenedFromWorkoutId).toBeUndefined();
  expect(draft.name).toBe(sourceSession.name);
  expect(draft.exercises[0].id).not.toBe(sourceSession.exercises[0].id);
  expect(draft.exercises[0].sets[0].done).toBe(false);
  expect(draft.exercises[0].sets[0].weightKg).toBe(80);
  expect(draft.exercises[0].sets[0].weightOrigin).toBe('last');
  expect(draft.exercises[1].sets[0].sides?.L.done).toBe(false);
  expect(draft.exercises[1].sets[0].sides?.R.done).toBe(false);
  expect(sourceSession.exercises[0].sets[0].done).toBe(true); // untouched
});

it('startSelectedExercisesWorkout deduplicates exercises, names 1-2 muscles vs 3+, and prefills from history', () => {
  const draft = startSelectedExercisesWorkout([squat, squat, rdl], ['quadriceps', 'hamstring'], history, { now: 1_765_000_000_000 });
  expect(draft.exercises).toHaveLength(2);
  expect(draft.name).toBe('Quads & Hamstrings');
  expect(draft.exercises[0].sets).toHaveLength(3);
  expect(draft.exercises[0].sets[0].done).toBe(false);
  const multi = startSelectedExercisesWorkout([squat], ['quadriceps', 'hamstring', 'calves', 'gluteal'], []);
  expect(multi.name).toBe('Targeted Workout');
});

it('suggestExercisesForMuscles supports >3 muscles without dropping muscles', () => {
  const suggested = suggestExercisesForMuscles(['chest', 'lats', 'quadriceps', 'hamstring', 'calves'], catalog, []);
  expect(new Set(suggested.map((e) => e.primaryMuscle)).size).toBe(5);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/lib/workout/__tests__/session-starters.test.ts`
Expected: FAIL with missing exports `copyWorkoutToDraft`, `startSelectedExercisesWorkout`, `suggestExercisesForMuscles`.

- [ ] **Step 3: Implement helpers in `src/lib/workout/session-starters.ts`**

Add `copyWorkoutToDraft`, `startSelectedExercisesWorkout`, and `suggestExercisesForMuscles` (reused by `startMuscleWorkout`). Use `MUSCLE_METADATA[m].label` for readable 1–2 muscle workout names (`"${label} Focus"` for 1, `"${a} & ${b}"` for 2, `"Targeted Workout"` for 3+). For `copyWorkoutToDraft`, deep-copy `sides`, `drops`, and `clusters`, reset `done: false` on every set and side, set `weightOrigin: 'last'`, clear `completedAt`, and assign fresh `generateId('wex')` / `generateId('set')`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- src/lib/workout/__tests__/session-starters.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/lib/workout/session-starters.ts src/lib/workout/__tests__/session-starters.test.ts
git commit -m "feat(workout): add copyWorkoutToDraft and multi-muscle selected-exercise starters"
```

---

### Task 2: `BodyMap` Interactive Selection Mode & Floating Muscle Callout

**Files:**
- Modify: `src/components/muscles/body-map.tsx:22-95,295-345,410-465`
- Test: `src/components/muscles/__tests__/body-map.test.tsx`

**Interfaces:**
- Consumes: `BodyMapProps`, `MUSCLE_METADATA`
- Produces: Extended `BodyMapProps` adding `selectionMode?: boolean` (enables callout pill on hover/focus/tap even when `valueLabels` is omitted, plus vivid selected & hover styling).

- [ ] **Step 1: Write the failing tests**

Extend `src/components/muscles/__tests__/body-map.test.tsx`:
```ts
it('shows floating muscle-name callout on tap/hover in selectionMode without valueLabels', async () => {
  const onSelect = vi.fn();
  render(<BodyMap mode="volume" selectionMode values={{}} selected={['quadriceps']} onSelectMuscle={onSelect} />);
  const quadsBtn = screen.getAllByRole('button', { name: /quads/i })[0];
  fireEvent.mouseEnter(quadsBtn);
  expect(screen.getByTestId('body-map-callout')).toHaveTextContent(/Quads.*Selected/i);
  fireEvent.click(quadsBtn);
  expect(onSelect).toHaveBeenCalledWith('quadriceps');
  expect(screen.getByTestId('body-map-callout')).toHaveTextContent(/Quads/i);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/components/muscles/__tests__/body-map.test.tsx`
Expected: FAIL because `body-map-callout` does not render without `valueLabels`.

- [ ] **Step 3: Implement `selectionMode` in `src/components/muscles/body-map.tsx`**

Update `canInspect = !isMini && (Boolean(valueLabels) || Boolean(selectionMode))`. Track `lastTappedMuscle` on pointer/click so touch devices keep the floating `body-map-callout` visible (`"${label} · Selected"` vs `"${label} · Tap to select"` / `"Removed"`), with `aria-live="polite"`. In `selectionMode`, give selected regions `95%` cobalt mix + `2.25px` `var(--foreground)` stroke + crisp glow, and give hovered/focused unselected regions a visible `color-mix(in srgb, var(--cobalt) 28%, transparent)` fill + `1.25px` cobalt stroke.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- src/components/muscles/__tests__/body-map.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/components/muscles/body-map.tsx src/components/muscles/__tests__/body-map.test.tsx
git commit -m "feat(muscles): add selectionMode callout and high-contrast highlights to BodyMap"
```

---

### Task 3: Unified `StartWorkoutSheet` & `WorkoutLauncherContext`

**Files:**
- Create: `src/components/workout/workout-launcher-context.tsx`
- Create: `src/components/workout/start-workout-sheet.tsx`
- Test: `src/components/workout/__tests__/start-workout-sheet.test.tsx`

**Interfaces:**
- Consumes: `copyWorkoutToDraft`, `startWorkoutFromRoutine`, `startFreestyleWorkout`, `startSelectedExercisesWorkout`, `suggestExercisesForMuscles`, `BodyMap` (`selectionMode`), `ActiveSessionConflictDialog`, `ExerciseArt`, `loadExerciseCatalog`, `filterAndRankExercises`
- Produces:
  - `WorkoutLauncherProvider`, `useWorkoutLauncher(): { openLauncher: () => void; openMusclePicker: (initialMuscles?: MuscleSlug[]) => void; closeLauncher: () => void }`
  - `StartWorkoutSheet`, `WorkoutLauncherContent` (inline launcher used both in the sheet and `/workout` empty state)

- [ ] **Step 1: Write the failing tests**

Create `src/components/workout/__tests__/start-workout-sheet.test.tsx` asserting:
1. Launcher lists **My Routines first** (`Start`), then **Recent Workouts** (`Copy`), plus `Empty Workout` and `Tap Muscles`.
2. When `db.activeWorkout` exists, shows `Resume Active Workout` banner at top; clicking `Start` or `Copy` opens `ActiveSessionConflictDialog` instead of overwriting the draft.
3. Clicking `Copy` on a recent workout creates a fresh unchecked `db.activeWorkout` without mutating the source `db.workouts` record and navigates to `/workout`.
4. Entering `Tap Muscles` allows selecting **4+ muscles** (no 3-muscle cap), shows removable muscle chips + `Clear all`, transitions to `muscle-exercises` on `Choose Exercises (4)`, filters by active muscle with `Include secondary` toggle, lets users check multiple exercises across tabs without duplicates, survives going back and deselecting a muscle cleanly, supports quiet `Auto-pick` pre-checking, and launches `/workout` on `Start Workout (N)`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/components/workout/__tests__/start-workout-sheet.test.tsx`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `workout-launcher-context.tsx` and `start-workout-sheet.tsx`**

Implement:
- `WorkoutLauncherProvider` managing `{ open: boolean; initialView: 'launcher' | 'muscle-select'; initialMuscles?: MuscleSlug[] }`.
- `WorkoutLauncherContent` rendering: Resume banner (if live draft), `Empty Workout` + `Tap Muscles` quick row, **My Routines** list (`Start`), and **Recent Workouts** list (latest 10, with `Copy`).
- `StartWorkoutSheet` wrapping `surface-elevated-sheet` (`modal-viewport-overlay z-50`, bottom sheet on mobile, centered `sm:max-w-xl` modal on desktop, `useDialogA11y`) with 3 internal views: `launcher` → `muscle-select` → `muscle-exercises`.
- In `muscle-exercises`, store selected exercises in an ordered deduplicated `CatalogExercise[]`; clamp `activeMuscleIdx` whenever `selectedMuscles` changes so going back and removing muscles never produces an undefined tab. Accept optional gym filter props (wired automatically once Track 3 ships).

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- src/components/workout/__tests__/start-workout-sheet.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/components/workout/workout-launcher-context.tsx src/components/workout/start-workout-sheet.tsx src/components/workout/__tests__/start-workout-sheet.test.tsx
git commit -m "feat(workout): build unified StartWorkoutSheet with muscle-by-muscle multi-select picker"
```

---

### Task 4: Wire Shell, `/workout` Empty State, and Home to `StartWorkoutSheet`

**Files:**
- Modify: `src/components/shell/app-shell.tsx:330-416`
- Modify: `src/components/workout/workout-stage-bars.tsx:1-50`
- Modify: `src/app/page.tsx:190-290,540-600`
- Modify: `src/components/shell/__tests__/shell.test.tsx`

**Interfaces:**
- Consumes: `WorkoutLauncherProvider`, `useWorkoutLauncher`, `StartWorkoutSheet`, `WorkoutLauncherContent`, `copyWorkoutToDraft`
- Produces: Global mobile `+` and desktop `Start Workout` open `StartWorkoutSheet`; `/workout` idle view renders `WorkoutLauncherContent`; Home's `Tap-a-Muscle` opens `muscle-select` and Home's `Recent Sessions` rows include a 1-tap `Copy` action.

- [ ] **Step 1: Write the failing test**

Update `src/components/shell/__tests__/shell.test.tsx` to assert:
```ts
it('opens StartWorkoutSheet instead of immediately routing to /workout on Quick Start click', async () => {
  render(<AppShell><div>Body</div></AppShell>);
  fireEvent.click(screen.getByRole('button', { name: /quick start workout/i }));
  expect(await screen.findByRole('dialog', { name: /start workout/i })).toBeInTheDocument();
  expect(mockPush).not.toHaveBeenCalledWith('/workout');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/components/shell/__tests__/shell.test.tsx`
Expected: FAIL because `handleQuickStart` immediately pushes `/workout`.

- [ ] **Step 3: Wire `AppShell`, `EmptyWorkoutView`, and Home (`src/app/page.tsx`)**

- Wrap `AppShell` inner tree in `<WorkoutLauncherProvider>` and mount `<StartWorkoutSheet />`; point both `BottomNav` `onQuickStart` and desktop top-bar `Start Workout` button to `openLauncher()`.
- Replace `EmptyWorkoutView` body in `src/components/workout/workout-stage-bars.tsx` with `<WorkoutLauncherContent />` so direct visits to `/workout` show routines, recent workouts (`Copy`), empty workout, and Tap Muscles.
- In `src/app/page.tsx`, replace local `MuscleFocusDialog` state & 3-muscle `slice(-2)` handler with `useWorkoutLauncher().openMusclePicker()`, and add a compact `Copy` button alongside `Continue` on Home's `Recent Sessions` rows (checking for active workout conflict via `ActiveSessionConflictDialog`).

- [ ] **Step 4: Run tests & verification checks**

Run: `npm test -- src/components/shell/__tests__/shell.test.tsx src/components/workout/__tests__/start-workout-sheet.test.tsx src/components/workout/__tests__/workout-stage.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/components/shell/app-shell.tsx src/components/workout/workout-stage-bars.tsx src/app/page.tsx src/components/shell/__tests__/shell.test.tsx
git commit -m "feat(shell,home): wire StartWorkoutSheet launcher, /workout idle parity, and Home Copy"
```
