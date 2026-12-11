import { describe, expect, it } from 'vitest';
import {
  buildMonthlyReport,
  buildPeriodReport,
  getAvailableReportMonths,
} from '@/lib/analytics/monthly-report';
import {
  computeExerciseSummary,
  computeRepMaxLadder,
} from '@/lib/analytics/exercise-stats';
import type { CatalogExercise } from '@/types/exercise';
import type { WorkoutSession } from '@/types/workout';

function makeWorkout(
  id: string,
  date: string,
  durationSec: number,
  sets: Array<{ weightKg: number; reps: number; phase?: 'warmup' | 'work' }>,
): WorkoutSession {
  const ts = Date.parse(`${date}T12:00:00Z`);
  return {
    id,
    date,
    startedAt: ts - durationSec * 1000,
    finishedAt: ts,
    durationSec,
    pausedSec: 0,
    name: 'Push Day',
    exercises: [
      {
        id: `wex_${id}`,
        exerciseId: 'barbell-bench-press',
        nameSnapshot: 'Barbell Bench Press',
        sets: sets.map((s, idx) => ({
          id: `s_${id}_${idx}`,
          phase: s.phase ?? 'work',
          type: 'normal',
          weightKg: s.weightKg,
          reps: s.reps,
          done: true,
        })),
      },
    ],
    createdAt: ts,
    updatedAt: ts,
  };
}

describe('Hevy-grade Monthly Reports & Rep-Max ladders', () => {
  it('supports every historical month, detects PRs, excludes warmups & 0-rep fails, and handles empty baseline months cleanly (Review Focus #3 & #5)', () => {
    const catalog = new Map<string, CatalogExercise>([
      [
        'barbell-bench-press',
        {
          id: 'barbell-bench-press',
          name: 'Barbell Bench Press',
          aliases: [],
          instructions: [],
          primaryMuscle: 'chest',
          secondaryMuscles: ['triceps'],
          equipment: 'barbell',
        },
      ],
    ]);

    const sessions: WorkoutSession[] = [
      makeWorkout('w1', '2026-10-05', 3600, [
        { phase: 'warmup', weightKg: 40, reps: 10 },
        { weightKg: 80, reps: 5 },
      ]),
      makeWorkout('w2', '2026-12-03', 3000, [
        { weightKg: 85, reps: 5 },
        { weightKg: 120, reps: 0 }, // failed 1RM attempt must NOT create a false PR
      ]),
    ];

    expect(getAvailableReportMonths(sessions)).toEqual(['2026-12', '2026-10']);

    const dec = buildMonthlyReport('2026-12', sessions, catalog);
    expect(dec.workoutCount).toBe(1);
    expect(dec.totalWorkingSets).toBe(2); // includes 0-rep completed working set in set count, excludes warmup
    expect(dec.totalVolumeKg).toBe(425); // 85 * 5 + 120 * 0
    expect(dec.sixMonthBars).toHaveLength(6);
    expect(dec.prs.length).toBeGreaterThanOrEqual(1);
    expect(dec.prs.every((p) => p.workoutId === 'w2')).toBe(true);
    expect(dec.prs.some((p) => p.value === 120)).toBe(false);
    // Nov had 0 workouts -> deltas must be null (never NaN or Infinity)
    expect(dec.volumeDeltaPct).toBeNull();
    expect(dec.workoutsDeltaPct).toBeNull();

    const empty = buildMonthlyReport('2026-11', sessions, catalog);
    expect(empty.workoutCount).toBe(0);
    expect(empty.totalVolumeKg).toBe(0);
    expect(empty.totalWorkingSets).toBe(0);
    expect(empty.prs).toEqual([]);

    // Quarterly & Yearly period reports
    const q4 = buildPeriodReport('quarter', '2026-Q4', sessions, catalog);
    expect(q4.workoutCount).toBe(2);
    expect(q4.totalVolumeKg).toBe(825);

    const y2026 = buildPeriodReport('year', '2026', sessions, catalog);
    expect(y2026.workoutCount).toBe(2);

    // Rep-Max ladder & exercise summary
    const ladder = computeRepMaxLadder('barbell-bench-press', sessions);
    expect(ladder.find((r) => r.reps === 5)?.weightKg).toBe(85);
    expect(ladder.find((r) => r.reps === 1)?.weightKg).toBe(85); // Pareto front: 85×5 covers 1RM; 120×0 ignored

    const summary = computeExerciseSummary('barbell-bench-press', sessions);
    expect(summary.heaviestWeightKg).toBe(85);
    expect(summary.sessionCount).toBe(2);
    expect(summary.bestE1rmKg).toBeGreaterThan(95);

    // Emits rep-max PRs and formats in lb cleanly when unit === 'lb'
    const repMaxSessions: WorkoutSession[] = [
      makeWorkout('rm1', '2026-10-05', 2400, [{ weightKg: 100, reps: 1 }]),
      makeWorkout('rm2', '2026-12-03', 2400, [{ weightKg: 70, reps: 10 }]), // e1RM ~93.3 < 100, but new 10RM!
    ];
    const decLb = buildMonthlyReport('2026-12', repMaxSessions, catalog, 'lb');
    expect(decLb.prs.some((p) => p.kind === 'rep-max')).toBe(true);
    expect(decLb.prs.every((p) => !p.detail.includes(' kg'))).toBe(true);
  });
});
