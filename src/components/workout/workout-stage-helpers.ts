import { generateId } from '@/lib/db/openlyft-db';
import { buildUnilateralSides, resolveIsUnilateral } from '@/lib/training/unilateral';
import { formatWeight, round2, type WeightUnit } from '@/lib/units';
import { updateSetValue } from '@/lib/workout/session-engine';
import type { PreviousSetHint } from '@/components/workout/set-row';
import type { CatalogExercise, ExerciseConfig, GymProfile } from '@/types/exercise';
import type { EffortScale } from '@/types/settings';
import type { ActiveWorkoutDraft, WorkoutSession } from '@/types/workout';

export function buildPrevHintsMap(
  workouts: WorkoutSession[],
): Map<string, PreviousSetHint[]> {
  const map = new Map<string, PreviousSetHint[]>();
  const bestTsByEx = new Map<string, number>();

  for (let i = 0; i < workouts.length; i++) {
    const session = workouts[i];
    const ts = session.finishedAt;
    const exList = session.exercises;
    for (let j = 0; j < exList.length; j++) {
      const ex = exList[j];
      const prevBest = bestTsByEx.get(ex.exerciseId);
      if (prevBest !== undefined && ts <= prevBest) continue;

      const hints: PreviousSetHint[] = [];
      const sets = ex.sets;
      for (let k = 0; k < sets.length; k++) {
        const s = sets[k];
        if (!s.done || s.phase === 'warmup') continue;
        if (s.sides) {
          const base = s.sides.L.weightKg != null ? s.sides.L : s.sides.R;
          hints.push({ weightKg: base.weightKg ?? null, reps: base.reps ?? null });
        } else {
          hints.push({ weightKg: s.weightKg, reps: s.reps });
        }
      }
      if (hints.length > 0) {
        bestTsByEx.set(ex.exerciseId, ts);
        map.set(ex.exerciseId, hints);
      }
    }
  }
  return map;
}

export function formatNextSetSummary(
  draft: ActiveWorkoutDraft | null | undefined,
  unit: WeightUnit,
): string {
  if (!draft) return 'No active sets';
  for (const ex of draft.exercises) {
    const idx = ex.sets.findIndex((s) => !s.done);
    if (idx !== -1) {
      const s = ex.sets[idx];
      const weightKg = s.sides
        ? (s.sides.L.weightKg ?? s.sides.R.weightKg ?? null)
        : (s.weightKg ?? null);
      const reps = s.sides
        ? (s.sides.L.reps ?? s.sides.R.reps ?? null)
        : (s.reps ?? null);
      const w = weightKg != null ? ` · ${formatWeight(weightKg, unit)}` : '';
      const r = reps != null ? ` × ${reps}` : '';
      return `${ex.nameSnapshot} · Set ${idx + 1}${w}${r}`;
    }
  }
  return 'All sets complete!';
}

export function appendExerciseToDraft(
  draft: ActiveWorkoutDraft,
  exercise: CatalogExercise,
  now: number = Date.now(),
  config?: ExerciseConfig | null,
): ActiveWorkoutDraft {
  const isUnilateral = resolveIsUnilateral(exercise, config);
  const reps = exercise.hold ? null : 10;
  const durationSec = exercise.hold ? 30 : null;
  const restSecOverride = config?.restSec ?? null;

  return {
    ...draft,
    exercises: [
      ...draft.exercises,
      {
        id: generateId('wex'),
        exerciseId: exercise.id,
        nameSnapshot: exercise.name,
        dbLoadSnapshot: config?.dbLoad ?? exercise.dbLoadDefault,
        unitSnapshot: config?.unit ?? undefined,
        gymIdSnapshot: draft.gymId ?? null,
        sets: Array.from({ length: 3 }, () => ({
          id: generateId('set'),
          phase: 'work' as const,
          type: 'normal' as const,
          weightKg: null,
          reps: isUnilateral ? null : reps,
          durationSec: isUnilateral ? null : durationSec,
          done: false,
          sides: isUnilateral ? buildUnilateralSides(null, reps, durationSec, 'plan') : null,
          restSecOverride,
          weightOrigin: 'plan' as const,
        })),
      },
    ],
    updatedAt: now,
  };
}

