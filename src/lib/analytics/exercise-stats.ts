import { effectiveSetWeightAndReps, estimate1RM } from '@/lib/training/effort';
import { computeWorkingVolumeKg } from '@/lib/workout/training-days';
import type { WorkoutSession } from '@/types/workout';

export const REP_MAX_RUNGS = [1, 2, 3, 5, 8, 10, 12] as const;

export interface RepMaxRecord {
  reps: number;
  weightKg: number;
  actualReps: number;
  date: string;
  workoutId: string;
}

export interface ExerciseHistoryPoint {
  date: string;
  workoutId: string;
  bestE1rmKg: number | null;
  topWeightKg: number;
  sessionVolumeKg: number;
}

export interface ExerciseSummary {
  exerciseId: string;
  sessionCount: number;
  totalWorkingSets: number;
  heaviestWeightKg: number | null;
  bestE1rmKg: number | null;
  bestSetVolumeKg: number | null;
  bestSessionVolumeKg: number | null;
  mostReps: number | null;
  historyPoints: ExerciseHistoryPoint[];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Computes the Pareto-front Rep-Max Set Records Ladder (`1, 2, 3, 5, 8, 10, 12` reps).
 * - Warm-up sets and 0-rep failed attempts are strictly excluded.
 * - For each target rung `R`, finds the heaviest completed working set with `actualReps >= R`.
 */
export function computeRepMaxLadder(
  exerciseId: string,
  sessions: WorkoutSession[],
): RepMaxRecord[] {
  const candidates: Array<{
    weightKg: number;
    actualReps: number;
    date: string;
    workoutId: string;
    finishedAt: number;
  }> = [];

  for (const session of sessions) {
    for (const ex of session.exercises) {
      if (ex.exerciseId !== exerciseId) continue;
      for (const s of ex.sets) {
        const eff = effectiveSetWeightAndReps(s, { dbLoad: ex.dbLoadSnapshot });
        if (!eff || eff.weightKg <= 0 || eff.reps <= 0) continue;
        candidates.push({
          weightKg: round2(eff.weightKg),
          actualReps: eff.reps,
          date: session.date,
          workoutId: session.id,
          finishedAt: session.finishedAt,
        });
      }
    }
  }

  const ladder: RepMaxRecord[] = [];
  for (const rung of REP_MAX_RUNGS) {
    let best: (typeof candidates)[number] | null = null;
    for (const c of candidates) {
      if (c.actualReps < rung) continue;
      if (
        !best ||
        c.weightKg > best.weightKg ||
        (c.weightKg === best.weightKg && c.actualReps > best.actualReps) ||
        (c.weightKg === best.weightKg &&
          c.actualReps === best.actualReps &&
          c.finishedAt > best.finishedAt)
      ) {
        best = c;
      }
    }
    if (best) {
      ladder.push({
        reps: rung,
        weightKg: best.weightKg,
        actualReps: best.actualReps,
        date: best.date,
        workoutId: best.workoutId,
      });
    }
  }

  return ladder;
}

/**
 * Computes all-time per-exercise strength and volume summary records plus chronological history points.
 */
export function computeExerciseSummary(
  exerciseId: string,
  sessions: WorkoutSession[],
): ExerciseSummary {
  const sorted = [...sessions].sort((a, b) => a.finishedAt - b.finishedAt);

  let sessionCount = 0;
  let totalWorkingSets = 0;
  let heaviestWeightKg: number | null = null;
  let bestE1rmKg: number | null = null;
  let bestSetVolumeKg: number | null = null;
  let bestSessionVolumeKg: number | null = null;
  let mostReps: number | null = null;
  const historyPoints: ExerciseHistoryPoint[] = [];

  for (const session of sorted) {
    const matching = session.exercises.filter((e) => e.exerciseId === exerciseId);
    if (matching.length === 0) continue;

    let sessionBestE1rm: number | null = null;
    let sessionTopWeight = 0;
    let sessionSets = 0;

    for (const ex of matching) {
      for (const s of ex.sets) {
        if (!s.done || s.phase === 'warmup') continue;
        sessionSets += 1;
        const eff = effectiveSetWeightAndReps(s, { dbLoad: ex.dbLoadSnapshot });
        if (!eff) continue;

        if (eff.weightKg > 0) {
          if (heaviestWeightKg === null || eff.weightKg > heaviestWeightKg) {
            heaviestWeightKg = round2(eff.weightKg);
          }
          if (eff.weightKg > sessionTopWeight) sessionTopWeight = round2(eff.weightKg);

          const setVol = s.sides
            ? round2(
                (s.sides.L.done ? (s.sides.L.weightKg ?? 0) * Math.max(0, s.sides.L.reps ?? 0) : 0) +
                  (s.sides.R.done ? (s.sides.R.weightKg ?? 0) * Math.max(0, s.sides.R.reps ?? 0) : 0),
              )
            : round2(eff.weightKg * eff.reps);
          if (bestSetVolumeKg === null || setVol > bestSetVolumeKg) {
            bestSetVolumeKg = setVol;
          }

          const e1rm = estimate1RM(eff.weightKg, eff.reps, eff.rir);
          if (e1rm !== null) {
            if (bestE1rmKg === null || e1rm > bestE1rmKg) bestE1rmKg = e1rm;
            if (sessionBestE1rm === null || e1rm > sessionBestE1rm) sessionBestE1rm = e1rm;
          }
        }

        if (mostReps === null || eff.reps > mostReps) {
          mostReps = eff.reps;
        }
      }
    }

    if (sessionSets === 0) continue;
    sessionCount += 1;
    totalWorkingSets += sessionSets;

    const sessionVolumeKg = computeWorkingVolumeKg({ exercises: matching });
    if (bestSessionVolumeKg === null || sessionVolumeKg > bestSessionVolumeKg) {
      bestSessionVolumeKg = sessionVolumeKg;
    }

    historyPoints.push({
      date: session.date,
      workoutId: session.id,
      bestE1rmKg: sessionBestE1rm,
      topWeightKg: sessionTopWeight,
      sessionVolumeKg,
    });
  }

  return {
    exerciseId,
    sessionCount,
    totalWorkingSets,
    heaviestWeightKg,
    bestE1rmKg,
    bestSetVolumeKg,
    bestSessionVolumeKg,
    mostReps,
    historyPoints,
  };
}
