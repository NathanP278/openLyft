# openLift Plan 02 — Routines, Active Workout Engine & PWA Gym-Floor Gauntlet

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the complete workout lifecycle—routines with live 21-muscle heatmap and flexible A→B→C rotations, the collapsible Hevy-style Active Workout screen (unilateral sets, mid-exercise swap continuity, supersets/jump sets, 0-rep fails, post-workout routine diff), and the PWA Gym-Floor Gauntlet (timestamp-anchored rest/hold timers, music-safe Web Audio `audioSession='transient'` chimes, Wake Lock + OLED Pocket Lock, and self-hosted Web Push fallback).

**Architecture:** All active workout mutations run through pure domain functions in `src/lib/workout/session-engine.ts` persisted immediately to Dexie `activeWorkout` for crash survival, while timers anchor strictly to wall-clock epoch timestamps (`restEndsAt`, `holdEndsAt`) in `useTimerStore`. UI splits cleanly into focused `<400 LOC` components (`WorkoutStage`, `ExerciseCard`, `SetRow`, `KeypadSheet`, `PocketLock`, `FinishSheet`) avoiding the 3,000+ LOC god-screens of `openGym` and `GymMane`.

**Tech Stack:** Next.js `16.4.6`, React `19.3.0`, TypeScript `^5`, Tailwind v4, `dexie` + `useLiveQuery`, `zustand`, `motion`, Web Audio API + `navigator.audioSession`, Screen Wake Lock API, `web-push` (self-hosted Docker/Node only).

**Spec:** `docs/superpowers/specs/2026-12-11-openlift-design.md`

## Global Constraints

- One opinionated collapsible list-first active workout layout (no competing Cards/List/Compact layout modes).
- Warm-up sets (`phase: 'warmup'`) NEVER count toward working sets, volume, muscle heatmaps, or `trainingDays.workingSets`.
- Completed sets with `reps: 0` (failed 1RM / calisthenics skill attempt) are valid and must save cleanly.
- Never use `<audio>` / `HTMLMediaElement` for rest chimes (must use Web Audio API + `navigator.audioSession.type = 'transient'` on Safari/iOS to avoid pausing Spotify/Apple Music).
- Server-scheduled Web Push rest timers MUST be disabled (`supported: false`) when `VERCEL === '1'` or VAPID env vars are missing; zero external queue dependencies.
- Keep all source files `<=450 LOC`.

## Review Focus

1. **Phone locked or backgrounded past rest timer end**: returning to the tab `>2.5s` after `restEndsAt` must display clean overtime (`+0:14`) without firing a delayed startling chime (pinned in Task 3).
2. **Mid-exercise swap after partial sets logged**: swapping after completing 2 of 4 sets must preserve the 2 completed sets on the original exercise, strip its 2 undone sets, and insert the substitute immediately below with 2 working sets (pinned in Task 2).
3. **Unilateral (`eachSide`) set progression & volume accuracy**: `volume` must sum `(L.reps * L.w) + (R.reps * R.w)`, weak side `min(L.reps, R.reps)` must be exposed for progression, and checking Side 1 with `sideRestSec > 0` must set `halfDone = true` without marking the full set `done` (pinned in Task 2).
4. **Weight cascade respecting manual overrides**: changing Set 1's weight must cascade down to subsequent unchecked working sets with `weightOrigin !== 'manual'`, skip warm-ups, and skip any set the user manually edited (pinned in Task 2).
5. **Forgotten-end-time detection & paused duration math**: leaving a workout open for 45 min after the last ticked set must trigger the end-time trimmer offering to trim duration to `lastCompletedAt`, and paused minutes must never inflate `durationSec` (pinned in Task 2).

---

## File Structure

- Routines & scheduling: `src/lib/routines/schedule.ts`, `src/lib/routines/starters.ts`, `src/lib/routines/routine-muscle-map.ts`
- Active workout engine: `src/lib/workout/session-engine.ts`, `src/lib/workout/training-days.ts`
- PWA Gym-Floor Gauntlet: `src/lib/pwa/timer-store.ts`, `src/lib/pwa/sound.ts`, `src/lib/pwa/wakelock.ts`, `src/lib/pwa/push-server.ts`, `src/app/api/push/{status,subscribe,rest-timer}/route.ts`
- UI routes & components:
  - `src/app/page.tsx` (Home / Today)
  - `src/app/routines/page.tsx`, `src/components/routines/{routine-list,routine-editor-sheet,schedule-switcher}.tsx`
  - `src/app/exercises/page.tsx`, `src/components/exercises/exercise-picker-sheet.tsx`
  - `src/app/workout/page.tsx`, `src/components/workout/{workout-stage,exercise-card,set-row,keypad-sheet,rest-bar,pocket-lock,finish-sheet,live-session-pill}.tsx`

