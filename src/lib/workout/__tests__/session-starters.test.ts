import { describe, expect, it } from 'vitest';
import {
  copyWorkoutToDraft,
  startSelectedExercisesWorkout,
  suggestExercisesForMuscles,
} from '@/lib/workout/session-starters';
import type { CatalogExercise, MuscleSlug } from '@/types/exercise';
import type { WorkoutSession } from '@/types/workout';

function makeCatalogEx(
  id: string,
  name: string,
  primaryMuscle: MuscleSlug,
  opts?: Partial<CatalogExercise>,
): CatalogExercise {
  return {
    id,
    name,
    aliases: [],
    instructions: [],
    primaryMuscle,
    secondaryMuscles: [],
    equipment: 'barbell',
    ...opts,
  };
}

const squat = makeCatalogEx('barbell-full-squat', 'Barbell Full Squat', 'quadriceps');
const rdl = makeCatalogEx('barbell-rdl', 'Barbell Romanian Deadlift', 'hamstring');
const bench = makeCatalogEx('barbell-bench-press', 'Barbell Bench Press', 'chest');
const row = makeCatalogEx('barbell-bent-over-row', 'Barbell Bent Over Row', 'lats');
const calf = makeCatalogEx('standing-calf-raise', 'Standing Calf Raise', 'calves');

const sourceSession: WorkoutSession = {
  id: 'wrk-old-1',
  date: '2026-12-10',
  startedAt: 1_765_300_000_000,
  finishedAt: 1_765_303_600_000,
  durationSec: 3600,
  pausedSec: 0,
  name: 'Push & Legs',
  routineId: 'rtn-1',
  gymId: 'gym-old',
  bodyWeightKgSnapshot: 80,
  note: 'Great session',
  rating: 5,
  exercises: [
    {
      id: 'wex-old-1',
      exerciseId: 'barbell-bench-press',
      nameSnapshot: 'Barbell Bench Press',
      supersetGroupId: 'ss-1',
      supersetMode: 'superset',
      sets: [
        {
          id: 'set-old-w',
          phase: 'warmup',
          type: 'normal',
          weightKg: 40,
          reps: 8,
          done: true,
          completedAt: 1_765_300_200_000,
        },
        {
          id: 'set-old-1',
          phase: 'work',
          type: 'drop',
          weightKg: 80,
          reps: 8,
          done: true,
          completedAt: 1_765_300_500_000,
          drops: [{ weightKg: 60, reps: 10 }],
        },
      ],
    },
    {
      id: 'wex-old-2',
      exerciseId: 'bulgarian-split-squat',
      nameSnapshot: 'Bulgarian Split Squat',
      sets: [
        {
          id: 'set-old-uni',
          phase: 'work',
          type: 'normal',
          weightKg: null,
          reps: null,
          done: true,
          sides: {
            L: { weightKg: 20, reps: 10, done: true },
            R: { weightKg: 20, reps: 10, done: true },
          },
        },
      ],
    },
  ],
  createdAt: 1_765_303_600_000,
  updatedAt: 1_765_303_600_000,
};

describe('session-starters Track 1 helpers', () => {
  it('copyWorkoutToDraft clones exercises, supersets, unilateral sides, drops, and warmups unchecked with fresh IDs', () => {
    const now = 1_765_700_000_000;
    const draft = copyWorkoutToDraft(sourceSession, { gymId: 'gym-1', now });

    expect(draft.id).toBe('current');
    expect(draft.reopenedFromWorkoutId).toBeUndefined();
    expect(draft.name).toBe('Push & Legs');
    expect(draft.routineId).toBe('rtn-1');
    expect(draft.gymId).toBe('gym-1');
    expect(draft.startedAt).toBe(now);
    expect(draft.exercises).toHaveLength(2);
    expect(draft.exercises[0].id).not.toBe('wex-old-1');
    expect(draft.exercises[0].supersetGroupId).toBe('ss-1');
    expect(draft.exercises[0].sets[0].id).not.toBe('set-old-w');
    expect(draft.exercises[0].sets[0].phase).toBe('warmup');
    expect(draft.exercises[0].sets[0].done).toBe(false);
    expect(draft.exercises[0].sets[1].done).toBe(false);
    expect(draft.exercises[0].sets[1].completedAt).toBeUndefined();
    expect(draft.exercises[0].sets[1].weightKg).toBe(80);
    expect(draft.exercises[0].sets[1].weightOrigin).toBe('last');
    expect(draft.exercises[0].sets[1].drops).toEqual([{ weightKg: 60, reps: 10 }]);
    expect(draft.exercises[0].sets[1].drops).not.toBe(sourceSession.exercises[0].sets[1].drops);

    expect(draft.exercises[1].sets[0].done).toBe(false);
    expect(draft.exercises[1].sets[0].sides?.L.done).toBe(false);
    expect(draft.exercises[1].sets[0].sides?.R.done).toBe(false);
    expect(draft.exercises[1].sets[0].sides?.L.weightKg).toBe(20);
    expect(draft.exercises[1].sets[0].sides?.L.weightOrigin).toBe('last');

    // Original session must remain completely untouched
    expect(sourceSession.exercises[0].sets[0].done).toBe(true);
    expect(sourceSession.exercises[1].sets[0].sides?.L.done).toBe(true);
  });

  it('startSelectedExercisesWorkout deduplicates exercises, names 1-2 muscles vs 3+, and prefills from history', () => {
    const history: WorkoutSession[] = [
      {
        ...sourceSession,
        exercises: [
          {
            id: 'wex-h1',
            exerciseId: 'barbell-full-squat',
            nameSnapshot: 'Barbell Full Squat',
            sets: [{ id: 's1', phase: 'work', type: 'normal', weightKg: 110, reps: 5, done: true }],
          },
        ],
      },
    ];

    const twoMuscles = startSelectedExercisesWorkout(
      [squat, squat, rdl],
      ['quadriceps', 'hamstring'],
      history,
      { gymId: 'gym-1', now: 1_765_700_000_000 },
    );
    expect(twoMuscles.exercises).toHaveLength(2);
    expect(twoMuscles.name).toBe('Quads & Hamstrings');
    expect(twoMuscles.exercises[0].sets).toHaveLength(3);
    expect(twoMuscles.exercises[0].sets[0].done).toBe(false);
    expect(twoMuscles.exercises[0].sets[0].weightKg).toBe(110);
    expect(twoMuscles.exercises[0].sets[0].reps).toBe(5);

    const oneMuscle = startSelectedExercisesWorkout([squat], ['quadriceps'], []);
    expect(oneMuscle.name).toBe('Quads Focus');

    const manyMuscles = startSelectedExercisesWorkout(
      [squat],
      ['quadriceps', 'hamstring', 'calves', 'gluteal'],
      [],
    );
    expect(manyMuscles.name).toBe('Targeted Workout');
  });

  it('suggestExercisesForMuscles supports >3 muscles without dropping muscles', () => {
    const catalog = [bench, row, squat, rdl, calf];
    const suggested = suggestExercisesForMuscles(
      ['chest', 'lats', 'quadriceps', 'hamstring', 'calves'],
      catalog,
      [],
    );
    expect(suggested).toHaveLength(5);
    expect(new Set(suggested.map((e) => e.primaryMuscle)).size).toBe(5);
  });
});
