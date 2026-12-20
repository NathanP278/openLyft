import { beforeEach, describe, expect, it } from 'vitest';
import {
  checkForgottenEndTime,
  computeRoutineDiff,
  finishActiveWorkout,
  reopenFinishedWorkout,
  reorderExercises,
  reorderSets,
  startFreestyleWorkout,
  startMuscleWorkout,
  startWorkoutFromRoutine,
  swapActiveExercise,
  toggleSetDone,
  updateSetValue,
} from '@/lib/workout/session-engine';
import {
  computeWorkingVolumeKg,
  getWeakSideSetStats,
  materializeTrainingDay,
} from '@/lib/workout/training-days';
import { cacheDb, db } from '@/lib/db/openlyft-db';
import { TrainingDaySchema, WorkoutSessionSchema } from '@/lib/db/backup';
import type { CatalogExercise } from '@/types/exercise';
import type { ActiveWorkoutDraft, Routine, WorkoutSession } from '@/types/workout';

function makeBenchRoutine(): Routine {
  return {
    id: 'rtn_push',
    name: 'Push Day',
    order: 0,
    slots: [
      {
        id: 'slot_1',
        exerciseId: 'barbell-bench-press',
        nameSnapshot: 'Barbell Bench Press',
        sets: 3,
        warmupSets: 1,
        repsMin: 6,
        repsMax: 8,
        targetWeightKg: 80,
        restSec: 120,
      },
    ],
    createdAt: 1000,
    updatedAt: 1000,
  };
}

