import { describe, expect, it } from 'vitest';
import { buildWorkoutRecap } from '@/lib/analytics/workout-recap';
import type { CatalogExercise } from '@/types/exercise';
import type { WorkoutSession } from '@/types/workout';

const bench: CatalogExercise = {
  id: 'barbell-bench-press',
  name: 'Barbell Bench Press',
  aliases: [],
  instructions: [],
  primaryMuscle: 'chest',
  secondaryMuscles: ['triceps', 'front-delts'],
  equipment: 'barbell',
};

const pushup: CatalogExercise = {
  id: 'push-up',
  name: 'Push-up',
  aliases: [],
  instructions: [],
  primaryMuscle: 'chest',
  secondaryMuscles: ['triceps'],
  equipment: 'bodyweight',
};

const catalogMap = new Map<string, CatalogExercise>([
  [bench.id, bench],
  [pushup.id, pushup],
]);

function makeSession(
  id: string,
  date: string,
  finishedAt: number,
  exercises: WorkoutSession['exercises'],
): WorkoutSession {
  return {
    id,
    date,
    startedAt: finishedAt - 3000_000,
    finishedAt,
    durationSec: 3000,
    pausedSec: 0,
    name: `Session ${id}`,
    routineId: null,
    gymId: null,
    exercises,
    createdAt: finishedAt,
    updatedAt: finishedAt,
  };
}

