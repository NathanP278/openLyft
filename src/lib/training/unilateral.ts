import type { CatalogExercise, ExerciseConfig } from '@/types/exercise';
import type { SideSetData, WeightOrigin, WorkoutExercise } from '@/types/workout';

export const SINGLE_SIDE_NAME_RE =
  /\b(?:single[- ]?(?:arm|leg|hand|side)|one[- ]?(?:arm|leg|hand|side)|unilateral|bulgarian|split squats?|lunges?|step[- ]?ups?|side planks?|suitcase|concentration curls?|kickbacks?|bayesian|pistol|shrimp|cossack|archer|meadows rows?|kroc rows?|lateral neck|side[- ]?lying.*neck)\b/i;

export function resolveIsUnilateral(
  catalogEx?: Pick<CatalogExercise, 'name' | 'eachSideDefault'> | null,
  config?: Pick<ExerciseConfig, 'eachSide'> | null,
): boolean {
  if (typeof config?.eachSide === 'boolean') return config.eachSide;
  if (catalogEx?.eachSideDefault === true) return true;
  if (catalogEx?.name && SINGLE_SIDE_NAME_RE.test(catalogEx.name)) return true;
  return false;
}

export function buildUnilateralSides(
  weightKg: number | null,
  reps: number | null,
  durationSec: number | null,
  origin: WeightOrigin,
): { L: SideSetData; R: SideSetData } {
  const side: SideSetData = {
    weightKg,
    reps,
    durationSec,
    done: false,
    weightOrigin: origin,
  };
  return { L: { ...side }, R: { ...side } };
}

export function convertExerciseUnilateral(
  exercise: WorkoutExercise,
  enableUnilateral: boolean,
): WorkoutExercise {
  return {
    ...exercise,
    sets: exercise.sets.map((s) => {
      if (s.done || s.halfDone) return s;

      if (enableUnilateral) {
        if (s.sides) return s;
        return {
          ...s,
          weightKg: null,
          reps: null,
          durationSec: null,
          sides: buildUnilateralSides(
            s.weightKg ?? null,
            s.reps ?? null,
            s.durationSec ?? null,
            s.weightOrigin ?? 'plan',
          ),
        };
      }

      if (!s.sides) return s;
      return {
        ...s,
        weightKg: s.sides.L.weightKg ?? s.sides.R.weightKg ?? null,
        reps: s.sides.L.reps ?? s.sides.R.reps ?? null,
        durationSec: s.sides.L.durationSec ?? s.sides.R.durationSec ?? null,
        rir: s.sides.L.rir ?? s.sides.R.rir ?? s.rir,
        weightOrigin: s.sides.L.weightOrigin ?? s.sides.R.weightOrigin ?? s.weightOrigin,
        sides: null,
        halfDone: false,
      };
    }),
  };
}
