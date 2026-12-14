import { MUSCLES_21 } from '@/lib/muscles/muscles';
import type { CatalogExercise, MuscleSlug } from '@/types/exercise';
import type { Routine, SetPhase } from '@/types/workout';

export interface RoutineExerciseSetsLike {
  exerciseId: string;
  sets: Array<{ phase: SetPhase; done?: boolean }>;
}

export type RoutineMuscleInput =
  | Pick<Routine, 'slots'>
  | { exercises: RoutineExerciseSetsLike[] };

const MUSCLE_INDEX = new Map<MuscleSlug, number>(MUSCLES_21.map((m, i) => [m, i]));

function roundSets(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/**
 * Computes live per-muscle working-set load for a Routine (via `slots`) or a
 * workout/draft shape (via `exercises`).
 * - Warm-up sets are strictly excluded.
 * - Primary muscle receives 1.0 credit per working set; secondary muscles receive
 *   `secondaryWeight` (default 0.5) per working set.
 */
export function computeRoutineMuscleLoad(
  routine: RoutineMuscleInput,
  catalogById: Map<string, CatalogExercise>,
  secondaryWeight = 0.5,
): Partial<Record<MuscleSlug, number>> {
  const buckets = new Float64Array(MUSCLES_21.length);
  let touchedMask = 0;

  const creditExercise = (exerciseId: string, workingSets: number) => {
    if (workingSets <= 0) return;
    const exercise = catalogById.get(exerciseId);
    if (!exercise) return;

    const pIdx = MUSCLE_INDEX.get(exercise.primaryMuscle);
    let seenMask = 0;
    if (pIdx !== undefined) {
      seenMask = 1 << pIdx;
      touchedMask |= seenMask;
      buckets[pIdx] = roundSets(buckets[pIdx] + workingSets);
    }

    const secAmount = workingSets * secondaryWeight;
    if (secAmount <= 0) return;
    const secList = exercise.secondaryMuscles;
    for (let i = 0; i < secList.length; i++) {
      const idx = MUSCLE_INDEX.get(secList[i]);
      if (idx === undefined) continue;
      const bit = 1 << idx;
      if ((seenMask & bit) !== 0) continue;
      seenMask |= bit;
      touchedMask |= bit;
      buckets[idx] = roundSets(buckets[idx] + secAmount);
    }
  };

  if ('slots' in routine) {
    const slots = routine.slots;
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      if (slot.sets > 0) creditExercise(slot.exerciseId, slot.sets);
    }
  } else {
    const exercises = routine.exercises;
    for (let i = 0; i < exercises.length; i++) {
      const ex = exercises[i];
      let workSets = 0;
      const sets = ex.sets;
      for (let j = 0; j < sets.length; j++) {
        if (sets[j].phase !== 'warmup') workSets++;
      }
      if (workSets > 0) creditExercise(ex.exerciseId, workSets);
    }
  }

  const totals: Partial<Record<MuscleSlug, number>> = {};
  let mask = touchedMask;
  while (mask !== 0) {
    const lsb = mask & -mask;
    const idx = 31 - Math.clz32(lsb);
    mask ^= lsb;
    totals[MUSCLES_21[idx]] = buckets[idx];
  }
  return totals;
}
