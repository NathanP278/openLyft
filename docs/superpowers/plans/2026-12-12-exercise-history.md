# Per-Exercise History & Unified Exercise Detail Sheet Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Unify exercise inspection into a single 3-tab `ExerciseDetailSheet` (**Summary** | **History** | **About**) backed by session-by-session analytics and wired into Exercises, Active Workout, Stats, and Routine Editor.

**Architecture:** Extend `src/lib/analytics/exercise-stats.ts` with pure session-log, PR-tagging, and recent-session delta helpers (`computeExerciseHistory`, `formatRelativeDate`). Rebuild `src/components/stats/exercise-detail-sheet.tsx` into the 3-tab modal with on-demand uncapped IndexedDB fallback when `sessions` is omitted, then wire it into all four entry points.

**Tech Stack:** Next.js (App Router, React 19, TypeScript), Dexie (`dexie-react-hooks`), Tailwind CSS, Lucide icons, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-12-exercise-history-design.md`

## Global Constraints

- Respect user preferences: `unit` (`kg`/`lb`), `effortScale` (`rir`/`rpe`), `bodyMapSex` (`male`/`female`), and per-exercise `dbLoadSnapshot`.
- Handle all `WorkoutSet` variants cleanly: weighted, bodyweight, timed (`durationSec`), distance (`distanceM`), unilateral (`sides: { L, R }`), failed attempts (`reps: 0`), lengthened partials (`partialReps`), and warmup vs. working sets.
- Match existing glassmorphic UI primitives (`surface-elevated-sheet`, `surface-glass-card`, `liquid-pill-glass`, `touch-target`, `tabular-nums`) and accessibility standards (`useDialogA11y`, `role="tablist"`/`tab`/`tabpanel`, keyboard-focusable controls).
- Support clean stacking when opened on top of another modal sheet (such as `RoutineEditorSheet` at `z-40`).
- Do not interrupt an active workout, lose unsaved set inputs, or reset the rest timer when inspecting an exercise mid-session.
- Do not duplicate IndexedDB or catalog queries when the parent screen already holds full `db.workouts.toArray()`; when `sessions` is omitted (capped callers `WorkoutStage` and `RoutineEditorSheet`), run `useLiveQuery(() => db.workouts.toArray())` only while `exerciseId !== null`.
- Exclude warmup-only sessions (`done === true && phase !== 'warmup'` required) from `entries`, `summary.sessionCount`, and the `History (N)` tab count.
- Session 1 acts as the baseline (no PR badges); in subsequent sessions, only the single peak working set per session that strictly beats the prior all-time best weight or best e1RM gets `isPrWeight` / `isPrE1rm` (warmups and 0-rep attempts excluded).
- Compare `recentComparison` against the immediately preceding session (including deloads) and display a `Deload` badge on the Summary card header whenever `latest.isDeload || previous?.isDeload`.
- Display `partialReps` in History rows (e.g., `10 + 3`) without inflating `totalReps`, e1RM, or rep-max calculations.
- Use canonical effective load (doubled when `dbLoadSnapshot === 'each'`) for stats/charts/PRs, while displaying raw per-hand weight with an `ea` suffix in History rows when `dbLoadSnapshot === 'each'`.
- **Next.js 16 Docs Gate (`AGENTS.md` + `context7-mcp`):** Before editing any Next.js route, client/server boundary, or Dexie/React 19 hook, read the relevant guide in `node_modules/next/dist/docs/` and query `context7-mcp` for library APIs.
- **UI/UX Craft Gate (`impeccable` + `modern-web-guidance`):** Every task creating or modifying UI must load `modern-web-guidance` first (dialogs, tabs, dark mode, SVG, reduced motion, a11y) and use `impeccable` for visual hierarchy and polish, followed by `impeccable-finish-reviewer` at the end of UI tasks.
- **Milestone & Plan Exit Gate (`using-git-worktrees` + `requesting-code-review` + `verification-before-completion`):** Isolate work on a dedicated branch/worktree, run `requesting-code-review` before advancing to Plan 2, and end Plan 1 with one compiled check: `npm run lint; npx tsc --noEmit; npm test; npm run build` (confirming `glass-performance.test.ts`, `license-hygiene.test.ts`, `service-worker.test.ts`, and `gauntlet.test.ts` stay green).

## Review Focus

- Two completed sessions on the same calendar `date` (e.g., morning and evening) must sort deterministically by `finishedAt` so deltas and PR progression compare in true chronological order (tested in Task 1).
- A session containing only warmup sets or incomplete (`done: false`) sets must be excluded from `entries`, `sessionCount`, and `recentComparison`, while completed warmups inside a valid working session remain visible in History when "Working sets only" is off (tested in Task 1 & Task 2).
- Switching `exerciseId` from an exercise with history to one with 0 sessions (or vice versa) while the sheet is mounted must reset the active tab to `'about'` or `'summary'` and reset History pagination back to 20 (tested in Task 2).
- Pressing Escape or clicking the backdrop on `ExerciseDetailSheet` stacked over `RoutineEditorSheet` must close only `ExerciseDetailSheet` without dismissing `RoutineEditorSheet` (tested in Task 3).
- Opening and closing `ExerciseDetailSheet` from an active workout `ExerciseCard` must leave draft set values and the active rest timer untouched (tested in Task 3).

---

## File Structure

- **Modify:** `src/lib/analytics/exercise-stats.ts` — Extend `ExerciseHistoryPoint`; add `ExerciseSessionSetEntry`, `ExerciseSessionLogEntry`, `RecentSessionDeltas`, `RecentSessionComparison`, `ExerciseHistoryResult`, `computeExerciseHistory`, and `formatRelativeDate`.
- **Create:** `src/lib/analytics/__tests__/exercise-stats.test.ts` — Unit tests for `computeExerciseHistory`, `computeExerciseSummary`, `computeRepMaxLadder`, and `formatRelativeDate`.
- **Modify:** `src/components/stats/exercise-detail-sheet.tsx` — Rebuild into unified 3-tab (`Summary`, `History`, `About`) modal with interactive SVG trend chart, adaptive timed/bodyweight tiles, History filters/pagination, and on-demand uncapped `useLiveQuery`.
- **Create:** `src/components/stats/__tests__/exercise-detail-sheet.test.tsx` — Component tests for default tab logic, Summary chart metric switching, timed/bodyweight adaptation, History warmup toggle & pagination, and About tab.
- **Modify:** `src/app/exercises/page.tsx` — Replace inline exercise detail modal with `ExerciseDetailSheet`.
- **Modify:** `src/components/workout/exercise-card.tsx` — Add optional `onInspectExercise` prop making exercise header clickable.
- **Modify:** `src/components/workout/workout-stage.tsx` — Wire `inspectExerciseId` state + `ExerciseDetailSheet` (uncapped on-demand).
- **Modify:** `src/app/stats/page.tsx` — Pass `effortScale` and `bodyMapSex` to `ExerciseDetailSheet`.
- **Modify:** `src/components/routines/routine-editor-sheet.tsx` — Make slot exercise names clickable to open nested `ExerciseDetailSheet` with `zIndexClass="z-[60]"`.
- **Modify:** `src/components/workout/__tests__/workout-stage.test.tsx` & `src/components/routines/__tests__/routine-editor.test.tsx` — Add integration tests for inspecting an exercise mid-workout and inside the routine editor.

---

### Task 1: Per-Exercise History & Recent-Session Comparison Analytics

**Files:**
- Modify: `src/lib/analytics/exercise-stats.ts`
- Test: `src/lib/analytics/__tests__/exercise-stats.test.ts`

**Interfaces:**
- Consumes: `effectiveSetWeightAndReps`, `estimate1RM` from `@/lib/training/effort`; `computeWorkingVolumeKg` from `@/lib/workout/training-days`; `WorkoutSession`, `WorkoutSet`, `SetPhase`, `SetType`, `SideSetData` from `@/types/workout`; `DumbbellLoadMode` from `@/types/exercise`.
- Produces:
  - `ExerciseHistoryPoint` extended with `workoutName: string`, `finishedAt: number`, `workingSets: number`, `totalReps: number`, `bestDurationSec: number | null`, `totalDurationSec: number`, `totalDistanceM: number`.
  - `ExerciseSessionSetEntry`: `{ id: string; phase: SetPhase; type: SetType; weightKg: number | null; reps: number | null; partialReps: number | null; durationSec: number | null; distanceM: number | null; rir: number | null; dbLoadSnapshot?: DumbbellLoadMode; sides?: { L: SideSetData; R: SideSetData }; drops?: WorkoutSet['drops']; clusters?: WorkoutSet['clusters']; tempo?: string | null; note?: string | null; isPrWeight: boolean; isPrE1rm: boolean }`.
  - `ExerciseSessionLogEntry`: `{ workoutId: string; date: string; finishedAt: number; workoutName: string; isDeload: boolean; note?: string | null; dbLoadSnapshot?: DumbbellLoadMode; unitSnapshot?: 'kg' | 'lb'; workingSets: number; totalReps: number; topWeightKg: number; bestE1rmKg: number | null; sessionVolumeKg: number; bestDurationSec: number | null; totalDurationSec: number; totalDistanceM: number; sets: ExerciseSessionSetEntry[] }`.
  - `RecentSessionDeltas`: `{ topWeightKg: number; bestE1rmKg: number | null; sessionVolumeKg: number; totalReps: number; bestDurationSec: number | null; totalDurationSec: number }`.
  - `RecentSessionComparison`: `{ latest: ExerciseSessionLogEntry; previous: ExerciseSessionLogEntry | null; deltas: RecentSessionDeltas | null }`.
  - `ExerciseHistoryResult`: `{ entries: ExerciseSessionLogEntry[]; recentComparison: RecentSessionComparison | null }`.
  - `computeExerciseHistory(exerciseId: string, sessions: WorkoutSession[]): ExerciseHistoryResult`.
  - `formatRelativeDate(dateIso: string, referenceNowMs?: number): string`.

- [ ] **Step 1: Write the failing unit tests in `src/lib/analytics/__tests__/exercise-stats.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import {
  computeExerciseHistory,
  computeExerciseSummary,
  formatRelativeDate,
} from '@/lib/analytics/exercise-stats';
import type { WorkoutSession } from '@/types/workout';

