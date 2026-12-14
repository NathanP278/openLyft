import { db, generateId } from '@/lib/db/openlyft-db';
import { loadExerciseCatalog } from '@/lib/exercises/catalog-client';
import { advanceRotation } from '@/lib/routines/schedule';
import { resolveExerciseBodyweightMeta } from '@/lib/training/bodyweight-load';
import { materializeTrainingDay } from '@/lib/workout/training-days';
import { maybeAutoSyncSuite } from '@/lib/suite/auto-sync';
import type { CatalogExercise, ExerciseConfig } from '@/types/exercise';
import type {
  ActiveWorkoutDraft,
  Routine,
  RoutineSlot,
  SideSetData,
  WorkoutExercise,
  WorkoutSession,
  WorkoutSet,
} from '@/types/workout';

const FORGOTTEN_IDLE_THRESHOLD_MS = 30 * 60_000;

function getLatestCompletedSetAt(
  draft: Pick<ActiveWorkoutDraft, 'startedAt' | 'exercises'>,
): number {
  let latest = draft.startedAt;
  for (const ex of draft.exercises) {
    for (const s of ex.sets) {
      if (s.done && s.completedAt && s.completedAt > latest) {
        latest = s.completedAt;
      }
    }
  }
  return latest;
}

export function computeActiveDurationSec(
  draft: Pick<ActiveWorkoutDraft, 'startedAt' | 'pausedAt' | 'pausedSec' | 'pausedSecAtLastSet'> & {
    exercises?: ActiveWorkoutDraft['exercises'];
  },
  refNow: number = Date.now(),
  opts?: { trimmedToLastSet?: boolean },
): { durationSec: number; totalPausedSec: number } {
  const latestSetAt = draft.exercises
    ? getLatestCompletedSetAt({ startedAt: draft.startedAt, exercises: draft.exercises })
    : null;
  const isTrimmed =
    Boolean(opts?.trimmedToLastSet) ||
    (latestSetAt !== null && latestSetAt > draft.startedAt && refNow <= latestSetAt);

  if (isTrimmed && draft.pausedSecAtLastSet !== undefined) {
    const totalPausedSec = Math.max(0, draft.pausedSecAtLastSet);
    const rawElapsedSec = Math.max(0, Math.round((refNow - draft.startedAt) / 1000));
    return {
      durationSec: Math.max(0, rawElapsedSec - totalPausedSec),
      totalPausedSec,
    };
  }

  const activePauseSec = draft.pausedAt
    ? Math.max(0, Math.round((refNow - draft.pausedAt) / 1000))
    : 0;
  const totalPausedSec = Math.max(0, draft.pausedSec + activePauseSec);
  const rawElapsedSec = Math.max(0, Math.round((refNow - draft.startedAt) / 1000));
  return {
    durationSec: Math.max(0, rawElapsedSec - totalPausedSec),
    totalPausedSec,
  };
}

/**
 * Coalesces mid-exercise swap pairs (`original` followed immediately by `substitute`
 * with `swappedFrom === original.exerciseId`) so updating a routine template preserves
 * the combined working set count instead of fragmenting into two half-length slots.
 */
function coalesceSwappedExercises(
  exercises: WorkoutExercise[],
): Array<{ exercise: WorkoutExercise; combinedWorkSets: number; combinedWarmupSets: number }> {
  const result: Array<{
    exercise: WorkoutExercise;
    combinedWorkSets: number;
    combinedWarmupSets: number;
  }> = [];

  for (let i = 0; i < exercises.length; i++) {
    const cur = exercises[i];
    const next = exercises[i + 1];
    if (next && next.swappedFrom === cur.exerciseId) {
      const curWork = cur.sets.filter((s) => s.phase !== 'warmup').length;
      const nextWork = next.sets.filter((s) => s.phase !== 'warmup').length;
      const curWarm = cur.sets.filter((s) => s.phase === 'warmup').length;
      const nextWarm = next.sets.filter((s) => s.phase === 'warmup').length;
      result.push({
        exercise: next,
        combinedWorkSets: Math.max(1, curWork + nextWork),
        combinedWarmupSets: curWarm + nextWarm,
      });
      i += 1; // Skip the substitute already merged with its split predecessor
    } else {
      result.push({
        exercise: cur,
        combinedWorkSets: Math.max(1, cur.sets.filter((s) => s.phase !== 'warmup').length),
        combinedWarmupSets: cur.sets.filter((s) => s.phase === 'warmup').length,
      });
    }
  }
  return result;
}

