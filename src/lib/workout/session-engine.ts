import { generateId } from '@/lib/db/openlift-db';
import type {
  CatalogExercise,
  DumbbellLoadMode,
  ExerciseConfig,
  MuscleSlug,
} from '@/types/exercise';
import type {
  ActiveWorkoutDraft,
  Routine,
  SideSetData,
  WorkoutExercise,
  WorkoutSession,
  WorkoutSet,
} from '@/types/workout';

export {
  checkForgottenEndTime,
  computeRoutineDiff,
  finishActiveWorkout,
  reopenFinishedWorkout,
} from './session-lifecycle';

export function toLocalDateIso(timestamp: number = Date.now()): string {
  const d = new Date(timestamp);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function findLastExerciseSets(
  exerciseId: string,
  prevHistory: WorkoutSession[] = [],
): WorkoutSet[] {
  const ordered = [...prevHistory].sort((a, b) => b.finishedAt - a.finishedAt);
  for (const session of ordered) {
    const match = session.exercises.find((e) => e.exerciseId === exerciseId);
    if (match) {
      const doneWork = match.sets.filter((s) => s.done && s.phase !== 'warmup');
      if (doneWork.length > 0) return doneWork;
    }
  }
  return [];
}

function buildSideData(
  weightKg: number | null,
  reps: number | null,
  durationSec: number | null,
  origin: 'plan' | 'last',
): { L: SideSetData; R: SideSetData } {
  const side: SideSetData = { weightKg, reps, durationSec, done: false, weightOrigin: origin };
  return { L: { ...side }, R: { ...side } };
}

export function startWorkoutFromRoutine(
  routine: Routine,
  opts?: {
    gymId?: string | null;
    prevHistory?: WorkoutSession[];
    exerciseConfigs?: Map<string, ExerciseConfig>;
    now?: number;
  },
): ActiveWorkoutDraft {
  const now = opts?.now ?? Date.now();
  const prevHistory = opts?.prevHistory ?? [];
  const configs = opts?.exerciseConfigs;

  const exercises: WorkoutExercise[] = routine.slots.map((slot) => {
    const cfg = configs?.get(slot.exerciseId);
    const prevSets = findLastExerciseSets(slot.exerciseId, prevHistory);
    const warmupCount = Math.max(0, slot.warmupSets ?? 0);
    const workCount = Math.max(1, slot.sets);
    const sets: WorkoutSet[] = [];

    for (let i = 0; i < warmupCount; i++) {
      sets.push({
        id: generateId('set'),
        phase: 'warmup',
        type: 'normal',
        weightKg: null,
        reps: slot.repsMin ?? 8,
        durationSec: slot.targetDurationSec ?? null,
        done: false,
        restSecOverride: slot.restSec ?? null,
        weightOrigin: 'plan',
      });
    }

    for (let i = 0; i < workCount; i++) {
      const prevSet = prevSets[i] ?? prevSets[prevSets.length - 1];
      const weightKg = prevSet?.weightKg ?? slot.targetWeightKg ?? null;
      const reps = prevSet?.reps ?? slot.repsMin ?? null;
      const durationSec = prevSet?.durationSec ?? slot.targetDurationSec ?? null;
      const origin: 'plan' | 'last' = prevSet?.weightKg != null ? 'last' : 'plan';

      sets.push({
        id: generateId('set'),
        phase: 'work',
        type: 'normal',
        weightKg: cfg?.eachSide ? null : weightKg,
        reps: cfg?.eachSide ? null : reps,
        durationSec: cfg?.eachSide ? null : durationSec,
        done: false,
        rir: slot.targetRir ?? null,
        sides: cfg?.eachSide ? buildSideData(weightKg, reps, durationSec, origin) : null,
        restSecOverride: slot.restSec ?? cfg?.restSec ?? null,
        weightOrigin: origin,
      });
    }

    return {
      id: generateId('wex'),
      exerciseId: slot.exerciseId,
      nameSnapshot: slot.nameSnapshot,
      supersetGroupId: slot.supersetGroupId ?? null,
      supersetMode: slot.supersetMode ?? null,
      dbLoadSnapshot: cfg?.dbLoad ?? undefined,
      unitSnapshot: cfg?.unit ?? undefined,
      gymIdSnapshot: opts?.gymId ?? null,
      note: slot.note ?? null,
      sets,
    };
  });

  return {
    id: 'current',
    date: toLocalDateIso(now),
    startedAt: now,
    pausedAt: null,
    pausedSec: 0,
    name: routine.name,
    routineId: routine.id,
    gymId: opts?.gymId ?? null,
    exercises,
    updatedAt: now,
  };
}

export function startFreestyleWorkout(
  name = 'Freestyle Workout',
  gymId: string | null = null,
  now: number = Date.now(),
): ActiveWorkoutDraft {
  return {
    id: 'current',
    date: toLocalDateIso(now),
    startedAt: now,
    pausedAt: null,
    pausedSec: 0,
    name,
    routineId: null,
    gymId,
    exercises: [],
    updatedAt: now,
  };
}

export function startMuscleWorkout(
  muscles: MuscleSlug[],
  catalog: CatalogExercise[],
  history: WorkoutSession[],
  opts?: { gymId?: string | null; now?: number },
): ActiveWorkoutDraft {
  const now = opts?.now ?? Date.now();
  const freq = new Map<string, number>();
  for (const session of history) {
    for (const ex of session.exercises) {
      freq.set(ex.exerciseId, (freq.get(ex.exerciseId) ?? 0) + 1);
    }
  }

  const chosen: CatalogExercise[] = [];
  const seen = new Set<string>();
  const perMuscleLimit = muscles.length <= 2 ? 2 : 1;

  for (const muscle of muscles) {
    const candidates = catalog
      .filter((c) => c.primaryMuscle === muscle && !seen.has(c.id))
      .sort((a, b) => (freq.get(b.id) ?? 0) - (freq.get(a.id) ?? 0));

    for (const candidate of candidates.slice(0, perMuscleLimit)) {
      if (chosen.length >= 6) break;
      seen.add(candidate.id);
      chosen.push(candidate);
    }
  }

  const exercises: WorkoutExercise[] = chosen.map((c) => {
    const prev = findLastExerciseSets(c.id, history)[0];
    return {
      id: generateId('wex'),
      exerciseId: c.id,
      nameSnapshot: c.name,
      dbLoadSnapshot: c.dbLoadDefault,
      gymIdSnapshot: opts?.gymId ?? null,
      sets: Array.from({ length: 3 }, () => ({
        id: generateId('set'),
        phase: 'work' as const,
        type: 'normal' as const,
        weightKg: prev?.weightKg ?? null,
        reps: prev?.reps ?? (c.hold ? null : 10),
        durationSec: prev?.durationSec ?? (c.hold ? 30 : null),
        done: false,
        weightOrigin: prev?.weightKg != null ? ('last' as const) : ('plan' as const),
      })),
    };
  });

  const label = muscles.length === 1 ? `${muscles[0].replace(/-/g, ' ')} Focus` : 'Targeted Workout';

  return {
    id: 'current',
    date: toLocalDateIso(now),
    startedAt: now,
    pausedAt: null,
    pausedSec: 0,
    name: label.replace(/\b\w/g, (ch) => ch.toUpperCase()),
    routineId: null,
    gymId: opts?.gymId ?? null,
    exercises,
    updatedAt: now,
  };
}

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
  const nextSets = exercise.sets.map((s, idx) => {
    if (idx === setIdx) {
      if (opts?.side && s.sides) {
        const cur = s.sides[opts.side];
        const nextSide: SideSetData = {
          ...cur,
          weightKg: isWeightEdit ? patch.weightKg : cur.weightKg,
          reps: Object.prototype.hasOwnProperty.call(patch, 'reps') ? patch.reps : cur.reps,
          durationSec: Object.prototype.hasOwnProperty.call(patch, 'durationSec')
            ? patch.durationSec
            : cur.durationSec,
          rir: Object.prototype.hasOwnProperty.call(patch, 'rir') ? patch.rir : cur.rir,
          weightOrigin: isWeightEdit ? 'manual' : cur.weightOrigin,
        };
        return { ...s, sides: { ...s.sides, [opts.side]: nextSide } };
      }
      return {
        ...s,
        ...patch,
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
      const cascadePatch: Partial<WorkoutSet> = {};
      if (isWeightEdit && s.weightOrigin !== 'manual') cascadePatch.weightKg = patch.weightKg;
      if (Object.prototype.hasOwnProperty.call(patch, 'reps')) cascadePatch.reps = patch.reps;
      if (Object.prototype.hasOwnProperty.call(patch, 'durationSec')) {
        cascadePatch.durationSec = patch.durationSec;
      }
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
  return set.restSecOverride ?? defaultRestSec;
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
      isSwitchSides = true;
      triggerRestSec = opts.sideRestSec ?? 15;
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

export function swapActiveExercise(
  draft: ActiveWorkoutDraft,
  exIdx: number,
  replacement: { exerciseId: string; name: string; dbLoadSnapshot?: DumbbellLoadMode },
  now: number = Date.now(),
): ActiveWorkoutDraft {
  const original = draft.exercises[exIdx];
  if (!original) return draft;

  const completedSets = original.sets.filter((s) => s.done || s.halfDone);
  const remainingSets = original.sets.filter((s) => !s.done && !s.halfDone);

  if (completedSets.length === 0) {
    const replaced: WorkoutExercise = {
      ...original,
      exerciseId: replacement.exerciseId,
      nameSnapshot: replacement.name,
      swappedFrom: original.exerciseId,
      dbLoadSnapshot: replacement.dbLoadSnapshot ?? original.dbLoadSnapshot,
      sets: original.sets.map((s) => ({ ...s, weightKg: null, weightOrigin: 'plan' })),
    };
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

  const substitute: WorkoutExercise = {
    id: generateId('wex'),
    exerciseId: replacement.exerciseId,
    nameSnapshot: replacement.name,
    supersetGroupId: original.supersetGroupId ?? null,
    supersetMode: original.supersetMode ?? null,
    swappedFrom: original.exerciseId,
    dbLoadSnapshot: replacement.dbLoadSnapshot,
    unitSnapshot: original.unitSnapshot,
    gymIdSnapshot: original.gymIdSnapshot ?? null,
    sets: templateRemaining.map((s) => ({
      ...s,
      id: generateId('set'),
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
    })),
  };

  const nextExercises = [...draft.exercises];
  nextExercises.splice(exIdx, 1, { ...original, sets: completedSets }, substitute);
  return { ...draft, exercises: nextExercises, updatedAt: now };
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
