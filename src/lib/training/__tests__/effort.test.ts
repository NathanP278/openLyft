import { describe, expect, it } from 'vitest';
import {
  HARD_RIR_THRESHOLD,
  effectiveSetWeightAndReps,
  estimate1RM,
  isHardSet,
  rirToRpe,
  rpeToRir,
} from '@/lib/training/effort';
import type { WorkoutSet } from '@/types/workout';

describe('effort & Tuchscherer e1RM math', () => {
  it('converts RIR <-> RPE and computes Tuchscherer RPE e1RM with >12-rep cap and 0-rep fail safety (Review Focus #3)', () => {
    expect(HARD_RIR_THRESHOLD).toBe(3);
    expect(rirToRpe(2)).toBe(8);
    expect(rpeToRir(8.5)).toBe(1.5);

    expect(estimate1RM(100, 1, 0)).toBeCloseTo(100, 1);
    expect(estimate1RM(100, 1, null)).toBeCloseTo(100, 1);
    // 5 reps @ RPE 8 (RIR 2) implies higher 1RM than 5 reps @ RPE 10 (RIR 0)
    expect(estimate1RM(100, 5, 2)!).toBeGreaterThan(estimate1RM(100, 5, 0)!);
    // Monotonic: lower RIR (higher RPE) at same weight/reps implies lower 1RM than higher RIR
    expect(estimate1RM(100, 8, 3)!).toBeGreaterThan(estimate1RM(100, 8, 1)!);
    // Epley fallback when rir is null
    expect(estimate1RM(100, 10, null)).toBeCloseTo(133.33, 1);
    // Strict caps: >12 reps, 0 reps, <=0 weight all return null
    expect(estimate1RM(100, 13, 0)).toBeNull();
    expect(estimate1RM(100, 0, 0)).toBeNull();
    expect(estimate1RM(0, 5, 0)).toBeNull();
    expect(estimate1RM(-10, 5, 0)).toBeNull();
  });

  it('uses weaker side min(L, R) for unilateral sets, ignores warmups & 0-rep fails, and evaluates isHardSet', () => {
    const uni: WorkoutSet = {
      id: 's1',
      phase: 'work',
      type: 'normal',
      done: true,
      sides: {
        L: { weightKg: 24, reps: 10, done: true, rir: 2 },
        R: { weightKg: 24, reps: 8, done: true, rir: 1 },
      },
    };
    expect(effectiveSetWeightAndReps(uni)).toEqual({
      weightKg: 24,
      reps: 8,
      rir: 1,
    });
    expect(isHardSet(uni)).toBe(true);

    const warmup: WorkoutSet = {
      id: 'w1',
      phase: 'warmup',
      type: 'normal',
      weightKg: 60,
      reps: 5,
      done: true,
    };
    expect(effectiveSetWeightAndReps(warmup)).toBeNull();
    expect(isHardSet(warmup)).toBe(false);

    const failedPr: WorkoutSet = {
      id: 'f1',
      phase: 'work',
      type: 'normal',
      weightKg: 140,
      reps: 0,
      done: true,
    };
    expect(effectiveSetWeightAndReps(failedPr)).toBeNull();
    expect(isHardSet(failedPr)).toBe(false);

    const easySet: WorkoutSet = {
      id: 'e1',
      phase: 'work',
      type: 'normal',
      weightKg: 60,
      reps: 10,
      rir: 5,
      done: true,
    };
    expect(isHardSet(easySet)).toBe(false);
  });
});