---

### Task 1: Routine Scheduling (Rotation & Weekly), Starter Programs & Live Routine Muscle Map

**Files:**
- Create: `src/lib/routines/schedule.ts`, `src/lib/routines/starters.ts`, `src/lib/routines/routine-muscle-map.ts`
- Test: `src/lib/routines/__tests__/schedule.test.ts`

**Interfaces:**
- Consumes: `Routine`, `UserSettings`, `CatalogExercise`, `MuscleSlug` (from Plan 01)
- Produces:
  - `src/lib/routines/schedule.ts`: `getNextScheduledRoutine(settings: UserSettings, routines: Routine[], dateIso: string): Routine | null`, `advanceRotation(settings: UserSettings, completedRoutineId: string): UserSettings`, `rescheduleDay(settings: UserSettings, dateIso: string, routineId: string | 'rest'): UserSettings`
  - `src/lib/routines/starters.ts`: `STARTER_PROGRAMS` (Full Body 3d, Upper/Lower 4d, PPL 3/6d, StrongLifts 5×5, 5/3/1 Wave, Calisthenics Levels 1–5), `CALISTHENICS_LADDERS`, `installStarterProgram(programId: string): Promise<Routine[]>`
  - `src/lib/routines/routine-muscle-map.ts`: `computeRoutineMuscleLoad(routine: Routine, catalogById: Map<string, CatalogExercise>): Partial<Record<MuscleSlug, number>>`

- [ ] **Step 1: Write failing tests for rotation queue, weekly reschedule, and live routine muscle counts (excluding warm-ups)**

```ts
// src/lib/routines/__tests__/schedule.test.ts
import { describe, it, expect } from 'vitest';
import { getNextScheduledRoutine, advanceRotation } from '@/lib/routines/schedule';
import { computeRoutineMuscleLoad } from '@/lib/routines/routine-muscle-map';

describe('schedule & routine muscle heatmap', () => {
  it('advances rotation queue guilt-free regardless of missed days', () => {
    const routines = [{ id: 'rA' }, { id: 'rB' }, { id: 'rC' }] as any;
    const settings = { scheduleMode: 'rotation', rotationIds: ['rA', 'rB', 'rC'], rotationIndex: 0 } as any;
    expect(getNextScheduledRoutine(settings, routines, '2026-12-11')?.id).toBe('rA');
    const next = advanceRotation(settings, 'rA');
    expect(next.rotationIndex).toBe(1);
    expect(getNextScheduledRoutine(next, routines, '2026-12-18')?.id).toBe('rB');
  });

  it('credits 1.0 primary and 0.4 secondary working sets while excluding warmup sets', () => {
    const catalog = new Map([['barbell-bench-press', { id: 'barbell-bench-press', primaryMuscle: 'chest', secondaryMuscles: ['triceps', 'front-delts'] }] as any]);
    const routine = { exercises: [{ exerciseId: 'barbell-bench-press', sets: [{ phase: 'warmup' }, { phase: 'work' }, { phase: 'work' }, { phase: 'work' }] }] } as any;
    const load = computeRoutineMuscleLoad(routine, catalog);
    expect(load.chest).toBe(3);
    expect(load.triceps).toBeCloseTo(1.2);
  });
});
```

- [ ] **Step 2: Run test to verify failure**

