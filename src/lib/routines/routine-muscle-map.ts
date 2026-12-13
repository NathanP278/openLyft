import type { CatalogExercise, MuscleSlug } from '@/types/exercise';
import type { Routine, SetPhase } from '@/types/workout';

export interface RoutineExerciseSetsLike {
  exerciseId: string;
  sets: Array<{ phase: SetPhase; done?: boolean }>;
}

export type RoutineMuscleInput =
  | Pick<Routine, 'slots'>
  | { exercises: RoutineExerciseSetsLike[] };

function roundSets(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function addCredit(
  totals: Partial<Record<MuscleSlug, number>>,
  muscle: MuscleSlug,
  amount: number,
): void {
  if (amount <= 0) return;
  totals[muscle] = roundSets((totals[muscle] ?? 0) + amount);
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
  const totals: Partial<Record<MuscleSlug, number>> = {};

  const entries: Array<{ exerciseId: string; workingSets: number }> =
    'slots' in routine
      ? routine.slots.map((slot) => ({
          exerciseId: slot.exerciseId,
          workingSets: Math.max(0, slot.sets),
        }))
      : routine.exercises.map((ex) => ({
          exerciseId: ex.exerciseId,
          workingSets: ex.sets.filter((s) => s.phase !== 'warmup').length,
        }));

  for (const entry of entries) {
    if (entry.workingSets <= 0) continue;
    const exercise = catalogById.get(entry.exerciseId);
    if (!exercise) continue;

    addCredit(totals, exercise.primaryMuscle, entry.workingSets);

    const seenSecondary = new Set<MuscleSlug>([exercise.primaryMuscle]);
    for (const secondary of exercise.secondaryMuscles) {
      if (seenSecondary.has(secondary)) continue;
      seenSecondary.add(secondary);
      addCredit(totals, secondary, entry.workingSets * secondaryWeight);
    }
  }

  return totals;
}
