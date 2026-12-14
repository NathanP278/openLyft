import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db/openlyft-db';
import { finishActiveWorkout, reopenFinishedWorkout } from '@/lib/workout/session-lifecycle';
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
});
