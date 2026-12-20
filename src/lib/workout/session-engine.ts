import { generateId } from '@/lib/db/openlyft-db';
import { convertExerciseUnilateral } from '@/lib/training/unilateral';
import type { DumbbellLoadMode } from '@/types/exercise';
import type {
  ActiveWorkoutDraft,
  SideSetData,
  WorkoutExercise,
  WorkoutSet,
} from '@/types/workout';

export {
  checkForgottenEndTime,
  computeActiveDurationSec,
  computeRoutineDiff,
  finishActiveWorkout,
  reopenFinishedWorkout,
} from './session-lifecycle';

export {
  attachBodyweightSnapshots,
  attachLatestBodyweightSnapshots,
  copyWorkoutToDraft,
  startFreestyleWorkout,
  startMuscleWorkout,
  startSelectedExercisesWorkout,
  startWorkoutFromRoutine,
  suggestExercisesForMuscles,
  toLocalDateIso,
} from './session-starters';

export function updateSetValue(
  draft: ActiveWorkoutDraft,
  exIdx: number,
  setIdx: number,
  patch: Partial<WorkoutSet>,
  opts?: { cascade?: boolean; side?: 'L' | 'R'; now?: number },
): ActiveWorkoutDraft {
  const exercise = draft.exercises[exIdx];
  const target = exercise?.sets[setIdx];
  if (!exercise || !target) return draft;

  const isWeightEdit = Object.prototype.hasOwnProperty.call(patch, 'weightKg');
  const isRepsEdit = Object.prototype.hasOwnProperty.call(patch, 'reps');
  const isDurEdit = Object.prototype.hasOwnProperty.call(patch, 'durationSec');
  const isRirEdit = Object.prototype.hasOwnProperty.call(patch, 'rir');

  const nextSets = exercise.sets.map((s, idx) => {
    if (idx === setIdx) {
      if (opts?.side && s.sides) {
        const cur = s.sides[opts.side];
        const nextSide: SideSetData = {
          ...cur,
          weightKg: isWeightEdit ? patch.weightKg : cur.weightKg,
          reps: isRepsEdit ? patch.reps : cur.reps,
          durationSec: isDurEdit ? patch.durationSec : cur.durationSec,
          rir: isRirEdit ? patch.rir : cur.rir,
          weightOrigin: isWeightEdit ? 'manual' : cur.weightOrigin,
        };
        return { ...s, sides: { ...s.sides, [opts.side]: nextSide } };
      }
      const nextSides =
        isRirEdit && s.sides && !Object.prototype.hasOwnProperty.call(patch, 'sides')
          ? {
              L: { ...s.sides.L, rir: patch.rir },
              R: { ...s.sides.R, rir: patch.rir },
            }
          : s.sides;
      return {
        ...s,
        ...patch,
        ...(nextSides !== s.sides ? { sides: nextSides } : {}),
        weightOrigin: isWeightEdit ? (patch.weightOrigin ?? 'manual') : s.weightOrigin,
      };
    }

    if (
      opts?.cascade &&
      idx > setIdx &&
      !s.done &&
      target.phase !== 'warmup' &&
      s.phase === target.phase
    ) {
      if (opts.side && s.sides) {
        const targetSide = s.sides[opts.side];
        if (targetSide.done) return s;
        const nextSide: SideSetData = { ...targetSide };
        let changed = false;
        if (isWeightEdit && targetSide.weightOrigin !== 'manual') {
          nextSide.weightKg = patch.weightKg;
          changed = true;
        }
        if (isRepsEdit) {
          nextSide.reps = patch.reps;
          changed = true;
        }
        if (isDurEdit) {
          nextSide.durationSec = patch.durationSec;
          changed = true;
        }
        return changed ? { ...s, sides: { ...s.sides, [opts.side]: nextSide } } : s;
      }

      const cascadePatch: Partial<WorkoutSet> = {};
      if (isWeightEdit && s.weightOrigin !== 'manual') cascadePatch.weightKg = patch.weightKg;
      if (isRepsEdit) cascadePatch.reps = patch.reps;
      if (isDurEdit) cascadePatch.durationSec = patch.durationSec;
      if (Object.keys(cascadePatch).length > 0) return { ...s, ...cascadePatch };
    }
    return s;
  });

  return {
    ...draft,
    exercises: draft.exercises.map((ex, i) => (i === exIdx ? { ...ex, sets: nextSets } : ex)),
    updatedAt: opts?.now ?? Date.now(),
  };
}

