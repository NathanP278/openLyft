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

function setWorkingVolumeKg(
  set: WorkoutSet,
  exercise: WorkoutExercise,
  bodyweightKg?: number | null,
): number {
  if (!set.done || set.phase === 'warmup') return 0;

  const bwMode = exercise.bodyweightModeSnapshot ?? 'none';
  const bwPct = exercise.bodyweightLoadPctSnapshot ?? 0;
  const isBw = bwMode !== 'none' && bwPct > 0;
  const bwOpts = isBw ? { bodyweightKg, loadPct: bwPct, mode: bwMode } : null;

  if (set.sides) {
    const lReps = set.sides.L.done ? Math.max(0, set.sides.L.reps ?? 0) : 0;
    const rReps = set.sides.R.done ? Math.max(0, set.sides.R.reps ?? 0) : 0;
    const lWeight = lReps > 0
      ? (bwOpts ? computeEffectiveLoadKg(set.sides.L.weightKg, bwOpts) : Math.max(0, set.sides.L.weightKg ?? 0))
      : 0;
    const rWeight = rReps > 0
      ? (bwOpts ? computeEffectiveLoadKg(set.sides.R.weightKg, bwOpts) : Math.max(0, set.sides.R.weightKg ?? 0))
      : 0;
    return lWeight * lReps + rWeight * rReps;
  }

  const baseReps =
    set.reps !== null && set.reps !== undefined
      ? Math.max(0, set.reps)
      : (set.clusters?.reduce((sum, c) => sum + Math.max(0, c.reps), 0) ?? 0);

  // Timed holds with no reps never produce fake rep-volume tonnage
  if (baseReps <= 0 && (!set.drops || set.drops.length === 0)) {
    return 0;
  }

  const multiplier = !isBw && exercise.dbLoadSnapshot === 'each' ? 2 : 1;
  const baseWeight = bwOpts
    ? computeEffectiveLoadKg(set.weightKg, bwOpts)
    : Math.max(0, set.weightKg ?? 0);

  let total = baseWeight * baseReps * multiplier;

  if (set.drops && set.drops.length > 0) {
    for (const drop of set.drops) {
      const dropWeight = bwOpts
        ? computeEffectiveLoadKg(drop.weightKg, bwOpts)
        : Math.max(0, drop.weightKg);
      total += dropWeight * Math.max(0, drop.reps) * multiplier;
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
  for (const exercise of session.exercises) {
    for (const set of exercise.sets) {
      total += setWorkingVolumeKg(set, exercise, session.bodyWeightKgSnapshot);
    }
  }
  return round2(total);
}

export function countWorkingSets(
  session: Pick<WorkoutSession, 'exercises'>,
): number {
  let count = 0;
  for (const exercise of session.exercises) {
    for (const set of exercise.sets) {
      if (set.done && set.phase !== 'warmup') {
        count += 1;
      }
    }
  }
  return count;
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

  const exerciseIds = Array.from(
    new Set(sessions.flatMap((s) => s.exercises.map((e) => e.exerciseId))),
  );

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

  let durationSec = 0;
  let workingSets = 0;
  let volumeKg = 0;
  const primaryMusclesSet = new Set<MuscleSlug>();
  const sessionNames: string[] = [];

  const sorted = [...sessions].sort((a, b) => a.startedAt - b.startedAt);
  for (const session of sorted) {
    durationSec += Math.max(0, session.durationSec);
    workingSets += countWorkingSets(session);
    volumeKg += computeWorkingVolumeKg(session);
    sessionNames.push(session.name);

    for (const exercise of session.exercises) {
      const hasDoneWorking = exercise.sets.some(
        (s) => s.done && s.phase !== 'warmup',
      );
      if (!hasDoneWorking) continue;
      const muscle = primaryMuscleById.get(exercise.exerciseId);
      if (muscle) primaryMusclesSet.add(muscle);
    }
  }

  const summary: TrainingDaySummary = {
    id: dateIso,
    date: dateIso,
    sessionCount: sorted.length,
    durationSec,
    workingSets,
    volumeKg: round2(volumeKg),
    primaryMuscles: Array.from(primaryMusclesSet),
    sessionNames,
    updatedAt: Date.now(),
  };

  await db.trainingDays.put(summary);
  return summary;
}
