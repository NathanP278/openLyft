import { db, generateId } from '@/lib/db/openlyft-db';
import { loadExerciseCatalog } from '@/lib/exercises/catalog-client';
import { MUSCLE_METADATA } from '@/lib/muscles/muscles';
import { resolveExerciseBodyweightMeta } from '@/lib/training/bodyweight-load';
import { buildUnilateralSides, resolveIsUnilateral } from '@/lib/training/unilateral';
import type { CatalogExercise, ExerciseConfig, MuscleSlug } from '@/types/exercise';
import type {
  ActiveWorkoutDraft,
  Routine,
  WorkoutExercise,
  WorkoutSession,
  WorkoutSet,
} from '@/types/workout';

export function toLocalDateIso(timestamp: number = Date.now()): string {
  const d = new Date(timestamp);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

interface LastSetsHistoryCache {
  len: number;
  first: WorkoutSession | undefined;
  last: WorkoutSession | undefined;
  byExercise: Map<string, WorkoutSet[]>;
}

const lastSetsHistoryCache = new WeakMap<WorkoutSession[], LastSetsHistoryCache>();

function findLastExerciseSets(
  exerciseId: string,
  prevHistory: WorkoutSession[] = [],
): WorkoutSet[] {
  const len = prevHistory.length;
  if (len === 0) return [];
  const first = prevHistory[0];
  const last = prevHistory[len - 1];
  let cached = lastSetsHistoryCache.get(prevHistory);
  if (!cached || cached.len !== len || cached.first !== first || cached.last !== last) {
    const bestTsByEx = new Map<string, number>();
    const byExercise = new Map<string, WorkoutSet[]>();

    for (let i = 0; i < len; i++) {
      const session = prevHistory[i];
      const ts = session.finishedAt;
      const exList = session.exercises;
      for (let j = 0; j < exList.length; j++) {
        const ex = exList[j];
        const prevBestTs = bestTsByEx.get(ex.exerciseId);
        if (prevBestTs !== undefined && ts <= prevBestTs) continue;
        const doneWork: WorkoutSet[] = [];
        for (let k = 0; k < ex.sets.length; k++) {
          const s = ex.sets[k];
          if (s.done && s.phase !== 'warmup') doneWork.push(s);
        }
        if (doneWork.length > 0) {
          bestTsByEx.set(ex.exerciseId, ts);
          byExercise.set(ex.exerciseId, doneWork);
        }
      }
    }

    cached = { len, first, last, byExercise };
    lastSetsHistoryCache.set(prevHistory, cached);
  }
  return cached.byExercise.get(exerciseId) ?? [];
}

function extractSetPrefill(prevSet: WorkoutSet | undefined): {
  weightKg: number | null;
  reps: number | null;
  durationSec: number | null;
} {
  if (!prevSet) return { weightKg: null, reps: null, durationSec: null };
  if (prevSet.sides) {
    const base = prevSet.sides.L.weightKg != null ? prevSet.sides.L : prevSet.sides.R;
    return {
      weightKg: base.weightKg ?? null,
      reps: base.reps ?? null,
      durationSec: base.durationSec ?? null,
    };
  }
  return {
    weightKg: prevSet.weightKg ?? null,
    reps: prevSet.reps ?? null,
    durationSec: prevSet.durationSec ?? null,
  };
}

export function startWorkoutFromRoutine(
  routine: Routine,
  opts?: {
    gymId?: string | null;
    prevHistory?: WorkoutSession[];
    exerciseConfigs?: Map<string, ExerciseConfig>;
    catalogMap?: Map<string, CatalogExercise>;
    now?: number;
  },
): ActiveWorkoutDraft {
  const now = opts?.now ?? Date.now();
  const prevHistory = opts?.prevHistory ?? [];
  const configs = opts?.exerciseConfigs;

  const exercises: WorkoutExercise[] = routine.slots.map((slot) => {
    const cfg = configs?.get(slot.exerciseId);
    const catalogEx = opts?.catalogMap?.get(slot.exerciseId) ?? { name: slot.nameSnapshot };
    const isUnilateral = resolveIsUnilateral(catalogEx, cfg);
    const prevSets = findLastExerciseSets(slot.exerciseId, prevHistory);
    const sets: WorkoutSet[] = [];

    if (slot.setTargets && slot.setTargets.length > 0) {
      let workIdx = 0;
      for (const target of slot.setTargets) {
        if (target.phase === 'warmup') {
          sets.push({
            id: generateId('set'),
            phase: 'warmup',
            type: 'normal',
            weightKg: target.targetWeightKg ?? null,
            reps: target.repsMin ?? slot.repsMin ?? 8,
            durationSec: target.targetDurationSec ?? slot.targetDurationSec ?? null,
            done: false,
            restSecOverride: slot.restSec ?? null,
            weightOrigin: 'plan',
          });
        } else {
          const prev = extractSetPrefill(prevSets[workIdx] ?? prevSets[prevSets.length - 1]);
          workIdx += 1;
          const weightKg = prev.weightKg ?? target.targetWeightKg ?? slot.targetWeightKg ?? null;
          const reps = prev.reps ?? target.repsMin ?? slot.repsMin ?? null;
          const durationSec =
            prev.durationSec ?? target.targetDurationSec ?? slot.targetDurationSec ?? null;
          const origin: 'plan' | 'last' = prev.weightKg != null ? 'last' : 'plan';

          sets.push({
            id: generateId('set'),
            phase: 'work',
            type: target.type ?? 'normal',
            weightKg: isUnilateral ? null : weightKg,
            reps: isUnilateral ? null : reps,
            durationSec: isUnilateral ? null : durationSec,
            done: false,
            rir: slot.targetRir ?? null,
            sides: isUnilateral ? buildUnilateralSides(weightKg, reps, durationSec, origin) : null,
            restSecOverride: slot.restSec ?? cfg?.restSec ?? null,
            weightOrigin: origin,
          });
        }
      }
    } else {
      const warmupCount = Math.max(0, slot.warmupSets ?? 0);
      const workCount = Math.max(1, slot.sets);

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
        const prev = extractSetPrefill(prevSets[i] ?? prevSets[prevSets.length - 1]);
        const weightKg = prev.weightKg ?? slot.targetWeightKg ?? null;
        const reps = prev.reps ?? slot.repsMin ?? null;
        const durationSec = prev.durationSec ?? slot.targetDurationSec ?? null;
        const origin: 'plan' | 'last' = prev.weightKg != null ? 'last' : 'plan';

        sets.push({
          id: generateId('set'),
          phase: 'work',
          type: 'normal',
          weightKg: isUnilateral ? null : weightKg,
          reps: isUnilateral ? null : reps,
          durationSec: isUnilateral ? null : durationSec,
          done: false,
          rir: slot.targetRir ?? null,
          sides: isUnilateral ? buildUnilateralSides(weightKg, reps, durationSec, origin) : null,
          restSecOverride: slot.restSec ?? cfg?.restSec ?? null,
          weightOrigin: origin,
        });
      }
    }

    return {
      id: generateId('wex'),
      exerciseId: slot.exerciseId,
      routineSlotId: slot.id,
      nameSnapshot: slot.nameSnapshot,
      supersetGroupId: slot.supersetGroupId ?? null,
      supersetMode: slot.supersetMode ?? null,
      dbLoadSnapshot: cfg?.dbLoad ?? undefined,
      unitSnapshot: cfg?.unit ?? undefined,
      gymIdSnapshot: opts?.gymId ?? null,
      note: null,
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

export function copyWorkoutToDraft(
  session: WorkoutSession,
  opts?: { gymId?: string | null; now?: number },
): ActiveWorkoutDraft {
  const now = opts?.now ?? Date.now();
  const gymId = opts?.gymId !== undefined ? opts.gymId : (session.gymId ?? null);

  const exercises: WorkoutExercise[] = session.exercises.map((ex) => ({
    id: generateId('wex'),
    exerciseId: ex.exerciseId,
    routineSlotId: ex.routineSlotId,
    nameSnapshot: ex.nameSnapshot,
    supersetGroupId: ex.supersetGroupId ?? null,
    supersetMode: ex.supersetMode ?? null,
    dbLoadSnapshot: ex.dbLoadSnapshot,
    unitSnapshot: ex.unitSnapshot,
    gymIdSnapshot: gymId,
    note: null,
    sets: ex.sets.map((s) => {
      const hasWeight =
        s.weightKg != null ||
        (s.sides != null && (s.sides.L.weightKg != null || s.sides.R.weightKg != null));
      const origin: 'last' | 'plan' = hasWeight ? 'last' : 'plan';

      const clonedSides = s.sides
        ? {
            L: {
              ...s.sides.L,
              done: false,
              weightOrigin: s.sides.L.weightKg != null ? ('last' as const) : ('plan' as const),
            },
            R: {
              ...s.sides.R,
              done: false,
              weightOrigin: s.sides.R.weightKg != null ? ('last' as const) : ('plan' as const),
            },
          }
        : null;

      return {
        id: generateId('set'),
        phase: s.phase,
        type: s.type,
        weightKg: s.weightKg,
        reps: s.reps,
        partialReps: s.partialReps ?? null,
        durationSec: s.durationSec ?? null,
        distanceM: s.distanceM ?? null,
        rir: s.rir ?? null,
        done: false,
        sides: clonedSides,
        drops: s.drops ? s.drops.map((d) => ({ ...d })) : undefined,
        clusters: s.clusters ? s.clusters.map((c) => ({ ...c })) : undefined,
        tempo: s.tempo ?? null,
        note: null,
        restSecOverride: s.restSecOverride ?? null,
        weightOrigin: origin,
      };
    }),
  }));

  return {
    id: 'current',
    date: toLocalDateIso(now),
    startedAt: now,
    pausedAt: null,
    pausedSec: 0,
    name: session.name,
    routineId: session.routineId ?? null,
    gymId,
    exercises,
    updatedAt: now,
  };
}

export function suggestExercisesForMuscles(
  muscles: MuscleSlug[],
  catalog: CatalogExercise[],
  history: WorkoutSession[],
  opts?: { limitPerMuscle?: number; maxTotal?: number },
): CatalogExercise[] {
  const freq = new Map<string, number>();
  for (const session of history) {
    for (const ex of session.exercises) {
      freq.set(ex.exerciseId, (freq.get(ex.exerciseId) ?? 0) + 1);
    }
  }

  const chosen: CatalogExercise[] = [];
  const seen = new Set<string>();
  const perMuscleLimit = opts?.limitPerMuscle ?? (muscles.length <= 2 ? 2 : 1);
  const maxTotal = opts?.maxTotal ?? Math.max(6, muscles.length);

  for (const muscle of muscles) {
    const candidates = catalog
      .filter((c) => c.primaryMuscle === muscle && !seen.has(c.id))
      .sort((a, b) => (freq.get(b.id) ?? 0) - (freq.get(a.id) ?? 0));

    for (const candidate of candidates.slice(0, perMuscleLimit)) {
      if (chosen.length >= maxTotal) break;
      seen.add(candidate.id);
      chosen.push(candidate);
    }
  }

  return chosen;
}

function formatTargetedWorkoutName(muscles: MuscleSlug[]): string {
  const unique = Array.from(new Set(muscles));
  if (unique.length === 1) {
    return `${MUSCLE_METADATA[unique[0]].label} Focus`;
  }
  if (unique.length === 2) {
    return `${MUSCLE_METADATA[unique[0]].label} & ${MUSCLE_METADATA[unique[1]].label}`;
  }
  return 'Targeted Workout';
}

export function startSelectedExercisesWorkout(
  selectedExercises: CatalogExercise[],
  muscles: MuscleSlug[],
  history: WorkoutSession[],
  opts?: {
    gymId?: string | null;
    exerciseConfigs?: Map<string, ExerciseConfig>;
    now?: number;
  },
): ActiveWorkoutDraft {
  const now = opts?.now ?? Date.now();
  const seen = new Set<string>();
  const uniqueExercises: CatalogExercise[] = [];
  for (const ex of selectedExercises) {
    if (seen.has(ex.id)) continue;
    seen.add(ex.id);
    uniqueExercises.push(ex);
  }

  const exercises: WorkoutExercise[] = uniqueExercises.map((c) => {
    const cfg = opts?.exerciseConfigs?.get(c.id);
    const isUnilateral = resolveIsUnilateral(c, cfg);
    const prev = extractSetPrefill(findLastExerciseSets(c.id, history)[0]);
    const weightKg = prev.weightKg;
    const reps = prev.reps ?? (c.hold ? null : 10);
    const durationSec = prev.durationSec ?? (c.hold ? 30 : null);
    const origin: 'plan' | 'last' = weightKg != null ? 'last' : 'plan';
    const restSecOverride = cfg?.restSec ?? null;

    return {
      id: generateId('wex'),
      exerciseId: c.id,
      nameSnapshot: c.name,
      dbLoadSnapshot: cfg?.dbLoad ?? c.dbLoadDefault,
      unitSnapshot: cfg?.unit ?? undefined,
      gymIdSnapshot: opts?.gymId ?? null,
      sets: Array.from({ length: 3 }, () => ({
        id: generateId('set'),
        phase: 'work' as const,
        type: 'normal' as const,
        weightKg: isUnilateral ? null : weightKg,
        reps: isUnilateral ? null : reps,
        durationSec: isUnilateral ? null : durationSec,
        done: false,
        sides: isUnilateral ? buildUnilateralSides(weightKg, reps, durationSec, origin) : null,
        restSecOverride,
        weightOrigin: origin,
      })),
    };
  });

  return {
    id: 'current',
    date: toLocalDateIso(now),
    startedAt: now,
    pausedAt: null,
    pausedSec: 0,
    name: formatTargetedWorkoutName(muscles),
    routineId: null,
    gymId: opts?.gymId ?? null,
    exercises,
    updatedAt: now,
  };
}

export function startMuscleWorkout(
  muscles: MuscleSlug[],
  catalog: CatalogExercise[],
  history: WorkoutSession[],
  opts?: {
    gymId?: string | null;
    exerciseConfigs?: Map<string, ExerciseConfig>;
    now?: number;
  },
): ActiveWorkoutDraft {
  const chosen = suggestExercisesForMuscles(muscles, catalog, history);
  return startSelectedExercisesWorkout(chosen, muscles, history, opts);
}

/**
 * Shared bodyweight snapshotting helper invoked by all workout starters and exercise-add flows.
 * Stamps `draft.bodyWeightKgSnapshot` and each exercise's `bodyweightLoadPctSnapshot` + `bodyweightModeSnapshot`.
 */
export function attachBodyweightSnapshots(
  draft: ActiveWorkoutDraft,
  bodyweightKg: number | null,
  catalogMap: Map<string, CatalogExercise>,
  configs?: Map<string, ExerciseConfig>,
): ActiveWorkoutDraft {
  const normalizedBw =
    typeof bodyweightKg === 'number' && Number.isFinite(bodyweightKg) && bodyweightKg > 0
      ? bodyweightKg
      : null;

  return {
    ...draft,
    bodyWeightKgSnapshot: normalizedBw,
    exercises: draft.exercises.map((ex) => {
      const catalogEx = catalogMap.get(ex.exerciseId);
      const cfg = configs?.get(ex.exerciseId) ?? null;
      const meta = resolveExerciseBodyweightMeta(catalogEx, cfg);
      return {
        ...ex,
        bodyweightLoadPctSnapshot: meta.loadPct,
        bodyweightModeSnapshot: meta.mode,
      };
    }),
  };
}

/**
 * Loads the latest logged bodyweight from `db.weightLogs`, merges catalog + custom exercises
 * (unless provided), and stamps bodyweight snapshots onto `draft`.
 */
export async function attachLatestBodyweightSnapshots(
  draft: ActiveWorkoutDraft,
  opts?: {
    catalogMap?: Map<string, CatalogExercise>;
    configs?: Map<string, ExerciseConfig>;
  },
): Promise<ActiveWorkoutDraft> {
  const [weightLogs, customExercises, configRows, catalogRows] = await Promise.all([
    db.weightLogs.toArray(),
    opts?.catalogMap ? Promise.resolve([]) : db.customExercises.toArray(),
    opts?.configs ? Promise.resolve([]) : db.exerciseConfigs.toArray(),
    opts?.catalogMap ? Promise.resolve([]) : loadExerciseCatalog().catch(() => []),
  ]);

  let latestBw: number | null = null;
  if (weightLogs.length > 0) {
    weightLogs.sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      if (a.recordedAt !== b.recordedAt) return (b.recordedAt ?? '').localeCompare(a.recordedAt ?? '');
      return (b.createdAt ?? 0) - (a.createdAt ?? 0);
    });
    const top = weightLogs[0];
    if (top && Number.isFinite(top.weightKg) && top.weightKg > 0) {
      latestBw = top.weightKg;
    }
  }

  let catalogMap = opts?.catalogMap;
  if (!catalogMap) {
    catalogMap = new Map<string, CatalogExercise>();
    for (const c of catalogRows) catalogMap.set(c.id, c);
    for (const c of customExercises) catalogMap.set(c.id, c);
  }

  const configMap =
    opts?.configs ?? new Map<string, ExerciseConfig>(configRows.map((c) => [c.id, c]));

  return attachBodyweightSnapshots(draft, latestBw, catalogMap, configMap);
}
