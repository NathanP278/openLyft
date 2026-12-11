import { cacheDb, db } from '@/lib/db/openlift-db';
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

function setWorkingVolumeKg(set: WorkoutSet, exercise: WorkoutExercise): number {
  if (!set.done || set.phase === 'warmup') return 0;

  if (set.sides) {
    const lVol = set.sides.L.done
      ? Math.max(0, set.sides.L.weightKg ?? 0) * Math.max(0, set.sides.L.reps ?? 0)
      : 0;
    const rVol = set.sides.R.done
      ? Math.max(0, set.sides.R.weightKg ?? 0) * Math.max(0, set.sides.R.reps ?? 0)
      : 0;
    return lVol + rVol;
  }

  const multiplier = exercise.dbLoadSnapshot === 'each' ? 2 : 1;
  const baseWeight = Math.max(0, set.weightKg ?? 0);
  const baseReps =
    set.reps !== null && set.reps !== undefined
      ? Math.max(0, set.reps)
      : (set.clusters?.reduce((sum, c) => sum + Math.max(0, c.reps), 0) ?? 0);

  let total = baseWeight * baseReps * multiplier;

  if (set.drops && set.drops.length > 0) {
    for (const drop of set.drops) {
      total += Math.max(0, drop.weightKg) * Math.max(0, drop.reps) * multiplier;
    }
  }

  return total;
}

/**
 * Computes total working volume in kg for a workout session.
 * - Warm-up sets (`phase === 'warmup'`) are strictly excluded.
 * - Unilateral (`sides`) sets sum L + R independently.
 * - Bilateral sets with `dbLoadSnapshot === 'each'` are multiplied by 2.
 */
export function computeWorkingVolumeKg(
  session: Pick<WorkoutSession, 'exercises'>,
): number {
  let total = 0;
  for (const exercise of session.exercises) {
    for (const set of exercise.sets) {
      total += setWorkingVolumeKg(set, exercise);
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