function resolveRestAfterWorkSet(
  draft: ActiveWorkoutDraft,
  exIdx: number,
  set: WorkoutSet,
  defaultRestSec: number,
): number | null {
  if (set.phase === 'warmup') return null;
  const exercise = draft.exercises[exIdx];
  if (exercise.supersetGroupId && exercise.supersetMode !== 'jump') {
    let lastInGroup = exIdx;
    for (let i = exIdx + 1; i < draft.exercises.length; i++) {
      if (draft.exercises[i].supersetGroupId === exercise.supersetGroupId) lastInGroup = i;
    }
    if (exIdx < lastInGroup) return null;
  }
  const resolved = set.restSecOverride ?? defaultRestSec;
  return resolved > 0 ? resolved : null;
}

export function toggleSetDone(
  draft: ActiveWorkoutDraft,
  exIdx: number,
  setIdx: number,
  opts?: { side?: 'L' | 'R'; sideRestSec?: number; defaultRestSec?: number; now?: number },
): { draft: ActiveWorkoutDraft; triggerRestSec: number | null; isSwitchSides: boolean } {
  const exercise = draft.exercises[exIdx];
  const target = exercise?.sets[setIdx];
  if (!exercise || !target) return { draft, triggerRestSec: null, isSwitchSides: false };

  const now = opts?.now ?? Date.now();
  const defaultRestSec = opts?.defaultRestSec ?? 90;
  let updatedSet: WorkoutSet;
  let triggerRestSec: number | null = null;
  let isSwitchSides = false;

  if (target.sides && opts?.side) {
    const sideKey = opts.side;
    const otherKey = sideKey === 'L' ? 'R' : 'L';
    const nextSideDone = !target.sides[sideKey].done;
    const otherDone = target.sides[otherKey].done;
    const nextSides = {
      ...target.sides,
      [sideKey]: { ...target.sides[sideKey], done: nextSideDone },
    };

    if (nextSideDone && !otherDone) {
      updatedSet = { ...target, sides: nextSides, halfDone: true, done: false, completedAt: null };
      if (target.phase !== 'warmup') {
        isSwitchSides = true;
        const sideRest = opts.sideRestSec ?? 15;
        triggerRestSec = sideRest > 0 ? sideRest : null;
      }
    } else if (nextSideDone && otherDone) {
      updatedSet = { ...target, sides: nextSides, halfDone: false, done: true, completedAt: now };
      triggerRestSec = resolveRestAfterWorkSet(draft, exIdx, updatedSet, defaultRestSec);
    } else {
      updatedSet = { ...target, sides: nextSides, halfDone: otherDone, done: false, completedAt: null };
    }
  } else {
    const nextDone = !target.done;
    updatedSet = { ...target, done: nextDone, halfDone: false, completedAt: nextDone ? now : null };
    if (nextDone) triggerRestSec = resolveRestAfterWorkSet(draft, exIdx, updatedSet, defaultRestSec);
  }

  return {
    draft: {
      ...draft,
      pausedSecAtLastSet: updatedSet.done ? draft.pausedSec : draft.pausedSecAtLastSet,
      exercises: draft.exercises.map((ex, i) =>
        i === exIdx
          ? { ...ex, sets: ex.sets.map((s, j) => (j === setIdx ? updatedSet : s)) }
          : ex,
      ),
      updatedAt: now,
    },
    triggerRestSec,
    isSwitchSides,
  };
}

function resetSetWeights(s: WorkoutSet, freshId: boolean): WorkoutSet {
  return {
    ...s,
    id: freshId ? generateId('set') : s.id,
    weightKg: null,
    done: false,
    halfDone: false,
    completedAt: null,
    sides: s.sides
      ? {
          L: { ...s.sides.L, weightKg: null, done: false, weightOrigin: 'plan' },
          R: { ...s.sides.R, weightKg: null, done: false, weightOrigin: 'plan' },
        }
      : null,
    weightOrigin: 'plan',
  };
}