Run: `npx vitest run src/lib/routines/__tests__/schedule.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `schedule.ts`, `starters.ts`, and `routine-muscle-map.ts`**

Ensure `advanceRotation` wraps modulo `rotationIds.length`, supports explicit `'rest'` slots in rotation, and never breaks a streak on missed calendar days. Populate `STARTER_PROGRAMS` using canonical kebab-case slugs from Plan 01's catalog.

- [ ] **Step 4: Run test to verify pass and commit**

Run: `npx vitest run src/lib/routines/__tests__/schedule.test.ts`
Expected: PASS.
Commit: `feat(routines): add rotation/weekly scheduler, starter programs, and live routine muscle load`

---

### Task 2: Pure Active Workout Session Engine & Training Day Materializer

**Files:**
- Create: `src/lib/workout/session-engine.ts`, `src/lib/workout/training-days.ts`
- Test: `src/lib/workout/__tests__/session-engine.test.ts`

**Interfaces:**
- Consumes: `db`, `WorkoutSession`, `ActiveWorkoutDraft`, `WorkoutExercise`, `WorkoutSet`, `Routine`, `ExerciseConfig`
- Produces (`src/lib/workout/session-engine.ts`):
  - `startWorkoutFromRoutine(routine: Routine, opts?: { gymId?: string | null; prevHistory?: WorkoutSession[] }): ActiveWorkoutDraft`
  - `startFreestyleWorkout(name?: string, gymId?: string | null): ActiveWorkoutDraft`
  - `startMuscleWorkout(muscles: MuscleSlug[], catalog: CatalogExercise[], history: WorkoutSession[]): ActiveWorkoutDraft`
  - `updateSetValue(draft: ActiveWorkoutDraft, exIdx: number, setIdx: number, patch: Partial<WorkoutSet>, opts?: { cascade?: boolean }): ActiveWorkoutDraft`
  - `toggleSetDone(draft: ActiveWorkoutDraft, exIdx: number, setIdx: number, opts?: { side?: 'L' | 'R'; sideRestSec?: number; now?: number }): { draft: ActiveWorkoutDraft; triggerRestSec: number | null; isSwitchSides: boolean }`
  - `swapActiveExercise(draft: ActiveWorkoutDraft, exIdx: number, replacement: { exerciseId: string; name: string }): ActiveWorkoutDraft`
  - `reorderSets(draft: ActiveWorkoutDraft, exIdx: number, fromIdx: number, toIdx: number): ActiveWorkoutDraft`
  - `computeRoutineDiff(draft: ActiveWorkoutDraft, routine: Routine): { hasChanges: boolean; summary: string[]; updatedRoutine: Routine }`
  - `checkForgottenEndTime(draft: ActiveWorkoutDraft, now?: number): { shouldPrompt: boolean; suggestedFinishedAt: number; idleMinutes: number }`
  - `finishActiveWorkout(draft: ActiveWorkoutDraft, opts?: { finishedAt?: number; note?: string; name?: string; rating?: number }): Promise<WorkoutSession>`
  - `reopenFinishedWorkout(workoutId: string): Promise<ActiveWorkoutDraft>`
- Produces (`src/lib/workout/training-days.ts`):
  - `computeWorkingVolumeKg(session: WorkoutSession): number`
  - `materializeTrainingDay(dateIso: string): Promise<TrainingDaySummary | null>`

- [ ] **Step 1: Write failing tests covering Review Focus #2 (mid-exercise swap), #3 (unilateral), #4 (cascade manual guard), #5 (forgotten-end trimmer & 0-rep fails)**

```ts
// src/lib/workout/__tests__/session-engine.test.ts
import { describe, it, expect } from 'vitest';
import { updateSetValue, toggleSetDone, swapActiveExercise, checkForgottenEndTime } from '@/lib/workout/session-engine';
import { computeWorkingVolumeKg } from '@/lib/workout/training-days';

