'use client';

import React, { useMemo } from 'react';
import { Disc, TrendingUp } from 'lucide-react';
import { nextPrescription } from '@/lib/training/progression';
import {
  DEFAULT_KG_PLATE_PAIRS,
  formatPlateDelta,
  formatPlatesCondensed,
  solvePlates,
} from '@/lib/training/plates';
import { formatWeight, kgToLb, type WeightUnit } from '@/lib/units';
import type { EquipmentKind, ExerciseConfig, GymProfile } from '@/types/exercise';
import type { RoutineSlot, WorkoutSession } from '@/types/workout';

export interface ExerciseContextStripProps {
  exerciseId: string;
  exerciseName: string;
  equipment?: EquipmentKind;
  assisted?: boolean;
  setCount: number;
  currentWeightKg: number | null;
  prevWeightKg?: number | null;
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
  assisted,
  setCount,
  currentWeightKg,
  prevWeightKg,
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
    const effectiveCfg: ExerciseConfig = {
      ...(config ?? { id: exerciseId, updatedAt: 0 }),
      id: exerciseId,
      assisted: config?.assisted ?? assisted ?? false,
      progression: config?.progression ?? {
        policy: 'double',
        stepKg: 2.5,
        repsMin: 8,
        repsMax: 12,
      },
    };
    const slot: RoutineSlot = {
      id: exerciseId,
      exerciseId,
      nameSnapshot: exerciseName,
      sets: Math.max(1, setCount),
      repsMin: effectiveCfg.progression?.repsMin ?? 8,
      repsMax: effectiveCfg.progression?.repsMax ?? 12,
    };
    const raw = nextPrescription(history, effectiveCfg, slot, gym, { equipment, unit });
    if (
      raw &&
      !effectiveCfg.assisted &&
      raw.weightKg != null &&
      raw.weightKg <= 0
    ) {
      return null;
    }
    return raw;
  }, [showProgression, config, assisted, exerciseId, exerciseName, setCount, history, gym, equipment, unit]);

  const equipmentReadout = useMemo(() => {
    if (!showEquipmentMath) return null;
    const targetKg = currentWeightKg ?? prescription?.weightKg ?? null;
    if (!targetKg || targetKg <= 0) return null;

    // 1. Machine pin stack readout ("Pin #3")
    const stack = config?.stackWeightsKg ?? gym?.machineStacksKg?.[exerciseId] ?? null;
    if (stack && stack.length > 0) {
      const sorted = [...stack].sort((a, b) => a - b);
      const pinIdx = sorted.findIndex((w) => Math.abs(w - targetKg) < 0.25);
      if (pinIdx >= 0) {
        return `Pin #${pinIdx + 1}`;
      }
      return null;
    }

    // 2. Plate solver (converting kg -> lb when gym plate inventory is in lb)
    if (gym?.hasPlates === false) return null;
    const isPlateLoaded =
      equipment === 'barbell' ||
      equipment === 'ez-bar' ||
      equipment === 'trap-bar' ||
      equipment === 'smith' ||
      !equipment;
    const loadKind = config?.loadKind ?? (isPlateLoaded ? 'pairs' : 'none');
    if (loadKind === 'none') return null;

    const barKg =
      config?.barKg ??
      (equipment === 'ez-bar'
        ? (gym?.barDefaultsKg.ezBar ?? 10)
        : equipment === 'trap-bar'
          ? (gym?.barDefaultsKg.trapBar ?? 25)
          : equipment === 'smith'
            ? (gym?.barDefaultsKg.smith ?? 15)
            : (gym?.barDefaultsKg.barbell ?? 20));
    const plateUnit: WeightUnit = gym?.plateUnit ?? 'kg';
    const inventory = gym?.platePairs ?? DEFAULT_KG_PLATE_PAIRS;

    const solveTarget = plateUnit === 'lb' ? kgToLb(targetKg) : targetKg;
    const solveBar = plateUnit === 'lb' ? kgToLb(barKg) : barKg;
    const solved = solvePlates(solveTarget, solveBar, inventory, loadKind);
    const prefix = loadKind === 'single' ? 'Plates' : `${plateUnit}/side`;
    const baseText = `${prefix}: ${formatPlatesCondensed(solved.perSide)}`;

    if (prevWeightKg && prevWeightKg > 0 && Math.abs(prevWeightKg - targetKg) > 0.1) {
      const prevSolved = solvePlates(
        plateUnit === 'lb' ? kgToLb(prevWeightKg) : prevWeightKg,
        solveBar,
        inventory,
        loadKind,
      );
      const deltaText = formatPlateDelta(prevSolved.perSide, solved.perSide);
      if (deltaText !== 'Same plates') {
        return `${baseText} (${deltaText})`;
      }
    }

    return baseText;
  }, [showEquipmentMath, config, gym, exerciseId, equipment, currentWeightKg, prevWeightKg, prescription]);

  if (!showProgression && !showEquipmentMath) return null;
  if (!prescription && !equipmentReadout) return null;

  return (
    <div
      data-testid="exercise-context-strip"
      className="bg-surface-sub border border-border rounded-lg px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs"
    >
      {prescription ? (
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 min-w-0">
          <TrendingUp
            className={`w-3.5 h-3.5 shrink-0 ${prescription.isDeload ? 'text-amber' : 'text-cobalt'}`}
            aria-hidden="true"
          />
          <span className="font-semibold text-foreground tabular-nums whitespace-nowrap">
            {prescription.weightKg != null
              ? `${
                  config?.assisted || assisted
                    ? `-${formatWeight(prescription.weightKg, unit)}`
                    : equipment === 'bodyweight'
                      ? `+${formatWeight(prescription.weightKg, unit)}`
                      : formatWeight(prescription.weightKg, unit)
                } × ${prescription.reps}`
              : `${prescription.reps} reps`}
          </span>
          <span className="text-muted-foreground">· {prescription.why}</span>
          {onApplyTargetWeight && prescription.weightKg != null ? (
            <button
              type="button"
              onClick={() => onApplyTargetWeight(prescription.weightKg!)}
              className="touch-target ml-1 px-2.5 py-1 rounded-md liquid-pill-primary text-[11px] font-semibold shrink-0"
            >
              Apply
            </button>
          ) : null}
        </div>
      ) : null}

      {equipmentReadout ? (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground tabular-nums shrink-0">
          <Disc className="w-3 h-3 text-cobalt" aria-hidden="true" />
          <span>{equipmentReadout}</span>
        </span>
      ) : null}
    </div>
  );
}
