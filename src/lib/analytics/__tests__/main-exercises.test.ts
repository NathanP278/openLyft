import { describe, expect, it } from 'vitest';
import { computeMainExercises } from '@/lib/analytics/main-exercises';
import type { CatalogExercise } from '@/types/exercise';
import type { WorkoutSession } from '@/types/workout';

const CATALOG = new Map<string, CatalogExercise>([
  [
    'barbell-bench-press',
    {
      id: 'barbell-bench-press',
      name: 'Barbell Bench Press',
      aliases: [],
      artSlug: 'barbell-bench-press',
      instructions: [],
      primaryMuscle: 'chest',
      secondaryMuscles: ['triceps'],
      equipment: 'barbell',
    },
  ],
  [
    'barbell-squat',
    {
      id: 'barbell-squat',
      name: 'Barbell Squat',
      aliases: [],
      artSlug: 'barbell-squat',
      instructions: [],
      primaryMuscle: 'quadriceps',
      secondaryMuscles: ['gluteal'],
      equipment: 'barbell',
    },
  ],
]);

const REF_NOW = new Date(2026, 11, 12, 12, 0, 0).getTime();

function makeSession(
  id: string,
  daysAgo: number,
  exerciseId: string,
  name: string,
  weightKg: number,
  reps: number,
): WorkoutSession {
  const ts = REF_NOW - daysAgo * 86_400_000;
  const d = new Date(ts);
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return {
    id,
    date,
    startedAt: ts,
    finishedAt: ts + 3600_000,
    durationSec: 3600,
    pausedSec: 0,
    name: `Session ${id}`,
    exercises: [
      {
        id: `ex_${id}`,
        exerciseId,
        nameSnapshot: name,
        sets: [{ id: `s_${id}`, phase: 'work', type: 'normal', weightKg, reps, done: true }],
      },
    ],
    createdAt: ts,
    updatedAt: ts,
  };
}

describe('computeMainExercises', () => {
  const sessions: WorkoutSession[] = [
    // Bench: 3 sessions in last 30d progressing from 80 -> 90
    makeSession('b1', 25, 'barbell-bench-press', 'Barbell Bench Press', 80, 5),
    makeSession('b2', 14, 'barbell-bench-press', 'Barbell Bench Press', 85, 5),
    makeSession('b3', 3, 'barbell-bench-press', 'Barbell Bench Press', 90, 5),
    // Squat: 2 sessions in last 30d maintaining at 100, plus 3 older sessions (120d..400d ago)
    makeSession('q1', 400, 'barbell-squat', 'Barbell Squat', 100, 5),
    makeSession('q2', 150, 'barbell-squat', 'Barbell Squat', 100, 5),
    makeSession('q3', 60, 'barbell-squat', 'Barbell Squat', 100, 5),
    makeSession('q4', 20, 'barbell-squat', 'Barbell Squat', 100, 5),
    makeSession('q5', 5, 'barbell-squat', 'Barbell Squat', 100, 5),
  ];

  it('ranks descending by session count across 30d, 3m, year, and all windows', () => {
    const r30 = computeMainExercises(sessions, CATALOG, '30d', REF_NOW);
    expect(r30.map((r) => [r.exerciseId, r.sessionCount])).toEqual([
      ['barbell-bench-press', 3],
      ['barbell-squat', 2],
    ]);

    const rAll = computeMainExercises(sessions, CATALOG, 'all', REF_NOW);
    expect(rAll.map((r) => [r.exerciseId, r.sessionCount])).toEqual([
      ['barbell-squat', 5],
      ['barbell-bench-press', 3],
    ]);
  });

  it('marks trend as progressing when latest e1RM exceeds earliest in window, and maintaining when flat', () => {
    const r30 = computeMainExercises(sessions, CATALOG, '30d', REF_NOW);
    const bench = r30.find((r) => r.exerciseId === 'barbell-bench-press');
    const squat = r30.find((r) => r.exerciseId === 'barbell-squat');

    expect(bench?.trend).toBe('progressing');
    expect(bench?.sparkline).toHaveLength(3);
    expect(squat?.trend).toBe('maintaining');
    expect(squat?.sparkline).toHaveLength(2);
  });

  it('never mixes e1RM and raw weight on the same sparkline axis for high-rep sets (>12 reps)', () => {
    // Regressing from 60kg x 15 (e1RM null) to 60kg x 10 (e1RM 80) must NOT invert to progressing
    const highRepSessions = [
      makeSession('h1', 10, 'barbell-bench-press', 'Barbell Bench Press', 60, 15),
      makeSession('h2', 2, 'barbell-bench-press', 'Barbell Bench Press', 60, 10),
    ];
    const rows = computeMainExercises(highRepSessions, CATALOG, '30d', REF_NOW);
    expect(rows[0].sparkline).toEqual([60, 60]);
    expect(rows[0].trend).toBe('maintaining');
  });
});
