import { cacheDb, db } from '@/lib/db/openlyft-db';
import { computeEffectiveLoadKg } from '@/lib/training/bodyweight-load';
import type { MuscleSlug } from '@/types/exercise';
import type {
  TrainingDaySummary,
  WorkoutExercise,
  WorkoutSession,
  WorkoutSet,
} from '@/types/workout';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function getWeakSideSetStats(
  set: WorkoutSet,
): { weightKg: number; reps: number } | null {
  if (!set.sides) return null;
  const { L, R } = set.sides;
  if (!L.done || !R.done) return null;
  return {
    weightKg: Math.min(L.weightKg ?? 0, R.weightKg ?? 0),
    reps: Math.min(Math.max(0, L.reps ?? 0), Math.max(0, R.reps ?? 0)),
  };
}

function computeExerciseWorkingVolumeRaw(
  exercise: WorkoutExercise,
  bodyweightKg?: number | null,
): number {
  const bwMode = exercise.bodyweightModeSnapshot ?? 'none';
  const bwPct = exercise.bodyweightLoadPctSnapshot ?? 0;
  const isBw = bwMode !== 'none' && bwPct > 0;
  const bwOpts = isBw ? { bodyweightKg, loadPct: bwPct, mode: bwMode } : null;
  const multiplier = !isBw && exercise.dbLoadSnapshot === 'each' ? 2 : 1;

  let total = 0;
  const sets = exercise.sets;
  for (let i = 0; i < sets.length; i++) {
    const set = sets[i];
    if (!set.done || set.phase === 'warmup') continue;

    if (set.sides) {
      const l = set.sides.L;
      const r = set.sides.R;
      const lReps = l.done ? Math.max(0, l.reps ?? 0) : 0;
      const rReps = r.done ? Math.max(0, r.reps ?? 0) : 0;
      if (lReps > 0) {
        const lWeight = bwOpts
          ? computeEffectiveLoadKg(l.weightKg, bwOpts)
          : Math.max(0, l.weightKg ?? 0);
        total += lWeight * lReps;
      }
      if (rReps > 0) {
        const rWeight = bwOpts
          ? computeEffectiveLoadKg(r.weightKg, bwOpts)
          : Math.max(0, r.weightKg ?? 0);
        total += rWeight * rReps;
      }
      continue;
    }

    let baseReps = 0;
    if (set.reps !== null && set.reps !== undefined) {
      baseReps = set.reps > 0 ? set.reps : 0;
    } else if (set.clusters && set.clusters.length > 0) {
      for (let c = 0; c < set.clusters.length; c++) {
        const cr = set.clusters[c].reps;
        if (cr > 0) baseReps += cr;
      }
    }

    // Timed holds with no reps never produce fake rep-volume tonnage
    const drops = set.drops;
    if (baseReps <= 0 && (!drops || drops.length === 0)) {
      continue;
    }

    const baseWeight = bwOpts
      ? computeEffectiveLoadKg(set.weightKg, bwOpts)
      : Math.max(0, set.weightKg ?? 0);

    total += baseWeight * baseReps * multiplier;

    if (drops && drops.length > 0) {
      for (let d = 0; d < drops.length; d++) {
        const drop = drops[d];
        const dropWeight = bwOpts
          ? computeEffectiveLoadKg(drop.weightKg, bwOpts)
          : Math.max(0, drop.weightKg);
        const dr = drop.reps > 0 ? drop.reps : 0;
        total += dropWeight * dr * multiplier;
      }
    }
  }

  return total;
}

/**
 * Computes total working volume in kg for a workout session.
 * - Warm-up sets (`phase === 'warmup'`) are strictly excluded.
 * - Unilateral (`sides`) sets sum L + R independently without doubling.
 * - Bilateral sets with `dbLoadSnapshot === 'each'` are multiplied by 2 (except bodyweight/assisted).
 * - Bodyweight/assisted exercises compute effective load from `session.bodyWeightKgSnapshot` & `exercise.bodyweightLoadPctSnapshot`.
 */
export function computeWorkingVolumeKg(
  session: Pick<WorkoutSession, 'exercises' | 'bodyWeightKgSnapshot'>,
): number {
  let total = 0;
  const exercises = session.exercises;
  const bwKg = session.bodyWeightKgSnapshot;
  for (let i = 0; i < exercises.length; i++) {
    total += computeExerciseWorkingVolumeRaw(exercises[i], bwKg);
  }
  return round2(total);
}

export function countWorkingSets(
  session: Pick<WorkoutSession, 'exercises'>,
): number {
  let count = 0;
  const exercises = session.exercises;
  for (let i = 0; i < exercises.length; i++) {
    const sets = exercises[i].sets;
    for (let j = 0; j < sets.length; j++) {
      const set = sets[j];
      if (set.done && set.phase !== 'warmup') {
        count += 1;
      }
    }
  }
  return count;
}

