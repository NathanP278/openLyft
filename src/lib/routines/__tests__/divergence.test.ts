import { describe, expect, it } from 'vitest';
import {
  buildUpdatedRoutineFromDraft,
  hasRoutineDiverged,
} from '@/lib/routines/divergence';
import type { ActiveWorkoutDraft, Routine } from '@/types/workout';

const BASE_ROUTINE: Routine = {
  id: 'rtn_1',
  name: 'Push A',
  folderId: 'fld_1',
  order: 0,
  slots: [
    {
      id: 'slot_1',
      exerciseId: 'barbell-bench-press',
      nameSnapshot: 'Barbell Bench Press',
      sets: 3,
      warmupSets: 1,
      repsMin: 6,
      repsMax: 8,
      restSec: 120,
      supersetGroupId: null,
    },
    {
      id: 'slot_2',
      exerciseId: 'tricep-pushdown',
      nameSnapshot: 'Tricep Pushdown',
      sets: 3,
      repsMin: 10,
      repsMax: 12,
      restSec: 90,
      supersetGroupId: null,
    },
  ],
  createdAt: 100,
  updatedAt: 100,
};

function makeMatchingDraft(): ActiveWorkoutDraft {
  return {
    id: 'current',
    date: '2026-12-12',
    startedAt: 1000,
    pausedSec: 0,
    name: 'Push A',
    routineId: 'rtn_1',
    exercises: [
      {
        id: 'e1',
        exerciseId: 'barbell-bench-press',
        nameSnapshot: 'Barbell Bench Press',
        supersetGroupId: null,
        sets: [
          { id: 'w1', phase: 'warmup', type: 'normal', weightKg: 40, reps: 8, done: true },
          { id: 's1', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: true },
          { id: 's2', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: true },
          { id: 's3', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: true },
        ],
      },
      {
        id: 'e2',
        exerciseId: 'tricep-pushdown',
        nameSnapshot: 'Tricep Pushdown',
        supersetGroupId: null,
        sets: [
          { id: 't1', phase: 'work', type: 'normal', weightKg: 25, reps: 12, done: true },
          { id: 't2', phase: 'work', type: 'normal', weightKg: 25, reps: 12, done: true },
          { id: 't3', phase: 'work', type: 'normal', weightKg: 25, reps: 12, done: true },
        ],
      },
    ],
    updatedAt: 2000,
  };
}

