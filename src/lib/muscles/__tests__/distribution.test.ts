import { describe, expect, it } from 'vitest';
import {
  RADAR_AXES,
  computeLast7DaysStrip,
  computeMuscleSetDistribution,
} from '@/lib/muscles/distribution';
import { MUSCLES_22 } from '@/lib/muscles/muscles';
import type { CatalogExercise } from '@/types/exercise';
import type { WorkoutExercise, WorkoutSession } from '@/types/workout';

const catalog = new Map<string, CatalogExercise>([
  [
    'lat-pulldown',
    {
      id: 'lat-pulldown',
      name: 'Lat Pulldown',
      aliases: [],
      primaryMuscle: 'lats',
      secondaryMuscles: ['biceps', 'upper-back', 'forearm'],
      equipment: 'cable',
      instructions: [],
    },
  ],
  [
    'ohp',
    {
      id: 'ohp',
      name: 'OHP',
      aliases: [],
      primaryMuscle: 'front-delts',
      secondaryMuscles: ['triceps'],
      equipment: 'barbell',
      instructions: [],
    },
  ],
  [
    'neck-curl',
    {
      id: 'neck-curl',
      name: 'Lying Plate Neck Flexion',
      aliases: [],
      primaryMuscle: 'neck',
      secondaryMuscles: [],
      equipment: 'other',
      instructions: [],
    },
  ],
]);

function makeSession(overrides: Partial<WorkoutSession> = {}): WorkoutSession {
  return {
    id: 'w1',
    date: '2026-12-06',
    name: 'Session',
    startedAt: 1,
    finishedAt: 2,
    durationSec: 1,
    pausedSec: 0,
    exercises: [],
    createdAt: 1,
    updatedAt: 2,
    ...overrides,
  };
}

describe('RADAR_AXES', () => {
  it('is an exact bijection of MUSCLES_22 with zero orphans and zero duplicates', () => {
    const mapped = RADAR_AXES.flatMap((axis) => axis.muscles);
    expect(mapped).toHaveLength(MUSCLES_22.length);
    expect(new Set(mapped).size).toBe(MUSCLES_22.length);
    for (const slug of MUSCLES_22) {
      expect(mapped).toContain(slug);
    }
  });
});

describe('computeMuscleSetDistribution', () => {
  it('credits 1.0 primary and 0.5 secondary for completed working sets only and normalizes to max when weeklyGoals omitted', () => {
    const exercises: WorkoutExercise[] = [
      {
        id: 'e1',
        exerciseId: 'lat-pulldown',
        nameSnapshot: 'Lat Pulldown',
        sets: [
          { id: 'w', phase: 'warmup', type: 'normal', weightKg: 30, reps: 10, done: true },
          { id: 's1', phase: 'work', type: 'normal', weightKg: 60, reps: 10, done: true },
          { id: 's2', phase: 'work', type: 'normal', weightKg: 60, reps: 10, done: true },
          { id: 's3', phase: 'work', type: 'normal', weightKg: 60, reps: 10, done: false },
        ],
      },
    ];
    const res = computeMuscleSetDistribution(exercises, catalog);
    expect(res.rows[0]).toMatchObject({ slug: 'lats', sets: 2, normalized: 1 });
    expect(res.rows.find((r) => r.slug === 'biceps')?.sets).toBe(1);
    expect(res.mapValues.lats).toBe(1);
    expect(res.mapValues.biceps).toBe(0.5);
    expect(res.radarGroups.back).toBe(3);
    expect(res.radarGroups.arms).toBe(2);
    expect(res.totalWeightedSets).toBe(5);

    const neckRes = computeMuscleSetDistribution(
      [
        {
          id: 'e-neck',
          exerciseId: 'neck-curl',
          nameSnapshot: 'Lying Plate Neck Flexion',
          sets: [
            { id: 'n1', phase: 'work', type: 'normal', weightKg: 10, reps: 15, done: true },
            { id: 'n2', phase: 'work', type: 'normal', weightKg: 10, reps: 15, done: true },
          ],
        },
      ],
      catalog,
    );
    expect(neckRes.rows).toEqual([
      { slug: 'neck', label: 'Neck', sets: 2, normalized: 1 },
    ]);
    expect(neckRes.mapValues.neck).toBe(1);
    expect(neckRes.radarGroups.back).toBe(2);
  });

  it('normalizes against weeklyGoals (clamped 0..1) and guards zero targets without NaN', () => {
    const exercises: WorkoutExercise[] = [
      {
        id: 'e1',
        exerciseId: 'lat-pulldown',
        nameSnapshot: 'Lat Pulldown',
        sets: [
          { id: 's1', phase: 'work', type: 'normal', weightKg: 60, reps: 10, done: true },
          { id: 's2', phase: 'work', type: 'normal', weightKg: 60, reps: 10, done: true },
        ],
      },
    ];
    const res = computeMuscleSetDistribution(exercises, catalog, {
      weeklyGoals: { lats: 4, biceps: 0 },
    });
    expect(res.mapValues.lats).toBe(0.5);
    expect(Number.isNaN(res.mapValues.biceps ?? 0)).toBe(false);
    expect(res.rows.find((r) => r.slug === 'lats')?.target).toBe(4);
  });

  it('handles empty or warmup-only input cleanly without NaN', () => {
    const res = computeMuscleSetDistribution([], catalog);
    expect(res.rows).toEqual([]);
    expect(res.mapValues).toEqual({});
    expect(res.totalWeightedSets).toBe(0);

    const warmupOnly = computeMuscleSetDistribution(
      [
        makeSession({
          exercises: [
            {
              id: 'e1',
              exerciseId: 'ohp',
              nameSnapshot: 'OHP',
              sets: [{ id: 'w1', phase: 'warmup', type: 'normal', weightKg: 20, reps: 10, done: true }],
            },
          ],
        }),
      ],
      catalog,
    );
    expect(warmupOnly.rows).toEqual([]);
    expect(warmupOnly.mapValues).toEqual({});
    expect(warmupOnly.totalWeightedSets).toBe(0);
  });
});

describe('computeLast7DaysStrip', () => {
  it('returns 7 consecutive days ending on endDateIso with trained flags and accurate isToday', () => {
    const sessions: WorkoutSession[] = [
      makeSession({ id: 'w1', date: '2026-12-06' }),
      makeSession({ id: 'w2', date: '2026-12-11' }),
    ];
    const strip = computeLast7DaysStrip(sessions, '2026-12-12', '2026-12-12');
    expect(strip).toHaveLength(7);
    expect(strip[0].dateIso).toBe('2026-12-06');
    expect(strip[0].hasWorkout).toBe(true);
    expect(strip[5].hasWorkout).toBe(true);
    expect(strip[6]).toMatchObject({ dateIso: '2026-12-12', isToday: true, hasWorkout: false });

    const prevWeek = computeLast7DaysStrip(sessions, '2026-12-05', '2026-12-12');
    expect(prevWeek.every((d) => !d.isToday)).toBe(true);
  });
});
