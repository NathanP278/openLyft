import { describe, expect, it } from 'vitest';
import { computeExerciseHistory, computeExerciseSummary, computeRepMaxLadder } from '@/lib/analytics/exercise-stats';
import { detectLiveSetPrs } from '@/lib/analytics/live-prs';
import { buildMonthlyReport } from '@/lib/analytics/monthly-report';
import { detectPeriodPrs } from '@/lib/analytics/period-prs';
import { buildWorkoutRecap } from '@/lib/analytics/workout-recap';
import { effectiveSetWeightAndReps, estimate1RM } from '@/lib/training/effort';
import { computeMuscleRecovery } from '@/lib/training/recovery';
import { attachBodyweightSnapshots, startWorkoutFromRoutine } from '@/lib/workout/session-starters';
import { computeWorkingVolumeKg } from '@/lib/workout/training-days';
import type { CatalogExercise, ExerciseConfig } from '@/types/exercise';
import type { Routine, WorkoutExercise, WorkoutSession } from '@/types/workout';

function makeSession(
  id: string,
  date: string,
  finishedAt: number,
  bodyWeightKgSnapshot: number | null,
  exercises: WorkoutExercise[],
): WorkoutSession {
  return {
    id,
    date,
    startedAt: finishedAt - 1800_000,
    finishedAt,
    durationSec: 1800,
    pausedSec: 0,
    name: 'Calisthenics Session',
    routineId: null,
    gymId: null,
    bodyWeightKgSnapshot,
    exercises,
    createdAt: finishedAt,
    updatedAt: finishedAt,
  };
}