describe('active workout session engine', () => {
  it('preserves logged sets and inserts substitute below on mid-exercise swap (Review Focus #2)', () => {
    const draft = {
      exercises: [{
        id: 'e1', exerciseId: 'cable-fly', nameSnapshot: 'Cable Fly',
        sets: [
          { id: 's1', phase: 'work', type: 'normal', weightKg: 15, reps: 12, done: true },
          { id: 's2', phase: 'work', type: 'normal', weightKg: 15, reps: 12, done: true },
          { id: 's3', phase: 'work', type: 'normal', weightKg: 15, reps: 12, done: false },
          { id: 's4', phase: 'work', type: 'normal', weightKg: 15, reps: 12, done: false },
        ],
      }],
    } as any;
    const next = swapActiveExercise(draft, 0, { exerciseId: 'dumbbell-fly', name: 'Dumbbell Fly' });
    expect(next.exercises).toHaveLength(2);
    expect(next.exercises[0].sets).toHaveLength(2);
    expect(next.exercises[1].exerciseId).toBe('dumbbell-fly');
    expect(next.exercises[1].swappedFrom).toBe('cable-fly');
    expect(next.exercises[1].sets).toHaveLength(2);
  });

  it('cascades weight edits while skipping warmups and manual overrides (Review Focus #4)', () => {
    const draft = {
      exercises: [{
        id: 'e1', exerciseId: 'squat', nameSnapshot: 'Squat',
        sets: [
          { id: 'w1', phase: 'warmup', type: 'normal', weightKg: 60, reps: 5, done: false },
          { id: 's1', phase: 'work', type: 'normal', weightKg: 100, reps: 5, done: false, weightOrigin: 'plan' },
          { id: 's2', phase: 'work', type: 'normal', weightKg: 100, reps: 5, done: false, weightOrigin: 'plan' },
          { id: 's3', phase: 'work', type: 'normal', weightKg: 110, reps: 5, done: false, weightOrigin: 'manual' },
        ],
      }],
    } as any;
    const next = updateSetValue(draft, 0, 1, { weightKg: 102.5 }, { cascade: true });
    expect(next.exercises[0].sets[0].weightKg).toBe(60);
    expect(next.exercises[0].sets[2].weightKg).toBe(102.5);
    expect(next.exercises[0].sets[3].weightKg).toBe(110);
  });

  it('handles unilateral L/R volume, switch-sides halfDone, 0-rep fails, and forgotten-end trimmer (Review Focus #3 & #5)', () => {
    const uniDraft = {
      startedAt: 0, pausedSec: 600,
      exercises: [{
        id: 'e1', exerciseId: 'bulgarian-split-squat', nameSnapshot: 'BSS',
        sets: [{
          id: 's1', phase: 'work', type: 'normal', done: false,
          sides: { L: { weightKg: 20, reps: 10, done: false }, R: { weightKg: 20, reps: 8, done: false } },
        }],
      }],
    } as any;
    const r1 = toggleSetDone(uniDraft, 0, 0, { side: 'L', sideRestSec: 20, now: 1000 });
    expect(r1.isSwitchSides).toBe(true);
    expect(r1.draft.exercises[0].sets[0].halfDone).toBe(true);
    expect(r1.draft.exercises[0].sets[0].done).toBe(false);
    const r2 = toggleSetDone(r1.draft, 0, 0, { side: 'R', sideRestSec: 20, now: 2000 });
    expect(r2.draft.exercises[0].sets[0].done).toBe(true);
    expect(computeWorkingVolumeKg({ exercises: r2.draft.exercises } as any)).toBe(360);
    const forgot = checkForgottenEndTime(r2.draft, 2000 + 35 * 60_000);
    expect(forgot.shouldPrompt).toBe(true);
    expect(forgot.suggestedFinishedAt).toBe(2000);
  });
});
```

- [ ] **Step 2: Run test to verify failure**

Run: `npx vitest run src/lib/workout/__tests__/session-engine.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `session-engine.ts` and `training-days.ts`**

Strip transient `weightOrigin` on finish, support `supersetMode: 'superset'` (rest only after last exercise in chain) vs `'jump'` (rest after every exercise), multiply bilateral `dbLoadSnapshot === 'each'` volume by `2`, strictly exclude `phase === 'warmup'` from `workingSets` and `volumeKg`, and call `materializeTrainingDay(session.date)` atomically on finish/edit/delete.

- [ ] **Step 4: Run test to verify pass and commit**

Run: `npx vitest run src/lib/workout/__tests__/session-engine.test.ts`
Expected: PASS.
Commit: `feat(workout): implement pure active workout engine, unilateral sets, swaps, and trainingDays materializer`

---

### Task 3: PWA Gym-Floor Gauntlet (Timestamp Timers, Music-Safe Audio, Wake Lock, Self-Hosted Push)

**Files:**
- Create: `src/lib/pwa/timer-store.ts`, `src/lib/pwa/sound.ts`, `src/lib/pwa/wakelock.ts`, `src/lib/pwa/push-server.ts`, `src/app/api/push/status/route.ts`, `src/app/api/push/subscribe/route.ts`, `src/app/api/push/rest-timer/route.ts`
- Test: `src/lib/pwa/__tests__/gauntlet.test.ts`

