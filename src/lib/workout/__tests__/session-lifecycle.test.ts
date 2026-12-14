import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db/openlyft-db';
import { finishActiveWorkout, reopenFinishedWorkout } from '@/lib/workout/session-lifecycle';
import { attachLatestBodyweightSnapshots } from '@/lib/workout/session-starters';
import type { CatalogExercise } from '@/types/exercise';
import type { ActiveWorkoutDraft } from '@/types/workout';

function makeDraft(overrides?: Partial<ActiveWorkoutDraft>): ActiveWorkoutDraft {
  const start = new Date(2026, 11, 14, 18, 0, 0).getTime();
  return {
    id: 'current',
    date: '2026-12-14',
    startedAt: start,
    pausedAt: null,
    pausedSec: 900, // 15 min pause
    name: 'Upper A',
    routineId: null,
    gymId: null,
    exercises: [
      {
        id: 'wex-1',
        exerciseId: 'barbell-bench-press',
        nameSnapshot: 'Barbell Bench Press',
        sets: [
          {
            id: 'set-1',
            phase: 'work',
            type: 'normal',
            weightKg: 80,
            reps: 8,
            done: true,
          },
        ],
      },
    ],
    updatedAt: start,
    ...overrides,
  };
}

describe('finishActiveWorkout date/time overrides & cross-date trainingDays', () => {
  beforeEach(async () => {
    await Promise.all([
      db.workouts.clear(),
      db.activeWorkout.clear(),
      db.trainingDays.clear(),
    ]);
  });

  it('applies explicit date, startedAt, finishedAt, durationSec, and resetPausedSec overrides', async () => {
    const draft = makeDraft();
    const start = new Date(2026, 11, 10, 18, 0, 0).getTime();
    const end = new Date(2026, 11, 10, 18, 52, 0).getTime();

    const session = await finishActiveWorkout(draft, {
      date: '2026-12-10',
      startedAt: start,
      finishedAt: end,
      durationSec: 52 * 60,
      resetPausedSec: true,
    });

    expect(session.date).toBe('2026-12-10');
    expect(session.startedAt).toBe(start);
    expect(session.finishedAt).toBe(end);
    expect(session.durationSec).toBe(3120);
    expect(session.pausedSec).toBe(0);
    expect((await db.trainingDays.get('2026-12-10'))?.sessionCount).toBe(1);
  });

  it('preserves exact pausedSec and timestamps when no date/time overrides are supplied', async () => {
    const start = new Date(2026, 11, 14, 18, 0, 15).getTime();
    const end = new Date(2026, 11, 14, 19, 0, 45).getTime();
    const draft = makeDraft({ startedAt: start, pausedSec: 900 });

    const session = await finishActiveWorkout(draft, { finishedAt: end });

    expect(session.date).toBe('2026-12-14');
    expect(session.startedAt).toBe(start);
    expect(session.finishedAt).toBe(end);
    expect(session.pausedSec).toBe(900);
    expect(session.durationSec).toBe(3630 - 900);
  });

  it('re-materializes both previousDate and new date when moving a reopened workout across dates', async () => {
    const initialDraft = makeDraft({ date: '2026-12-10' });
    const start1 = new Date(2026, 11, 10, 18, 0, 0).getTime();
    const end1 = new Date(2026, 11, 10, 18, 45, 0).getTime();
    const saved = await finishActiveWorkout(initialDraft, {
      date: '2026-12-10',
      startedAt: start1,
      finishedAt: end1,
      durationSec: 45 * 60,
      resetPausedSec: true,
    });
    expect((await db.trainingDays.get('2026-12-10'))?.sessionCount).toBe(1);

    const reopened = await reopenFinishedWorkout(saved.id);
    const start2 = new Date(2026, 11, 11, 19, 0, 0).getTime();
    const end2 = new Date(2026, 11, 11, 19, 50, 0).getTime();
    const moved = await finishActiveWorkout(reopened, {
      date: '2026-12-11',
      startedAt: start2,
      finishedAt: end2,
      durationSec: 50 * 60,
      resetPausedSec: true,
    });

    expect(moved.id).toBe(saved.id);
    expect(moved.date).toBe('2026-12-11');
    expect(await db.trainingDays.get('2026-12-10')).toBeUndefined();
    expect((await db.trainingDays.get('2026-12-11'))?.sessionCount).toBe(1);
  });

  it('backfills missing bodyweight snapshots when reopening a legacy workout without overwriting explicit 0% opt-outs, and tie-breaks same-day weightLogs by recordedAt', async () => {
    await db.weightLogs.clear();
    await db.weightLogs.bulkPut([
      {
        id: 'wt-am',
        date: '2026-12-14',
        weightKg: 81.5,
        source: 'apple_health',
        recordedAt: '2026-12-14T07:00:00.000Z',
        createdAt: 10_000,
        updatedAt: 10_000,
      },
      {
        id: 'wt-pm',
        date: '2026-12-14',
        weightKg: 79.8,
        source: 'apple_health',
        recordedAt: '2026-12-14T19:00:00.000Z',
        createdAt: 10_000,
        updatedAt: 10_000,
      },
    ]);

    const pushUpCatalog: CatalogExercise = {
      id: 'push-up',
      name: 'Push-up',
      aliases: [],
      instructions: [],
      primaryMuscle: 'chest',
      secondaryMuscles: [],
      equipment: 'bodyweight',
      bodyweightLoadPct: 0.64,
      bodyweightMode: 'bodyweight',
    };
    const catalogMap = new Map([[pushUpCatalog.id, pushUpCatalog]]);
    const stamped = await attachLatestBodyweightSnapshots(makeDraft(), { catalogMap });
    expect(stamped.bodyWeightKgSnapshot).toBe(79.8);

    await db.workouts.put({
      id: 'wrk-legacy-reopen',
      date: '2026-12-01',
      startedAt: 1000,
      finishedAt: 2000,
      durationSec: 1000,
      pausedSec: 0,
      name: 'Legacy BW',
      bodyWeightKgSnapshot: null,
      exercises: [
        {
          id: 'wex-legacy-pu',
          exerciseId: 'push-up',
          nameSnapshot: 'Push-up',
          sets: [{ id: 's1', phase: 'work', type: 'normal', weightKg: null, reps: 10, done: true }],
        },
        {
          id: 'wex-optout-pu',
          exerciseId: 'push-up',
          nameSnapshot: 'Push-up',
          bodyweightLoadPctSnapshot: 0,
          bodyweightModeSnapshot: 'none',
          sets: [{ id: 's2', phase: 'work', type: 'normal', weightKg: null, reps: 10, done: true }],
        },
      ],
      createdAt: 2000,
      updatedAt: 2000,
    });

    const reopened = await reopenFinishedWorkout('wrk-legacy-reopen', 5000, { catalogMap });
    expect(reopened.bodyWeightKgSnapshot).toBeNull();
    expect(reopened.exercises[0].bodyweightModeSnapshot).toBe('bodyweight');
    expect(reopened.exercises[0].bodyweightLoadPctSnapshot).toBe(0.64);
    expect(reopened.exercises[1].bodyweightModeSnapshot).toBe('none');
    expect(reopened.exercises[1].bodyweightLoadPctSnapshot).toBe(0);
    await db.weightLogs.clear();
  });
});
