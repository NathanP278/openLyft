# Finish Date/Time Controls & Post-Workout Recap Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Hevy-style editable Date, Start Time, End Time, and Duration controls to `FinishSheet` (with accurate `trainingDays` re-materialization) and transition on save to a celebratory `WorkoutRecapSheet` displaying grounded milestones, weekly streak, itemized PR highlights, session `BodyMap`, and a downloadable Workout Share Card.

**Architecture:** Extend `finishActiveWorkout()` in `src/lib/workout/session-lifecycle.ts` to accept explicit `date` / `startedAt` / `finishedAt` / `durationSec` / `resetPausedSec` overrides and re-materialize both old and new dates when moved; build a pure `buildWorkoutRecap()` engine in `src/lib/analytics/workout-recap.ts`; update `FinishSheet` with `timeTouched`-aware Date/Start/End/Duration controls; and render `WorkoutRecapSheet` inside `WorkoutStage` on save before routing Home.

**Tech Stack:** Next.js 16 (App Router, React 19), TypeScript, Tailwind CSS v4 (Obsidian Precision matte tokens), Dexie, `motion/react`, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-14-finish-datetime-and-recap-design.md`

## Global Constraints

- Work directly on `main`; never stage or commit `.openidea/`.
- Follow `v0.5.0` **Obsidian Precision** matte styling across Dark & Light themes and `360px`–`1440px` viewports.
- Keep `finishActiveWorkout()` 100% backward-compatible for callers omitting the new date/time options.
- Never allow saving an end time before start time (except explicit midnight rollover when `Start >= 20:00` and `End <= 06:00`).
- Ground gamification strictly in real training signals (workout milestones, weekly streaks, PR trophies) — no XP/coins or gimmicky volume metaphors.
- Respect `prefers-reduced-motion` (`isTestEnvironment()`).

## Review Focus

1. **Untouched time controls with a paused session** — when a lifter pauses 15 minutes during a 60-minute session and saves without editing Date/Start/End/Duration, `FinishSheet` must omit time overrides so exact second-level `startedAt`/`finishedAt` and `pausedSec` are preserved untouched; once edited, saved wall-clock duration matches the edited controls (`pausedSec = 0`).
2. **Moving a reopened historical workout to a different date** — `finishActiveWorkout()` must re-materialize `db.trainingDays` for **both** `previousDate` (deleting it if empty) and `session.date` so no ghost day remains on the calendar.
3. **Midnight-crossing workout (`23:15` → `00:25`) vs invalid reverse time (`14:00` → `13:00`)** — midnight rollover (`Start >= 20:00` and `End <= 06:00`) computes `70 min` validly, while `14:00` → `13:00` displays an inline validation error and disables Save.
4. **First-time exercise & multi-PR deduplication in `buildWorkoutRecap()`** — Workout #1 (no prior history for an exercise) yields `0` PRs; breaking both `weight` and `e1rm` on Bench Press deduplicates to 1 `e1rm` highlight row and `kpis.prCount === prs.length`.
5. **Staying mounted after `db.activeWorkout` is cleared** — saving a workout deletes `db.activeWorkout('current')`; `WorkoutStage` must hold `completedSession` in local state so `WorkoutRecapSheet` stays visible instead of flashing `EmptyWorkoutView` until the user clicks `Done`.

## File Structure

- Modify: `src/lib/workout/session-lifecycle.ts` — extend `finishActiveWorkout()` options (`date`, `startedAt`, `finishedAt`, `durationSec`, `resetPausedSec`) and re-materialize `previousDate` when changed.
- Test: `src/lib/workout/__tests__/session-lifecycle.test.ts` — test date/time overrides, `resetPausedSec`, and moving reopened sessions across dates.
- Create: `src/lib/analytics/workout-recap.ts` — pure `buildWorkoutRecap()` and milestone / PR / muscle-distribution / streak computations.
- Test: `src/lib/analytics/__tests__/workout-recap.test.ts` — test milestones, first-time exercises = 0 PRs, PR ranking & dedup, distinct `thisWeekDays`, and muscle sets.
- Create: `src/lib/workout/finish-time.ts` — pure Date/Start/End/Duration coupling, midnight rollover, and validation helpers.
- Modify: `src/components/workout/finish-sheet.tsx` — add `When` Date/Start/End/Duration editor with `timeTouched` preservation and idle-trim interoperability.
- Test: `src/components/workout/__tests__/finish-sheet.test.tsx` — test untouched pause preservation, live Start/End/Duration sync, midnight rollover, invalid end < start blocking Save, and idle-trim interaction.
- Create: `src/components/workout/workout-recap-sheet.tsx` — Phase 2 celebration modal with milestone progress, streak, KPIs, PR Highlights, session `BodyMap`, and Dark/Light Workout Share Card PNG export / text copy.
- Modify: `src/components/workout/workout-stage.tsx` — hold `completedSession` state after save and render `WorkoutRecapSheet`, calling `router.push('/')` on `Done`.
- Test: `src/components/workout/__tests__/workout-recap-sheet.test.tsx` — test milestone hit, PR list rendering, 0-PR clean omission, reopened quiet header, and `Done` callback.

---

### Task 1: Lifecycle Date/Time Overrides & Cross-Date `trainingDays` Materialization

**Files:**
- Modify: `src/lib/workout/session-lifecycle.ts:237-335`
- Test: `src/lib/workout/__tests__/session-lifecycle.test.ts`

**Interfaces:**
- Consumes: `ActiveWorkoutDraft`, `WorkoutSession`, `materializeTrainingDay`, `computeActiveDurationSec`
- Produces: Updated `finishActiveWorkout(draft: ActiveWorkoutDraft, opts?: { date?: string; startedAt?: number; finishedAt?: number; durationSec?: number; resetPausedSec?: boolean; note?: string | null; name?: string; rating?: number }): Promise<WorkoutSession>`

- [ ] **Step 1: Write the failing tests**

Add tests in `src/lib/workout/__tests__/session-lifecycle.test.ts` asserting:
```ts
it('applies explicit date, startedAt, finishedAt, and resetPausedSec overrides', async () => {
  const session = await finishActiveWorkout(draftWithPause, {
    date: '2026-12-10',
    startedAt: new Date(2026, 11, 10, 18, 0).getTime(),
    finishedAt: new Date(2026, 11, 10, 18, 52).getTime(),
    durationSec: 52 * 60,
    resetPausedSec: true,
  });
  expect(session.date).toBe('2026-12-10');
  expect(session.durationSec).toBe(3120);
  expect(session.pausedSec).toBe(0);
});

