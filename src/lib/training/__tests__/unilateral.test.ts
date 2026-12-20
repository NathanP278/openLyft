import { describe, expect, it } from 'vitest';
import {
  SINGLE_SIDE_NAME_RE,
  buildUnilateralSides,
  convertExerciseUnilateral,
  resolveIsUnilateral,
} from '@/lib/training/unilateral';
import type { WorkoutExercise } from '@/types/workout';

describe('unilateral engine', () => {
  it('matches known single-side exercise names case-insensitively and skips bilateral lifts', () => {
    const unilateralNames = [
      'Single-Arm Cable Row',
      'Single Leg Press',
      'Single-Hand Kettlebell Swing',
      'Single Side Lateral Raise',
      'One-Arm Dumbbell Row',
      'One Leg Romanian Deadlift',
      'One-Hand Cable Curl',
      'One Side Carry',
      'Unilateral Leg Extension',
      'Bulgarian Split Squat',
      'Dumbbell Split Squat',
      'Walking Lunge',
      'Box Step-Up',
      'Side Plank',
      'Suitcase Carry',
      'Concentration Curl',
      'Cable Glute Kickback',
      'Bayesian Cable Curl',
      'Pistol Squat',
      'Shrimp Squat',
      'Cossack Squat',
      'Archer Push-Up',
      'Meadows Row',
      'Kroc Row',
    ];
    for (const name of unilateralNames) {
      expect(SINGLE_SIDE_NAME_RE.test(name), `expected match for "${name}"`).toBe(true);
    }

    const bilateralNames = [
      'Barbell Bench Press',
      'Barbell Full Squat',
      'Barbell Bent Over Row',
      'Pull-Up',
      'Overhead Press',
      'Romanian Deadlift',
    ];
    for (const name of bilateralNames) {
      expect(SINGLE_SIDE_NAME_RE.test(name), `expected no match for "${name}"`).toBe(false);
    }
  });

  it('resolves unilateral mode with config.eachSide > eachSideDefault > name fallback precedence', () => {
    // 1. Catalog eachSideDefault: true
    expect(resolveIsUnilateral({ name: 'Custom Press', eachSideDefault: true })).toBe(true);

    // 2. Name fallback when eachSideDefault is omitted
    expect(resolveIsUnilateral({ name: 'Single-Arm Cable Row' })).toBe(true);

    // 3. Explicit config.eachSide: false overrides both eachSideDefault and name fallback
    expect(
      resolveIsUnilateral(
        { name: 'Single-Arm Cable Row', eachSideDefault: true },
        { eachSide: false },
      ),
    ).toBe(false);

    // 4. Explicit config.eachSide: true overrides bilateral lift
    expect(
      resolveIsUnilateral(
        { name: 'Barbell Bench Press', eachSideDefault: false },
        { eachSide: true },
      ),
    ).toBe(true);

    // 5. Bilateral default and null/undefined inputs
    expect(resolveIsUnilateral({ name: 'Barbell Bench Press' })).toBe(false);
    expect(resolveIsUnilateral(null, null)).toBe(false);
    expect(resolveIsUnilateral(undefined, { eachSide: null })).toBe(false);
  });

  it('builds independent L and R side payloads', () => {
    const sides = buildUnilateralSides(20, 10, null, 'last');
    expect(sides).toEqual({
      L: { weightKg: 20, reps: 10, durationSec: null, done: false, weightOrigin: 'last' },
      R: { weightKg: 20, reps: 10, durationSec: null, done: false, weightOrigin: 'last' },
    });
    expect(sides.L).not.toBe(sides.R);
  });

  it('converts bilateral -> unilateral and unilateral -> bilateral while preserving done and halfDone sets untouched (Review Focus #1)', () => {
    const bilateralExercise: WorkoutExercise = {
      id: 'wex-1',
      exerciseId: 'dumbbell-row',
      nameSnapshot: 'Single-Arm Dumbbell Row',
      sets: [
        {
          id: 's-done',
          phase: 'work',
          type: 'normal',
          weightKg: 30,
          reps: 10,
          durationSec: null,
          done: true,
          completedAt: 1000,
          weightOrigin: 'manual',
        },
        {
          id: 's-undone',
          phase: 'work',
          type: 'normal',
          weightKg: 30,
          reps: 12,
          durationSec: null,
          done: false,
          weightOrigin: 'last',
        },
      ],
    };

    const toUni = convertExerciseUnilateral(bilateralExercise, true);
    // Done set must be completely untouched
    expect(toUni.sets[0]).toBe(bilateralExercise.sets[0]);
    expect(toUni.sets[0].sides).toBeUndefined();
    expect(toUni.sets[0].weightKg).toBe(30);
    expect(toUni.sets[0].reps).toBe(10);

    // Undone set converted to L/R sides
    expect(toUni.sets[1].weightKg).toBeNull();
    expect(toUni.sets[1].reps).toBeNull();
    expect(toUni.sets[1].durationSec).toBeNull();
    expect(toUni.sets[1].sides).toEqual({
      L: { weightKg: 30, reps: 12, durationSec: null, done: false, weightOrigin: 'last' },
      R: { weightKg: 30, reps: 12, durationSec: null, done: false, weightOrigin: 'last' },
    });

    // Now test unilateral -> bilateral with done, halfDone, and undone sets
    const unilateralExercise: WorkoutExercise = {
      id: 'wex-2',
      exerciseId: 'bulgarian-split-squat',
      nameSnapshot: 'Bulgarian Split Squat',
      sets: [
        {
          id: 'u-done',
          phase: 'work',
          type: 'normal',
          weightKg: null,
          reps: null,
          done: true,
          completedAt: 2000,
          sides: {
            L: { weightKg: 22, reps: 10, done: true },
            R: { weightKg: 22, reps: 9, done: true },
          },
        },
        {
          id: 'u-half',
          phase: 'work',
          type: 'normal',
          weightKg: null,
          reps: null,
          done: false,
          halfDone: true,
          sides: {
            L: { weightKg: 22, reps: 10, done: true },
            R: { weightKg: 22, reps: 10, done: false },
          },
        },
        {
          id: 'u-undone',
          phase: 'work',
          type: 'normal',
          weightKg: null,
          reps: null,
          done: false,
          halfDone: false,
          sides: {
            L: { weightKg: null, reps: 10, durationSec: null, done: false, rir: 2, weightOrigin: 'plan' },
            R: { weightKg: 24, reps: 8, durationSec: null, done: false, rir: 1, weightOrigin: 'manual' },
          },
        },
      ],
    };

    const toBi = convertExerciseUnilateral(unilateralExercise, false);
    // Done and halfDone sets preserved untouched
    expect(toBi.sets[0]).toBe(unilateralExercise.sets[0]);
    expect(toBi.sets[1]).toBe(unilateralExercise.sets[1]);
    expect(toBi.sets[1].halfDone).toBe(true);
    expect(toBi.sets[1].sides?.L.done).toBe(true);

    // Undone set flattened back to top-level with L ?? R fallback including weightOrigin and rir
    expect(toBi.sets[2].sides).toBeNull();
    expect(toBi.sets[2].halfDone).toBe(false);
    expect(toBi.sets[2].weightKg).toBe(24);
    expect(toBi.sets[2].reps).toBe(10);
    expect(toBi.sets[2].durationSec).toBeNull();
    expect(toBi.sets[2].rir).toBe(2);
    expect(toBi.sets[2].weightOrigin).toBe('plan');

    // Also verifies R fallback when L omits rir/weightOrigin
    const rFallbackEx: WorkoutExercise = {
      ...unilateralExercise,
      sets: [
        {
          id: 'u-r-fallback',
          phase: 'work',
          type: 'normal',
          done: false,
          sides: {
            L: { weightKg: 20, reps: 10, done: false },
            R: { weightKg: 20, reps: 10, done: false, rir: 1.5, weightOrigin: 'manual' },
          },
        },
      ],
    };
    const flattenedFallback = convertExerciseUnilateral(rFallbackEx, false);
    expect(flattenedFallback.sets[0].rir).toBe(1.5);
    expect(flattenedFallback.sets[0].weightOrigin).toBe('manual');
  });
});