function makeSession(overrides: Partial<WorkoutSession> = {}): WorkoutSession {
  return {
    id: 'w1',
    date: '2026-12-01',
    name: 'Push A',
    startedAt: 1_700_000_000_000,
    finishedAt: 1_700_000_003_600,
    durationSec: 3600,
    exercises: [],
    ...overrides,
  };
}

describe('computeExerciseHistory', () => {
  it('excludes warmup-only and incomplete sessions, keeps completed warmups on valid sessions', () => {
    const sessions: WorkoutSession[] = [
      makeSession({
        id: 'warmup-only',
        date: '2026-12-01',
        finishedAt: 100,
        exercises: [{
          id: 'e1', exerciseId: 'bench', nameSnapshot: 'Bench',
          sets: [
            { id: 's1', phase: 'warmup', type: 'normal', weightKg: 40, reps: 10, done: true },
            { id: 's2', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: false },
          ],
        }],
      }),
      makeSession({
        id: 'valid-1',
        date: '2026-12-03',
        finishedAt: 200,
        exercises: [{
          id: 'e2', exerciseId: 'bench', nameSnapshot: 'Bench',
          sets: [
            { id: 's3', phase: 'warmup', type: 'normal', weightKg: 40, reps: 8, done: true },
            { id: 's4', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: true },
          ],
        }],
      }),
    ];
    const res = computeExerciseHistory('bench', sessions);
    const summary = computeExerciseSummary('bench', sessions);
    expect(res.entries).toHaveLength(1);
    expect(summary.sessionCount).toBe(1);
    expect(res.entries[0].workoutId).toBe('valid-1');
    expect(res.entries[0].sets.map((s) => s.id)).toEqual(['s3', 's4']);
  });

  it('uses session 1 as baseline with no PRs, and tags only the single peak working set per subsequent session', () => {
    const sessions: WorkoutSession[] = [
      makeSession({
        id: 's1', date: '2026-12-01', finishedAt: 100,
        exercises: [{
          id: 'e1', exerciseId: 'bench', nameSnapshot: 'Bench',
          sets: [
            { id: 'a', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: true },
          ],
        }],
      }),
      makeSession({
        id: 's2', date: '2026-12-05', finishedAt: 200,
        exercises: [{
          id: 'e2', exerciseId: 'bench', nameSnapshot: 'Bench',
          sets: [
            { id: 'b1', phase: 'work', type: 'normal', weightKg: 82.5, reps: 8, done: true },
            { id: 'b2', phase: 'work', type: 'normal', weightKg: 85, reps: 8, done: true },
            { id: 'b3', phase: 'work', type: 'failure', weightKg: 90, reps: 0, done: true },
          ],
        }],
      }),
    ];
    const res = computeExerciseHistory('bench', sessions);
    expect(res.entries[1].sets[0].isPrWeight).toBe(false);
    expect(res.entries[1].sets[0].isPrE1rm).toBe(false);
    const latestSets = res.entries[0].sets;
    expect(latestSets.find((s) => s.id === 'b1')?.isPrWeight).toBe(false);
    expect(latestSets.find((s) => s.id === 'b2')?.isPrWeight).toBe(true);
    expect(latestSets.find((s) => s.id === 'b2')?.isPrE1rm).toBe(true);
    expect(latestSets.find((s) => s.id === 'b3')?.isPrWeight).toBe(false);
    expect(res.recentComparison?.deltas?.topWeightKg).toBe(5);
  });

  it('sorts same-date sessions by finishedAt and flags deload comparisons', () => {
    const sessions: WorkoutSession[] = [
      makeSession({
        id: 'pm', date: '2026-12-05', finishedAt: 500, isDeload: true,
        exercises: [{ id: 'e2', exerciseId: 'squat', nameSnapshot: 'Squat', sets: [{ id: 's2', phase: 'work', type: 'normal', weightKg: 80, reps: 5, done: true }] }],
      }),
      makeSession({
        id: 'am', date: '2026-12-05', finishedAt: 100,
        exercises: [{ id: 'e1', exerciseId: 'squat', nameSnapshot: 'Squat', sets: [{ id: 's1', phase: 'work', type: 'normal', weightKg: 100, reps: 5, done: true }] }],
      }),
    ];
    const res = computeExerciseHistory('squat', sessions);
    expect(res.entries.map((e) => e.workoutId)).toEqual(['pm', 'am']);
    expect(res.recentComparison?.latest.isDeload).toBe(true);
    expect(res.recentComparison?.deltas?.topWeightKg).toBe(-20);
  });

  it('doubles effective load for dbLoadSnapshot=each while keeping raw per-hand weight on set entry and excluding partialReps from totalReps', () => {
    const sessions: WorkoutSession[] = [
      makeSession({
        id: 'db1', date: '2026-12-05', finishedAt: 100,
        exercises: [{
          id: 'e1', exerciseId: 'db-row', nameSnapshot: 'DB Row', dbLoadSnapshot: 'each',
          sets: [{ id: 's1', phase: 'work', type: 'normal', weightKg: 20, reps: 10, partialReps: 3, done: true }],
        }],
      }),
    ];
    const res = computeExerciseHistory('db-row', sessions);
    expect(res.entries[0].topWeightKg).toBe(40);
    expect(res.entries[0].totalReps).toBe(10);
    expect(res.entries[0].sets[0].weightKg).toBe(20);
    expect(res.entries[0].sets[0].partialReps).toBe(3);
  });

  it('computes duration, distance, and unilateral set totals accurately', () => {
    const sessions: WorkoutSession[] = [
      makeSession({
        id: 't1', date: '2026-12-05', finishedAt: 100,
        exercises: [{
          id: 'e1', exerciseId: 'plank', nameSnapshot: 'Plank',
          sets: [
            { id: 's1', phase: 'work', type: 'normal', durationSec: 60, done: true },
            { id: 's2', phase: 'work', type: 'normal', durationSec: 75, distanceM: 100, done: true },
          ],
        }],
      }),
    ];
    const res = computeExerciseHistory('plank', sessions);
    expect(res.entries[0].bestDurationSec).toBe(75);
    expect(res.entries[0].totalDurationSec).toBe(135);
    expect(res.entries[0].totalDistanceM).toBe(100);
  });
});

