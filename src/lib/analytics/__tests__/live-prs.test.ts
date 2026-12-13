import { describe, expect, it } from 'vitest';
import { detectLiveSetPrs } from '@/lib/analytics/live-prs';
import type { WorkoutExercise, WorkoutSession, WorkoutSet } from '@/types/workout';

function makePriorSession(id: string, weightKg: number, reps: number): WorkoutSession {
  return {
    id,
    date: '2026-12-01',
    startedAt: 1000,
    finishedAt: 2000,
    durationSec: 1000,
    pausedSec: 0,
    name: 'Prior Push',
    exercises: [
      {
        id: `ex_${id}`,
        exerciseId: 'barbell-bench-press',
        nameSnapshot: 'Barbell Bench Press',
        sets: [
          { id: `s_${id}`, phase: 'work', type: 'normal', weightKg, reps, done: true },
        ],
      },
    ],
    createdAt: 1000,
    updatedAt: 2000,
  };
}

const ACTIVE_EX: WorkoutExercise = {
  id: 'wex_1',
  exerciseId: 'barbell-bench-press',
  nameSnapshot: 'Barbell Bench Press',
  sets: [],
};

describe('detectLiveSetPrs', () => {
  it('returns [] when exercise has 0 prior completed sessions', () => {
    const set: WorkoutSet = {
      id: 's1',
      phase: 'work',
      type: 'normal',
      weightKg: 100,
      reps: 5,
      done: true,
    };
    expect(detectLiveSetPrs(ACTIVE_EX, set, [])).toEqual([]);
  });

  it('excludes warmup sets, undone sets, and 0-rep failed attempts', () => {
    const priors = [makePriorSession('p1', 80, 5)];
    expect(
      detectLiveSetPrs(
        ACTIVE_EX,
        { id: 'w1', phase: 'warmup', type: 'normal', weightKg: 120, reps: 5, done: true },
        priors,
      ),
    ).toEqual([]);
    expect(
      detectLiveSetPrs(
        ACTIVE_EX,
        { id: 'f1', phase: 'work', type: 'failure', weightKg: 120, reps: 0, done: true },
        priors,
      ),
    ).toEqual([]);
    expect(
      detectLiveSetPrs(
        ACTIVE_EX,
        { id: 'u1', phase: 'work', type: 'normal', weightKg: 120, reps: 5, done: false },
        priors,
      ),
    ).toEqual([]);
  });

  it('detects weight, e1rm, and volume PRs and suppresses duplicates via Set or peak Map', () => {
    const priors = [makePriorSession('p1', 80, 5)]; // weight 80, e1rm ~93.33, vol 400
    const set1: WorkoutSet = {
      id: 's1',
      phase: 'work',
      type: 'normal',
      weightKg: 90,
      reps: 6, // weight 90 (>80), e1rm 108 (>93.33), vol 540 (>400)
      done: true,
    };

    const notifiedSet = new Set<string>();
    const hits = detectLiveSetPrs(ACTIVE_EX, set1, priors, notifiedSet);
    expect(hits.map((h) => h.kind).sort()).toEqual(['e1rm', 'volume', 'weight']);

    // Re-running with same Set suppresses duplicate banners
    expect(detectLiveSetPrs(ACTIVE_EX, set1, priors, notifiedSet)).toEqual([]);

    // Using Map prevents uncheck/recheck loops but fires when a higher subsequent PR hits
    const peakMap = new Map<string, number>();
    expect(detectLiveSetPrs(ACTIVE_EX, set1, priors, peakMap)).toHaveLength(3);
    expect(detectLiveSetPrs(ACTIVE_EX, set1, priors, peakMap)).toEqual([]);
    const higherSet: WorkoutSet = {
      id: 's2',
      phase: 'work',
      type: 'normal',
      weightKg: 95,
      reps: 6,
      done: true,
    };
    expect(detectLiveSetPrs(ACTIVE_EX, higherSet, priors, peakMap)).toHaveLength(3);
  });

  it('does not fire PR when raw float delta rounds to the same 2-decimal value', () => {
    const priors = [makePriorSession('p1', 80.0001, 5)];
    const sameDisplaySet: WorkoutSet = {
      id: 's_tiny',
      phase: 'work',
      type: 'normal',
      weightKg: 80.0004,
      reps: 5,
      done: true,
    };
    expect(detectLiveSetPrs(ACTIVE_EX, sameDisplaySet, priors)).toEqual([]);
  });
});
