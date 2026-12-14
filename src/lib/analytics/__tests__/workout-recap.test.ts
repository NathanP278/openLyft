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
});
