import { describe, expect, it } from 'vitest';
import {
  copyWorkoutToDraft,
  startSelectedExercisesWorkout,
  startWorkoutFromRoutine,
  suggestExercisesForMuscles,
} from '@/lib/workout/session-starters';
import {
  appendExerciseToDraft,
  appendSetToExercise,
} from '@/components/workout/workout-stage-helpers';
import type { CatalogExercise, ExerciseConfig, MuscleSlug } from '@/types/exercise';
import type { Routine, WorkoutSession } from '@/types/workout';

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

  it('startWorkoutFromRoutine auto-applies unilateral sides from catalogMap eachSideDefault and falls back to slot.nameSnapshot', () => {
    const customUni = makeCatalogEx('cable-pull-special', 'Cable Pull Special', 'lats', {
      equipment: 'cable',
      eachSideDefault: true,
    });
    const catalogMap = new Map<string, CatalogExercise>([[customUni.id, customUni]]);

    const routine: Routine = {
      id: 'rtn-uni',
      name: 'Unilateral Pull',
      order: 0,
      slots: [
        {
          id: 'slot-1',
          exerciseId: customUni.id,
          nameSnapshot: customUni.name,
          sets: 2,
          repsMin: 12,
          targetWeightKg: 25,
        },
        {
          id: 'slot-2',
          exerciseId: 'single-arm-dumbbell-row',
          nameSnapshot: 'Single-Arm Dumbbell Row',
          sets: 2,
          repsMin: 10,
          targetWeightKg: 30,
        },
      ],
      createdAt: 1,
      updatedAt: 1,
    };

    const withCatalog = startWorkoutFromRoutine(routine, { catalogMap });
    expect(withCatalog.exercises[0].sets[0].sides).toEqual({
      L: { weightKg: 25, reps: 12, durationSec: null, done: false, weightOrigin: 'plan' },
      R: { weightKg: 25, reps: 12, durationSec: null, done: false, weightOrigin: 'plan' },
    });
    expect(withCatalog.exercises[0].sets[0].weightKg).toBeNull();
    expect(withCatalog.exercises[0].sets[0].reps).toBeNull();

    // Without catalogMap, slot-2 still falls back to slot.nameSnapshot ('Single-Arm Dumbbell Row')
    const withoutCatalog = startWorkoutFromRoutine(routine);
    expect(withoutCatalog.exercises[0].sets[0].sides).toBeNull();
    expect(withoutCatalog.exercises[1].sets[0].sides).toEqual({
      L: { weightKg: 30, reps: 10, durationSec: null, done: false, weightOrigin: 'plan' },
      R: { weightKg: 30, reps: 10, durationSec: null, done: false, weightOrigin: 'plan' },
    });
  });

  it('startSelectedExercisesWorkout, appendExerciseToDraft, and appendSetToExercise apply unilateral sides and cfg.restSec', () => {
    const bss = makeCatalogEx('bulgarian-split-squat', 'Bulgarian Split Squat', 'quadriceps', {
      equipment: 'dumbbell',
      eachSideDefault: true,
    });
    const cfg: ExerciseConfig = {
      id: bss.id,
      restSec: 150,
      updatedAt: 1000,
    };
    const configMap = new Map<string, ExerciseConfig>([[bss.id, cfg]]);

    const targeted = startSelectedExercisesWorkout([bss], ['quadriceps'], [], {
      exerciseConfigs: configMap,
      now: 1_000_000,
    });
    expect(targeted.exercises[0].sets[0].weightKg).toBeNull();
    expect(targeted.exercises[0].sets[0].reps).toBeNull();
    expect(targeted.exercises[0].sets[0].sides).toEqual({
      L: { weightKg: null, reps: 10, durationSec: null, done: false, weightOrigin: 'plan' },
      R: { weightKg: null, reps: 10, durationSec: null, done: false, weightOrigin: 'plan' },
    });
    expect(targeted.exercises[0].sets[0].restSecOverride).toBe(150);

    const appended = appendExerciseToDraft(targeted, bss, 2_000_000, cfg);
    const addedEx = appended.exercises[1];
    expect(addedEx.sets[0].sides).toEqual({
      L: { weightKg: null, reps: 10, durationSec: null, done: false, weightOrigin: 'plan' },
      R: { weightKg: null, reps: 10, durationSec: null, done: false, weightOrigin: 'plan' },
    });
    expect(addedEx.sets[0].restSecOverride).toBe(150);

    // appendSetToExercise falls back to opts.isUnilateral and opts.restSec when ex.sets is empty
    const emptySetsDraft = {
      ...targeted,
      exercises: [{ ...targeted.exercises[0], sets: [] }],
    };
    const withNewSet = appendSetToExercise(emptySetsDraft, 0, 3_000_000, {
      isUnilateral: true,
      restSec: 135,
    });
    expect(withNewSet.exercises[0].sets).toHaveLength(1);
    expect(withNewSet.exercises[0].sets[0].sides).toEqual({
      L: { weightKg: null, reps: 10, durationSec: null, done: false, weightOrigin: 'plan' },
      R: { weightKg: null, reps: 10, durationSec: null, done: false, weightOrigin: 'plan' },
    });
    expect(withNewSet.exercises[0].sets[0].restSecOverride).toBe(135);
  });

  it('startWorkoutFromRoutine propagates setTargets[].type onto generated WorkoutSet rows and defaults missing type to normal', () => {
    const routine: Routine = {
      id: 'rtn-types',
      name: 'Intensity Techniques',
      order: 0,
      slots: [
        {
          id: 'slot-types',
          exerciseId: bench.id,
          nameSnapshot: bench.name,
          sets: 5,
          warmupSets: 1,
          repsMin: 8,
          repsMax: 12,
          setTargets: [
            { phase: 'warmup', targetWeightKg: 40, repsMin: 8, repsMax: 8 },
            { phase: 'work', targetWeightKg: 80, repsMin: 8, repsMax: 10 },
            { phase: 'work', type: 'drop', targetWeightKg: 80, repsMin: 8, repsMax: 10 },
            { phase: 'work', type: 'failure', targetWeightKg: 80, repsMin: 8, repsMax: 10 },
            { phase: 'work', type: 'restPause', targetWeightKg: 80, repsMin: 8, repsMax: 10 },
            { phase: 'work', type: 'cluster', targetWeightKg: 80, repsMin: 8, repsMax: 10 },
          ],
        },
      ],
      createdAt: 1,
      updatedAt: 1,
    };

    const draft = startWorkoutFromRoutine(routine);
    const sets = draft.exercises[0].sets;
    expect(sets).toHaveLength(6);
    expect(sets.map((s) => ({ phase: s.phase, type: s.type }))).toEqual([
      { phase: 'warmup', type: 'normal' },
      { phase: 'work', type: 'normal' },
      { phase: 'work', type: 'drop' },
      { phase: 'work', type: 'failure' },
      { phase: 'work', type: 'restPause' },
      { phase: 'work', type: 'cluster' },
    ]);
  });
});
