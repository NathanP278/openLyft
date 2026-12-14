import { nextPrescription } from '@/lib/training/progression';
import { effectiveSetWeightAndReps } from '@/lib/training/effort';
import { computeRoutineMuscleLoad } from '@/lib/routines/routine-muscle-map';
import { MUSCLE_METADATA } from '@/lib/muscles/muscles';
import { formatWeight, type WeightUnit } from '@/lib/units';
import type { CatalogExercise, ExerciseConfig, GymProfile, MuscleSlug } from '@/types/exercise';
import type { Routine, WorkoutSession } from '@/types/workout';

export type CoachCueKind = 'up_weight' | 'adjust_reps' | 'deload' | 'hold';

export interface RoutineSlotCoachCue {
  slotId: string;
  exerciseId: string;
  kind: CoachCueKind;
  label: string;
  targetWeightKg: number | null;
  targetReps: number;
  hasHistory: boolean;
  repDirection?: 'up' | 'down';
}

export interface RoutineGoalChip {
  slug: MuscleSlug;
  label: string;
  routineSets: number;
  weeklyTarget: number;
}

function findLatestWorkingSnapshot(
  exerciseId: string,
  sessions: WorkoutSession[],
): { weightKg: number | null; minReps: number | null } {
  const ordered = [...sessions].sort((a, b) => b.finishedAt - a.finishedAt);
  for (const session of ordered) {
    if (session.isDeload) continue;
    const matches = session.exercises.filter((e) => e.exerciseId === exerciseId);
    if (matches.length === 0) continue;
    let topWeight: number | null = null;
    let minReps: number | null = null;
    for (const match of matches) {
      for (const s of match.sets) {
        // Match nextPrescription's raw logged weight (un-doubled even for dbLoad='each')
        const eff = effectiveSetWeightAndReps(s);
        if (!eff) continue;
        if (topWeight === null || eff.weightKg > topWeight) topWeight = eff.weightKg;
        if (minReps === null || eff.reps < minReps) minReps = eff.reps;
      }
    }
    if (topWeight !== null || minReps !== null) {
      return { weightKg: topWeight, minReps };
    }
  }
  return { weightKg: null, minReps: null };
}

export function computeRoutineSlotCues(
  routine: Routine,
  sessions: WorkoutSession[],
  configsById: Map<string, ExerciseConfig>,
  catalogById: Map<string, CatalogExercise>,
  unit: WeightUnit = 'kg',
  gym: GymProfile | null = null,
): RoutineSlotCoachCue[] {
  return routine.slots.map((slot) => {
    const savedConfig = configsById.get(slot.exerciseId);
    const repsMin = Math.max(1, slot.repsMin ?? 8);
    const repsMax = Math.max(repsMin, slot.repsMax ?? Math.max(repsMin, 12));

    const meta = catalogById.get(slot.exerciseId);
    const isAssisted = Boolean(
      savedConfig?.assisted ?? (meta?.assisted || meta?.bodyweightMode === 'assisted'),
    );
    const effectiveConfig: ExerciseConfig = savedConfig?.progression
      ? { ...savedConfig, assisted: isAssisted }
      : {
          ...(savedConfig ?? { id: slot.exerciseId, updatedAt: 0 }),
          id: slot.exerciseId,
          assisted: isAssisted,
          progression: {
            policy: 'double',
            stepKg: 2.5,
            repsMin,
            repsMax,
          },
          updatedAt: savedConfig?.updatedAt ?? 0,
        };

    const prescription = nextPrescription(sessions, effectiveConfig, slot, gym, {
      equipment: meta?.equipment,
      unit,
    });
    const prev = findLatestWorkingSnapshot(slot.exerciseId, sessions);
    const hasHistory = prev.weightKg !== null || prev.minReps !== null;

    let kind: CoachCueKind = 'hold';
    let label = 'Hold';
    let repDirection: 'up' | 'down' | undefined;

    const formatTargetWeight = (kg: number) =>
      isAssisted ? `-${formatWeight(kg, unit)}` : formatWeight(kg, unit);

    if (effectiveConfig.progression?.policy !== 'off') {
      const weightMovedHarder =
        prescription.weightKg != null &&
        prev.weightKg != null &&
        (isAssisted
          ? prescription.weightKg < prev.weightKg - 0.01
          : prescription.weightKg > prev.weightKg + 0.01);
      const weightMovedEasier =
        prescription.weightKg != null &&
        prev.weightKg != null &&
        (isAssisted
          ? prescription.weightKg > prev.weightKg + 0.01
          : prescription.weightKg < prev.weightKg - 0.01);

      if (prescription.isDeload || weightMovedEasier) {
        kind = 'deload';
        label =
          prescription.weightKg != null
            ? `↘ Deload · ${formatTargetWeight(prescription.weightKg)}`
            : '↘ Deload';
      } else if (weightMovedHarder) {
        kind = 'up_weight';
        label = isAssisted
          ? `↗ Less Assist · ${formatTargetWeight(prescription.weightKg!)}`
          : `↗ Weight · ${formatTargetWeight(prescription.weightKg!)}`;
      } else if (prev.minReps != null && prescription.reps !== prev.minReps) {
        kind = 'adjust_reps';
        repDirection = prescription.reps < prev.minReps ? 'down' : 'up';
        label =
          repDirection === 'down'
            ? `↘ Reps · ${prescription.reps}`
            : `↗ Reps · ${prescription.reps}`;
      }
    }

    return {
      slotId: slot.id,
      exerciseId: slot.exerciseId,
      kind,
      label,
      targetWeightKg: prescription.weightKg,
      targetReps: prescription.reps,
      hasHistory,
      repDirection,
    };
  });
}

export function computeRoutineGoalChips(
  routine: Routine,
  catalogById: Map<string, CatalogExercise>,
  weeklyGoals: Partial<Record<MuscleSlug, number>> = {},
): RoutineGoalChip[] {
  const load = computeRoutineMuscleLoad(routine, catalogById);
  return (Object.entries(load) as Array<[MuscleSlug, number]>)
    .filter(([, sets]) => sets > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([slug, sets]) => ({
      slug,
      label: MUSCLE_METADATA[slug].label,
      routineSets: Math.round(sets * 10) / 10,
      weeklyTarget: weeklyGoals[slug] ?? MUSCLE_METADATA[slug].weeklyTargetSets,
    }));
}