describe('active workout session engine & training-day materializer', () => {
  beforeEach(async () => {
    await db.workouts.clear();
    await db.activeWorkout.clear();
    await db.trainingDays.clear();
    await db.userSettings.clear();
    await db.customExercises.clear();
    await cacheDb.exercises.clear();
  });

  it('preserves logged sets and inserts substitute below on mid-exercise swap (Review Focus #2)', () => {
    const draft: ActiveWorkoutDraft = {
      id: 'current',
      date: '2026-12-11',
      startedAt: 1000,
      pausedSec: 0,
      name: 'Push',
      updatedAt: 1000,
      exercises: [
        {
          id: 'e1',
          exerciseId: 'flat-bench-cable-fly',
          nameSnapshot: 'Flat Bench Cable Fly',
          sets: [
            { id: 's1', phase: 'work', type: 'normal', weightKg: 15, reps: 12, done: true, completedAt: 2000 },
            { id: 's2', phase: 'work', type: 'normal', weightKg: 15, reps: 12, done: true, completedAt: 3000 },
            { id: 's3', phase: 'work', type: 'normal', weightKg: 15, reps: 12, done: false },
            { id: 's4', phase: 'work', type: 'normal', weightKg: 15, reps: 12, done: false },
          ],
        },
      ],
    };

    const next = swapActiveExercise(draft, 0, {
      exerciseId: 'dumbbell-fly',
      name: 'Dumbbell Fly',
    });

    expect(next.exercises).toHaveLength(2);
    expect(next.exercises[0].exerciseId).toBe('flat-bench-cable-fly');
    expect(next.exercises[0].sets).toHaveLength(2);
    expect(next.exercises[1].exerciseId).toBe('dumbbell-fly');
    expect(next.exercises[1].swappedFrom).toBe('flat-bench-cable-fly');
    expect(next.exercises[1].sets).toHaveLength(2);
    expect(next.exercises[1].sets.every((s) => !s.done)).toBe(true);

    // Swapping an untouched exercise replaces it in place
    const untouched = swapActiveExercise(next, 1, {
      exerciseId: 'band-chest-fly',
      name: 'Band Chest Fly',
    });
    expect(untouched.exercises).toHaveLength(2);
    expect(untouched.exercises[1].exerciseId).toBe('band-chest-fly');
  });

  it('cascades weight edits while skipping warmups and manual overrides (Review Focus #4)', () => {
    const draft: ActiveWorkoutDraft = {
      id: 'current',
      date: '2026-12-11',
      startedAt: 1000,
      pausedSec: 0,
      name: 'Legs',
      updatedAt: 1000,
      exercises: [
        {
          id: 'e1',
          exerciseId: 'barbell-full-squat',
          nameSnapshot: 'Barbell Full Squat',
          sets: [
            { id: 'w1', phase: 'warmup', type: 'normal', weightKg: 60, reps: 5, done: false },
            { id: 's1', phase: 'work', type: 'normal', weightKg: 100, reps: 5, done: false, weightOrigin: 'plan' },
            { id: 's2', phase: 'work', type: 'normal', weightKg: 100, reps: 5, done: false, weightOrigin: 'plan' },
            { id: 's3', phase: 'work', type: 'normal', weightKg: 110, reps: 5, done: false, weightOrigin: 'manual' },
          ],
        },
      ],
    };

    const next = updateSetValue(draft, 0, 1, { weightKg: 102.5 }, { cascade: true });
    expect(next.exercises[0].sets[0].weightKg).toBe(60);
    expect(next.exercises[0].sets[1].weightKg).toBe(102.5);
    expect(next.exercises[0].sets[1].weightOrigin).toBe('manual');
    expect(next.exercises[0].sets[2].weightKg).toBe(102.5);
    expect(next.exercises[0].sets[2].weightOrigin).toBe('plan');
    expect(next.exercises[0].sets[3].weightKg).toBe(110);
  });

  it('handles unilateral L/R volume, weak side min(L,R), switch-sides halfDone, 0-rep fails, and forgotten-end trimmer (Review Focus #3 & #5)', () => {
    const uniDraft: ActiveWorkoutDraft = {
      id: 'current',
      date: '2026-12-11',
      startedAt: 0,
      pausedSec: 600,
      name: 'Legs',
      updatedAt: 0,
      exercises: [
        {
          id: 'e1',
          exerciseId: 'bulgarian-split-squat',
          nameSnapshot: 'Bulgarian Split Squat',
          sets: [
            {
              id: 's1',
              phase: 'work',
              type: 'normal',
              done: false,
              sides: {
                L: { weightKg: 20, reps: 10, done: false },
                R: { weightKg: 20, reps: 8, done: false },
              },
            },
            {
              id: 's2',
              phase: 'work',
              type: 'normal',
              weightKg: 120,
              reps: 0,
              done: false,
            },
          ],
        },
      ],
    };

    const r1 = toggleSetDone(uniDraft, 0, 0, { side: 'L', sideRestSec: 20, now: 1000 });
    expect(r1.isSwitchSides).toBe(true);
    expect(r1.triggerRestSec).toBe(20);
    expect(r1.draft.exercises[0].sets[0].halfDone).toBe(true);
    expect(r1.draft.exercises[0].sets[0].done).toBe(false);

    const r2 = toggleSetDone(r1.draft, 0, 0, { side: 'R', sideRestSec: 20, now: 2000 });
    expect(r2.isSwitchSides).toBe(false);
    expect(r2.draft.exercises[0].sets[0].halfDone).toBe(false);
    expect(r2.draft.exercises[0].sets[0].done).toBe(true);
    expect(getWeakSideSetStats(r2.draft.exercises[0].sets[0])).toEqual({
      weightKg: 20,
      reps: 8,
    });

    // 0-rep failed attempt completes cleanly without error
    const r3 = toggleSetDone(r2.draft, 0, 1, { now: 2500 });
    expect(r3.draft.exercises[0].sets[1].done).toBe(true);
    expect(r3.draft.exercises[0].sets[1].reps).toBe(0);

    // Unilateral volume = (20*10) + (20*8) = 360; 0-rep set contributes 0
    expect(computeWorkingVolumeKg({ exercises: r3.draft.exercises })).toBe(360);

    const forgot = checkForgottenEndTime(r3.draft, 2500 + 35 * 60_000);
    expect(forgot.shouldPrompt).toBe(true);
    expect(forgot.suggestedFinishedAt).toBe(2500);
    expect(forgot.idleMinutes).toBe(35);

    const notForgot = checkForgottenEndTime(r3.draft, 2500 + 15 * 60_000);
    expect(notForgot.shouldPrompt).toBe(false);
  });

  it('distinguishes superset vs jump rest timing and multiplies bilateral dbLoadSnapshot=each volume by 2', () => {
    const draft: ActiveWorkoutDraft = {
      id: 'current',
      date: '2026-12-11',
      startedAt: 0,
      pausedSec: 0,
      name: 'Arms',
      updatedAt: 0,
      exercises: [
        {
          id: 'e1',
          exerciseId: 'dumbbell-biceps-curl',
          nameSnapshot: 'Dumbbell Biceps Curl',
          supersetGroupId: 'ss1',
          supersetMode: 'superset',
          dbLoadSnapshot: 'each',
          sets: [
            { id: 'w1', phase: 'warmup', type: 'normal', weightKg: 8, reps: 10, done: true },
            { id: 's1', phase: 'work', type: 'normal', weightKg: 14, reps: 10, done: false, restSecOverride: 75 },
          ],
        },
        {
          id: 'e2',
          exerciseId: 'rope-tricep-pushdown',
          nameSnapshot: 'Rope Tricep Pushdown',
          supersetGroupId: 'ss1',
          supersetMode: 'superset',
          sets: [
            { id: 's2', phase: 'work', type: 'normal', weightKg: 25, reps: 12, done: false, restSecOverride: 90 },
          ],
        },
      ],
    };

    // First exercise in a true superset does NOT start rest timer
    const first = toggleSetDone(draft, 0, 1, { now: 1000 });
    expect(first.triggerRestSec).toBeNull();

    // Last exercise in a true superset DOES start rest timer
    const second = toggleSetDone(first.draft, 1, 0, { now: 2000 });
    expect(second.triggerRestSec).toBe(90);

    // Jump-set mode DOES trigger rest after every exercise
    const jumpDraft: ActiveWorkoutDraft = {
      ...draft,
      exercises: draft.exercises.map((e) => ({ ...e, supersetMode: 'jump' })),
    };
    const jumpFirst = toggleSetDone(jumpDraft, 0, 1, { now: 1000 });
    expect(jumpFirst.triggerRestSec).toBe(75);

    // Bilateral dbLoadSnapshot='each' multiplies working volume by 2, warmups excluded
    // Curl: 14 * 10 * 2 = 280; Pushdown: 25 * 12 = 300; Total = 580
    expect(computeWorkingVolumeKg({ exercises: second.draft.exercises })).toBe(580);
  });

  it('strips weightOrigin on finish, subtracts pausedSec, materializes trainingDays, and reopens cleanly', async () => {
    await cacheDb.exercises.put({
      id: 'barbell-bench-press',
      name: 'Barbell Bench Press',
      aliases: [],
      instructions: [],
      primaryMuscle: 'chest',
      secondaryMuscles: ['triceps', 'front-delts'],
      equipment: 'barbell',
    });

    const routine = makeBenchRoutine();
    const draft = startWorkoutFromRoutine(routine, { now: 1_000_000 });
    expect(draft.exercises[0].sets).toHaveLength(4); // 1 warmup + 3 working

    // Complete 1 warmup + 2 working sets
    let cur: ActiveWorkoutDraft = { ...draft, pausedSec: 600 };
    cur = toggleSetDone(cur, 0, 0, { now: 1_100_000 }).draft;
    cur = toggleSetDone(cur, 0, 1, { now: 1_200_000 }).draft;
    cur = toggleSetDone(cur, 0, 2, { now: 1_300_000 }).draft;

    // Reorder sets sanity check
    const reordered = reorderSets(cur, 0, 1, 2);
    expect(reordered.exercises[0].sets[1].id).toBe(cur.exercises[0].sets[2].id);

    // Routine diff detects updated weight
    const modified = updateSetValue(cur, 0, 1, { weightKg: 85 }, { cascade: true });
    const diff = computeRoutineDiff(modified, routine);
    expect(diff.hasChanges).toBe(true);
    expect(diff.updatedRoutine.slots[0].targetWeightKg).toBe(85);

    const finished: WorkoutSession = await finishActiveWorkout(modified, {
      finishedAt: 1_000_000 + 3600_000, // 60 min elapsed - 10 min paused = 3000s
      note: 'Felt strong',
    });

    expect(() => WorkoutSessionSchema.parse(finished)).not.toThrow();
    expect(finished.durationSec).toBe(3000);
    expect(finished.pausedSec).toBe(600);
    expect(finished.exercises[0].sets.every((s) => s.weightOrigin === undefined)).toBe(true);
    expect(await db.activeWorkout.get('current')).toBeUndefined();

    const daySummary = await db.trainingDays.get(finished.date);
    expect(daySummary).toBeDefined();
    expect(() => TrainingDaySchema.parse(daySummary)).not.toThrow();
    expect(daySummary!.workingSets).toBe(2);
    expect(daySummary!.primaryMuscles).toContain('chest');

    // Reopen finished workout and re-finish preserves session id
    const reopened = await reopenFinishedWorkout(finished.id);
    expect(reopened.reopenedFromWorkoutId).toBe(finished.id);
    const updated = await finishActiveWorkout(reopened, {
      finishedAt: 1_000_000 + 3700_000,
    });
    expect(updated.id).toBe(finished.id);

    // Deleting workout removes trainingDays summary
    await db.workouts.delete(finished.id);
    const cleared = await materializeTrainingDay(finished.date);
    expect(cleared).toBeNull();
    expect(await db.trainingDays.get(finished.date)).toBeUndefined();
  });

  it('starts freestyle and muscle-targeted workouts cleanly', () => {
    const freestyle = startFreestyleWorkout('Quick Pump', 'gym_1');
    expect(freestyle.name).toBe('Quick Pump');
    expect(freestyle.gymId).toBe('gym_1');
    expect(freestyle.exercises).toEqual([]);

    const catalog: CatalogExercise[] = [
      {
        id: 'barbell-bench-press',
        name: 'Barbell Bench Press',
        aliases: [],
        instructions: [],
        primaryMuscle: 'chest',
        secondaryMuscles: ['triceps'],
        equipment: 'barbell',
      },
      {
        id: 'pull-up',
        name: 'Pull-up',
        aliases: [],
        instructions: [],
        primaryMuscle: 'lats',
        secondaryMuscles: ['biceps'],
        equipment: 'bodyweight',
      },
    ];
    const muscleDraft = startMuscleWorkout(['chest'], catalog, []);
    expect(muscleDraft.exercises).toHaveLength(1);
    expect(muscleDraft.exercises[0].exerciseId).toBe('barbell-bench-press');
    expect(muscleDraft.exercises[0].sets).toHaveLength(3);
  });

  it('cascades unilateral sides edits skipping manual sides, suppresses timer when sideRestSec=0, and coalesces mid-swap routine diff', () => {
    const uniDraft: ActiveWorkoutDraft = {
      id: 'current',
      date: '2026-12-11',
      startedAt: 0,
      pausedSec: 0,
      name: 'Legs',
      updatedAt: 0,
      exercises: [
        {
          id: 'e1',
          exerciseId: 'bulgarian-split-squat',
          nameSnapshot: 'BSS',
          sets: [
            {
              id: 's1', phase: 'work', type: 'normal', done: false,
              sides: {
                L: { weightKg: 20, reps: 10, done: false, weightOrigin: 'plan' },
                R: { weightKg: 20, reps: 10, done: false, weightOrigin: 'plan' },
              },
            },
            {
              id: 's2', phase: 'work', type: 'normal', done: false,
              sides: {
                L: { weightKg: 20, reps: 10, done: false, weightOrigin: 'plan' },
                R: { weightKg: 20, reps: 10, done: false, weightOrigin: 'manual' },
              },
            },
          ],
        },
      ],
    };

    const cascaded = updateSetValue(uniDraft, 0, 0, { weightKg: 24 }, { cascade: true, side: 'L' });
    expect(cascaded.exercises[0].sets[1].sides?.L.weightKg).toBe(24);
    expect(cascaded.exercises[0].sets[1].sides?.R.weightKg).toBe(20);

    // sideRestSec === 0 must not trigger a rest timer
    const zeroRest = toggleSetDone(cascaded, 0, 0, { side: 'L', sideRestSec: 0, now: 500 });
    expect(zeroRest.isSwitchSides).toBe(true);
    expect(zeroRest.triggerRestSec).toBeNull();

    // Coalescing mid-exercise swap in computeRoutineDiff preserves 4-set slot count
    const baseRoutine: Routine = {
      id: 'r1',
      name: 'Chest',
      order: 0,
      slots: [
        { id: 'slot1', exerciseId: 'flat-bench-cable-fly', nameSnapshot: 'Cable Fly', sets: 4, targetWeightKg: null },
      ],
      createdAt: 1,
      updatedAt: 1,
    };
    const swappedDraft = swapActiveExercise(
      {
        id: 'current',
        date: '2026-12-11',
        startedAt: 0,
        pausedSec: 0,
        name: 'Chest',
        routineId: 'r1',
        updatedAt: 0,
        exercises: [
          {
            id: 'e1',
            exerciseId: 'flat-bench-cable-fly',
            nameSnapshot: 'Cable Fly',
            sets: [
              { id: 's1', phase: 'work', type: 'normal', weightKg: 15, reps: 12, done: true },
              { id: 's2', phase: 'work', type: 'normal', weightKg: 15, reps: 12, done: true },
              { id: 's3', phase: 'work', type: 'normal', weightKg: 15, reps: 12, done: false },
              { id: 's4', phase: 'work', type: 'normal', weightKg: 15, reps: 12, done: false },
            ],
          },
        ],
      },
      0,
      { exerciseId: 'dumbbell-fly', name: 'Dumbbell Fly' },
    );

    const diff = computeRoutineDiff(swappedDraft, baseRoutine);
    expect(diff.updatedRoutine.slots).toHaveLength(1);
    expect(diff.updatedRoutine.slots[0].exerciseId).toBe('dumbbell-fly');
    expect(diff.updatedRoutine.slots[0].sets).toBe(4);
  });

  it('ignores pauses taken after the last completed set when trimming forgotten end time', async () => {
    const baseDraft: ActiveWorkoutDraft = {
      id: 'current',
      date: '2026-12-11',
      startedAt: 0,
      pausedAt: null,
      pausedSec: 120, // 2 min pause BEFORE last completed set
      name: 'Push',
      updatedAt: 0,
      exercises: [
        {
          id: 'e1',
          exerciseId: 'barbell-bench-press',
          nameSnapshot: 'Bench',
          sets: [
            { id: 's1', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: false },
          ],
        },
      ],
    };

    // Complete final set at t = 30 min (1,800,000 ms)
    const { draft: afterSet } = toggleSetDone(baseDraft, 0, 0, { now: 1_800_000 });
    expect(afterSet.pausedSecAtLastSet).toBe(120);

    // User forgets to finish, pauses for 20 min (1200s) AFTER the last set
    const afterLatePause: ActiveWorkoutDraft = {
      ...afterSet,
      pausedSec: 120 + 1200,
    };

    // Trimming finishedAt back to 1,800,000 should only subtract the 120s pause taken before the last set (duration = 1680s, NOT 480s)
    const saved = await finishActiveWorkout(afterLatePause, { finishedAt: 1_800_000 });
    expect(saved.pausedSec).toBe(120);
    expect(saved.durationSec).toBe(1680);
  });

  it('anchors back-logged finishedAt/startedAt to draft.date with realistic durationSec, clears dbLoadSnapshot on swap, and avoids duplicating slot.note', async () => {
    const routine = makeBenchRoutine();
    routine.slots[0].note = 'Pinned routine cue';
    const routineDraft = startWorkoutFromRoutine(routine, { now: 1_000_000 });
    expect(routineDraft.exercises[0].note).toBeNull();

    // Swapping an 'each' dumbbell exercise for a barbell exercise (dbLoadSnapshot: undefined) clears dbLoadSnapshot
    const dbDraft: ActiveWorkoutDraft = {
      id: 'current',
      date: '2026-12-12',
      startedAt: 1000,
      pausedSec: 0,
      name: 'Push',
      updatedAt: 1000,
      exercises: [
        {
          id: 'e_db',
          exerciseId: 'dumbbell-bench-press',
          nameSnapshot: 'DB Bench',
          dbLoadSnapshot: 'each',
          sets: [{ id: 's1', phase: 'work', type: 'normal', weightKg: 25, reps: 10, done: false }],
        },
      ],
    };
    const swappedBarbell = swapActiveExercise(dbDraft, 0, {
      exerciseId: 'barbell-bench-press',
      name: 'Barbell Bench Press',
      dbLoadSnapshot: undefined,
    });
    expect(swappedBarbell.exercises[0].dbLoadSnapshot).toBeUndefined();

    // Back-logged workout for 2026-11-01 logged on 2026-12-12
    const startedNow = new Date(2026, 11, 12, 14, 0, 0).getTime();
    const finishedNow = startedNow + 2700_000; // 45 min active logging
    const backlogDraft: ActiveWorkoutDraft = {
      id: 'current',
      date: '2026-11-01',
      startedAt: startedNow,
      pausedSec: 0,
      name: 'Backlog Push',
      updatedAt: startedNow,
      exercises: [
        {
          id: 'e1',
          exerciseId: 'barbell-bench-press',
          nameSnapshot: 'Bench',
          sets: [{ id: 's1', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: true, completedAt: finishedNow }],
        },
      ],
    };
    const saved = await finishActiveWorkout(backlogDraft, { finishedAt: finishedNow });
    expect(saved.date).toBe('2026-11-01');
    expect(saved.durationSec).toBe(2700);
    const finDate = new Date(saved.finishedAt);
    expect(finDate.getFullYear()).toBe(2026);
    expect(finDate.getMonth()).toBe(10); // November (0-indexed)
    expect(finDate.getDate()).toBe(1);
    expect(saved.finishedAt - saved.startedAt).toBe(2700_000);
  });

  it('preserves exact timestamps on midnight-crossing live workouts and preserves duration on reopened workouts', async () => {
    // Live workout started at 23:30 on Dec 10 and finished at 00:15 on Dec 11 (45m)
    const lateStart = new Date(2026, 11, 10, 23, 30, 0).getTime();
    const afterMidnightFinish = new Date(2026, 11, 11, 0, 15, 0).getTime();
    const midnightDraft: ActiveWorkoutDraft = {
      id: 'current',
      date: '2026-12-10',
      startedAt: lateStart,
      pausedSec: 0,
      name: 'Late Night Push',
      updatedAt: lateStart,
      exercises: [
        {
          id: 'e1',
          exerciseId: 'barbell-bench-press',
          nameSnapshot: 'Bench',
          sets: [{ id: 's1', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: true, completedAt: afterMidnightFinish }],
        },
      ],
    };
    const saved = await finishActiveWorkout(midnightDraft, { finishedAt: afterMidnightFinish });
    expect(saved.startedAt).toBe(lateStart);
    expect(saved.finishedAt).toBe(afterMidnightFinish);
    expect(saved.durationSec).toBe(2700);

    // Reopening 4 days later and finishing without explicit finishedAt preserves original 45m duration
    const fourDaysLater = afterMidnightFinish + 4 * 86_400_000;
    const reopened = await reopenFinishedWorkout(saved.id, fourDaysLater);
    expect(reopened.originalDurationSec).toBe(2700);
    expect(checkForgottenEndTime(reopened, fourDaysLater).shouldPrompt).toBe(false);
    const resaved = await finishActiveWorkout(reopened);
    expect(resaved.durationSec).toBe(2700);
    expect(resaved.finishedAt).toBe(afterMidnightFinish);
  });

  it('swapActiveExercise updates undone sets unilateral shape via isUnilateral while preserving completed sets', () => {
    const draft: ActiveWorkoutDraft = {
      id: 'current',
      date: '2026-12-11',
      startedAt: 1000,
      pausedSec: 0,
      name: 'Pull',
      updatedAt: 1000,
      exercises: [
        {
          id: 'wex-1',
          exerciseId: 'barbell-row',
          nameSnapshot: 'Barbell Row',
          sets: [
            { id: 's1', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: true, completedAt: 2000 },
            { id: 's2', phase: 'work', type: 'normal', weightKg: 80, reps: 10, done: false },
          ],
        },
      ],
    };

    // Mid-exercise swap from bilateral -> unilateral
    const toUni = swapActiveExercise(
      draft,
      0,
      { exerciseId: 'single-arm-db-row', name: 'Single-Arm DB Row', isUnilateral: true },
      5000,
    );
    expect(toUni.exercises).toHaveLength(2);
    // Completed bilateral set preserved untouched
    expect(toUni.exercises[0].sets[0].sides).toBeUndefined();
    expect(toUni.exercises[0].sets[0].weightKg).toBe(80);
    // Substitute undone set is unilateral with cleared weights
    expect(toUni.exercises[1].sets[0].weightKg).toBeNull();
    expect(toUni.exercises[1].sets[0].reps).toBeNull();
    expect(toUni.exercises[1].sets[0].sides).toEqual({
      L: { weightKg: null, reps: 10, durationSec: null, done: false, weightOrigin: 'plan' },
      R: { weightKg: null, reps: 10, durationSec: null, done: false, weightOrigin: 'plan' },
    });

    // In-place swap from unilateral -> bilateral
    const toBi = swapActiveExercise(
      toUni,
      1,
      { exerciseId: 'seated-cable-row', name: 'Seated Cable Row', isUnilateral: false },
      6000,
    );
    expect(toBi.exercises).toHaveLength(2);
    expect(toBi.exercises[1].sets[0].sides).toBeNull();
    expect(toBi.exercises[1].sets[0].weightKg).toBeNull();
    expect(toBi.exercises[1].sets[0].reps).toBe(10);
  });

  it('reorderExercises reorders cleanly, handles missing/unknown IDs safely, and returns draft unchanged when order matches', () => {
    const draft: ActiveWorkoutDraft = {
      id: 'current',
      date: '2026-12-11',
      startedAt: 1000,
      pausedSec: 0,
      name: 'Full Body',
      updatedAt: 1000,
      exercises: [
        { id: 'wex-1', exerciseId: 'ex-1', nameSnapshot: 'Ex 1', sets: [] },
        { id: 'wex-2', exerciseId: 'ex-2', nameSnapshot: 'Ex 2', sets: [] },
        { id: 'wex-3', exerciseId: 'ex-3', nameSnapshot: 'Ex 3', sets: [] },
      ],
    };

    const swapped = reorderExercises(draft, ['wex-2', 'wex-1'], 2000);
    expect(swapped.exercises.map((e) => e.id)).toEqual(['wex-2', 'wex-1', 'wex-3']);
    expect(swapped.updatedAt).toBe(2000);

    // Ignores unknown IDs and appends omitted IDs in original order
    const withUnknown = reorderExercises(draft, ['unknown', 'wex-3', 'wex-3'], 3000);
    expect(withUnknown.exercises.map((e) => e.id)).toEqual(['wex-3', 'wex-1', 'wex-2']);
    expect(withUnknown.updatedAt).toBe(3000);

    // Unchanged order returns exact draft reference
    const same = reorderExercises(draft, ['wex-1', 'wex-2', 'wex-3'], 4000);
    expect(same).toBe(draft);
    const sameWithUnknownOnly = reorderExercises(draft, ['nope'], 4000);
    expect(sameWithUnknownOnly).toBe(draft);
  });

  it('never triggers switch-sides rest timer for unilateral warmup sets and syncs top-level RIR across L/R sides', () => {
    const draft: ActiveWorkoutDraft = {
      id: 'current',
      date: '2026-12-11',
      startedAt: 1000,
      pausedSec: 0,
      name: 'Legs',
      updatedAt: 1000,
      exercises: [
        {
          id: 'wex-1',
          exerciseId: 'bulgarian-split-squat',
          nameSnapshot: 'Bulgarian Split Squat',
          sets: [
            {
              id: 'w1',
              phase: 'warmup',
              type: 'normal',
              done: false,
              sides: {
                L: { weightKg: 10, reps: 8, done: false },
                R: { weightKg: 10, reps: 8, done: false },
              },
            },
            {
              id: 's1',
              phase: 'work',
              type: 'normal',
              done: false,
              rir: 3,
              sides: {
                L: { weightKg: 20, reps: 10, done: false, rir: 3 },
                R: { weightKg: 20, reps: 10, done: false, rir: 4 },
              },
            },
          ],
        },
      ],
    };

    const warmupToggle = toggleSetDone(draft, 0, 0, { side: 'L', sideRestSec: 20, now: 2000 });
    expect(warmupToggle.draft.exercises[0].sets[0].halfDone).toBe(true);
    expect(warmupToggle.isSwitchSides).toBe(false);
    expect(warmupToggle.triggerRestSec).toBeNull();

    // Top-level RIR edit without opts.side syncs both sides.L.rir and sides.R.rir
    const rirUpdated = updateSetValue(draft, 0, 1, { rir: 1.5 });
    expect(rirUpdated.exercises[0].sets[1].rir).toBe(1.5);
    expect(rirUpdated.exercises[0].sets[1].sides?.L.rir).toBe(1.5);
    expect(rirUpdated.exercises[0].sets[1].sides?.R.rir).toBe(1.5);

    const rirCleared = updateSetValue(rirUpdated, 0, 1, { rir: null });
    expect(rirCleared.exercises[0].sets[1].rir).toBeNull();
    expect(rirCleared.exercises[0].sets[1].sides?.L.rir).toBeNull();
    expect(rirCleared.exercises[0].sets[1].sides?.R.rir).toBeNull();
  });
});