export function computeRoutineDiff(
  draft: ActiveWorkoutDraft,
  routine: Routine,
  now: number = Date.now(),
): { hasChanges: boolean; summary: string[]; updatedRoutine: Routine } {
  const summary: string[] = [];
  const coalesced = coalesceSwappedExercises(draft.exercises);

  const updatedSlots: RoutineSlot[] = coalesced.map(
    ({ exercise: ex, combinedWorkSets, combinedWarmupSets }, idx) => {
      const existing =
        routine.slots.find((s) => s.exerciseId === ex.exerciseId) ??
        (ex.swappedFrom
          ? routine.slots.find((s) => s.exerciseId === ex.swappedFrom)
          : undefined) ??
        routine.slots[idx];
      const workSets = ex.sets.filter((s) => s.phase !== 'warmup');
      const latestWeight =
        workSets.find((s) => s.done && s.weightKg != null)?.weightKg ??
        workSets.find((s) => s.weightKg != null)?.weightKg ??
        existing?.targetWeightKg ??
        null;

      return {
        id: existing?.id ?? generateId('slot'),
        exerciseId: ex.exerciseId,
        nameSnapshot: ex.nameSnapshot,
        sets: combinedWorkSets,
        warmupSets: combinedWarmupSets > 0 ? combinedWarmupSets : undefined,
        repsMin: existing?.repsMin ?? null,
        repsMax: existing?.repsMax ?? null,
        targetWeightKg: existing?.targetWeightKg != null ? latestWeight : null,
        targetDurationSec: existing?.targetDurationSec ?? null,
        targetRir: existing?.targetRir ?? null,
        restSec: workSets[0]?.restSecOverride ?? existing?.restSec ?? null,
        supersetGroupId: ex.supersetGroupId ?? null,
        supersetMode: ex.supersetMode ?? null,
        note: ex.note ?? existing?.note ?? null,
        ...(existing?.setTargets && existing.setTargets.length > 0
          ? { setTargets: existing.setTargets }
          : {}),
      };
    },
  );

  if (updatedSlots.length !== routine.slots.length) {
    summary.push(`Exercises changed (${routine.slots.length} → ${updatedSlots.length})`);
  }

  const maxLen = Math.max(routine.slots.length, updatedSlots.length);
  for (let i = 0; i < maxLen; i++) {
    const prev = routine.slots[i];
    const next = updatedSlots[i];
    if (!prev && next) {
      summary.push(`Added ${next.nameSnapshot}`);
    } else if (prev && !next) {
      summary.push(`Removed ${prev.nameSnapshot}`);
    } else if (prev && next) {
      if (prev.exerciseId !== next.exerciseId) {
        summary.push(`Swapped ${prev.nameSnapshot} → ${next.nameSnapshot}`);
      } else {
        if (prev.sets !== next.sets) {
          summary.push(`${next.nameSnapshot}: ${prev.sets} → ${next.sets} sets`);
        }
        if (
          prev.targetWeightKg != null &&
          next.targetWeightKg != null &&
          prev.targetWeightKg !== next.targetWeightKg
        ) {
          summary.push(
            `${next.nameSnapshot}: target weight updated to ${next.targetWeightKg} kg`,
          );
        }
      }
    }
  }

  return {
    hasChanges: summary.length > 0,
    summary,
    updatedRoutine: { ...routine, slots: updatedSlots, updatedAt: now },
  };
}

export function checkForgottenEndTime(
  draft: ActiveWorkoutDraft,
  now: number = Date.now(),
): {
  shouldPrompt: boolean;
  suggestedFinishedAt: number;
  idleMinutes: number;
} {
  if (draft.reopenedFromWorkoutId && draft.originalFinishedAt != null) {
    return {
      shouldPrompt: false,
      suggestedFinishedAt: draft.originalFinishedAt,
      idleMinutes: 0,
    };
  }
  let latestActivityAt = draft.startedAt;
  for (const ex of draft.exercises) {
    for (const s of ex.sets) {
      if (s.done && s.completedAt && s.completedAt > latestActivityAt) {
        latestActivityAt = s.completedAt;
      }
    }
  }
  const idleMs = Math.max(0, now - latestActivityAt);
  return {
    shouldPrompt: idleMs > FORGOTTEN_IDLE_THRESHOLD_MS,
    suggestedFinishedAt: latestActivityAt,
    idleMinutes: Math.floor(idleMs / 60_000),
  };
}

