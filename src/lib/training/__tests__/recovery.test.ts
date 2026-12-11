import { describe, expect, it } from 'vitest';
import { computeMuscleRecovery } from '@/lib/training/recovery';
import { MUSCLES_21 } from '@/lib/muscles/muscles';
import type { CatalogExercise } from '@/types/exercise';
import type { WorkoutSession } from '@/types/workout';

describe('21-muscle ACWR fatigue decay & weekly hard-set landmarks', () => {
  it('bounds fatigue strictly in [0,1] for novice with zero chronic history, excludes warmups, and decays with half-lives (Review Focus #4)', () => {
    const now = Date.UTC(2026, 11, 11, 12, 0);
    const catalog = new Map<string, CatalogExercise>([
      [
        'barbell-bench-press',
        {
          id: 'barbell-bench-press',
          name: 'Barbell Bench Press',
          aliases: [],
          instructions: [],
          primaryMuscle: 'chest',
          secondaryMuscles: ['triceps', 'front-delts'],
          equipment: 'barbell',
        },
      ],
    ]);

    const sessions: WorkoutSession[] = [
      {
        id: 'w1',
        date: '2026-12-11',
        startedAt: now - 7200_000,
        finishedAt: now - 3600_000,
        durationSec: 3600,
        pausedSec: 0,
        name: 'Push',
        exercises: [
          {
            id: 'e1',
            exerciseId: 'barbell-bench-press',
            nameSnapshot: 'Barbell Bench Press',
            sets: [
              { id: 'w0', phase: 'warmup', type: 'normal', weightKg: 40, reps: 10, done: true },
              { id: 's1', phase: 'work', type: 'normal', weightKg: 80, reps: 8, rir: 1, done: true },
              { id: 's2', phase: 'work', type: 'normal', weightKg: 80, reps: 8, rir: 1, done: true },
              { id: 's3', phase: 'work', type: 'normal', weightKg: 80, reps: 8, rir: 1, done: true },
              { id: 's4', phase: 'work', type: 'normal', weightKg: 80, reps: 8, rir: 1, done: true },
            ],
          },
        ],
        createdAt: now - 3600_000,
        updatedAt: now - 3600_000,
      },
    ];

    const rec = computeMuscleRecovery(sessions, catalog, { chest: 12 }, now);

    // Every one of the 21 muscles must have finite bounded state
    for (const slug of MUSCLES_21) {
      expect(Number.isFinite(rec[slug].fatigue)).toBe(true);
      expect(rec[slug].fatigue).toBeGreaterThanOrEqual(0);
      expect(rec[slug].fatigue).toBeLessThanOrEqual(1);
      expect(rec[slug].readinessPct).toBeGreaterThanOrEqual(0);
      expect(rec[slug].readinessPct).toBeLessThanOrEqual(100);
    }

    expect(rec.chest.fatigue).toBeGreaterThan(0);
    expect(rec.chest.weeklyHardSets).toBe(4);
    expect(rec.chest.weeklyTarget).toBe(12);
    expect(rec.triceps.weeklyHardSets).toBeCloseTo(1.6);
    expect(rec['front-delts'].weeklyHardSets).toBeCloseTo(1.6);
    expect(rec.quadriceps.fatigue).toBe(0);
    expect(rec.quadriceps.status).toBe('ready');

    // 72 hours later: readiness rises cleanly toward ready
    const later = computeMuscleRecovery(sessions, catalog, { chest: 12 }, now + 72 * 3600_000);
    expect(later.chest.readinessPct).toBeGreaterThan(rec.chest.readinessPct);
    expect(later.chest.hoursToReady).toBeLessThanOrEqual(rec.chest.hoursToReady);
  });

  it('returns fresh ready state with zero NaN for completely empty history', () => {
    const rec = computeMuscleRecovery([], new Map(), {}, Date.UTC(2026, 11, 11));
    for (const slug of MUSCLES_21) {
      expect(rec[slug].fatigue).toBe(0);
      expect(rec[slug].readinessPct).toBe(100);
      expect(rec[slug].status).toBe('ready');
      expect(rec[slug].hoursToReady).toBe(0);
      expect(rec[slug].weeklyHardSets).toBe(0);
    }
  });
});
