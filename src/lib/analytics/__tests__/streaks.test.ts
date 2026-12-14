import { describe, expect, it } from 'vitest';
import {
  buildCalendarDays,
  buildContributionMatrix,
  computeDayIntensityLevel,
  computeWeeklyStreak,
  getIsoWeekKey,
  getQuarterDateRange,
} from '@/lib/analytics/streaks';
import type { RestDayEntry, WorkoutSession } from '@/types/workout';

function makeSession(id: string, date: string, workingSetCount = 1): WorkoutSession {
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
        sets: Array.from({ length: workingSetCount }, (_, idx) => ({
          id: `s_${id}_${idx}`,
          phase: 'work' as const,
          type: 'normal' as const,
          weightKg: 80,
          reps: 8,
          done: true,
        })),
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

  it('computeDayIntensityLevel maps working sets to 0..4 accurately', () => {
    expect(computeDayIntensityLevel(0, 0)).toBe(0);
    expect(computeDayIntensityLevel(0, 1)).toBe(1); // workout logged with 0 working sets still shows level 1
    expect(computeDayIntensityLevel(4, 1)).toBe(1);
    expect(computeDayIntensityLevel(6, 1)).toBe(1);
    expect(computeDayIntensityLevel(7, 1)).toBe(2);
    expect(computeDayIntensityLevel(14, 1)).toBe(2);
    expect(computeDayIntensityLevel(15, 1)).toBe(3);
    expect(computeDayIntensityLevel(22, 1)).toBe(3);
    expect(computeDayIntensityLevel(23, 1)).toBe(4);
    expect(computeDayIntensityLevel(30, 2)).toBe(4);
  });

  it('buildContributionMatrix aligns Q4 2026, full year 2026, and leap year 2024 on Mon-Sun columns with accurate summary & intensity', () => {
    const q4 = getQuarterDateRange(2026, 4);
    expect(q4).toEqual({
      startDateIso: '2026-10-01',
      endDateIso: '2026-12-31',
      label: 'Q4 2026 (Oct – Dec)',
    });

    const sessions = [
      makeSession('w_outside', '2026-09-29', 10), // Monday padding week, out of range!
      makeSession('w_q4_1', '2026-10-05', 16), // Level 3
      makeSession('w_q4_2', '2026-12-14', 24), // Level 4
    ];
    const restDays: RestDayEntry[] = [
      { date: '2026-10-05', updatedAt: 1 }, // Same day as workout -> workout takes precedence
      { date: '2026-10-06', updatedAt: 2 }, // Pure rest day
    ];

    const matrix = buildContributionMatrix(q4.startDateIso, q4.endDateIso, sessions, restDays, '2026-12-14');
    expect(matrix.weeks.every((col) => col.length === 7)).toBe(true);
    expect(matrix.weeks.length).toBeGreaterThanOrEqual(13);
    // First column starts on Monday (2026-09-28 because Oct 1 2026 is Thursday)
    expect(matrix.weeks[0][0].dateIso).toBe('2026-09-28');
    expect(matrix.weeks[0][0].inRange).toBe(false);
    // Out-of-range session on 2026-09-29 must NOT count in Q4 summary
    expect(matrix.summary).toEqual({
      activeDays: 2,
      totalWorkouts: 2,
      totalWorkingSets: 40,
    });
    expect(matrix.monthLabels.map((m) => m.label)).toEqual(['Oct', 'Nov', 'Dec']);

    const oct5 = matrix.weeks.flat().find((c) => c.dateIso === '2026-10-05');
    expect(oct5?.intensity).toBe(3);
    expect(oct5?.workingSets).toBe(16);
    expect(oct5?.workoutCount).toBe(1);

    const dec14 = matrix.weeks.flat().find((c) => c.dateIso === '2026-12-14');
    expect(dec14?.intensity).toBe(4);
    expect(dec14?.isToday).toBe(true);

    // Month calendar days also include workingSets & intensity
    const decCells = buildCalendarDays(2026, 11, sessions, restDays, '2026-12-14');
    expect(decCells.find((c) => c.dateIso === '2026-12-14')?.intensity).toBe(4);
    expect(decCells.find((c) => c.dateIso === '2026-12-14')?.workingSets).toBe(24);

    // Leap year check (2024 = 366 days)
    const leap = buildContributionMatrix('2024-01-01', '2024-12-31', [], [], '2024-06-01');
    expect(leap.weeks.flat().filter((c) => c.inRange)).toHaveLength(366);
    expect(leap.monthLabels).toHaveLength(12);

    // Out-of-range padding cell matching referenceDateIso must NOT set isToday: true
    const nextYear = buildContributionMatrix('2027-01-01', '2027-12-31', [], [], '2026-12-31');
    const padDec31 = nextYear.weeks.flat().find((c) => c.dateIso === '2026-12-31');
    expect(padDec31?.inRange).toBe(false);
    expect(padDec31?.isToday).toBe(false);
  });
});