function stripTransientSetFields(set: WorkoutSet): WorkoutSet {
  const clean: WorkoutSet = { ...set };
  delete clean.weightOrigin;
  if (clean.sides) {
    const cleanL: SideSetData = { ...clean.sides.L };
    const cleanR: SideSetData = { ...clean.sides.R };
    delete cleanL.weightOrigin;
    delete cleanR.weightOrigin;
    clean.sides = { L: cleanL, R: cleanR };
  }
  return clean;
}

function toLocalDateIso(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export async function finishActiveWorkout(
  draft: ActiveWorkoutDraft,
  opts?: {
    date?: string;
    startedAt?: number;
    finishedAt?: number;
    durationSec?: number;
    resetPausedSec?: boolean;
    note?: string | null;
    name?: string;
    rating?: number;
  },
): Promise<WorkoutSession> {
  const now = Date.now();
  const existingSession = draft.reopenedFromWorkoutId
    ? await db.workouts.get(draft.reopenedFromWorkoutId)
    : undefined;
  const previousDate = existingSession?.date;

  const isReopened = Boolean(draft.reopenedFromWorkoutId);
  const hasExplicitTimeOverride =
    opts?.startedAt !== undefined ||
    opts?.date !== undefined ||
    opts?.durationSec !== undefined ||
    opts?.resetPausedSec === true;

  const preservedFinishedAt =
    isReopened && opts?.finishedAt === undefined && !hasExplicitTimeOverride
      ? (draft.originalFinishedAt ?? existingSession?.finishedAt)
      : undefined;
  const rawFinishedAt = opts?.finishedAt ?? preservedFinishedAt ?? now;
  const { durationSec: computedDurationSec, totalPausedSec } = computeActiveDurationSec(
    draft,
    rawFinishedAt,
  );
  const durationSec =
    isReopened &&
    opts?.finishedAt === undefined &&
    !hasExplicitTimeOverride &&
    (draft.originalDurationSec != null || existingSession?.durationSec != null)
      ? (draft.originalDurationSec ?? existingSession?.durationSec ?? computedDurationSec)
      : computedDurationSec;

  const finalDate = opts?.date ?? draft.date;
  let finalStartedAt = opts?.startedAt ?? draft.startedAt;
  let finalFinishedAt = rawFinishedAt;

  if (
    !hasExplicitTimeOverride &&
    !isReopened &&
    finalDate !== toLocalDateIso(draft.startedAt)
  ) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(finalDate);
    if (match) {
      const y = Number(match[1]);
      const m = Number(match[2]);
      const d = Number(match[3]);
      const probe = new Date(y, m - 1, d, 12, 0, 0);
      if (probe.getFullYear() === y && probe.getMonth() === m - 1 && probe.getDate() === d) {
        const clampedDurationSec = Math.min(Math.max(durationSec, 60), 8 * 3600);
        finalStartedAt = probe.getTime();
        finalFinishedAt = finalStartedAt + clampedDurationSec * 1000;
      }
    }
  }

  const finalPausedSec = opts?.resetPausedSec ? 0 : totalPausedSec;
  const finalDurationSec =
    opts?.durationSec !== undefined
      ? Math.max(0, Math.round(opts.durationSec))
      : hasExplicitTimeOverride
        ? Math.max(0, Math.round((finalFinishedAt - finalStartedAt) / 1000) - finalPausedSec)
        : finalFinishedAt === rawFinishedAt
          ? durationSec
          : Math.max(0, Math.round((finalFinishedAt - finalStartedAt) / 1000));

  const session: WorkoutSession = {
    id: existingSession?.id ?? draft.reopenedFromWorkoutId ?? generateId('wrk'),
    date: finalDate,
    startedAt: finalStartedAt,
    finishedAt: finalFinishedAt,
    durationSec: finalDurationSec,
    pausedSec: finalPausedSec,
    name: opts?.name ?? draft.name,
    routineId: draft.routineId ?? null,
    gymId: draft.gymId ?? null,
    bodyWeightKgSnapshot: draft.bodyWeightKgSnapshot ?? null,
    isDeload: draft.isDeload,
    note: opts?.note !== undefined ? opts.note : (draft.note ?? null),
    rating: opts?.rating ?? existingSession?.rating ?? null,
    exercises: draft.exercises.map((ex) => ({
      ...ex,
      sets: ex.sets.map(stripTransientSetFields),
    })),
    createdAt: existingSession?.createdAt ?? now,
    updatedAt: now,
  };

  await db.transaction(
    'rw',
    [db.workouts, db.activeWorkout, db.userSettings],
    async () => {
      await db.workouts.put(session);
      await db.activeWorkout.delete('current');

      if (session.routineId && !draft.reopenedFromWorkoutId) {
        const settings = await db.userSettings.get('active');
        if (settings && settings.scheduleMode === 'rotation') {
          const advanced = advanceRotation(settings, session.routineId, now);
          if (advanced !== settings) {
            await db.userSettings.put(advanced);
          }
        }
      }
    },
  );

  await materializeTrainingDay(session.date);
  if (previousDate && previousDate !== session.date) {
    await materializeTrainingDay(previousDate);
  }
  void maybeAutoSyncSuite('workout');

  if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
    navigator.storage.persist().catch(() => {});
  }

  return session;
}