describe('formatRelativeDate', () => {
  it('formats Today, Yesterday, N days ago, N weeks ago, and MMM D, YYYY', () => {
    const ref = new Date('2026-12-12T12:00:00Z').getTime();
    expect(formatRelativeDate('2026-12-12', ref)).toBe('Today');
    expect(formatRelativeDate('2026-12-11', ref)).toBe('Yesterday');
    expect(formatRelativeDate('2026-12-08', ref)).toBe('4 days ago');
    expect(formatRelativeDate('2026-11-28', ref)).toBe('2 weeks ago');
    expect(formatRelativeDate('2026-09-01', ref)).toBe('Sep 1, 2026');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/analytics/__tests__/exercise-stats.test.ts`
Expected: FAIL — `computeExerciseHistory` and `formatRelativeDate` are not exported from `@/lib/analytics/exercise-stats`.

- [ ] **Step 3: Implement `computeExerciseHistory`, `formatRelativeDate`, and extended `ExerciseHistoryPoint` in `src/lib/analytics/exercise-stats.ts`**

*(Skill: `test-driven-development`)* Extend `ExerciseHistoryPoint` and `computeExerciseSummary` to populate `workoutName`, `finishedAt`, `workingSets`, `totalReps`, `bestDurationSec`, `totalDurationSec`, and `totalDistanceM`—accumulating `durationSec` (including `sides.L`/`sides.R` durations when unilateral) and `distanceM` **before** the `if (!eff) continue;` guard so timed/distance sets are never dropped. Implement `computeExerciseHistory(exerciseId, sessions)` sorting chronologically by `finishedAt` (tie-breaking on `startedAt`/`id`), merging sets across duplicate/non-contiguous blocks of the same exercise in one workout in order (joining distinct non-empty notes with `\n` and storing `dbLoadSnapshot` per set entry), tracking running all-time `priorBestWeight` and `priorBestE1rm` after session 1 so only the **first** working set achieving the session's peak (highest reps tie-breaker, then earliest index) receives `isPrWeight` / `isPrE1rm`, reversing `entries` to newest-first, and computing `recentComparison`. Implement `formatRelativeDate(dateIso, referenceNowMs = Date.now())` by parsing `dateIso` as **local** calendar midnight (`new Date(y, m - 1, d)`), diffing against local midnight of `referenceNowMs`, and clamping negative diffs (`<= 0 -> 'Today'`, `1 -> 'Yesterday'`, `2..13 -> '${d} days ago'`, `14..29 -> '${Math.floor(d / 7)} weeks ago'`, `>= 30 -> 'MMM D, YYYY'`).

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/lib/analytics/__tests__/exercise-stats.test.ts`
Expected: PASS (all tests green).

- [ ] **Step 5: Commit**

```powershell
git add src/lib/analytics/exercise-stats.ts src/lib/analytics/__tests__/exercise-stats.test.ts; git commit -m "feat(analytics): add computeExerciseHistory and recent-session deltas"
```

---

### Task 2: Unified 3-Tab `ExerciseDetailSheet` Component

**Files:**
- Modify: `src/components/stats/exercise-detail-sheet.tsx`
- Test: `src/components/stats/__tests__/exercise-detail-sheet.test.tsx`

**Interfaces:**
- Consumes: `computeExerciseHistory`, `computeExerciseSummary`, `computeRepMaxLadder`, `formatRelativeDate` from `@/lib/analytics/exercise-stats`; `BodyMap` from `@/components/muscles/body-map`; `ExerciseArt` from `@/components/exercises/exercise-art`; `useDialogA11y` from `@/lib/a11y/use-dialog-a11y`; `formatWeight`, `type WeightUnit` from `@/lib/units`; `rirToRpe` from `@/lib/training/effort`; `db` from `@/lib/db/openlyft-db`.
- Produces:
  ```ts
  export interface ExerciseDetailSheetProps {
    exerciseId: string | null;
    catalogById: Map<string, CatalogExercise>;
    sessions?: WorkoutSession[];
    unit: WeightUnit;
    effortScale?: EffortScale;
    bodyMapSex?: 'male' | 'female';
    isFavorite?: boolean;
    onToggleFavorite?: () => void;
    zIndexClass?: string;
    onClose: () => void;
  }
  export function ExerciseDetailSheet(props: ExerciseDetailSheetProps): React.ReactElement | null;
  ```

- [ ] **Step 1: Write the failing component tests in `src/components/stats/__tests__/exercise-detail-sheet.test.tsx`**

```tsx
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ExerciseDetailSheet } from '@/components/stats/exercise-detail-sheet';
import type { CatalogExercise } from '@/types/exercise';
import type { WorkoutSession } from '@/types/workout';

const benchCatalog: CatalogExercise = {
  id: 'bench', name: 'Barbell Bench Press', primaryMuscle: 'chest',
  secondaryMuscles: ['triceps', 'front_delts'], equipment: 'barbell',
  category: 'compound', movement: 'push', instructions: ['Retract scapulae', 'Lower to mid-chest'],
};
const plankCatalog: CatalogExercise = {
  id: 'plank', name: 'Forearm Plank', primaryMuscle: 'abs',
  secondaryMuscles: ['obliques'], equipment: 'bodyweight',
  category: 'isometric', movement: 'core', instructions: ['Brace core'],
};
const catalogById = new Map([
  ['bench', benchCatalog],
  ['plank', plankCatalog],
]);

function makeBenchSessions(count: number): WorkoutSession[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `w-${i}`,
    date: `2026-11-${String(i + 1).padStart(2, '0')}`,
    name: `Push ${i + 1}`,
    startedAt: (i + 1) * 1000,
    finishedAt: (i + 1) * 1000 + 600,
    durationSec: 600,
    exercises: [{
      id: `e-${i}`, exerciseId: 'bench', nameSnapshot: 'Barbell Bench Press',
      sets: [
        { id: `wu-${i}`, phase: 'warmup', type: 'normal', weightKg: 40, reps: 8, done: true },
        { id: 's1-' + i, phase: 'work', type: 'normal', weightKg: 80 + i * 2.5, reps: 8, partialReps: 2, rir: 2, done: true },
      ],
    }],
  }));
}

describe('ExerciseDetailSheet', () => {
  it('defaults to About when 0 sessions exist and switches to Summary when exerciseId changes to one with sessions', () => {
    const sessions = makeBenchSessions(2);
    const { rerender } = render(
      <ExerciseDetailSheet exerciseId="plank" catalogById={catalogById} sessions={sessions} unit="kg" onClose={vi.fn()} />,
    );
    expect(screen.getByRole('tab', { name: 'About' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Brace core')).toBeInTheDocument();

    rerender(
      <ExerciseDetailSheet exerciseId="bench" catalogById={catalogById} sessions={sessions} unit="kg" onClose={vi.fn()} />,
    );
    expect(screen.getByRole('tab', { name: 'Summary' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /History \(2\)/ })).toBeInTheDocument();
  });

  it('switches Summary trend chart metric pills and updates readout', () => {
    render(
      <ExerciseDetailSheet exerciseId="bench" catalogById={catalogById} sessions={makeBenchSessions(3)} unit="kg" onClose={vi.fn()} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Volume' }));
    expect(screen.getByRole('button', { name: 'Volume' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('adapts Summary tiles for timed exercises', () => {
    const timedSessions: WorkoutSession[] = [{
      id: 't1', date: '2026-12-10', name: 'Core', startedAt: 100, finishedAt: 200, durationSec: 100,
      exercises: [{ id: 'e1', exerciseId: 'plank', nameSnapshot: 'Forearm Plank', sets: [{ id: 's1', phase: 'work', type: 'normal', durationSec: 65, done: true }] }],
    }];
    render(
      <ExerciseDetailSheet exerciseId="plank" catalogById={catalogById} sessions={timedSessions} unit="kg" onClose={vi.fn()} />,
    );
    expect(screen.getByText('Best Duration')).toBeInTheDocument();
    expect(screen.getByText('Total Duration')).toBeInTheDocument();
  });

  it('toggles Working sets only and paginates >20 sessions in History tab', () => {
    render(
      <ExerciseDetailSheet exerciseId="bench" catalogById={catalogById} sessions={makeBenchSessions(22)} unit="kg" effortScale="rpe" onClose={vi.fn()} />,
    );
    fireEvent.click(screen.getByRole('tab', { name: /History \(22\)/ }));
    expect(screen.getByText('Show older sessions')).toBeInTheDocument();
    expect(screen.getAllByText('W').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/8 \+ 2/).length).toBeGreaterThan(0);
    expect(screen.getAllByText('RPE 8').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByLabelText('Working sets only'));
    expect(screen.queryByText('W')).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('Show older sessions'));
    expect(screen.queryByText('Show older sessions')).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/components/stats/__tests__/exercise-detail-sheet.test.tsx`
Expected: FAIL — tabs (`About`, `Summary`, `History`), timed tiles, and History toggle do not exist yet.

- [ ] **Step 3: Implement the 3-tab `ExerciseDetailSheet` in `src/components/stats/exercise-detail-sheet.tsx`**

Key details pinned by the spec:
- *(Skills: `modern-web-guidance`, `impeccable`, `impeccable-finish-reviewer`)* Use `useLiveQuery(() => (exerciseId && sessions === undefined ? db.workouts.toArray() : undefined), [exerciseId, sessions])`, track `sessionsLoaded = sessions !== undefined || liveSessions !== undefined`, show a brief skeleton until `sessionsLoaded` is true (preventing an `'about'` tab flash on uncapped queries), initialize `activeTab` once loaded, and track `userPickedTab` so manual tab clicks are never overwritten.
- Track `activeTab: 'summary' | 'history' | 'about'` and `visibleHistoryCount` (initial `20`), resetting both whenever `exerciseId` changes (default `'summary'` if `summary.sessionCount > 0` else `'about'`).
- Header: `ExerciseArt` (48px), title, subtitle `{primaryMuscle} · {equipment} · {sessionCount} sessions`, optional favorite `<button>` when `onToggleFavorite` is provided, and close button.
- Summary tab: Most Recent Session card (`formatRelativeDate`, formatted date, `workoutName`, `Deload` badge when `latest.isDeload || previous?.isDeload`, 4-tile grid with signed emerald/coral/muted delta pills when `previous` exists; dynamically adapted for timed or unweighted bodyweight exercises), interactive SVG trend chart with metric switcher pills, a compact `3M | 1Y | All` timeframe filter, tappable/focusable points wrapped in invisible `r={16}` touch hit targets with Left/Right keyboard arrow navigation + readout bar defaulting to latest, All-Time PRs grid, and Rep-Max Records Ladder; 0-session empty state if manually selected.
- History tab: `Working sets only` toggle (default `false`), reverse-chronological cards sliced to `visibleHistoryCount` with `Show older sessions` button (`+20` per click), set rows formatting `W`/`1..N`, `Drop`/`Fail`/`RP`/`Cluster` tags, `ea` suffix when `entry.dbLoadSnapshot === 'each'`, `reps + partialReps`, `L / R` unilateral breakdown, duration/distance, `RIR`/`RPE` badge per `effortScale`, PR trophy badge, and exercise note.
- About tab: Animated `ExerciseArt` + `BodyMap` (`primaryMuscle: 1.0`, each `secondaryMuscles`: `0.45`, `sex={bodyMapSex}`), muscle tags, and numbered Form Cues (`instructions`).
- Apply `zIndexClass` (default `'z-50'`) to the outer overlay and call `e.stopPropagation()` on backdrop click/keydown so nested stacking over `RoutineEditorSheet` does not leak.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/components/stats/__tests__/exercise-detail-sheet.test.tsx`
Expected: PASS (all tests green).

- [ ] **Step 5: Commit**

```powershell
git add src/components/stats/exercise-detail-sheet.tsx src/components/stats/__tests__/exercise-detail-sheet.test.tsx; git commit -m "feat(stats): rebuild ExerciseDetailSheet into 3-tab Summary, History, About modal"
```

---

### Task 3: Wire `ExerciseDetailSheet` into All Four Entry Points

**Files:**
- Modify: `src/app/exercises/page.tsx`
- Modify: `src/components/workout/exercise-card.tsx`
- Modify: `src/components/workout/workout-stage.tsx`
- Modify: `src/app/stats/page.tsx`
- Modify: `src/components/routines/routine-editor-sheet.tsx`
- Test: `src/components/workout/__tests__/workout-stage.test.tsx`
- Test: `src/components/routines/__tests__/routine-editor.test.tsx`

**Interfaces:**
- Consumes: `ExerciseDetailSheet`, `ExerciseDetailSheetProps` from `@/components/stats/exercise-detail-sheet`.
- Produces:
  - `ExerciseCardProps.onInspectExercise?: () => void` in `src/components/workout/exercise-card.tsx`.

- [ ] **Step 1: Write the failing integration tests in `src/components/workout/__tests__/workout-stage.test.tsx` and `src/components/routines/__tests__/routine-editor.test.tsx`**

Add one test in `workout-stage.test.tsx`: clicking the active exercise's title button opens `ExerciseDetailSheet` (`role="dialog"` with `role="tablist"`), and closing it leaves the active workout draft sets and rest timer intact.
Add one test in `routine-editor.test.tsx`: clicking a routine slot's exercise name opens `ExerciseDetailSheet` stacked above `RoutineEditorSheet`, and pressing Escape / clicking its close button closes only `ExerciseDetailSheet` while keeping `RoutineEditorSheet` open.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/components/workout/__tests__/workout-stage.test.tsx src/components/routines/__tests__/routine-editor.test.tsx`
Expected: FAIL — exercise title is not clickable in `ExerciseCard` and slot name does not open `ExerciseDetailSheet` in `RoutineEditorSheet`.

- [ ] **Step 3: Wire all four entry points**

1. `src/app/exercises/page.tsx`: Replace the inline exercise detail `<motion.div role="dialog">` block with `<ExerciseDetailSheet exerciseId={selected?.id ?? null} catalogById={catalogById} sessions={workouts ?? []} unit={effectiveSettings.weightUnit} effortScale={effectiveSettings.effortScale ?? 'rir'} bodyMapSex={effectiveSettings.bodyMapSex} isFavorite={selected ? favoriteIds.has(selected.id) : false} onToggleFavorite={selected ? () => toggleFavorite(selected.id) : undefined} onClose={() => setSelectedId(null)} />`.
2. `src/components/workout/exercise-card.tsx`: Add `onInspectExercise?: () => void` to `ExerciseCardProps`; when provided, render the `ExerciseArt` + exercise title container as a `<button type="button" onClick={onInspectExercise}>` with subtle hover/chevron cue (`ChevronRight`).
3. `src/components/workout/workout-stage.tsx`: Add `const [inspectExerciseId, setInspectExerciseId] = useState<string | null>(null);`, pass `onInspectExercise={() => setInspectExerciseId(ex.exerciseId)}` to `ExerciseCard`, and render `<ExerciseDetailSheet exerciseId={inspectExerciseId} catalogById={catalogById} unit={unit} effortScale={effortScale} bodyMapSex={effectiveSettings.bodyMapSex} onClose={() => setInspectExerciseId(null)} />` (omitting `sessions` so uncapped history loads on demand).
4. `src/app/stats/page.tsx`: Pass `effortScale={effectiveSettings.effortScale ?? 'rir'}` and `bodyMapSex={effectiveSettings.bodyMapSex}` to `<ExerciseDetailSheet>`.
5. `src/components/routines/routine-editor-sheet.tsx` & `src/lib/a11y/use-dialog-a11y.ts` *(Skills: `context7-mcp`, `modern-web-guidance`)*: Inspect `src/lib/a11y/use-dialog-a11y.ts` first and add a `suspended?: boolean` option so the outer sheet pauses Escape/focus-trap without running close cleanup or unlocking body scroll. In `RoutineEditorSheet`, add `inspectExerciseId` state, pass `suspended: inspectExerciseId !== null` to its `useDialogA11y`, make each slot's exercise name a `<button type="button" onClick={() => setInspectExerciseId(slot.exerciseId)}>`, and render `<ExerciseDetailSheet exerciseId={inspectExerciseId} catalogById={catalogById} unit={unit} effortScale={effortScale} bodyMapSex={bodyMapSex} zIndexClass="z-[60]" onClose={() => setInspectExerciseId(null)} />` (pass `unit`/`effortScale` from `useLiveQuery(() => db.userSettings.get('active'))` with defaults `'kg'`/`'rir'`).

- [ ] **Step 4: Run targeted tests, full test suite, and build verification**

Run (`verification-before-completion` + `requesting-code-review` + `impeccable-finish-reviewer`): `npm run lint; npx tsc --noEmit; npm test; npm run build` (plus targeted `npx vitest run src/lib/analytics/__tests__/exercise-stats.test.ts src/components/stats/__tests__/exercise-detail-sheet.test.tsx src/components/workout/__tests__/workout-stage.test.tsx src/components/routines/__tests__/routine-editor.test.tsx`)
Expected: PASS (all green).

- [ ] **Step 5: Commit**

```powershell
git add src/app/exercises/page.tsx src/components/workout/exercise-card.tsx src/components/workout/workout-stage.tsx src/app/stats/page.tsx src/components/routines/routine-editor-sheet.tsx src/components/workout/__tests__/workout-stage.test.tsx src/components/routines/__tests__/routine-editor.test.tsx; git commit -m "feat: wire ExerciseDetailSheet into exercises, active workout, stats, and routine editor"
```
