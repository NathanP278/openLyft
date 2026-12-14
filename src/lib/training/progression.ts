import { effectiveSetWeightAndReps, rirToRpe } from '@/lib/training/effort';
import { snapToEquipment } from '@/lib/training/plates';
import { formatWeight, type WeightUnit } from '@/lib/units';
import type {
  EquipmentKind,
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

export interface ProgressionOptions {
  equipment?: EquipmentKind;
  unit?: WeightUnit;
}

interface SessionWorkingSnapshot {
  finishedAt: number;
  sets: Array<{ weightKg: number; reps: number; rir: number | null }>;
  failedZeroRepCount: number;
  maxAttemptedWeightKg: number;
}

function resolveEquipmentSnapOpts(
  config: ExerciseConfig,
  gym?: GymProfile | null,
  stepKg = 2.5,
  equipment?: EquipmentKind,
) {
  const stackWeights =
    config.stackWeightsKg ??
    gym?.machineStacksKg?.[config.id] ??
    null;
  const isDumbbell = equipment === 'dumbbell' || config.dbLoad != null;
  const dumbbellRack =
    isDumbbell && gym?.dumbbellRackKg && gym.dumbbellRackKg.length > 0
      ? gym.dumbbellRackKg
      : null;
  return { stackWeights, dumbbellRack, stepKg };
}

interface IndexedProgressionHistory {
  len: number;
  first: WorkoutSession | undefined;
  last: WorkoutSession | undefined;
  byExercise: Map<string, SessionWorkingSnapshot[]>;
}

const progressionHistoryCache = new WeakMap<WorkoutSession[], IndexedProgressionHistory>();

function getIndexedProgressionHistory(history: WorkoutSession[]): IndexedProgressionHistory {
  const len = history.length;
  const first = len > 0 ? history[0] : undefined;
  const last = len > 0 ? history[len - 1] : undefined;
  const cached = progressionHistoryCache.get(history);
  if (cached && cached.len === len && cached.first === first && cached.last === last) {
    return cached;
  }

  const ordered = history.slice().sort((a, b) => b.finishedAt - a.finishedAt);
  const byExercise = new Map<string, SessionWorkingSnapshot[]>();

  for (let i = 0; i < ordered.length; i++) {
    const session = ordered[i];
    if (session.isDeload) continue;
    const exercises = session.exercises;
    const seenInSession = new Set<string>();
    for (let j = 0; j < exercises.length; j++) {
      const match = exercises[j];
      if (seenInSession.has(match.exerciseId)) continue;
      seenInSession.add(match.exerciseId);

      const validSets: Array<{ weightKg: number; reps: number; rir: number | null }> = [];
      let failedZeroRepCount = 0;
      let maxAttemptedWeightKg = 0;

      const sets = match.sets as WorkoutSet[];
      for (let k = 0; k < sets.length; k++) {
        const s = sets[k];
        if (!s.done || s.phase === 'warmup') continue;
        const eff = effectiveSetWeightAndReps(s);
        if (eff) {
          validSets.push(eff);
          if (eff.weightKg > maxAttemptedWeightKg) maxAttemptedWeightKg = eff.weightKg;
        } else if (
          s.reps === 0 ||
          (s.sides && Math.min(s.sides.L.reps ?? 0, s.sides.R.reps ?? 0) === 0)
        ) {
          failedZeroRepCount += 1;
          const attemptedW = s.sides
            ? Math.max(s.sides.L.weightKg ?? 0, s.sides.R.weightKg ?? 0)
            : (s.weightKg ?? 0);
          if (attemptedW > maxAttemptedWeightKg) maxAttemptedWeightKg = attemptedW;
        }
      }

      if (validSets.length > 0 || failedZeroRepCount > 0) {
        let list = byExercise.get(match.exerciseId);
        if (!list) {
          list = [];
          byExercise.set(match.exerciseId, list);
        }
        list.push({
          finishedAt: session.finishedAt,
          sets: validSets,
          failedZeroRepCount,
          maxAttemptedWeightKg,
        });
      }
    }
  }

  const built: IndexedProgressionHistory = { len, first, last, byExercise };
  progressionHistoryCache.set(history, built);
  return built;
}

function extractExerciseHistory(
  history: WorkoutSession[],
  exerciseId: string,
): SessionWorkingSnapshot[] {
  if (history.length === 0) return [];
  const indexed = getIndexedProgressionHistory(history);
  return indexed.byExercise.get(exerciseId) ?? [];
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
  opts?: {
    stackWeights?: number[] | null;
    stepKg?: number;
    equipment?: EquipmentKind;
    unit?: WeightUnit;
  },
): PrescriptionResult {
  const unit: WeightUnit = opts?.unit ?? 'kg';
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

  const isDumbbell = opts?.equipment === 'dumbbell';
  const snapOpts = {
    stackWeights: opts?.stackWeights ?? null,
    dumbbellRack: isDumbbell ? (gym?.dumbbellRackKg ?? null) : null,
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
      : `Wave W${weekIndex + 1}${label} · ${topPct}% of ${formatWeight(effectiveTm, unit)} TM`,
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
  opts?: ProgressionOptions,
): PrescriptionResult {
  const unit: WeightUnit = opts?.unit ?? 'kg';
  const rule = config.progression ?? { policy: 'off' as const };
  const targetSets = Math.max(1, slot.sets);
  const repsMin = Math.max(1, rule.repsMin ?? slot.repsMin ?? 8);
  const repsMax = Math.max(repsMin, rule.repsMax ?? slot.repsMax ?? repsMin);
  const stepKg = rule.stepKg ?? 2.5;
  const deloadPct = rule.deloadPct ?? 0.1;
  const assisted = Boolean(config.assisted);
  const snapOpts = resolveEquipmentSnapOpts(config, gym, stepKg, opts?.equipment);

  const snapshots = extractExerciseHistory(history, slot.exerciseId);

  if (rule.policy === 'wave' && rule.wave) {
    return evaluateWaveBlock(rule.wave, snapshots.length, gym, {
      stackWeights: snapOpts.stackWeights,
      stepKg,
      equipment: opts?.equipment,
      unit,
    });
  }

  const latest = snapshots[0];
  const fallbackWeight = slot.targetWeightKg ?? null;

  if (!latest || (latest.sets.length === 0 && latest.failedZeroRepCount === 0)) {
    return {
      weightKg: fallbackWeight,
      reps: repsMin,
      sets: targetSets,
      isDeload: false,
      why:
        fallbackWeight != null
          ? `Planned target · ${formatWeight(fallbackWeight, unit)}`
          : 'Establish baseline',
    };
  }

  const lastWeight = latest.maxAttemptedWeightKg;
  const minRepsHit =
    latest.sets.length > 0
      ? latest.sets.reduce((m, s) => Math.min(m, s.reps), Infinity)
      : 0;

  if (rule.policy === 'off') {
    return {
      weightKg: lastWeight,
      reps: repsMin,
      sets: targetSets,
      isDeload: false,
      why: `Repeat last · ${formatWeight(lastWeight, unit)}`,
    };
  }

  const capReason = hasEffortCapViolation(latest.sets, rule.maxRpe, rule.minRir);
  const setsMin = Math.max(1, rule.setsMin ?? targetSets);
  const setsMax = Math.max(setsMin, rule.setsMax ?? targetSets);
  const requiredSets = rule.policy === 'volume' ? setsMin : targetSets;
  const allSetsDone = latest.failedZeroRepCount === 0 && latest.sets.length >= requiredSets;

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
      const jumpFmt = formatWeight(jump, unit);
      return {
        weightKg: nextWeight,
        reps: repsMin,
        sets: targetSets,
        isDeload: false,
        why: doubleJump
          ? `AMRAP ${amrapReps} reps (≥2× target) · ${assisted ? '-' : '+'}${jumpFmt}`
          : `Hit all ${targetSets}×${repsMin} · ${assisted ? '-' : '+'}${jumpFmt}`,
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
        why: `Hit ${targetSets}×${repsMax} · ${assisted ? '-' : '+'}${formatWeight(stepKg, unit)}`,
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
    return {
      weightKg: lastWeight,
      reps: repsMax,
      sets: targetSets,
      isDeload: false,
      why: `Repeat ${formatWeight(lastWeight, unit)}`,
    };
  }

  // Double & Volume policies
  const currentSetCount = Math.max(setsMin, Math.min(setsMax, latest.sets.length));

  if (allSetsDone && minRepsHit >= repsMax) {
    if (capReason) {
      return {
        weightKg: lastWeight,
        reps: repsMax,
        sets: rule.policy === 'volume' ? currentSetCount : targetSets,
        isDeload: false,
        why: capReason,
      };
    }

    if (rule.policy === 'volume' && currentSetCount < setsMax) {
      return {
        weightKg: lastWeight,
        reps: repsMin,
        sets: currentSetCount + 1,
        isDeload: false,
        why: `Hit ${currentSetCount}×${repsMax} · +1 set (${currentSetCount + 1}×${repsMin})`,
      };
    }

    const nextWeight = applyLoadBump(lastWeight, stepKg, assisted, snapOpts);
    return {
      weightKg: nextWeight,
      reps: repsMin,
      sets: rule.policy === 'volume' ? setsMin : targetSets,
      isDeload: false,
      why: `Topped ${repsMax} reps · ${assisted ? '-' : '+'}${formatWeight(stepKg, unit)} → ${repsMin} reps`,
    };
  }

  const fails = countConsecutiveFailures(snapshots, requiredSets, repsMin);
  if (fails >= (rule.stallThreshold ?? 3)) {
    const deloadWeight = applyDeload(lastWeight, deloadPct, assisted, snapOpts);
    return {
      weightKg: deloadWeight,
      reps: repsMin,
      sets: requiredSets,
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
    why: `Climb reps → ${nextReps} @ ${formatWeight(lastWeight, unit)}`,
  };
}
