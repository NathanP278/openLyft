# openLyft Plan 03 — Stateless Progression, DP Plate Solver, ACWR Recovery & Hevy-Grade Monthly Reports

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement `openLyft`'s training intelligence and analytics layer: Tuchscherer RPE/e1RM math, bounded-knapsack DP plate solver + `plateDelta` (`2×20 + 10`) + machine pin stacks, stateless progression & %TM wave engine with auditable `why[]` strips, 21-muscle ACWR fatigue/recovery + weekly hard-set landmarks, per-exercise Rep-Max ladders, and **Hevy-grade Monthly Reports** for *every* historical month with swipeable PNG share cards.

**Architecture:** All sports-science engines live as pure, deterministic TypeScript modules under `src/lib/training/` and `src/lib/analytics/` with zero side effects and property-based `fast-check` invariants. Zero stored progression counters—editing any historical workout immediately recomputes targets, PRs, recovery, and monthly reports cleanly.

**Tech Stack:** TypeScript `^5`, `vitest`, `fast-check`, React 19, Tailwind v4, Dexie `useLiveQuery`, zero-dep responsive SVG charts + HTML5 `<canvas>` PNG share-card renderer.

**Spec:** `docs/superpowers/specs/2026-12-11-openlyft-design.md`

## Global Constraints

- Stateless progression: NEVER store mutable stall/progression counters; compute exclusively from workout history, `ExerciseConfig`, `RoutineSlot`, and active `GymProfile`.
- Warm-up sets (`phase: 'warmup'`) MUST be excluded from e1RM, PR ladders, progression evaluation, ACWR fatigue, weekly muscle sets, and Monthly Report working sets/volume.
- Estimated 1RM MUST cap at `<= 12` reps (return `null` above 12 reps to avoid Epley distortion).
- Plate solver MUST respect exact owned pair inventory from the active `GymProfile` (bounded-knapsack DP, never naive greedy assuming infinite plates).
- Monthly Reports MUST support **every historical calendar month** (plus Quarterly and Year-in-Review)—never limited to the single previous month like Hevy.
- Zero external heavy chart libraries; use crisp responsive SVG matching `openCalory`'s Trends palette.

## Review Focus

1. **Assisted exercises & bodyweight progression direction**: assisted pull-ups/dips must progress by *reducing* assistance weight and deload by *increasing* assistance weight, snapping to the machine's pin stack (pinned in Task 3).
2. **Bounded plate inventory edge case**: when a gym only owns `1×20, 2×10, 2×5` pairs per side, solving for `100 kg` on a `20 kg` bar must return `[20, 10, 10]` (40 kg/side) rather than illegally assuming two `20 kg` plates per side (pinned in Task 2).
3. **Unilateral & paired-dumbbell e1RM/volume parity**: unilateral `L`/`R` sets must drive progression conservatively from `min(L.reps, R.reps)` while Monthly Report volume sums both sides accurately; `0`-rep failed attempts must never trigger false PRs or divide-by-zero in e1RM (pinned in Task 1 & Task 5).
4. **ACWR novice prior & repeated-bout stability**: a brand-new user with 0 chronic history must not blow up ACWR (`Infinity`/`NaN`); novice prior (`4` sets/wk) and `[0.5, 2.0]` clamp must bound fatigue strictly within `[0, 1]` (pinned in Task 4).
5. **Empty or partial calendar months in Monthly Reports**: selecting a month with 0 workouts (or a month where the previous month had 0 workouts) must render clean empty/baseline deltas without `NaN%` or divide-by-zero errors (pinned in Task 5).

---

## File Structure

- Training engines: `src/lib/training/effort.ts`, `src/lib/training/plates.ts`, `src/lib/training/warmups.ts`, `src/lib/training/progression.ts`, `src/lib/training/recovery.ts`
- Analytics & reports: `src/lib/analytics/exercise-stats.ts`, `src/lib/analytics/monthly-report.ts`, `src/lib/analytics/share-cards.ts`
- UI integration:
  - Modify: `src/components/workout/exercise-card.tsx` (plug in 1-line Context Strip), `src/components/workout/keypad-sheet.tsx` (pin-stack / rack snapping & plate-count shorthand), `src/app/page.tsx` (recovery readiness nudge)
  - Create: `src/app/stats/page.tsx`, `src/components/stats/{monthly-report-view,share-card-carousel,muscle-recovery-panel,exercise-detail-sheet,body-metrics-panel}.tsx`, `src/components/settings/gym-profile-sheet.tsx`