export function appendSetToExercise(
  draft: ActiveWorkoutDraft,
  exIdx: number,
  now: number = Date.now(),
  opts?: { isUnilateral?: boolean; restSec?: number | null },
): ActiveWorkoutDraft {
  const ex = draft.exercises[exIdx];
  if (!ex) return draft;
  const last = ex.sets[ex.sets.length - 1];
  const useUnilateral =
    opts?.isUnilateral !== undefined ? opts.isUnilateral : Boolean(last?.sides);
  const lastWeightKg = last?.sides
    ? (last.sides.L.weightKg ?? last.sides.R.weightKg ?? null)
    : (last?.weightKg ?? null);
  const rawLastReps = last?.sides
    ? (last.sides.L.reps ?? last.sides.R.reps ?? null)
    : (last?.reps ?? null);
  const lastDurationSec = last?.sides
    ? (last.sides.L.durationSec ?? last.sides.R.durationSec ?? null)
    : (last?.durationSec ?? null);
  const lastReps =
    lastDurationSec != null && lastDurationSec > 0 && rawLastReps == null
      ? null
      : (rawLastReps ?? 10);
  const fresh = {
    id: generateId('set'),
    phase: 'work' as const,
    type: 'normal' as const,
    weightKg: useUnilateral ? null : lastWeightKg,
    reps: useUnilateral ? null : lastReps,
    durationSec: useUnilateral ? null : lastDurationSec,
    done: false,
    halfDone: false,
    sides: useUnilateral
      ? last?.sides
        ? {
            L: { ...last.sides.L, done: false, weightOrigin: 'plan' as const },
            R: { ...last.sides.R, done: false, weightOrigin: 'plan' as const },
          }
        : buildUnilateralSides(lastWeightKg, lastReps, lastDurationSec, 'plan')
      : null,
    restSecOverride:
      (last && last.phase !== 'warmup' ? last.restSecOverride : undefined) ??
      opts?.restSec ??
      null,
    weightOrigin: 'plan' as const,
  };
  return {
    ...draft,
    exercises: draft.exercises.map((e, i) =>
      i === exIdx ? { ...e, sets: [...e.sets, fresh] } : e,
    ),
    updatedAt: now,
  };
}

export function getNowMs(): number {
  return Date.now();
}

export function togglePauseDraft(
  draft: ActiveWorkoutDraft,
  now: number = Date.now(),
): ActiveWorkoutDraft {
  if (draft.pausedAt) {
    const addedPause = Math.max(0, Math.round((now - draft.pausedAt) / 1000));
    return {
      ...draft,
      pausedAt: null,
      pausedSec: draft.pausedSec + addedPause,
      updatedAt: now,
    };
  }
  return { ...draft, pausedAt: now, updatedAt: now };
}

export function duplicateSetInExercise(
  draft: ActiveWorkoutDraft,
  exIdx: number,
  setIdx: number,
  now: number = Date.now(),
): ActiveWorkoutDraft {
  const ex = draft.exercises[exIdx];
  const src = ex?.sets[setIdx];
  if (!ex || !src) return draft;
  const copy = {
    ...src,
    id: generateId('set'),
    done: false,
    halfDone: false,
    completedAt: null,
    sides: src.sides
      ? {
          L: { ...src.sides.L, done: false },
          R: { ...src.sides.R, done: false },
        }
      : null,
  };
  const nextSets = [...ex.sets];
  nextSets.splice(setIdx + 1, 0, copy);
  return {
    ...draft,
    exercises: draft.exercises.map((e, i) =>
      i === exIdx ? { ...e, sets: nextSets } : e,
    ),
    updatedAt: now,
  };
}

export function applyPrevHintToSet(
  draft: ActiveWorkoutDraft,
  exIdx: number,
  setIdx: number,
  hint: PreviousSetHint | undefined,
): ActiveWorkoutDraft {
  const set = draft.exercises[exIdx]?.sets[setIdx];
  if (!hint || !set) return draft;
  const patch = { weightKg: hint.weightKg ?? null, reps: hint.reps ?? null };
  if (set.sides) {
    const afterL = updateSetValue(draft, exIdx, setIdx, patch, { cascade: true, side: 'L' });
    return updateSetValue(afterL, exIdx, setIdx, patch, { cascade: true, side: 'R' });
  }
  return updateSetValue(draft, exIdx, setIdx, patch, { cascade: true });
}