describe('routine divergence detection & updater', () => {
  it('returns false when ordered exercises, working set counts, and supersets match', () => {
    expect(hasRoutineDiverged(BASE_ROUTINE, makeMatchingDraft())).toBe(false);
  });

  it('returns true when working set count, exercise, or superset grouping diverges', () => {
    const extraSet = makeMatchingDraft();
    extraSet.exercises[0].sets.push({
      id: 's4',
      phase: 'work',
      type: 'normal',
      weightKg: 80,
      reps: 8,
      done: true,
    });
    expect(hasRoutineDiverged(BASE_ROUTINE, extraSet)).toBe(true);

    const replacedEx = makeMatchingDraft();
    replacedEx.exercises[1].exerciseId = 'overhead-tricep-ext';
    replacedEx.exercises[1].nameSnapshot = 'Overhead Tricep Extension';
    expect(hasRoutineDiverged(BASE_ROUTINE, replacedEx)).toBe(true);

    const supersetChanged = makeMatchingDraft();
    supersetChanged.exercises[0].supersetGroupId = 'ss_1';
    supersetChanged.exercises[1].supersetGroupId = 'ss_1';
    expect(hasRoutineDiverged(BASE_ROUTINE, supersetChanged)).toBe(true);
  });

  it('builds updated routine preserving id, name, folderId, and matching slot metadata', () => {
    const diverged = makeMatchingDraft();
    diverged.exercises[0].sets.push({
      id: 's4',
      phase: 'work',
      type: 'normal',
      weightKg: 80,
      reps: 8,
      done: true,
    });

    const updated = buildUpdatedRoutineFromDraft(BASE_ROUTINE, diverged, 9999);
    expect(updated.id).toBe('rtn_1');
    expect(updated.name).toBe('Push A');
    expect(updated.folderId).toBe('fld_1');
    expect(updated.updatedAt).toBe(9999);
    expect(updated.slots[0].sets).toBe(4);
    expect(updated.slots[0].repsMin).toBe(6);
    expect(updated.slots[0].repsMax).toBe(8);
  });

  it('coalesces mid-workout swapped exercises (swappedFrom) into a single slot with combined working sets', () => {
    const swapped = makeMatchingDraft();
    swapped.exercises = [
      {
        id: 'e1',
        exerciseId: 'barbell-bench-press',
        nameSnapshot: 'Barbell Bench Press',
        supersetGroupId: null,
        sets: [
          { id: 's1', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: true },
        ],
      },
      {
        id: 'e1_sub',
        exerciseId: 'dumbbell-bench-press',
        nameSnapshot: 'Dumbbell Bench Press',
        swappedFrom: 'barbell-bench-press',
        supersetGroupId: null,
        sets: [
          { id: 's2', phase: 'work', type: 'normal', weightKg: 30, reps: 10, done: true },
          { id: 's3', phase: 'work', type: 'normal', weightKg: 30, reps: 10, done: true },
        ],
      },
      swapped.exercises[1],
    ];

    const updated = buildUpdatedRoutineFromDraft(BASE_ROUTINE, swapped, 5000);
    expect(updated.slots).toHaveLength(2);
    expect(updated.slots[0].exerciseId).toBe('dumbbell-bench-press');
    expect(updated.slots[0].sets).toBe(3);
    expect(updated.slots[0].repsMin).toBe(6);
    expect(updated.slots[0].repsMax).toBe(8);
    expect(updated.slots[0].setTargets).toHaveLength(3);
    expect(updated.slots[0].setTargets?.filter((t) => t.phase === 'work')).toHaveLength(3);
    expect(updated.slots[0].setTargets?.[0].targetWeightKg).toBeNull();
    expect(updated.slots[0].setTargets?.[1].targetWeightKg).toBe(30);
    expect(updated.slots[0].setTargets?.[2].targetWeightKg).toBe(30);
    expect(updated.slots[0].targetWeightKg).toBe(30);
    expect(updated.slots[1].exerciseId).toBe('tricep-pushdown');
  });

  it('preserves set types in rebuilt setTargets and normalizes warmup type to normal', () => {
    const diverged = makeMatchingDraft();
    diverged.exercises[0].sets = [
      { id: 'w1', phase: 'warmup', type: 'failure', weightKg: 40, reps: 8, done: true },
      { id: 's1', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: true },
      { id: 's2', phase: 'work', type: 'drop', weightKg: 70, reps: 10, done: true },
      { id: 's3', phase: 'work', type: 'restPause', weightKg: 80, reps: 8, done: true },
      { id: 's4', phase: 'work', type: 'cluster', weightKg: 80, reps: 8, done: true },
    ];

    const updated = buildUpdatedRoutineFromDraft(BASE_ROUTINE, diverged, 7000);
    expect(updated.slots[0].setTargets?.map((t) => ({ phase: t.phase, type: t.type }))).toEqual([
      { phase: 'warmup', type: 'normal' },
      { phase: 'work', type: 'normal' },
      { phase: 'work', type: 'drop' },
      { phase: 'work', type: 'restPause' },
      { phase: 'work', type: 'cluster' },
    ]);
  });

  it('keeps repsMin <= repsMax and syncs slot.targetWeightKg from rebuilt setTargets when logged reps exceed prior repsMax', () => {
    const diverged = makeMatchingDraft();
    diverged.exercises[0].sets = [
      { id: 's1', phase: 'work', type: 'normal', weightKg: 92.5, reps: 11, done: true },
      { id: 's2', phase: 'work', type: 'normal', weightKg: 90, reps: 10, done: true },
    ];
    const updated = buildUpdatedRoutineFromDraft(BASE_ROUTINE, diverged, 6000);
    const slot = updated.slots[0];
    expect(slot.targetWeightKg).toBe(92.5);
    expect(slot.setTargets).toBeDefined();
    for (const target of slot.setTargets ?? []) {
      if (target.repsMin != null && target.repsMax != null) {
        expect(target.repsMin).toBeLessThanOrEqual(target.repsMax);
      }
    }
  });
});
