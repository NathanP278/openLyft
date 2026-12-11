import { effectiveSetWeightAndReps, rirToRpe } from '@/lib/training/effort';
import { snapToEquipment } from '@/lib/training/plates';
import type {
  ExerciseConfig,
  GymProfile,
  WaveBlockConfig,
} from '@/types/exercise';
import type { RoutineSlot, WorkoutSession, WorkoutSet } from '@/types/workout';

export interface WaveSetPrescription {
  weightKg: number;
  reps: number;
  amrap?: boolean;
}

export interface PrescriptionResult {
  weightKg: number | null;
  reps: number;
  sets: number;
  isDeload: boolean;
  why: string;
  nextStepLabel?: string;
  waveWeek?: number;
  waveSets?: WaveSetPrescription[];
}

interface SessionWorkingSnapshot {
  finishedAt: number;
  sets: Array<{ weightKg: number; reps: number; rir: number | null }>;
  failedZeroRepCount: number;
}

function resolveEquipmentSnapOpts(
  config: ExerciseConfig,
  gym?: GymProfile | null,
  stepKg = 2.5,
) {
  const stackWeights =
    config.stackWeightsKg ??
    gym?.machineStacksKg?.[config.id] ??
    null;
  const dumbbellRack =
    gym?.dumbbellRackKg && gym.dumbbellRackKg.length > 0
      ? gym.dumbbellRackKg
      : null;
  return { stackWeights, dumbbellRack, stepKg };
}

function extractExerciseHistory(
  history: WorkoutSession[],
  exerciseId: string,
): SessionWorkingSnapshot[] {
  const snapshots: SessionWorkingSnapshot[] = [];
  const ordered = [...history].sort((a, b) => b.finishedAt - a.finishedAt);

  for (const session of ordered) {
    if (session.isDeload) continue;
    const match = session.exercises.find((e) => e.exerciseId === exerciseId);
    if (!match) continue;

    const validSets: Array<{ weightKg: number; reps: number; rir: number | null }> = [];
    let failedZeroRepCount = 0;

    for (const s of match.sets as WorkoutSet[]) {
      if (!s.done || s.phase === 'warmup') continue;
      const eff = effectiveSetWeightAndReps(s);
      if (eff) {
        validSets.push(eff);
      } else if ((s.reps === 0 || (s.sides && Math.min(s.sides.L.reps ?? 0, s.sides.R.reps ?? 0) === 0))) {
        failedZeroRepCount += 1;
      }
    }

    if (validSets.length > 0 || failedZeroRepCount > 0) {
      snapshots.push({
        finishedAt: session.finishedAt,
        sets: validSets,
        failedZeroRepCount,
      });
    }
  }

  return snapshots;
}

function hasEffortCapViolation(
  sets: Array<{ rir: number | null }>,
  maxRpe?: number | null,
  minRir?: number | null,
): string | null {
  for (const s of sets) {
    if (s.rir === null || s.rir === undefined) continue;
    if (maxRpe != null && rirToRpe(s.rir) > maxRpe) {
      return `Hold · hit RPE ${maxRpe} cap`;
    }
    if (minRir != null && s.rir < minRir) {
      return `Hold · hit RIR ${minRir} cap`;
    }
  }
  return null;
}

function applyLoadBump(
  baseWeightKg: number,
  stepKg: number,
  assisted: boolean,
  snapOpts: ReturnType<typeof resolveEquipmentSnapOpts>,
): number {
  const raw = assisted
    ? Math.max(0, baseWeightKg - stepKg)
    : baseWeightKg + stepKg;
  return snapToEquipment(raw, {
    ...snapOpts,
    direction: assisted ? 'down' : 'up',
  });
}

function applyDeload(
  baseWeightKg: number,
  deloadPct: number,
  assisted: boolean,
  snapOpts: ReturnType<typeof resolveEquipmentSnapOpts>,
): number {
  const pct = Math.max(0.05, Math.min(0.5, deloadPct));
  const raw = assisted
    ? baseWeightKg * (1 + pct)
    : Math.max(0, baseWeightKg * (1 - pct));
  return snapToEquipment(raw, {
    ...snapOpts,
    direction: assisted ? 'up' : 'down',
  });
}

function countConsecutiveFailures(
  snapshots: SessionWorkingSnapshot[],
  requiredSets: number,
  targetReps: number,
): number {
  let count = 0;
  for (const snap of snapshots) {
    const passed =
      snap.failedZeroRepCount === 0 &&
      snap.sets.length >= requiredSets &&
      snap.sets.every((s) => s.reps >= targetReps);
    if (passed) break;
    count += 1;
  }
  return count;
}

/**
 * Pure stateless %TM wave block evaluator (e.g. 5/3/1 multi-week waves).
 */