describe('bodyweight analytics, effective load & snapshotting (Track 4 Task 3)', () => {
  it('computes accurate working volume and e1RM for unweighted 3x10 push-ups at 80 kg BW (64%)', () => {
    const pushups: WorkoutExercise = {
      id: 'wex-pu',
      exerciseId: 'push-up',
      nameSnapshot: 'Push-up',
      bodyweightLoadPctSnapshot: 0.64,
      bodyweightModeSnapshot: 'bodyweight',
      sets: [
        { id: 's1', phase: 'work', type: 'normal', weightKg: null, reps: 10, done: true },
        { id: 's2', phase: 'work', type: 'normal', weightKg: null, reps: 10, done: true },
        { id: 's3', phase: 'work', type: 'normal', weightKg: null, reps: 10, done: true },
      ],
    };
    const session = makeSession('wrk-1', '2026-12-10', 1_765_000_000_000, 80, [pushups]);

    expect(computeWorkingVolumeKg(session)).toBe(1536); // 51.2 * 30
    const eff = effectiveSetWeightAndReps(pushups.sets[0], {
      bodyweightKg: 80,
      loadPct: 0.64,
      mode: 'bodyweight',
    });
    expect(eff?.weightKg).toBe(51.2);
    expect(estimate1RM(eff!.weightKg, eff!.reps)).toBeCloseTo(68.27, 2);

    const summary = computeExerciseSummary('push-up', [session]);
    expect(summary.heaviestWeightKg).toBe(51.2);
    expect(summary.bestE1rmKg).toBeCloseTo(68.27, 2);
    expect(summary.bestSessionVolumeKg).toBe(1536);

    const ladder = computeRepMaxLadder('push-up', [session]);
    expect(ladder.find((r) => r.reps === 10)?.weightKg).toBe(51.2);
  });

  it('computes volume for weighted pull-ups (+10 kg) and assisted pull-ups (-20 kg assist) at 80 kg BW (95%)', () => {
    const weightedPullup: WorkoutExercise = {
      id: 'wex-wpu',
      exerciseId: 'pull-up',
      nameSnapshot: 'Pull-up',
      bodyweightLoadPctSnapshot: 0.95,
      bodyweightModeSnapshot: 'bodyweight',
      sets: [{ id: 's1', phase: 'work', type: 'normal', weightKg: 10, reps: 8, done: true }],
    };
    expect(
      computeWorkingVolumeKg(makeSession('wrk-w', '2026-12-10', 1000, 80, [weightedPullup])),
    ).toBe(688); // 86 * 8

    const assistedPullup: WorkoutExercise = {
      id: 'wex-apu',
      exerciseId: 'assisted-pull-up',
      nameSnapshot: 'Assisted Pull-up',
      bodyweightLoadPctSnapshot: 0.95,
      bodyweightModeSnapshot: 'assisted',
      sets: [{ id: 's1', phase: 'work', type: 'normal', weightKg: 20, reps: 8, done: true }],
    };
    expect(
      computeWorkingVolumeKg(makeSession('wrk-a', '2026-12-10', 2000, 80, [assistedPullup])),
    ).toBe(448); // 56 * 8
  });

  it('computes unilateral Pistol Squat (0.88, L:6 R:6) volume without double-multiplying via dbLoad', () => {
    const pistol: WorkoutExercise = {
      id: 'wex-pistol',
      exerciseId: 'pistol-squat',
      nameSnapshot: 'Pistol Squat',
      dbLoadSnapshot: 'each',
      bodyweightLoadPctSnapshot: 0.88,
      bodyweightModeSnapshot: 'bodyweight',
      sets: [
        {
          id: 's1',
          phase: 'work',
          type: 'normal',
          done: true,
          sides: {
            L: { weightKg: null, reps: 6, done: true },
            R: { weightKg: null, reps: 6, done: true },
          },
        },
      ],
    };
    const session = makeSession('wrk-p', '2026-12-10', 3000, 80, [pistol]);
    expect(computeWorkingVolumeKg(session)).toBe(844.8); // 70.4 * 12

    const summary = computeExerciseSummary('pistol-squat', [session]);
    expect(summary.heaviestWeightKg).toBe(70.4);
    expect(summary.bestSetVolumeKg).toBe(844.8);
  });

  it('excludes timed isometric holds (Plank, reps: null, durationSec: 60) from rep-volume tonnage', () => {
    const plank: WorkoutExercise = {
      id: 'wex-plank',
      exerciseId: 'plank',
      nameSnapshot: 'Plank',
      bodyweightLoadPctSnapshot: 0.64,
      bodyweightModeSnapshot: 'bodyweight',
      sets: [
        { id: 's1', phase: 'work', type: 'normal', weightKg: null, reps: null, durationSec: 60, done: true },
      ],
    };
    const session = makeSession('wrk-plank', '2026-12-10', 4000, 80, [plank]);
    expect(computeWorkingVolumeKg(session)).toBe(0);
    expect(
      effectiveSetWeightAndReps(plank.sets[0], { bodyweightKg: 80, loadPct: 0.64, mode: 'bodyweight' }),
    ).toBeNull();
  });

  it('keeps legacy sessions with bodyWeightKgSnapshot: null backward-compatible (external weight only)', () => {
    const pushups: WorkoutExercise = {
      id: 'wex-legacy',
      exerciseId: 'push-up',
      nameSnapshot: 'Push-up',
      bodyweightLoadPctSnapshot: 0.64,
      bodyweightModeSnapshot: 'bodyweight',
      sets: [{ id: 's1', phase: 'work', type: 'normal', weightKg: null, reps: 15, done: true }],
    };
    const legacy = makeSession('wrk-legacy', '2026-11-01', 5000, null, [pushups]);
    expect(computeWorkingVolumeKg(legacy)).toBe(0);
    const history = computeExerciseHistory('push-up', [legacy]);
    expect(history.entries[0].sessionVolumeKg).toBe(0);
    expect(history.entries[0].bodyWeightKgSnapshot).toBeNull();
  });

  it('fires live PRs and workout recap PRs for unweighted push-ups when beating prior reps/effective load', () => {
    const prior = makeSession('wrk-prev', '2026-12-01', 10_000, 80, [
      {
        id: 'wex-1',
        exerciseId: 'push-up',
        nameSnapshot: 'Push-up',
        bodyweightLoadPctSnapshot: 0.64,
        bodyweightModeSnapshot: 'bodyweight',
        sets: [{ id: 's1', phase: 'work', type: 'normal', weightKg: null, reps: 10, done: true }],
      },
    ]);

    const currentEx: WorkoutExercise = {
      id: 'wex-2',
      exerciseId: 'push-up',
      nameSnapshot: 'Push-up',
      bodyweightLoadPctSnapshot: 0.64,
      bodyweightModeSnapshot: 'bodyweight',
      sets: [{ id: 's2', phase: 'work', type: 'normal', weightKg: null, reps: 12, done: true }],
    };

    const hits = detectLiveSetPrs(currentEx, currentEx.sets[0], [prior], undefined, 80);
    expect(hits.some((h) => h.kind === 'e1rm')).toBe(true);
    expect(hits.some((h) => h.kind === 'volume')).toBe(true);

    const currentSession = makeSession('wrk-curr', '2026-12-10', 20_000, 80, [currentEx]);
    const recap = buildWorkoutRecap(currentSession, [prior, currentSession], [], new Map(), 4, 'kg', '2026-12-10');
    expect(recap.kpis.volumeKg).toBeCloseTo(51.2 * 12, 1);
    expect(recap.prs).toHaveLength(1);
    expect(recap.prs[0].exerciseId).toBe('push-up');
    expect(recap.prs[0].kind).toBe('e1rm');
  });

  it('attaches bodyweight snapshots and per-exercise biomechanics via attachBodyweightSnapshots honoring ExerciseConfig overrides', () => {
    const routine: Routine = {
      id: 'rtn-bw',
      name: 'BW Routine',
      order: 0,
      slots: [
        { id: 'slot-1', exerciseId: 'push-up', nameSnapshot: 'Push-up', sets: 2, repsMin: 10, repsMax: 12 },
        { id: 'slot-2', exerciseId: 'pull-up', nameSnapshot: 'Pull-up', sets: 2, repsMin: 8, repsMax: 10 },
      ],
      createdAt: 1,
      updatedAt: 1,
    };
    const catalogMap = new Map<string, CatalogExercise>([
      [
        'push-up',
        {
          id: 'push-up',
          name: 'Push-up',
          aliases: [],
          instructions: [],
          primaryMuscle: 'chest',
          secondaryMuscles: [],
          equipment: 'bodyweight',
          bodyweightLoadPct: 0.64,
          bodyweightMode: 'bodyweight',
        },
      ],
      [
        'pull-up',
        {
          id: 'pull-up',
          name: 'Pull-up',
          aliases: [],
          instructions: [],
          primaryMuscle: 'lats',
          secondaryMuscles: [],
          equipment: 'bodyweight',
          bodyweightLoadPct: 0.95,
          bodyweightMode: 'bodyweight',
        },
      ],
    ]);
    const configs = new Map<string, ExerciseConfig>([
      ['push-up', { id: 'push-up', bodyweightLoadPctOverride: 0.45, updatedAt: 1 }],
      ['pull-up', { id: 'pull-up', assisted: true, updatedAt: 1 }],
    ]);

    const rawDraft = startWorkoutFromRoutine(routine);
    const snapshotted = attachBodyweightSnapshots(rawDraft, 82.5, catalogMap, configs);
    expect(snapshotted.bodyWeightKgSnapshot).toBe(82.5);
    expect(snapshotted.exercises[0].bodyweightLoadPctSnapshot).toBe(0.45);
    expect(snapshotted.exercises[0].bodyweightModeSnapshot).toBe('bodyweight');
    expect(snapshotted.exercises[1].bodyweightLoadPctSnapshot).toBe(0.95);
    expect(snapshotted.exercises[1].bodyweightModeSnapshot).toBe('assisted');
  });

  it('detects bodyweight and assisted PRs correctly in detectPeriodPrs without inverting assisted PRs, and includes BW volume in MonthlyReport.topExercises & recovery', () => {
    const priorAssisted = makeSession('wrk-p1', '2026-11-10', 1_762_700_000_000, 80, [
      {
        id: 'wex-a1',
        exerciseId: 'assisted-pull-up',
        nameSnapshot: 'Assisted Pull-up',
        bodyweightLoadPctSnapshot: 0.95,
        bodyweightModeSnapshot: 'assisted',
        sets: [{ id: 's1', phase: 'work', type: 'normal', weightKg: 25, reps: 8, done: true }], // 51 kg eff
      },
      {
        id: 'wex-pu1',
        exerciseId: 'push-up',
        nameSnapshot: 'Push-up',
        bodyweightLoadPctSnapshot: 0.64,
        bodyweightModeSnapshot: 'bodyweight',
        sets: [{ id: 's2', phase: 'work', type: 'normal', weightKg: null, reps: 10, done: true }], // 51.2 kg eff
      },
    ]);
    // Heavier assistance (35 kg -> 41 kg eff) must NOT trigger a PR; lighter assistance (15 kg -> 61 kg eff) MUST trigger PR
    const easierAssisted = makeSession('wrk-p2', '2026-12-02', 1_764_600_000_000, 80, [
      {
        id: 'wex-a2',
        exerciseId: 'assisted-pull-up',
        nameSnapshot: 'Assisted Pull-up',
        bodyweightLoadPctSnapshot: 0.95,
        bodyweightModeSnapshot: 'assisted',
        sets: [{ id: 's3', phase: 'work', type: 'normal', weightKg: 35, reps: 8, done: true }], // 41 kg eff (worse!)
      },
    ]);
    expect(detectPeriodPrs([easierAssisted], [priorAssisted], 'kg')).toEqual([]);

    const strongerPeriod = makeSession('wrk-p3', '2026-12-10', 1_765_300_000_000, 80, [
      {
        id: 'wex-a3',
        exerciseId: 'assisted-pull-up',
        nameSnapshot: 'Assisted Pull-up',
        bodyweightLoadPctSnapshot: 0.95,
        bodyweightModeSnapshot: 'assisted',
        sets: [{ id: 's4', phase: 'work', type: 'normal', weightKg: 15, reps: 8, done: true }], // 61 kg eff (PR!)
      },
      {
        id: 'wex-pu2',
        exerciseId: 'push-up',
        nameSnapshot: 'Push-up',
        bodyweightLoadPctSnapshot: 0.64,
        bodyweightModeSnapshot: 'bodyweight',
        sets: [{ id: 's5', phase: 'work', type: 'normal', weightKg: null, reps: 12, done: true }], // 51.2 * 12 = 614.4 (PR!)
      },
    ]);

    const prs = detectPeriodPrs([strongerPeriod], [priorAssisted], 'kg');
    expect(prs.some((p) => p.exerciseId === 'assisted-pull-up' && p.kind === '1rm')).toBe(true);
    expect(prs.some((p) => p.exerciseId === 'push-up' && p.kind === '1rm')).toBe(true);

    const catalogMap = new Map<string, CatalogExercise>([
      [
        'push-up',
        {
          id: 'push-up',
          name: 'Push-up',
          aliases: [],
          instructions: [],
          primaryMuscle: 'chest',
          secondaryMuscles: ['triceps'],
          equipment: 'bodyweight',
          bodyweightLoadPct: 0.64,
          bodyweightMode: 'bodyweight',
        },
      ],
    ]);
    const report = buildMonthlyReport('2026-12', [priorAssisted, strongerPeriod], catalogMap, 'kg');
    const pushUpTop = report.topExercises.find((e) => e.exerciseId === 'push-up');
    expect(pushUpTop?.volumeKg).toBeCloseTo(614.4, 1);

    // Recovery uses effective load for rolling e1RM anchors without throwing or NaN
    const rec = computeMuscleRecovery([priorAssisted, strongerPeriod], catalogMap, {}, 1_765_300_000_000 + 3_600_000);
    expect(rec.chest.fatigue).toBeGreaterThan(0);
    expect(Number.isFinite(rec.chest.fatigue)).toBe(true);
  });
});
