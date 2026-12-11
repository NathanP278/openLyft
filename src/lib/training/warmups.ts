import { snapToEquipment } from '@/lib/training/plates';

export interface WarmupRampStep {
  weightKg: number;
  reps: number;
}

const RAMP_PRESETS: ReadonlyArray<{ pct: number; reps: number }> = [
  { pct: 0.45, reps: 8 },
  { pct: 0.65, reps: 5 },
  { pct: 0.8, reps: 3 },
  { pct: 0.9, reps: 1 },
];

/**
 * Generates a strictly ascending warmup ramp below `workWeightKg`,
 * snapped cleanly to the exercise's machine pin stack or plate step.
 */
export function generateWarmupRamp(
  workWeightKg: number,
  barKg: number,
  opts?: {
    stackWeights?: number[] | null;
    dumbbellRack?: number[] | null;
    plateStepKg?: number;
  },
): WarmupRampStep[] {
  if (!Number.isFinite(workWeightKg) || workWeightKg <= 0) return [];
  const floor = Math.max(0, Number.isFinite(barKg) ? barKg : 0);
  if (workWeightKg <= floor) return [];

  const steps: WarmupRampStep[] = [];
  const seen = new Set<number>();

  if (floor > 0 && floor < workWeightKg * 0.85 && !opts?.stackWeights?.length) {
    steps.push({ weightKg: floor, reps: 10 });
    seen.add(floor);
  }

  for (const preset of RAMP_PRESETS) {
    const raw = Math.max(floor, workWeightKg * preset.pct);
    const snapped = snapToEquipment(raw, {
      direction: 'down',
      stackWeights: opts?.stackWeights,
      dumbbellRack: opts?.dumbbellRack,
      stepKg: opts?.plateStepKg ?? 2.5,
    });
    if (snapped < floor || snapped >= workWeightKg || seen.has(snapped)) continue;
    seen.add(snapped);
    steps.push({ weightKg: snapped, reps: preset.reps });
  }

  return steps.sort((a, b) => a.weightKg - b.weightKg);
}