export function swapActiveExercise(
  draft: ActiveWorkoutDraft,
  exIdx: number,
  replacement: {
    exerciseId: string;
    name: string;
    dbLoadSnapshot?: DumbbellLoadMode;
    isUnilateral?: boolean;
  },
  now: number = Date.now(),
): ActiveWorkoutDraft {
  const original = draft.exercises[exIdx];
  if (!original) return draft;

  const completedSets = original.sets.filter((s) => s.done || s.halfDone);
  const remainingSets = original.sets.filter((s) => !s.done && !s.halfDone);

  if (completedSets.length === 0) {
    const rawReplaced: WorkoutExercise = {
      ...original,
      exerciseId: replacement.exerciseId,
      nameSnapshot: replacement.name,
      swappedFrom: original.swappedFrom ?? original.exerciseId,
      dbLoadSnapshot: replacement.dbLoadSnapshot,
      sets: original.sets.map((s) => resetSetWeights(s, false)),
    };
    const replaced =
      replacement.isUnilateral !== undefined
        ? convertExerciseUnilateral(rawReplaced, replacement.isUnilateral)
        : rawReplaced;
    return {
      ...draft,
      exercises: draft.exercises.map((ex, i) => (i === exIdx ? replaced : ex)),
      updatedAt: now,
    };
  }

  const templateRemaining =
    remainingSets.length > 0
      ? remainingSets
      : [{ id: generateId('set'), phase: 'work' as const, type: 'normal' as const, weightKg: null, reps: 10, done: false, weightOrigin: 'plan' as const }];

  const rawSubstitute: WorkoutExercise = {
    id: generateId('wex'),
    exerciseId: replacement.exerciseId,
    nameSnapshot: replacement.name,
    supersetGroupId: original.supersetGroupId ?? null,
    supersetMode: original.supersetMode ?? null,
    swappedFrom: original.swappedFrom ?? original.exerciseId,
    dbLoadSnapshot: replacement.dbLoadSnapshot,
    unitSnapshot: original.unitSnapshot,
    gymIdSnapshot: original.gymIdSnapshot ?? null,
    sets: templateRemaining.map((s) => resetSetWeights(s, true)),
  };
  const substitute =
    replacement.isUnilateral !== undefined
      ? convertExerciseUnilateral(rawSubstitute, replacement.isUnilateral)
      : rawSubstitute;

  const nextExercises = [...draft.exercises];
  nextExercises.splice(exIdx, 1, { ...original, sets: completedSets }, substitute);
  return { ...draft, exercises: nextExercises, updatedAt: now };
}

export function reorderExercises(
  draft: ActiveWorkoutDraft,
  orderedIds: string[],
  now: number = Date.now(),
): ActiveWorkoutDraft {
  const byId = new Map(draft.exercises.map((ex) => [ex.id, ex]));
  const seen = new Set<string>();
  const nextExercises: WorkoutExercise[] = [];

  for (const id of orderedIds) {
    if (seen.has(id)) continue;
    const ex = byId.get(id);
    if (ex) {
      seen.add(id);
      nextExercises.push(ex);
    }
  }
  for (const ex of draft.exercises) {
    if (!seen.has(ex.id)) {
      seen.add(ex.id);
      nextExercises.push(ex);
    }
  }

  const unchanged =
    nextExercises.length === draft.exercises.length &&
    nextExercises.every((ex, idx) => ex.id === draft.exercises[idx].id);
  if (unchanged) return draft;

  return {
    ...draft,
    exercises: nextExercises,
    updatedAt: now,
  };
}

export function reorderSets(
  draft: ActiveWorkoutDraft,
  exIdx: number,
  fromIdx: number,
  toIdx: number,
  now: number = Date.now(),
): ActiveWorkoutDraft {
  const exercise = draft.exercises[exIdx];
  if (
    !exercise ||
    fromIdx === toIdx ||
    fromIdx < 0 ||
    toIdx < 0 ||
    fromIdx >= exercise.sets.length ||
    toIdx >= exercise.sets.length
  ) {
    return draft;
  }

  const nextSets = [...exercise.sets];
  const [moved] = nextSets.splice(fromIdx, 1);
  nextSets.splice(toIdx, 0, moved);

  return {
    ...draft,
    exercises: draft.exercises.map((ex, i) => (i === exIdx ? { ...ex, sets: nextSets } : ex)),
    updatedAt: now,
  };
}
