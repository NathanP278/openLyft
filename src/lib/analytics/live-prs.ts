import { effectiveSetWeightAndReps, estimate1RM } from '@/lib/training/effort';
import type { WorkoutExercise, WorkoutSession, WorkoutSet } from '@/types/workout';

export type LivePrKind = 'weight' | 'e1rm' | 'volume';

export interface LivePrHit {
  kind: LivePrKind;
  exerciseId: string;
  exerciseName: string;
  valueKg: number;
  previousBestKg: number;
}

interface PriorExerciseBest {
  sessionCount: number;
  bestWeightKg: number;
  bestE1rmKg: number;
  bestVolumeKg: number;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function buildPriorExerciseBest(
  exerciseId: string,
  priorSessions: WorkoutSession[],
): PriorExerciseBest {
  let sessionCount = 0;
  let bestWeightKg = 0;
  let bestE1rmKg = 0;
  let bestVolumeKg = 0;

  for (const session of priorSessions) {
    let sessionHasValidWorkSet = false;
    for (const ex of session.exercises) {
      if (ex.exerciseId !== exerciseId) continue;
      for (const s of ex.sets) {
        const stats = effectiveSetWeightAndReps(s, {
          dbLoad: ex.dbLoadSnapshot,
          bodyweightKg: session.bodyWeightKgSnapshot,
          loadPct: ex.bodyweightLoadPctSnapshot,
          mode: ex.bodyweightModeSnapshot,
        });
        if (!stats || stats.weightKg <= 0 || stats.reps <= 0) continue;
        sessionHasValidWorkSet = true;
        if (stats.weightKg > bestWeightKg) bestWeightKg = stats.weightKg;
        const e1rm = estimate1RM(stats.weightKg, stats.reps, stats.rir);
        if (e1rm !== null && e1rm > bestE1rmKg) bestE1rmKg = e1rm;
        const vol = round2(stats.weightKg * stats.reps);
        if (vol > bestVolumeKg) bestVolumeKg = vol;
      }
    }
    if (sessionHasValidWorkSet) sessionCount += 1;
  }

  return { sessionCount, bestWeightKg, bestE1rmKg, bestVolumeKg };
}

export function detectLiveSetPrs(
  exercise: WorkoutExercise,
  completedSet: WorkoutSet,
  priorSessions: WorkoutSession[],
  alreadyNotified?: Set<string> | Map<string, number>,
  bodyweightKg?: number | null,
): LivePrHit[] {
  const stats = effectiveSetWeightAndReps(completedSet, {
    dbLoad: exercise.dbLoadSnapshot,
    bodyweightKg,
    loadPct: exercise.bodyweightLoadPctSnapshot,
    mode: exercise.bodyweightModeSnapshot,
  });
  if (!stats || stats.weightKg <= 0 || stats.reps <= 0) return [];

  const prior = buildPriorExerciseBest(exercise.exerciseId, priorSessions);
  if (prior.sessionCount < 1) return [];

  const candidates: Array<{ kind: LivePrKind; valueKg: number; previousBestKg: number }> = [];

  const candWeightKg = round2(stats.weightKg);
  const priorWeightKg = round2(prior.bestWeightKg);
  if (priorWeightKg > 0 && candWeightKg > priorWeightKg) {
    candidates.push({
      kind: 'weight',
      valueKg: candWeightKg,
      previousBestKg: priorWeightKg,
    });
  }

  const e1rm = estimate1RM(stats.weightKg, stats.reps, stats.rir);
  const candE1rmKg = e1rm !== null ? round2(e1rm) : null;
  const priorE1rmKg = round2(prior.bestE1rmKg);
  if (candE1rmKg !== null && priorE1rmKg > 0 && candE1rmKg > priorE1rmKg) {
    candidates.push({
      kind: 'e1rm',
      valueKg: candE1rmKg,
      previousBestKg: priorE1rmKg,
    });
  }

  const setVolume = round2(stats.weightKg * stats.reps);
  const priorVolumeKg = round2(prior.bestVolumeKg);
  if (priorVolumeKg > 0 && setVolume > priorVolumeKg) {
    candidates.push({
      kind: 'volume',
      valueKg: setVolume,
      previousBestKg: priorVolumeKg,
    });
  }

  const hits: LivePrHit[] = [];
  for (const cand of candidates) {
    const key = `${exercise.exerciseId}:${cand.kind}`;
    if (alreadyNotified instanceof Map) {
      const prevPeak = alreadyNotified.get(key) ?? cand.previousBestKg;
      if (cand.valueKg <= prevPeak) continue;
      alreadyNotified.set(key, cand.valueKg);
    } else if (alreadyNotified instanceof Set) {
      if (alreadyNotified.has(key)) continue;
      alreadyNotified.add(key);
    }
    hits.push({
      kind: cand.kind,
      exerciseId: exercise.exerciseId,
      exerciseName: exercise.nameSnapshot,
      valueKg: cand.valueKg,
      previousBestKg: cand.previousBestKg,
    });
  }

  return hits;
}