describe('buildWorkoutRecap', () => {
  it('computes milestone ladder accurately (hit vs in-progress)', () => {
    const history: WorkoutSession[] = Array.from({ length: 25 }, (_, i) =>
      makeSession(`wrk-${i}`, '2026-12-01', 1_764_000_000_000 + i * 1000, []),
    );
    const hit25 = buildWorkoutRecap(history[24], history, [], catalogMap, 4, 'kg', '2026-12-14');
    expect(hit25.workoutNumber).toBe(25);
    expect(hit25.isMilestoneHit).toBe(true);
    expect(hit25.nextMilestone).toBe(50);

    const history42: WorkoutSession[] = Array.from({ length: 42 }, (_, i) =>
      makeSession(`wrk-${i}`, '2026-12-01', 1_764_000_000_000 + i * 1000, []),
    );
    const at42 = buildWorkoutRecap(history42[41], history42, [], catalogMap, 4, 'kg', '2026-12-14');
    expect(at42.workoutNumber).toBe(42);
    expect(at42.isMilestoneHit).toBe(false);
    expect(at42.prevMilestone).toBe(25);
    expect(at42.nextMilestone).toBe(50);
  });

  it('produces 0 PRs for first-time exercises, deduplicates multi-PR lifts to highest signal, and supports unweighted rep PRs', () => {
    const first = makeSession('wrk-1', '2026-12-10', 1_765_300_000_000, [
      {
        id: 'w1',
        exerciseId: 'barbell-bench-press',
        nameSnapshot: 'Barbell Bench Press',
        sets: [{ id: 's1', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: true }],
      },
      {
        id: 'w2',
        exerciseId: 'push-up',
        nameSnapshot: 'Push-up',
        sets: [{ id: 's2', phase: 'work', type: 'normal', weightKg: null, reps: 10, done: true }],
      },
    ]);

    const firstRecap = buildWorkoutRecap(first, [first], [], catalogMap, 4, 'kg', '2026-12-14');
    expect(firstRecap.prs).toHaveLength(0);
    expect(firstRecap.kpis.prCount).toBe(0);

    const second = makeSession('wrk-2', '2026-12-14', 1_765_700_000_000, [
      {
        id: 'w3',
        exerciseId: 'barbell-bench-press',
        nameSnapshot: 'Barbell Bench Press',
        sets: [
          { id: 'sw', phase: 'warmup', type: 'normal', weightKg: 40, reps: 8, done: true },
          { id: 's3', phase: 'work', type: 'normal', weightKg: 85, reps: 8, done: true },
        ],
      },
      {
        id: 'w4',
        exerciseId: 'push-up',
        nameSnapshot: 'Push-up',
        sets: [{ id: 's4', phase: 'work', type: 'normal', weightKg: null, reps: 14, done: true }],
      },
    ]);

    const secondRecap = buildWorkoutRecap(
      second,
      [first, second],
      [],
      catalogMap,
      4,
      'kg',
      '2026-12-14',
    );
    expect(secondRecap.prs).toHaveLength(2);
    expect(secondRecap.kpis.prCount).toBe(2);
    expect(secondRecap.prs[0]).toMatchObject({
      exerciseId: 'barbell-bench-press',
      kind: 'e1rm',
    });
    expect(secondRecap.prs[1]).toMatchObject({
      exerciseId: 'push-up',
      kind: 'reps',
    });
    // Muscle sets exclude warmup: 2 working sets chest (2.0), triceps secondary (1.0), front-delts (0.5)
    expect(secondRecap.muscleSets.chest).toBe(2);
    expect(secondRecap.muscleSets.triceps).toBe(1);
    expect(secondRecap.muscleSets['front-delts']).toBe(0.5);
  });

  it('keeps the peak PR set when multiple sets in the same exercise break the same PR kind', () => {
    const prior = makeSession('wrk-p', '2026-12-10', 1_765_300_000_000, [
      {
        id: 'w1',
        exerciseId: 'barbell-bench-press',
        nameSnapshot: 'Barbell Bench Press',
        sets: [{ id: 's1', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: true }],
      },
    ]);
    const pyramid = makeSession('wrk-pyr', '2026-12-14', 1_765_700_000_000, [
      {
        id: 'w2',
        exerciseId: 'barbell-bench-press',
        nameSnapshot: 'Barbell Bench Press',
        sets: [
          { id: 's2', phase: 'work', type: 'normal', weightKg: 82.5, reps: 8, done: true },
          { id: 's3', phase: 'work', type: 'normal', weightKg: 90, reps: 8, done: true },
        ],
      },
    ]);

    const recap = buildWorkoutRecap(pyramid, [prior, pyramid], [], catalogMap, 4, 'kg', '2026-12-14');
    expect(recap.prs).toHaveLength(1);
    expect(recap.prs[0].valueLabel).toBe('90 kg × 8');
  });

  it('counts distinct training days in the reference ISO week for thisWeekDays', () => {
    const am = makeSession('wrk-am', '2026-12-14', 1_765_680_000_000, []);
    const pm = makeSession('wrk-pm', '2026-12-14', 1_765_710_000_000, []);
    const recap = buildWorkoutRecap(pm, [am, pm], [], catalogMap, 4, 'kg', '2026-12-14');
    expect(recap.streak.thisWeekDays).toBe(1);
    expect(recap.streak.weeklyGoalDays).toBe(4);
    expect(recap.streak.goalMetThisWeek).toBe(false);
  });

  it('breaks equal-finishedAt ties deterministically, uses unilateral side RIR for e1RM, and excludes warmup-only exercises from exerciseCount', () => {
    const sameTs = 1_765_700_000_000;
    const sA = makeSession('wrk-a', '2026-12-14', sameTs, [
      {
        id: 'wa1',
        exerciseId: 'barbell-bench-press',
        nameSnapshot: 'Barbell Bench Press',
        sets: [{ id: 'sa1', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: true }],
      },
    ]);
    const sB = makeSession('wrk-b', '2026-12-14', sameTs, [
      {
        id: 'wb1',
        exerciseId: 'barbell-bench-press',
        nameSnapshot: 'Barbell Bench Press',
        sets: [{ id: 'sb1', phase: 'work', type: 'normal', weightKg: 90, reps: 8, done: true }],
      },
      {
        id: 'wb2',
        exerciseId: 'push-up',
        nameSnapshot: 'Push-up',
        sets: [{ id: 'sb2', phase: 'warmup', type: 'normal', weightKg: null, reps: 10, done: true }],
      },
    ]);

    // sA sorts before sB, so sA must NOT treat sB as prior history (0 PRs), and sB sees sA as prior
    const recapA = buildWorkoutRecap(sA, [sA, sB], [], catalogMap, 4, 'kg', '2026-12-14');
    expect(recapA.prs).toHaveLength(0);
    const recapB = buildWorkoutRecap(sB, [sA, sB], [], catalogMap, 4, 'kg', '2026-12-14');
    expect(recapB.prs).toHaveLength(1);
    // Warmup-only push-up must NOT count in kpis.exerciseCount
    expect(recapB.kpis.exerciseCount).toBe(1);

    // Unilateral RIR check: prior at 40 kg x 8 @ RIR 3 (Tuchscherer 0.707 -> e1RM 56.58)
    // Current at 40 kg x 8 @ RIR 0 (Tuchscherer 0.786 -> e1RM 50.89 — lower e1RM than RIR 3? Wait:
    // At RIR 0, 8 reps = 78.6% 1RM => 40/0.786 = 50.89. At RIR 3, 8 reps = 69.4% 1RM => 40/0.694 = 57.64!
    // So lifting 40x8 at RIR 3 (higher reserve) implies HIGHER e1RM than 40x8 at RIR 0!)
    const uniPrior = makeSession('wrk-u1', '2026-12-10', 1_000, [
      {
        id: 'wu1',
        exerciseId: 'barbell-bench-press',
        nameSnapshot: 'Barbell Bench Press',
        sets: [
          {
            id: 'su1',
            phase: 'work',
            type: 'normal',
            done: true,
            sides: {
              L: { weightKg: 40, reps: 8, rir: 0, done: true },
              R: { weightKg: 40, reps: 8, rir: 0, done: true },
            },
          },
        ],
      },
    ]);
    const uniCurr = makeSession('wrk-u2', '2026-12-14', 2_000, [
      {
        id: 'wu2',
        exerciseId: 'barbell-bench-press',
        nameSnapshot: 'Barbell Bench Press',
        sets: [
          {
            id: 'su2',
            phase: 'work',
            type: 'normal',
            done: true,
            sides: {
              L: { weightKg: 40, reps: 8, rir: 3, done: true },
              R: { weightKg: 40, reps: 8, rir: 3, done: true },
            },
          },
        ],
      },
    ]);
    const uniRecap = buildWorkoutRecap(uniCurr, [uniPrior, uniCurr], [], catalogMap, 4, 'kg', '2026-12-14');
    expect(uniRecap.prs.some((p) => p.kind === 'e1rm')).toBe(true);
  });
});