export function evaluateWaveBlock(
  wave: WaveBlockConfig,
  completedSessionsCount: number,
  gym?: GymProfile | null,
  opts?: { stackWeights?: number[] | null; stepKg?: number },
): PrescriptionResult {
  const weeks = wave.weeks;
  if (!weeks || weeks.length === 0) {
    return {
      weightKg: wave.trainingMaxKg,
      reps: 5,
      sets: 3,
      isDeload: false,
      why: 'Empty wave block',
    };
  }

  const offset = Math.max(0, completedSessionsCount - (wave.startSessionCount ?? 0));
  const cycleIndex = Math.floor(offset / weeks.length);
  const weekIndex = offset % weeks.length;
  const activeWeek = weeks[weekIndex];
  const tmBump = wave.tmBumpKg ?? 2.5;
  const effectiveTm = Math.max(0, wave.trainingMaxKg + cycleIndex * tmBump);

  const snapOpts = {
    stackWeights: opts?.stackWeights ?? null,
    dumbbellRack: gym?.dumbbellRackKg ?? null,
    stepKg: opts?.stepKg ?? 2.5,
  };

  const waveSets: WaveSetPrescription[] = activeWeek.sets.map((s) => ({
    weightKg: snapToEquipment(effectiveTm * s.pctTm, { ...snapOpts, direction: 'nearest' }),
    reps: s.reps,
    amrap: s.amrap,
  }));

  const topSet = waveSets[waveSets.length - 1];
  const topPct = Math.round(activeWeek.sets[activeWeek.sets.length - 1].pctTm * 100);
  const label = activeWeek.label ? ` (${activeWeek.label})` : '';

  return {
    weightKg: topSet?.weightKg ?? effectiveTm,
    reps: topSet?.reps ?? 5,
    sets: waveSets.length,
    isDeload: Boolean(activeWeek.isDeload),
    waveWeek: weekIndex + 1,
    waveSets,
    why: activeWeek.isDeload
      ? `Wave Deload W${weekIndex + 1}${label} · ${topPct}% TM`
      : `Wave W${weekIndex + 1}${label} · ${topPct}% of ${effectiveTm} kg TM`,
  };
}

/**
 * Pure stateless progression engine. Computes the next target strictly from
 * workout history, ExerciseConfig, RoutineSlot, and optional GymProfile.
 */