---

### Task 1: Tuchscherer RPE/RIR Effort Math & e1RM Engine

**Files:**
- Create: `src/lib/training/effort.ts`
- Test: `src/lib/training/__tests__/effort.test.ts`

**Interfaces:**
- Consumes: `WorkoutSet`
- Produces (`src/lib/training/effort.ts`):
  - `HARD_RIR_THRESHOLD = 3`
  - `rirToRpe(rir: number): number`
  - `rpeToRir(rpe: number): number`
  - `estimate1RM(weightKg: number, reps: number, rir?: number | null): number | null` (returns `null` if `reps <= 0 || reps > 12 || weightKg <= 0`)
  - `effectiveSetWeightAndReps(set: WorkoutSet): { weightKg: number; reps: number; rir: number | null } | null` (uses `min(L, R)` for unilateral; returns `null` for warmups or `reps <= 0`)
  - `isHardSet(set: WorkoutSet): boolean`

- [ ] **Step 1: Write failing tests for Tuchscherer table, Epley fallback, >12-rep cap, and 0-rep fail safety (Review Focus #3)**

```ts
// src/lib/training/__tests__/effort.test.ts
import { describe, it, expect } from 'vitest';
import { estimate1RM, rirToRpe, effectiveSetWeightAndReps } from '@/lib/training/effort';

describe('effort & e1RM math', () => {
  it('uses Tuchscherer RPE percentages, caps at 12 reps, and ignores 0-rep fails (Review Focus #3)', () => {
    expect(rirToRpe(2)).toBe(8);
    expect(estimate1RM(100, 1, 0)).toBeCloseTo(100, 1);
    expect(estimate1RM(100, 5, 2)!).toBeGreaterThan(estimate1RM(100, 5, 0)!); // 5@RPE8 implies higher 1RM than 5@RPE10
    expect(estimate1RM(100, 13, 0)).toBeNull();
    expect(estimate1RM(100, 0, 0)).toBeNull();
  });

  it('uses weaker side min(L, R) for unilateral sets and ignores warmups', () => {
    const uni = { phase: 'work', done: true, sides: { L: { weightKg: 24, reps: 10, done: true }, R: { weightKg: 24, reps: 8, done: true } } } as any;
    expect(effectiveSetWeightAndReps(uni)).toEqual({ weightKg: 24, reps: 8, rir: null });
    expect(effectiveSetWeightAndReps({ phase: 'warmup', done: true, weightKg: 60, reps: 5 } as any)).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify failure**

Run: `npx vitest run src/lib/training/__tests__/effort.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `src/lib/training/effort.ts`**

Port the 31-entry Mike Tuchscherer RPE percentage table (`reps 1..12` × `RPE 6.5..10.0` in 0.5 steps) with Epley `w * (1 + r / 30)` fallback when `rir == null`.

- [ ] **Step 4: Run test to verify pass and commit**

Run: `npx vitest run src/lib/training/__tests__/effort.test.ts`
Expected: PASS.
Commit: `feat(training): add Tuchscherer RPE 1RM table and unilateral/warmup-safe effort math`

---

### Task 2: Bounded-Knapsack DP Plate Solver, Condensed Deltas, Machine Stacks & Warmup Ramp

**Files:**
- Create: `src/lib/training/plates.ts`, `src/lib/training/warmups.ts`
- Test: `src/lib/training/__tests__/plates.test.ts`

**Interfaces:**
- Consumes: `GymProfile`, `ExerciseConfig`
- Produces (`src/lib/training/plates.ts`):
  - `solvePlates(targetKg: number, barKg: number, inventory: Record<number, number>, loadKind?: 'pairs' | 'single' | 'none'): { perSide: number[]; achievedKg: number; shortfallKg: number }`
  - `plateDelta(prevPerSide: number[], nextPerSide: number[]): { strip: number[]; add: number[] }`
  - `formatPlatesCondensed(plates: number[]): string` (e.g. `"2×20 + 10 + 2.5"`)
  - `parsePlateShorthand(input: string, barKg: number, stdPlateKg: number): number | null` (e.g. `"2p"` -> `barKg + 4 * stdPlateKg`)
  - `snapToEquipment(targetKg: number, opts: { direction?: 'nearest' | 'down' | 'up'; stackWeights?: number[]; dumbbellRack?: number[]; stepKg?: number }): number`
- Produces (`src/lib/training/warmups.ts`):
  - `generateWarmupRamp(workWeightKg: number, barKg: number, opts?: { stackWeights?: number[]; plateStepKg?: number }): Array<{ weightKg: number; reps: number }>`

- [ ] **Step 1: Write failing tests covering Review Focus #2 (bounded plate pairs), `plateDelta`, condensed format, pin stacks & property invariants**

```ts
// src/lib/training/__tests__/plates.test.ts
import { describe, it, expect } from 'vitest';
import { solvePlates, plateDelta, formatPlatesCondensed, parsePlateShorthand, snapToEquipment } from '@/lib/training/plates';

describe('DP plate solver & equipment snapping', () => {
  it('respects bounded plate pair counts via DP instead of naive greedy (Review Focus #2)', () => {
    const inv = { 20: 1, 10: 2, 5: 2, 2.5: 2 };
    const res = solvePlates(100, 20, inv, 'pairs');
    expect(res.achievedKg).toBe(100);
    expect(res.perSide).toEqual([20, 10, 10]);
    expect(formatPlatesCondensed(res.perSide)).toBe('20 + 2×10');
  });

  it('computes exact strip/add plateDelta and parses shorthand', () => {
    expect(plateDelta([20, 10], [20, 15, 2.5])).toEqual({ strip: [10], add: [15, 2.5] });
    expect(parsePlateShorthand('2p', 20, 20)).toBe(100);
    expect(snapToEquipment(53, { stackWeights: [40, 47, 54, 61], direction: 'up' })).toBe(54);
  });
});
```

- [ ] **Step 2: Run test to verify failure**

Run: `npx vitest run src/lib/training/__tests__/plates.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `plates.ts` and `warmups.ts`**

Port `openGym/frontend/src/lib/plates.js`'s bounded-knapsack DP over quarter-unit integer grid (`Q = 4`), minimizing plate count for the heaviest reachable load `<= targetKg` with tie-breaking toward heavier plates. Add `fast-check` property test confirming `achievedKg <= targetKg` and never exceeding any plate's owned pair count.

- [ ] **Step 4: Run test to verify pass and commit**

Run: `npx vitest run src/lib/training/__tests__/plates.test.ts`
Expected: PASS.
Commit: `feat(training): add bounded-knapsack DP plate solver, condensed deltas, pin-stack snapping, and warmup ramp`

---

### Task 3: Stateless Progression & %TM Wave Engine

**Files:**
- Create: `src/lib/training/progression.ts`
- Test: `src/lib/training/__tests__/progression.test.ts`

**Interfaces:**
- Consumes: `WorkoutSession`, `ExerciseConfig`, `RoutineSlot`, `GymProfile`, `snapToEquipment`, `effectiveSetWeightAndReps`
- Produces (`src/lib/training/progression.ts`):
  - `PrescriptionResult = { weightKg: number | null; reps: number; sets: number; isDeload: boolean; why: string; waveWeek?: number }`
  - `nextPrescription(history: WorkoutSession[], config: ExerciseConfig, slot: RoutineSlot, gym?: GymProfile | null): PrescriptionResult`
  - `evaluateWaveBlock(wave: WaveBlockConfig, completedSessionsCount: number, gym?: GymProfile | null): PrescriptionResult`

- [ ] **Step 1: Write failing tests for Double Progression, Greyskull AMRAP, RPE cap hold, Assisted direction (Review Focus #1), and 5/3/1 %TM Wave**

```ts
// src/lib/training/__tests__/progression.test.ts
import { describe, it, expect } from 'vitest';
import { nextPrescription } from '@/lib/training/progression';

describe('stateless progression & wave engine', () => {
  it('advances double progression when all working sets hit repsMax and holds when RPE cap exceeded', () => {
    const hist = [{ exercises: [{ exerciseId: 'bench', sets: [
      { phase: 'work', done: true, weightKg: 80, reps: 10, rir: 2 },
      { phase: 'work', done: true, weightKg: 80, reps: 10, rir: 2 },
      { phase: 'work', done: true, weightKg: 80, reps: 10, rir: 2 },
    ] }] }] as any;
    const slot = { exerciseId: 'bench', sets: 3, repsMin: 8, repsMax: 10 } as any;
    const bump = nextPrescription(hist, { id: 'bench', progression: { policy: 'double', stepKg: 2.5, maxRpe: 9 } } as any, slot);
    expect(bump.weightKg).toBe(82.5);
    expect(bump.reps).toBe(8);
    expect(bump.why).toContain('+2.5');

    const cappedHist = [{ exercises: [{ exerciseId: 'bench', sets: [
      { phase: 'work', done: true, weightKg: 80, reps: 10, rir: 0.5 }, // RPE 9.5 > maxRpe 9
    ] }] }] as any;
    const hold = nextPrescription(cappedHist, { id: 'bench', progression: { policy: 'double', stepKg: 2.5, maxRpe: 9 } } as any, slot);
    expect(hold.weightKg).toBe(80);
    expect(hold.why.toLowerCase()).toContain('rpe');
  });

  it('reduces assistance weight on assisted exercises and snaps to stack (Review Focus #1)', () => {
    const hist = [{ exercises: [{ exerciseId: 'assisted-pull-up', sets: [
      { phase: 'work', done: true, weightKg: 25, reps: 10 },
      { phase: 'work', done: true, weightKg: 25, reps: 10 },
    ] }] }] as any;
    const res = nextPrescription(
      hist,
      { id: 'assisted-pull-up', assisted: true, stackWeights: [10, 15, 20, 25, 30], progression: { policy: 'linear', stepKg: 5 } } as any,
      { exerciseId: 'assisted-pull-up', sets: 2, repsMin: 10, repsMax: 10 } as any
    );
    expect(res.weightKg).toBe(20);
  });
});
```

- [ ] **Step 2: Run test to verify failure**

Run: `npx vitest run src/lib/training/__tests__/progression.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `src/lib/training/progression.ts`**

Support `off | linear | greyskull | double | volume | wave` policies, stall-triggered deload (`fails` default 3, `deloadPct` default 10%; 1 fail for Greyskull), `assisted` inverse direction, and automatic snapping via `snapToEquipment`.

- [ ] **Step 4: Run test to verify pass and commit**

Run: `npx vitest run src/lib/training/__tests__/progression.test.ts`
Expected: PASS.
Commit: `feat(training): implement stateless progression engine, %TM waves, RPE caps, and assisted progression`

---

### Task 4: 21-Muscle ACWR Fatigue Decay & Weekly Hard-Set Landmarks

**Files:**
- Create: `src/lib/training/recovery.ts`
- Test: `src/lib/training/__tests__/recovery.test.ts`

**Interfaces:**
- Consumes: `WorkoutSession`, `CatalogExercise`, `MUSCLES_21`, `MuscleSlug`, `estimate1RM`, `effectiveSetWeightAndReps`
- Produces (`src/lib/training/recovery.ts`):
  - `MuscleRecoveryState = { slug: MuscleSlug; fatigue: number; readinessPct: number; status: 'ready' | 'recovering' | 'fatigued'; hoursToReady: number; weeklyHardSets: number; weeklyTarget: number }`
  - `computeMuscleRecovery(sessions: WorkoutSession[], catalogById: Map<string, CatalogExercise>, weeklyTargets: Partial<Record<MuscleSlug, number>>, nowMs?: number): Record<MuscleSlug, MuscleRecoveryState>`

- [ ] **Step 1: Write failing tests covering warm-up exclusion, half-life decay, and novice ACWR stability (Review Focus #4)**

```ts
// src/lib/training/__tests__/recovery.test.ts
import { describe, it, expect } from 'vitest';
import { computeMuscleRecovery } from '@/lib/training/recovery';

describe('21-muscle ACWR fatigue & weekly hard sets', () => {
  it('bounds fatigue strictly in [0,1] for novice with zero chronic history and decays with half-lives (Review Focus #4)', () => {
    const now = Date.UTC(2026, 11, 11, 12, 0);
    const catalog = new Map([['barbell-bench-press', { id: 'barbell-bench-press', primaryMuscle: 'chest', secondaryMuscles: ['triceps', 'front-delts'] }] as any]);
    const sessions = [{
      id: 'w1', date: '2026-12-11', finishedAt: now - 3600_000,
      exercises: [{ exerciseId: 'barbell-bench-press', sets: [
        { phase: 'warmup', done: true, weightKg: 40, reps: 10 },
        { phase: 'work', done: true, weightKg: 80, reps: 8, rir: 1 },
        { phase: 'work', done: true, weightKg: 80, reps: 8, rir: 1 },
        { phase: 'work', done: true, weightKg: 80, reps: 8, rir: 1 },
        { phase: 'work', done: true, weightKg: 80, reps: 8, rir: 1 },
      ] }],
    }] as any;
    const rec = computeMuscleRecovery(sessions, catalog, { chest: 12 }, now);
    expect(Number.isFinite(rec.chest.fatigue)).toBe(true);
    expect(rec.chest.fatigue).toBeGreaterThan(0);
    expect(rec.chest.fatigue).toBeLessThanOrEqual(1);
    expect(rec.chest.weeklyHardSets).toBe(4);
    expect(rec.triceps.weeklyHardSets).toBeCloseTo(1.6);
    const later = computeMuscleRecovery(sessions, catalog, { chest: 12 }, now + 72 * 3600_000);
    expect(later.chest.readinessPct).toBeGreaterThan(rec.chest.readinessPct);
  });
});
```

- [ ] **Step 2: Run test to verify failure**

Run: `npx vitest run src/lib/training/__tests__/recovery.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `src/lib/training/recovery.ts`**

Port `openGym/frontend/src/lib/recovery.js` half-lives (`24h` arms/delts/core, `30h` chest/lats/upper-back/traps, `48h` quads/hams/glutes/lower-back/adductors/calves), novice prior `4` sets/wk, ACWR clamp `[0.5, 2.0]`, per-session cap `12`, saturation `1 - exp(-v)`, and closed-form `hoursToReady` to reach `<0.25` fatigue.

- [ ] **Step 4: Run test to verify pass and commit**

Run: `npx vitest run src/lib/training/__tests__/recovery.test.ts`
Expected: PASS.
Commit: `feat(training): implement 21-muscle ACWR fatigue decay and weekly hard-set landmarks`

---

### Task 5: Per-Exercise Rep-Max Ladders, Hevy-Grade Monthly Reports & Share Card Renderer

**Files:**
- Create: `src/lib/analytics/exercise-stats.ts`, `src/lib/analytics/monthly-report.ts`, `src/lib/analytics/share-cards.ts`
- Test: `src/lib/analytics/__tests__/monthly-report.test.ts`

**Interfaces:**
- Consumes: `WorkoutSession`, `CatalogExercise`, `MuscleSlug`, `estimate1RM`, `computeWorkingVolumeKg`
- Produces:
  - `src/lib/analytics/exercise-stats.ts`: `computeExerciseSummary(exerciseId, sessions)`, `computeRepMaxLadder(exerciseId, sessions)` (Pareto-front records for `1, 2, 3, 5, 8, 10, 12` reps with source `workoutId`)
  - `src/lib/analytics/monthly-report.ts`: `getAvailableReportMonths(sessions): string[]` (`YYYY-MM`), `buildMonthlyReport(yearMonth: string, sessions: WorkoutSession[], catalogById: Map<string, CatalogExercise>)`, `buildPeriodReport(range: 'quarter' | 'year', key: string, sessions, catalogById)`
  - `src/lib/analytics/share-cards.ts`: `renderShareCardPng(slide: 'overview' | 'muscles' | 'prs' | 'calendar', report: MonthlyReport, unit: 'kg' | 'lb'): Promise<Blob>`

- [ ] **Step 1: Write failing tests covering multi-month archive, PR detection, and empty-month safety (Review Focus #5)**

```ts
// src/lib/analytics/__tests__/monthly-report.test.ts
import { describe, it, expect } from 'vitest';
import { buildMonthlyReport, getAvailableReportMonths } from '@/lib/analytics/monthly-report';
import { computeRepMaxLadder } from '@/lib/analytics/exercise-stats';

describe('Hevy-grade Monthly Reports & Rep-Max ladders', () => {
  it('supports every historical month, detects PRs, and handles empty baseline months cleanly (Review Focus #5)', () => {
    const catalog = new Map([['barbell-bench-press', { id: 'barbell-bench-press', name: 'Bench Press', primaryMuscle: 'chest', secondaryMuscles: ['triceps'] }] as any]);
    const sessions = [
      { id: 'w1', date: '2026-10-05', durationSec: 3600, exercises: [{ exerciseId: 'barbell-bench-press', nameSnapshot: 'Bench Press', sets: [{ phase: 'work', done: true, weightKg: 80, reps: 5 }] }] },
      { id: 'w2', date: '2026-12-03', durationSec: 3000, exercises: [{ exerciseId: 'barbell-bench-press', nameSnapshot: 'Bench Press', sets: [{ phase: 'work', done: true, weightKg: 85, reps: 5 }] }] },
    ] as any;
    expect(getAvailableReportMonths(sessions)).toEqual(['2026-12', '2026-10']);
    const dec = buildMonthlyReport('2026-12', sessions, catalog);
    expect(dec.workoutCount).toBe(1);
    expect(dec.prs.length).toBeGreaterThanOrEqual(1);
    expect(dec.prs[0].workoutId).toBe('w2');
    expect(Number.isFinite(dec.volumeDeltaPct ?? 0)).toBe(true); // Nov had 0 -> null or finite, never NaN
    const empty = buildMonthlyReport('2026-11', sessions, catalog);
    expect(empty.workoutCount).toBe(0);
    expect(empty.totalVolumeKg).toBe(0);
    const ladder = computeRepMaxLadder('barbell-bench-press', sessions);
    expect(ladder.find((r) => r.reps === 5)?.weightKg).toBe(85);
  });
});
```

- [ ] **Step 2: Run test to verify failure**

Run: `npx vitest run src/lib/analytics/__tests__/monthly-report.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `exercise-stats.ts`, `monthly-report.ts`, and `share-cards.ts`**

`buildMonthlyReport` computes: 6-month comparison bars, 4-stat hero grid (Workouts, Duration, Volume + fun equivalent, Working Sets), active calendar dates + weekly consistency streak, Monthly PRs (1RM, Rep-Max, Best Session Volume with `workoutId`), current-vs-previous month muscle distribution, top muscles, and top 5 exercises. `renderShareCardPng` draws crisp `1080×1350` Liquid Glass PNG cards directly on `<canvas>` for instant download or `navigator.share`.

- [ ] **Step 4: Run test to verify pass and commit**

Run: `npx vitest run src/lib/analytics/__tests__/monthly-report.test.ts`
Expected: PASS.
Commit: `feat(analytics): add Rep-Max ladders, unlimited historical Monthly Reports, and Canvas PNG share cards`

---

### Task 6: Wire Context Strip, Gym Profiles & `/stats` Progress/Monthly Report UI

**Files:**
- Modify: `src/components/workout/exercise-card.tsx`, `src/components/workout/keypad-sheet.tsx`, `src/app/page.tsx`
- Create: `src/app/stats/page.tsx`, `src/components/stats/{monthly-report-view,share-card-carousel,muscle-recovery-panel,exercise-detail-sheet,body-metrics-panel}.tsx`, `src/components/settings/gym-profile-sheet.tsx`
- Test: `src/components/stats/__tests__/monthly-report-view.test.tsx`

**Interfaces:**
- Consumes: `nextPrescription`, `solvePlates`, `plateDelta`, `formatPlatesCondensed`, `parsePlateShorthand`, `computeMuscleRecovery`, `buildMonthlyReport`, `renderShareCardPng`, `BodyMap`
- Produces: Complete `/stats` page (Month selector across all historical months + Quarterly/Yearly tabs, interactive 6-month SVG bar chart, PR jump links, swipeable share cards, 21-muscle Recovery/Volume/Untrained BodyMap, Bodyweight & Measurements panel), 1-line Context Strip in `<ExerciseCard />`, and `<GymProfileSheet />`.

- [ ] **Step 1: Write failing UI test for `<MonthlyReportView />` month switching & `<ExerciseCard />` Context Strip**

Render `<MonthlyReportView />` with multi-month sessions in `fake-indexeddb`, switch between `2026-12` and `2026-10`, and assert hero stats, PR links, and share button render without errors.

- [ ] **Step 2: Run test to verify failure**

Run: `npx vitest run src/components/stats/__tests__/monthly-report-view.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement `/stats` components, `<GymProfileSheet />`, and Context Strip wiring (respecting opt-in `UserSettings.modules`)**

Gate Context Strip progression/plate readouts cleanly behind `modules.progression` and `modules.equipmentMath` so General Fitness lifters keep a calm uncluttered card while Hypertrophy/Powerlifting users get instant zero-modal context.

- [ ] **Step 4: Run full test suite & Next.js build, then commit**

Run: `npx vitest run; npm run build`
Expected: All tests PASS and `next build` exits 0.
Commit: `feat(stats): build Monthly Reports UI, PNG share cards, ACWR recovery panel, and active Context Strip`