function buildTrainingDaySummary(
  dateIso: string,
  sessions: WorkoutSession[],
  primaryMuscleById: Map<string, MuscleSlug>,
  now: number,
): TrainingDaySummary {
  let durationSec = 0;
  let workingSets = 0;
  let volumeKg = 0;
  const primaryMusclesSet = new Set<MuscleSlug>();
  const sessionNames: string[] = [];

  const sorted = sessions.slice().sort((a, b) => a.startedAt - b.startedAt);
  for (let i = 0; i < sorted.length; i++) {
    const session = sorted[i];
    durationSec += Math.max(0, session.durationSec);
    workingSets += countWorkingSets(session);
    volumeKg += computeWorkingVolumeKg(session);
    sessionNames.push(session.name);

    const exList = session.exercises;
    for (let j = 0; j < exList.length; j++) {
      const exercise = exList[j];
      let hasDoneWorking = false;
      for (let k = 0; k < exercise.sets.length; k++) {
        if (exercise.sets[k].done && exercise.sets[k].phase !== 'warmup') {
          hasDoneWorking = true;
          break;
        }
      }
      if (!hasDoneWorking) continue;
      const muscle = primaryMuscleById.get(exercise.exerciseId);
      if (muscle) primaryMusclesSet.add(muscle);
    }
  }

  return {
    id: dateIso,
    date: dateIso,
    sessionCount: sorted.length,
    durationSec,
    workingSets,
    volumeKg: round2(volumeKg),
    primaryMuscles: Array.from(primaryMusclesSet),
    sessionNames,
    updatedAt: now,
  };
}

/**
 * Recomputes and persists the `trainingDays` summary row for `dateIso` (`YYYY-MM-DD`).
 * Deletes the row if no workouts remain on that date.
 */
export async function materializeTrainingDay(
  dateIso: string,
): Promise<TrainingDaySummary | null> {
  const sessions = await db.workouts.where('date').equals(dateIso).toArray();
  if (sessions.length === 0) {
    await db.trainingDays.delete(dateIso);
    return null;
  }

  const exIdSet = new Set<string>();
  for (let i = 0; i < sessions.length; i++) {
    for (const e of sessions[i].exercises) exIdSet.add(e.exerciseId);
  }
  const exerciseIds = Array.from(exIdSet);

  const [catalogRows, customRows] = await Promise.all([
    cacheDb.exercises.bulkGet(exerciseIds),
    db.customExercises.bulkGet(exerciseIds),
  ]);

  const primaryMuscleById = new Map<string, MuscleSlug>();
  for (const row of catalogRows) {
    if (row) primaryMuscleById.set(row.id, row.primaryMuscle);
  }
  for (const row of customRows) {
    if (row) primaryMuscleById.set(row.id, row.primaryMuscle);
  }

  const summary = buildTrainingDaySummary(dateIso, sessions, primaryMuscleById, Date.now());
  await db.trainingDays.put(summary);
  return summary;
}

/**
 * Batched version of `materializeTrainingDay` for bulk imports & restores:
 * replaces N sequential IndexedDB queries/puts with 1 workout lookup, 1 bulk exercise lookup,
 * and 1 bulkPut/bulkDelete on `trainingDays`.
 */
export async function materializeTrainingDays(
  dates: Iterable<string>,
): Promise<void> {
  const uniqueDates = Array.from(new Set(dates));
  if (uniqueDates.length === 0) return;
  if (uniqueDates.length === 1) {
    await materializeTrainingDay(uniqueDates[0]);
    return;
  }

  const allSessions = await db.workouts.where('date').anyOf(uniqueDates).toArray();
  const byDate = new Map<string, WorkoutSession[]>();
  const exIdSet = new Set<string>();
  for (let i = 0; i < allSessions.length; i++) {
    const s = allSessions[i];
    let list = byDate.get(s.date);
    if (!list) {
      list = [s];
      byDate.set(s.date, list);
    } else {
      list.push(s);
    }
    for (let j = 0; j < s.exercises.length; j++) {
      exIdSet.add(s.exercises[j].exerciseId);
    }
  }

  const exerciseIds = Array.from(exIdSet);
  const [catalogRows, customRows] =
    exerciseIds.length > 0
      ? await Promise.all([
          cacheDb.exercises.bulkGet(exerciseIds),
          db.customExercises.bulkGet(exerciseIds),
        ])
      : [[], []];

  const primaryMuscleById = new Map<string, MuscleSlug>();
  for (const row of catalogRows) {
    if (row) primaryMuscleById.set(row.id, row.primaryMuscle);
  }
  for (const row of customRows) {
    if (row) primaryMuscleById.set(row.id, row.primaryMuscle);
  }

  const now = Date.now();
  const toPut: TrainingDaySummary[] = [];
  const toDelete: string[] = [];

  for (let i = 0; i < uniqueDates.length; i++) {
    const dateIso = uniqueDates[i];
    const daySessions = byDate.get(dateIso);
    if (!daySessions || daySessions.length === 0) {
      toDelete.push(dateIso);
    } else {
      toPut.push(buildTrainingDaySummary(dateIso, daySessions, primaryMuscleById, now));
    }
  }

  await db.transaction('rw', db.trainingDays, async () => {
    if (toDelete.length > 0) await db.trainingDays.bulkDelete(toDelete);
    if (toPut.length > 0) await db.trainingDays.bulkPut(toPut);
  });
}
