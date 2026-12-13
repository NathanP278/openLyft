import { describe, expect, it } from 'vitest';
import {
  buildCalendarDays,
  computeWeeklyStreak,
  getIsoWeekKey,
} from '@/lib/analytics/streaks';
import type { RestDayEntry, WorkoutSession } from '@/types/workout';

function makeSession(id: string, date: string): WorkoutSession {
  const [y, m, d] = date.split('-').map(Number);
  const ms = new Date(y, m - 1, d, 10, 0, 0).getTime();
  return {
    id,
    date,
    startedAt: ms,
    finishedAt: ms + 3600_000,
    durationSec: 3600,
    pausedSec: 0,
    name: `Session ${id}`,
    exercises: [
      {
        id: `ex_${id}`,
        exerciseId: 'barbell-bench-press',
        nameSnapshot: 'Barbell Bench Press',
        sets: [{ id: `s_${id}`, phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: true }],
      },
    ],
    createdAt: ms,
    updatedAt: ms,
  };
}

describe('ISO weekly streaks & calendar grid builder', () => {
  it('handles ISO week rollovers across year boundaries without off-by-one resets', () => {
    // 2025-12-30 (Tue) and 2026-01-02 (Fri) are BOTH in ISO week 2026-W01
    expect(getIsoWeekKey('2025-12-30')).toBe('2026-W01');
    expect(getIsoWeekKey('2026-01-02')).toBe('2026-W01');
    expect(getIsoWeekKey('2026-01-06')).toBe('2026-W02');

    const sessions = [
      makeSession('w1', '2025-12-23'), // 2025-W52
      makeSession('w2', '2025-12-30'), // 2026-W01
      makeSession('w3', '2026-01-02'), // 2026-W01 (same week)
      makeSession('w4', '2026-01-06'), // 2026-W02
    ];
    const restDays: RestDayEntry[] = [
      { date: '2026-01-01', note: 'New Year rest', updatedAt: 1000 },
      { date: '2026-01-05', updatedAt: 2000 },
    ];

    // Reference date in 2026-W02 -> active streak is 3 consecutive ISO weeks
    const stats = computeWeeklyStreak(sessions, restDays, '2026-01-07');
    expect(stats.activeWeeklyStreak).toBe(3);
    expect(stats.longestWeeklyStreak).toBe(3);
    expect(stats.thisWeekWorkouts).toBe(1);
    expect(stats.restDaysCount).toBe(2);

    // Reference date in 2026-W03 (week still in progress with 0 workouts yet) -> preserves 3-week streak!
    const inProgress = computeWeeklyStreak(sessions, restDays, '2026-01-13');
    expect(inProgress.activeWeeklyStreak).toBe(3);
    expect(inProgress.thisWeekWorkouts).toBe(0);

    // Reference date in 2026-W04 (missed entire W03) -> active streak resets to 0, longest remains 3
    const broken = computeWeeklyStreak(sessions, restDays, '2026-01-20');
    expect(broken.activeWeeklyStreak).toBe(0);
    expect(broken.longestWeeklyStreak).toBe(3);
  });

  it('builds month calendar cells marking trained days, rest days, and today', () => {
    const sessions = [makeSession('w1', '2026-12-10')];
    const restDays: RestDayEntry[] = [{ date: '2026-12-11', updatedAt: 1 }];
    const cells = buildCalendarDays(2026, 11, sessions, restDays, '2026-12-12');

    const dec10 = cells.find((c) => c.dateIso === '2026-12-10');
    const dec11 = cells.find((c) => c.dateIso === '2026-12-11');
    const dec12 = cells.find((c) => c.dateIso === '2026-12-12');
    expect(dec10?.workoutCount).toBe(1);
    expect(dec11?.isRestDay).toBe(true);
    expect(dec12?.isToday).toBe(true);
  });

  it('excludes future workouts and trained dates from weekly streaks and restDaysCount', () => {
    const sessions = [
      makeSession('w1', '2026-12-10'),
      makeSession('w_future', '2026-12-25'),
    ];
    const restDays: RestDayEntry[] = [
      { date: '2026-12-10', updatedAt: 1 }, // Also trained -> not counted as rest day
      { date: '2026-12-11', updatedAt: 2 }, // Valid rest day
      { date: '2026-12-26', updatedAt: 3 }, // Future rest day -> excluded
    ];
    const stats = computeWeeklyStreak(sessions, restDays, '2026-12-12');
    expect(stats.activeWeeklyStreak).toBe(1);
    expect(stats.restDaysCount).toBe(1);
  });
});
