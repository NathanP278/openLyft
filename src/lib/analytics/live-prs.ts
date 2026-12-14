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

interface PriorHistoryIndex {
  len: number;
  first: WorkoutSession | undefined;
  last: WorkoutSession | undefined;
  byExercise: Map<string, PriorExerciseBest>;
}

const EMPTY_PRIOR_BEST: PriorExerciseBest = {
  sessionCount: 0,
  bestWeightKg: 0,
  bestE1rmKg: 0,
  bestVolumeKg: 0,
};

const priorHistoryIndexCache = new WeakMap<WorkoutSession[], PriorHistoryIndex>();

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function getPriorHistoryIndex(priorSessions: WorkoutSession[]): PriorHistoryIndex {
  const len = priorSessions.length;
  const first = len > 0 ? priorSessions[0] : undefined;
  const last = len > 0 ? priorSessions[len - 1] : undefined;
  const cached = priorHistoryIndexCache.get(priorSessions);
  if (cached && cached.len === len && cached.first === first && cached.last === last) {
    return cached;
  }

  const byExercise = new Map<string, PriorExerciseBest>();
  const countedInSession = new Set<string>();

  for (let i = 0; i < len; i++) {
    const session = priorSessions[i];
    const exList = session.exercises;
    countedInSession.clear();

    for (let j = 0; j < exList.length; j++) {
      const ex = exList[j];
      const sets = ex.sets;
      const effOpts = {
        dbLoad: ex.dbLoadSnapshot,
        bodyweightKg: session.bodyWeightKgSnapshot,
        loadPct: ex.bodyweightLoadPctSnapshot,
        mode: ex.bodyweightModeSnapshot,
      };
      let rec = byExercise.get(ex.exerciseId);
      let hasValid = false;

      for (let k = 0; k < sets.length; k++) {
        const stats = effectiveSetWeightAndReps(sets[k], effOpts);
        if (!stats || stats.weightKg <= 0 || stats.reps <= 0) continue;
        hasValid = true;
        if (!rec) {
          rec = { sessionCount: 0, bestWeightKg: 0, bestE1rmKg: 0, bestVolumeKg: 0 };
          byExercise.set(ex.exerciseId, rec);
        }
        if (stats.weightKg > rec.bestWeightKg) rec.bestWeightKg = stats.weightKg;
        const e1rm = estimate1RM(stats.weightKg, stats.reps, stats.rir);
        if (e1rm !== null && e1rm > rec.bestE1rmKg) rec.bestE1rmKg = e1rm;
        const vol = round2(stats.weightKg * stats.reps);
        if (vol > rec.bestVolumeKg) rec.bestVolumeKg = vol;
      }

      if (hasValid && rec && !countedInSession.has(ex.exerciseId)) {
        countedInSession.add(ex.exerciseId);
        rec.sessionCount += 1;
      }
    }
  }

  const built: PriorHistoryIndex = { len, first, last, byExercise };
  priorHistoryIndexCache.set(priorSessions, built);
  return built;
}

export function buildPriorExerciseBest(
  exerciseId: string,
  priorSessions: WorkoutSession[],
): PriorExerciseBest {
  if (priorSessions.length === 0) return { ...EMPTY_PRIOR_BEST };
  const idx = getPriorHistoryIndex(priorSessions);
  const found = idx.byExercise.get(exerciseId);
  return found ? { ...found } : { ...EMPTY_PRIOR_BEST };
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
  if (priorSessions.length === 0) return [];

  const prior = getPriorHistoryIndex(priorSessions).byExercise.get(exercise.exerciseId);
  if (!prior || prior.sessionCount < 1) return [];

  const hits: LivePrHit[] = [];

  const maybePush = (kind: LivePrKind, valueKg: number, previousBestKg: number) => {
    const key = `${exercise.exerciseId}:${kind}`;
    if (alreadyNotified instanceof Map) {
      const prevPeak = alreadyNotified.get(key) ?? previousBestKg;
      if (valueKg <= prevPeak) return;
      alreadyNotified.set(key, valueKg);
    } else if (alreadyNotified instanceof Set) {
      if (alreadyNotified.has(key)) return;
      alreadyNotified.add(key);
    }
    hits.push({
      kind,
      exerciseId: exercise.exerciseId,
      exerciseName: exercise.nameSnapshot,
      valueKg,
      previousBestKg,
    });
  };

  const candWeightKg = round2(stats.weightKg);
  const priorWeightKg = round2(prior.bestWeightKg);
  if (priorWeightKg > 0 && candWeightKg > priorWeightKg) {
    maybePush('weight', candWeightKg, priorWeightKg);
  }

  const e1rm = estimate1RM(stats.weightKg, stats.reps, stats.rir);
  if (e1rm !== null) {
    const candE1rmKg = round2(e1rm);
    const priorE1rmKg = round2(prior.bestE1rmKg);
    if (priorE1rmKg > 0 && candE1rmKg > priorE1rmKg) {
      maybePush('e1rm', candE1rmKg, priorE1rmKg);
    }
  }

  const setVolume = round2(stats.weightKg * stats.reps);
  const priorVolumeKg = round2(prior.bestVolumeKg);
  if (priorVolumeKg > 0 && setVolume > priorVolumeKg) {
    maybePush('volume', setVolume, priorVolumeKg);
  }

  return hits;
}