**Interfaces:**
- Produces:
  - `src/lib/pwa/timer-store.ts`: `LATE_END_MS = 2500`, `useTimerStore` (`mode: 'idle' | 'rest' | 'hold'`, `endsAt: number | null`, `durationSec: number`, `label: string`, `startRest(sec, label)`, `startHold(sec, label)`, `adjustTimer(deltaSec)`, `skipTimer()`, `evaluateTick(now): { remainingMs: number; overtimeMs: number; shouldChime: boolean }`)
  - `src/lib/pwa/sound.ts`: `unlockAudio()`, `playRestChime(opts?: { respectSilentSwitch?: boolean })`, `playCountdownTick()`
  - `src/lib/pwa/wakelock.ts`: `acquireWakeLock(holderId: string): Promise<boolean>`, `releaseWakeLock(holderId: string): Promise<void>`
  - `src/lib/pwa/push-server.ts`: `isWebPushSupported()`, `scheduleRestPush(deviceId, fireAtMs, title, body)`, `cancelRestPush(deviceId)`

- [ ] **Step 1: Write failing tests covering Review Focus #1 (overtime vs late chime), music-safe `audioSession`, and Vercel push gating**

```ts
// src/lib/pwa/__tests__/gauntlet.test.ts
import { describe, it, expect, vi } from 'vitest';
import { useTimerStore, LATE_END_MS } from '@/lib/pwa/timer-store';
import { playRestChime } from '@/lib/pwa/sound';
import { isWebPushSupported } from '@/lib/pwa/push-server';

describe('PWA gym-floor gauntlet', () => {
  it('suppresses late chime when waking >2.5s after restEndsAt and reports clean overtime (Review Focus #1)', () => {
    useTimerStore.getState().startRest(60, 'Rest', 10_000);
    const onTime = useTimerStore.getState().evaluateTick(70_500);
    expect(onTime.shouldChime).toBe(true);
    useTimerStore.getState().startRest(60, 'Rest', 10_000);
    const late = useTimerStore.getState().evaluateTick(70_000 + LATE_END_MS + 5000);
    expect(late.shouldChime).toBe(false);
    expect(late.overtimeMs).toBe(LATE_END_MS + 5000);
  });

  it('sets navigator.audioSession.type to transient (or ambient) without using HTMLAudioElement', () => {
    const audioSession = { type: 'auto' };
    vi.stubGlobal('navigator', { audioSession, vibrate: vi.fn() });
    playRestChime({ respectSilentSwitch: false });
    expect(audioSession.type).toBe('transient');
    playRestChime({ respectSilentSwitch: true });
    expect(audioSession.type).toBe('ambient');
  });

  it('reports Web Push unsupported on Vercel serverless', () => {
    process.env.VERCEL = '1';
    expect(isWebPushSupported()).toBe(false);
    delete process.env.VERCEL;
  });
});
```

- [ ] **Step 2: Run test to verify failure**

