'use client';

import React, { useMemo } from 'react';
import { Disc, TrendingUp } from 'lucide-react';
import { nextPrescription } from '@/lib/training/progression';
import {
  DEFAULT_KG_PLATE_PAIRS,
  formatPlatesCondensed,
  solvePlates,
} from '@/lib/training/plates';
import { formatWeight, type WeightUnit } from '@/lib/units';
import type { EquipmentKind, ExerciseConfig, GymProfile } from '@/types/exercise';
import type { RoutineSlot, WorkoutSession } from '@/types/workout';

export interface ExerciseContextStripProps {
  exerciseId: string;
  exerciseName: string;
  equipment?: EquipmentKind;
  setCount: number;
  currentWeightKg: number | null;
  unit: WeightUnit;
  history: WorkoutSession[];
  config?: ExerciseConfig | null;
  gym?: GymProfile | null;
  showProgression: boolean;
  showEquipmentMath: boolean;
  onApplyTargetWeight?: (weightKg: number) => void;
}

export function ExerciseContextStrip({
  exerciseId,
  exerciseName,
  equipment,
  setCount,
  currentWeightKg,
  unit,
  history,
  config,
  gym,
  showProgression,
  showEquipmentMath,
  onApplyTargetWeight,
}: ExerciseContextStripProps) {
  const prescription = useMemo(() => {
    if (!showProgression) return null;
    const effectiveCfg: ExerciseConfig = config ?? {
      id: exerciseId,
      progression: { policy: 'double', stepKg: 2.5, repsMin: 8, repsMax: 12 },
      updatedAt: 0,
    };
    const slot: RoutineSlot = {
      id: exerciseId,
      exerciseId,
      nameSnapshot: exerciseName,
      sets: Math.max(1, setCount),
      repsMin: effectiveCfg.progression?.repsMin ?? 8,
      repsMax: effectiveCfg.progression?.repsMax ?? 12,
    };
    return nextPrescription(history, effectiveCfg, slot, gym);
  }, [showProgression, config, exerciseId, exerciseName, setCount, history, gym]);

  const plateSummary = useMemo(() => {
    if (!showEquipmentMath) return null;
    const loadKind = config?.loadKind ?? (equipment === 'barbell' || equipment === 'ez-bar' || equipment === 'trap-bar' || equipment === 'smith' || !equipment ? 'pairs' : 'none');
    if (loadKind === 'none') return null;

    const targetKg = currentWeightKg ?? prescription?.weightKg ?? null;
    if (!targetKg || targetKg <= 0) return null;

    const barKg =
      config?.barKg ??
      (equipment === 'ez-bar'
        ? (gym?.barDefaultsKg.ezBar ?? 10)
        : equipment === 'trap-bar'
          ? (gym?.barDefaultsKg.trapBar ?? 25)
          : equipment === 'smith'
            ? (gym?.barDefaultsKg.smith ?? 15)
            : (gym?.barDefaultsKg.barbell ?? 20));
    const inventory = gym?.platePairs ?? DEFAULT_KG_PLATE_PAIRS;
    const solved = solvePlates(targetKg, barKg, inventory, loadKind);
    return formatPlatesCondensed(solved.perSide);
  }, [showEquipmentMath, config, equipment, currentWeightKg, prescription, gym]);

  if (!showProgression && !showEquipmentMath) return null;
  if (!prescription && !plateSummary) return null;

  return (
    <div
      data-testid="exercise-context-strip"
      className="surface-glass-pill rounded-2xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
    >
      {prescription ? (
        <div className="flex items-center gap-1.5 min-w-0">
          <TrendingUp
            className={`w-3.5 h-3.5 shrink-0 ${prescription.isDeload ? 'text-amber-400' : 'text-cobalt'}`}
            aria-hidden="true"
          />
          <span className="font-semibold text-foreground tabular-nums truncate">
            {prescription.weightKg != null
              ? `${formatWeight(prescription.weightKg, unit)} × ${prescription.reps}`
              : `${prescription.reps} reps`}
          </span>
          <span className="text-muted-foreground truncate">· {prescription.why}</span>
          {onApplyTargetWeight && prescription.weightKg != null ? (
            <button
              type="button"
              onClick={() => onApplyTargetWeight(prescription.weightKg!)}
              className="ml-1 px-2 py-0.5 rounded-full liquid-pill-primary text-[10px] font-semibold shrink-0"
            >
              Apply
            </button>
          ) : null}
        </div>
      ) : null}

      {plateSummary ? (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground tabular-nums shrink-0">
          <Disc className="w-3 h-3 text-cobalt" aria-hidden="true" />
          <span>/side: {plateSummary}</span>
        </span>
      ) : null}
    </div>
  );
}