export function nextPrescription(
  history: WorkoutSession[],
  config: ExerciseConfig,
  slot: RoutineSlot,
  gym?: GymProfile | null,
): PrescriptionResult {
  const rule = config.progression ?? { policy: 'off' as const };
  const targetSets = Math.max(1, slot.sets);
  const repsMin = Math.max(1, rule.repsMin ?? slot.repsMin ?? 8);
  const repsMax = Math.max(repsMin, rule.repsMax ?? slot.repsMax ?? repsMin);
  const stepKg = rule.stepKg ?? 2.5;
  const deloadPct = rule.deloadPct ?? 0.1;
  const assisted = Boolean(config.assisted);
  const snapOpts = resolveEquipmentSnapOpts(config, gym, stepKg);

  const snapshots = extractExerciseHistory(history, slot.exerciseId);

  if (rule.policy === 'wave' && rule.wave) {
    return evaluateWaveBlock(rule.wave, snapshots.length, gym, {
      stackWeights: snapOpts.stackWeights,
      stepKg,
    });
  }

  const latest = snapshots[0];
  const fallbackWeight = slot.targetWeightKg ?? null;

  if (!latest || latest.sets.length === 0) {
    return {
      weightKg: fallbackWeight,
      reps: repsMin,
      sets: targetSets,
      isDeload: false,
      why: fallbackWeight != null ? `Planned target · ${fallbackWeight} kg` : 'Establish baseline',
    };
  }

  const lastWeight = latest.sets.reduce((m, s) => Math.max(m, s.weightKg), 0);
  const minRepsHit = latest.sets.reduce((m, s) => Math.min(m, s.reps), Infinity);

  if (rule.policy === 'off') {
    return {
      weightKg: lastWeight,
      reps: repsMin,
      sets: targetSets,
      isDeload: false,
      why: `Repeat last · ${lastWeight} kg`,
    };
  }

  const capReason = hasEffortCapViolation(latest.sets, rule.maxRpe, rule.minRir);
  const allSetsDone = latest.failedZeroRepCount === 0 && latest.sets.length >= targetSets;

  if (rule.policy === 'greyskull') {
    const passed = allSetsDone && minRepsHit >= repsMin;
    if (passed) {
      if (capReason) {
        return { weightKg: lastWeight, reps: repsMin, sets: targetSets, isDeload: false, why: capReason };
      }
      const amrapReps = latest.sets[latest.sets.length - 1].reps;
      const doubleJump = amrapReps >= repsMin * 2;
      const jump = doubleJump ? stepKg * 2 : stepKg;
      const nextWeight = applyLoadBump(lastWeight, jump, assisted, snapOpts);
      return {
        weightKg: nextWeight,
        reps: repsMin,
        sets: targetSets,
        isDeload: false,
        why: doubleJump
          ? `AMRAP ${amrapReps} reps (≥2× target) · ${assisted ? '-' : '+'}${jump} kg`
          : `Hit all ${targetSets}×${repsMin} · ${assisted ? '-' : '+'}${jump} kg`,
      };
    }

    const fails = countConsecutiveFailures(snapshots, targetSets, repsMin);
    if (fails >= (rule.stallThreshold ?? 1)) {
      const deloadWeight = applyDeload(lastWeight, deloadPct, assisted, snapOpts);
      return {
        weightKg: deloadWeight,
        reps: repsMin,
        sets: targetSets,
        isDeload: true,
        why: `Greyskull reset (${Math.round(deloadPct * 100)}% deload)`,
      };
    }
    return { weightKg: lastWeight, reps: repsMin, sets: targetSets, isDeload: false, why: 'Hold load & retry' };
  }

  if (rule.policy === 'linear') {
    const passed = allSetsDone && minRepsHit >= repsMax;
    if (passed) {
      if (capReason) {
        return { weightKg: lastWeight, reps: repsMax, sets: targetSets, isDeload: false, why: capReason };
      }
      const nextWeight = applyLoadBump(lastWeight, stepKg, assisted, snapOpts);
      return {
        weightKg: nextWeight,
        reps: repsMax,
        sets: targetSets,
        isDeload: false,
        why: `Hit ${targetSets}×${repsMax} · ${assisted ? '-' : '+'}${stepKg} kg`,
      };
    }

    const fails = countConsecutiveFailures(snapshots, targetSets, repsMax);
    if (fails >= (rule.stallThreshold ?? 3)) {
      const deloadWeight = applyDeload(lastWeight, deloadPct, assisted, snapOpts);
      return {
        weightKg: deloadWeight,
        reps: repsMax,
        sets: targetSets,
        isDeload: true,
        why: `Stalled ${fails}× · ${Math.round(deloadPct * 100)}% deload`,
      };
    }
    return { weightKg: lastWeight, reps: repsMax, sets: targetSets, isDeload: false, why: `Repeat ${lastWeight} kg` };
  }

  // Double & Volume policies
  const setsMin = Math.max(1, rule.setsMin ?? targetSets);
  const setsMax = Math.max(setsMin, rule.setsMax ?? targetSets);
  const currentSetCount = Math.max(setsMin, Math.min(setsMax, latest.sets.length));

  if (allSetsDone && minRepsHit >= repsMax) {
    if (rule.policy === 'volume' && currentSetCount < setsMax) {
      return {
        weightKg: lastWeight,
        reps: repsMin,
        sets: currentSetCount + 1,
        isDeload: false,
        why: `Hit ${currentSetCount}×${repsMax} · +1 set (${currentSetCount + 1}×${repsMin})`,
      };
    }

    if (capReason) {
      return {
        weightKg: lastWeight,
        reps: repsMax,
        sets: rule.policy === 'volume' ? currentSetCount : targetSets,
        isDeload: false,
        why: capReason,
      };
    }

    const nextWeight = applyLoadBump(lastWeight, stepKg, assisted, snapOpts);
    return {
      weightKg: nextWeight,
      reps: repsMin,
      sets: rule.policy === 'volume' ? setsMin : targetSets,
      isDeload: false,
      why: `Topped ${repsMax} reps · ${assisted ? '-' : '+'}${stepKg} kg → ${repsMin} reps`,
    };
  }

  const fails = countConsecutiveFailures(snapshots, targetSets, repsMin);
  if (fails >= (rule.stallThreshold ?? 3)) {
    const deloadWeight = applyDeload(lastWeight, deloadPct, assisted, snapOpts);
    return {
      weightKg: deloadWeight,
      reps: repsMin,
      sets: targetSets,
      isDeload: true,
      why: `Stalled ${fails}× · ${Math.round(deloadPct * 100)}% deload`,
    };
  }

  const nextReps = Math.min(repsMax, Math.max(repsMin, minRepsHit + 1));
  return {
    weightKg: lastWeight,
    reps: nextReps,
    sets: rule.policy === 'volume' ? currentSetCount : targetSets,
    isDeload: false,
    why: `Climb reps → ${nextReps} @ ${lastWeight} kg`,
  };
}