Run: `npx vitest run src/lib/pwa/__tests__/gauntlet.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `timer-store.ts`, `sound.ts`, `wakelock.ts`, `push-server.ts`, and `/api/push/*` routes**

`sound.ts` creates a lazy Web Audio `AudioContext`, plays a dual-harmonic chime (`C6 + G6`), auto-suspends after 1000ms, and calls `navigator.vibrate([120, 60, 120])` when supported and not reduced-motion. `wakelock.ts` uses a reference-counted `Set<string>` of holders and re-acquires on `visibilitychange`. `push-server.ts` stores subscriptions in `ol_push_subscriptions` and manages in-process timers strictly when `VERCEL !== '1'` and VAPID keys exist.

- [ ] **Step 4: Run test to verify pass and commit**

Run: `npx vitest run src/lib/pwa/__tests__/gauntlet.test.ts`
Expected: PASS.
Commit: `feat(pwa): implement timestamp rest/hold timers, music-safe Web Audio, Wake Lock, and self-hosted Web Push`

---

### Task 4: Home, Routines Editor (Live Heatmap) & Exercise Library Pages

**Files:**
- Modify: `src/app/page.tsx`
- Create: `src/app/routines/page.tsx`, `src/app/exercises/page.tsx`, `src/components/routines/{routine-list,routine-editor-sheet,schedule-switcher}.tsx`, `src/components/exercises/exercise-picker-sheet.tsx`
- Test: `src/components/routines/__tests__/routine-editor.test.tsx`

**Interfaces:**
- Consumes: `db`, `useLiveQuery`, `BodyMap`, `ExerciseArt`, `loadExerciseCatalog`, `searchExercises`, `prefetchRoutineArt`, `getNextScheduledRoutine`, `computeRoutineMuscleLoad`, `STARTER_PROGRAMS`
- Produces: Complete `/`, `/routines`, and `/exercises` routes + reusable `<ExercisePickerSheet />` (supports inline 1-tap Favourite star, composable Favourites / Already-Used / Muscle / Equipment filters, and custom exercise creation).

- [ ] **Step 1: Write failing React Testing Library test for Routine Editor live heatmap & "exercises first" layout**

Assert that adding an exercise in `<RoutineEditorSheet />` updates the fold-out 21-muscle `<BodyMap />` count immediately and saving triggers `prefetchRoutineArt()` for the routine's slugs.

- [ ] **Step 2: Run test to verify failure**

Run: `npx vitest run src/components/routines/__tests__/routine-editor.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement `/`, `/routines`, `/exercises`, and supporting components**

On `/`: render "Next Up" routine card with mini `BodyMap`, 1-tap Start, Freestyle & Tap-a-Muscle quick starts, weekly consistency pill, and latest bodyweight chip. In `<RoutineEditorSheet />`, put exercises first with secondary settings behind a tap and a collapsible live 21-muscle heatmap card.

- [ ] **Step 4: Run tests & build to verify pass, then commit**

Run: `npx vitest run src/components/routines/__tests__/routine-editor.test.tsx; npm run build`
Expected: PASS and clean build.
Commit: `feat(ui): build Home, Routines with live muscle heatmap, and Exercise Library`

---

### Task 5: Collapsible Active Workout Stage, Thumb Keypad, OLED Pocket Lock & Finish Sheet

**Files:**
- Create: `src/app/workout/page.tsx`, `src/components/workout/{workout-stage,exercise-card,set-row,keypad-sheet,rest-bar,pocket-lock,finish-sheet,live-session-pill}.tsx`
- Modify: `src/components/shell/app-shell.tsx` (mount `<LiveSessionPill />` above `BottomNav` when `activeWorkout` exists and `pathname !== '/workout'`)
- Test: `src/components/workout/__tests__/workout-stage.test.tsx`

**Interfaces:**
- Consumes: `session-engine.ts`, `useTimerStore`, `playRestChime`, `acquireWakeLock`, `releaseWakeLock`, `ExercisePickerSheet`, `ExerciseArt`
- Produces: Complete `/workout` stage with auto-collapsing finished exercises, `PREVIOUS` tap-to-copy, `SET` badge popover (`Normal/W/D/F/RP/C`, Duplicate, Reorder, Delete), thumb-zone `<KeypadSheet />` (with inline `kg`/`lb` toggle), sticky `<RestBar />` (`-15s / +15s / Skip`), full-black `<PocketLock />` (press-and-hold unlock), and `<FinishSheet />` (forgotten-end trimmer + 1-tap Update Routine Template diff).

- [ ] **Step 1: Write failing integration test for Active Workout flow**

Render `<WorkoutStage />` with an active draft in `fake-indexeddb`, tap `PREV` to copy weight/reps, check all sets of Exercise 1, assert Exercise 1 auto-collapses into a 1-line summary pill, assert `useTimerStore` starts rest countdown, and assert `<FinishSheet />` persists a `WorkoutSession` + `TrainingDaySummary`.

- [ ] **Step 2: Run test to verify failure**

Run: `npx vitest run src/components/workout/__tests__/workout-stage.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement all modular workout components (`<=400 LOC` each) and wire `<LiveSessionPill />` in `AppShell`**

Include a clean slot inside `<ExerciseCard />` (`contextStrip` prop) so Plan 03 plugs in the stateless progression target + DP plate delta / pin stack readout with zero refactoring.

- [ ] **Step 4: Run full test suite & production build, then commit**

Run: `npx vitest run; npm run build`
Expected: All tests PASS and `next build` exits 0.
Commit: `feat(workout): build collapsible Active Workout UI, thumb keypad, OLED Pocket Lock, and Finish flow`