export async function reopenFinishedWorkout(
  workoutId: string,
  now: number = Date.now(),
  opts?: {
    catalogMap?: Map<string, CatalogExercise>;
    configs?: Map<string, ExerciseConfig>;
  },
): Promise<ActiveWorkoutDraft> {
  const workout = await db.workouts.get(workoutId);
  if (!workout) {
    throw new Error(`Workout not found: ${workoutId}`);
  }

  // Backfill missing (undefined) bodyweight snapshots on legacy sessions while preserving explicit 0% opt-outs
  const needsBwBackfill = workout.exercises.some(
    (ex) => ex.bodyweightModeSnapshot === undefined && ex.bodyweightLoadPctSnapshot === undefined,
  );
  let catalogMap = opts?.catalogMap;
  let configMap = opts?.configs;
  if (needsBwBackfill) {
    const [catalogRows, customRows, configRows] = await Promise.all([
      catalogMap ? Promise.resolve([]) : loadExerciseCatalog().catch(() => []),
      catalogMap ? Promise.resolve([]) : db.customExercises.toArray(),
      configMap ? Promise.resolve([]) : db.exerciseConfigs.toArray(),
    ]);
    if (!catalogMap) {
      catalogMap = new Map<string, CatalogExercise>();
      for (const c of catalogRows) catalogMap.set(c.id, c);
      for (const c of customRows) catalogMap.set(c.id, c);
    }
    if (!configMap) {
      configMap = new Map<string, ExerciseConfig>(configRows.map((c) => [c.id, c]));
    }
  }

  const draft: ActiveWorkoutDraft = {
    id: 'current',
    date: workout.date,
    startedAt: workout.startedAt,
    pausedAt: null,
    pausedSec: workout.pausedSec,
    name: workout.name,
    routineId: workout.routineId ?? null,
    gymId: workout.gymId ?? null,
    bodyWeightKgSnapshot: workout.bodyWeightKgSnapshot ?? null,
    isDeload: workout.isDeload,
    note: workout.note ?? null,
    exercises: workout.exercises.map((ex) => {
      const missingBw =
        ex.bodyweightModeSnapshot === undefined && ex.bodyweightLoadPctSnapshot === undefined;
      const bwMeta = missingBw
        ? resolveExerciseBodyweightMeta(
            catalogMap?.get(ex.exerciseId),
            configMap?.get(ex.exerciseId) ?? null,
          )
        : null;
      return {
        ...ex,
        ...(bwMeta
          ? {
              bodyweightLoadPctSnapshot: bwMeta.loadPct,
              bodyweightModeSnapshot: bwMeta.mode,
            }
          : {}),
        sets: ex.sets.map((s) => ({
          ...s,
          sides: s.sides ? { L: { ...s.sides.L }, R: { ...s.sides.R } } : null,
        })),
      };
    }),
    reopenedFromWorkoutId: workout.id,
    originalFinishedAt: workout.finishedAt,
    originalDurationSec: workout.durationSec,
    updatedAt: now,
  };

  await db.activeWorkout.put(draft);
  return draft;
}