export function applyKeypadValueToSet(
  draft: ActiveWorkoutDraft,
  target: { exIdx: number; setIdx: number; field: 'weightKg' | 'reps' | 'rir'; side?: 'L' | 'R' },
  value: number | null,
  effortScale: EffortScale,
): ActiveWorkoutDraft {
  let canonical = value;
  if (target.field === 'rir' && value !== null) {
    const rawRir = effortScale === 'rpe' ? 10 - value : value;
    canonical = round2(Math.max(0, Math.min(5, rawRir)));
  }
  return updateSetValue(
    draft,
    target.exIdx,
    target.setIdx,
    { [target.field]: canonical },
    { cascade: target.field === 'weightKg' || target.field === 'reps', side: target.side },
  );
}

export function removeSetFromExercise(
  draft: ActiveWorkoutDraft,
  exIdx: number,
  setIdx: number,
): ActiveWorkoutDraft {
  return {
    ...draft,
    exercises: draft.exercises.map((e, i) =>
      i === exIdx ? { ...e, sets: e.sets.filter((_, j) => j !== setIdx) } : e,
    ),
    updatedAt: Date.now(),
  };
}

export function removeExerciseFromDraft(
  draft: ActiveWorkoutDraft,
  exIdx: number,
): ActiveWorkoutDraft {
  return {
    ...draft,
    exercises: draft.exercises.filter((_, i) => i !== exIdx),
    updatedAt: Date.now(),
  };
}

export function updateExerciseUnitSnapshot(
  draft: ActiveWorkoutDraft,
  exIdx: number,
  unit: WeightUnit,
): ActiveWorkoutDraft {
  return {
    ...draft,
    exercises: draft.exercises.map((e, i) => (i === exIdx ? { ...e, unitSnapshot: unit } : e)),
    updatedAt: Date.now(),
  };
}

export function resolveKeypadEquipmentProps(
  exerciseId: string | undefined,
  equipmentMathEnabled: boolean,
  configById: Map<string, ExerciseConfig>,
  catalogById: Map<string, CatalogExercise>,
  activeGym: GymProfile | null | undefined,
): { stepValuesKg?: number[]; barKg: number | null } {
  if (!exerciseId) return { stepValuesKg: undefined, barKg: null };
  const cfg = configById.get(exerciseId);
  const meta = catalogById.get(exerciseId);
  const stepValuesKg =
    cfg?.stackWeightsKg ??
    activeGym?.machineStacksKg?.[exerciseId] ??
    (meta?.equipment === 'dumbbell' ? activeGym?.dumbbellRackKg : undefined) ??
    undefined;
  const barKg =
    equipmentMathEnabled && activeGym?.hasPlates !== false
      ? (cfg?.barKg ??
        (meta?.equipment === 'ez-bar'
          ? (activeGym?.barDefaultsKg.ezBar ?? 10)
          : meta?.equipment === 'trap-bar'
            ? (activeGym?.barDefaultsKg.trapBar ?? 25)
            : meta?.equipment === 'smith'
              ? (activeGym?.barDefaultsKg.smith ?? 15)
              : meta?.equipment === 'barbell'
                ? (activeGym?.barDefaultsKg.barbell ?? 20)
                : null))
    : null;
  return { stepValuesKg, barKg };
}

export function resolveKeypadDisplayValue(
  draft: ActiveWorkoutDraft,
  target: { exIdx: number; setIdx: number; field: 'weightKg' | 'reps' | 'rir'; side?: 'L' | 'R' } | null,
  effortScale: EffortScale,
): number | null {
  if (!target) return null;
  const set = draft.exercises[target.exIdx]?.sets[target.setIdx];
  if (!set) return null;
  const raw =
    target.side && set.sides
      ? (set.sides[target.side][target.field] ?? null)
      : (set[target.field] ?? null);
  if (target.field === 'rir' && effortScale === 'rpe' && raw !== null) {
    return round2(10 - raw);
  }
  return raw;
}