it('re-materializes both previousDate and new date when moving a reopened workout', async () => {
  // seed session on 2026-12-10 + trainingDays['2026-12-10'], reopen, finish with date '2026-12-11'
  expect(await db.trainingDays.get('2026-12-10')).toBeUndefined();
  expect((await db.trainingDays.get('2026-12-11'))?.workoutCount).toBe(1);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/lib/workout/__tests__/session-lifecycle.test.ts`
Expected: FAIL because `opts.date` / `opts.startedAt` / `opts.resetPausedSec` are ignored and old date remains in `db.trainingDays`.

- [ ] **Step 3: Implement overrides and cross-date materialization in `src/lib/workout/session-lifecycle.ts`**

Resolve `finalDate = opts?.date ?? draft.date`, `finalStartedAt = opts?.startedAt ?? ...`, `finalFinishedAt = opts?.finishedAt ?? ...`, `finalPausedSec = opts?.resetPausedSec ? 0 : totalPausedSec`, `finalDurationSec = opts?.durationSec ?? ...`. Capture `previousDate = existingSession?.date` before saving; after transaction, call `materializeTrainingDay(session.date)` and, if `previousDate && previousDate !== session.date`, also `materializeTrainingDay(previousDate)`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- src/lib/workout/__tests__/session-lifecycle.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/lib/workout/session-lifecycle.ts src/lib/workout/__tests__/session-lifecycle.test.ts
git commit -m "feat(workout): support date/time overrides and cross-date trainingDays updates on finish"
```

---

### Task 2: Pure Post-Workout Recap Analytics (`buildWorkoutRecap`)

**Files:**
- Create: `src/lib/analytics/workout-recap.ts`
- Test: `src/lib/analytics/__tests__/workout-recap.test.ts`

**Interfaces:**
- Consumes: `computeWeeklyStreak`, `getIsoWeekKey`, `computeWorkingVolumeKg`, `countWorkingSets`, `effectiveSetWeightAndReps`, `estimate1RM`, `CatalogExercise`, `WorkoutSession`
- Produces:
  - `export type RecapPrKind = 'e1rm' | 'weight' | 'reps' | 'volume'`
  - `export interface WorkoutPrHighlight { exerciseId: string; exerciseName: string; kind: RecapPrKind; valueLabel: string; deltaLabel: string }`
  - `export interface WorkoutRecapData { workoutNumber: number; nextMilestone: number; prevMilestone: number; isMilestoneHit: boolean; streak: { activeWeeklyStreak: number; thisWeekDays: number; weeklyGoalDays: number; goalMetThisWeek: boolean }; kpis: { durationSec: number; workingSets: number; totalReps: number; volumeKg: number; exerciseCount: number; prCount: number }; prs: WorkoutPrHighlight[]; muscleSets: Partial<Record<MuscleSlug, number>> }`
  - `export function buildWorkoutRecap(session: WorkoutSession, allHistory: WorkoutSession[], restDays: RestDayEntry[], catalogMap: Map<string, CatalogExercise>, weeklyGoalDays: number, unit: WeightUnit, referenceDateIso?: string): WorkoutRecapData`

- [ ] **Step 1: Write the failing tests**

Create `src/lib/analytics/__tests__/workout-recap.test.ts` asserting:
1. Milestone ladder `[5, 10, 25, 50, 100, 150, 200, 250, 500, 1000]` + `250`-step multiples above 1000 (`workoutNumber: 25` → `isMilestoneHit: true`, `nextMilestone: 50`; `workoutNumber: 42` → `isMilestoneHit: false`, `prevMilestone: 25`, `nextMilestone: 50`).
2. First-time exercise (no prior sessions) yields `0` PRs.
3. Prior Bench `80×8` followed by `85×8` breaks `e1rm`, `weight`, and `volume` — deduplicates to 1 `e1rm` highlight with `kpis.prCount === 1`.
4. Unweighted exercise (`weightKg: null`) breaking `12` reps vs prior `10` emits a `'reps'` PR highlight.
5. `thisWeekDays` counts **distinct** dates in the reference ISO week (2 workouts on the same day count as `1` day, matching Home).
6. `muscleSets` credits primary `1.0` and secondary `0.5` per completed working set (excluding warm-ups).

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/lib/analytics/__tests__/workout-recap.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `src/lib/analytics/workout-recap.ts`**

Filter prior sessions strictly by `s.id !== session.id && s.finishedAt <= session.finishedAt`. Track per-exercise historical bests (`maxE1rm`, `maxWeight`, `maxRepsAtOrAboveWeight`, `maxVolume`) only when `priorSessionCount > 0`. Rank PRs `'e1rm' > 'weight' > 'reps' > 'volume'` and deduplicate per `exerciseId`. Compute `streak` via `computeWeeklyStreak(dedupedHistory, restDays, refDate)` and count distinct `date` values in `getIsoWeekKey(refDate)` for `thisWeekDays`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- src/lib/analytics/__tests__/workout-recap.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/lib/analytics/workout-recap.ts src/lib/analytics/__tests__/workout-recap.test.ts
git commit -m "feat(analytics): add pure buildWorkoutRecap engine for milestones, streaks, and PR highlights"
```

---

### Task 3: Hevy-Style Date/Time Controls in `FinishSheet`

**Files:**
- Create: `src/lib/workout/finish-time.ts`
- Modify: `src/components/workout/finish-sheet.tsx:54-240`
- Test: `src/components/workout/__tests__/finish-sheet.test.tsx`

**Interfaces:**
- Consumes: `finishActiveWorkout`, `checkForgottenEndTime`, `computeActiveDurationSec`
- Produces:
  - `resolveFinishTimeWindow(dateIso: string, startHHMM: string, endHHMM: string): { valid: boolean; startedAt: number; finishedAt: number; durationSec: number; crossedMidnight: boolean; error?: string }`
  - Updated `FinishSheet` with coupled `Date`, `Start`, `End`, and `Duration (min)` inputs and `timeTouched` preservation.

- [ ] **Step 1: Write the failing tests**

Create `src/components/workout/__tests__/finish-sheet.test.tsx` asserting:
1. Saving **without** touching Date/Start/End/Duration calls `finishActiveWorkout` without `startedAt`/`resetPausedSec` overrides (preserving exact timestamps & `pausedSec`).
2. Changing `Start` shifts `End` to keep `Duration` constant; changing `Duration` updates `End`; changing `End` updates `Duration` and passes `{ date, startedAt, finishedAt, durationSec, resetPausedSec: true }` on save.
3. Midnight rollover (`23:15` → `00:25`) resolves `70m` validly; invalid `14:00` → `13:00` displays inline error and disables `Save Workout`.
4. Toggling idle-trim sets `End` to `suggestedFinishedAt`, and manually editing `End` unchecks idle-trim.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/components/workout/__tests__/finish-sheet.test.tsx`
Expected: FAIL because Date/Start/End/Duration controls do not exist yet.

- [ ] **Step 3: Implement `src/lib/workout/finish-time.ts` and update `src/components/workout/finish-sheet.tsx`**

Implement `resolveFinishTimeWindow()` handling midnight rollover (`startMin >= 20 * 60 && endMin <= 6 * 60`), `1 min .. 12 h` bounds, and reverse-time error message. In `FinishSheetInner`, add a crisp matte **When** card (`Date`, `Start`, `End`, `Duration min`) with `timeTouched` state. Keep `FinishSheet` focused as Phase 1 (`Save Workout`), removing duplicate celebration bloat that moves to Phase 2.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- src/components/workout/__tests__/finish-sheet.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/lib/workout/finish-time.ts src/components/workout/finish-sheet.tsx src/components/workout/__tests__/finish-sheet.test.tsx
git commit -m "feat(workout): add Hevy-style editable date, start/end time, and duration to FinishSheet"
```

---

### Task 4: Phase 2 `WorkoutRecapSheet` & `WorkoutStage` Integration

**Files:**
- Create: `src/components/workout/workout-recap-sheet.tsx`
- Modify: `src/components/workout/workout-stage.tsx:855-905`
- Test: `src/components/workout/__tests__/workout-recap-sheet.test.tsx`

**Interfaces:**
- Consumes: `buildWorkoutRecap`, `WorkoutRecapData`, `BodyMap`, `formatWeight`, `useDialogA11y`
- Produces:
  - `export interface WorkoutRecapSheetProps { open: boolean; session: WorkoutSession | null; recap: WorkoutRecapData | null; unit: WeightUnit; bodyMapSex: 'male' | 'female'; isReopened?: boolean; onDone: () => void }`
  - `export function WorkoutRecapSheet(props: WorkoutRecapSheetProps)`

- [ ] **Step 1: Write the failing tests**

Create `src/components/workout/__tests__/workout-recap-sheet.test.tsx` asserting:
1. Renders `Workout #42`, milestone progress (`8 workouts to #50`), streak badge (`4-week streak · 3/4 this week`), KPIs, itemized PR highlights (`Bench Press · 85 kg × 8 · +5 kg e1RM`), and `BodyMap`.
2. Omits the PR Highlights section cleanly when `prs.length === 0`.
3. Renders quieter `"Workout Updated"` header when `isReopened` is true.
4. Toggling `Share Card` shows the Dark/Light matte workout share card preview with `Download PNG` & `Copy Summary`, and clicking `Done` fires `onDone`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/components/workout/__tests__/workout-recap-sheet.test.tsx`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `WorkoutRecapSheet` and wire into `WorkoutStage`**

Build `src/components/workout/workout-recap-sheet.tsx` using Obsidian Precision matte styling, bounded `BodyMap` (`size="mini"` / compact Front+Back), accessible Dark/Light share card canvas PNG export (using the same high-contrast `#926706` light-mode amber PR accent from `ShareCardCarousel`), and `Done` CTA.
In `src/components/workout/workout-stage.tsx`, hold `completedRecap: { session: WorkoutSession; isReopened: boolean } | null` in state before the `if (!draft) return <EmptyWorkoutView />` early return so `WorkoutRecapSheet` stays mounted cleanly after `db.activeWorkout` is deleted; on `Done`, clear state and call `router.push('/')`.

- [ ] **Step 4: Run tests**

Run: `npm test -- src/components/workout/__tests__/workout-recap-sheet.test.tsx src/components/workout/__tests__/workout-stage.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/components/workout/workout-recap-sheet.tsx src/components/workout/workout-stage.tsx src/components/workout/__tests__/workout-recap-sheet.test.tsx
git commit -m "feat(workout): add Phase 2 WorkoutRecapSheet with milestones, PR trophies, BodyMap, and share card"
```
