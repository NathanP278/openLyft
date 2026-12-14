import { effectiveSetWeightAndReps, estimate1RM } from '@/lib/training/effort';
import type { CatalogExercise } from '@/types/exercise';
import type { WorkoutSession, WorkoutSet } from '@/types/workout';

export type MainExercisesRange = '30d' | '3m' | 'year' | 'all';

export interface MainExerciseRankRow {
  exerciseId: string;
  name: string;
  artSlug?: string;
  sessionCount: number;
  trend: 'progressing' | 'maintaining';
  sparkline: number[];
  latestE1rmKg: number | null;
}

const RANGE_DAYS: Record<Exclude<MainExercisesRange, 'all'>, number> = {
  '30d': 30,
  '3m': 90,
  year: 365,
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function extractSetRepsFast(s: WorkoutSet): number {
  if (s.sides) {
    const lReps = s.sides.L.done ? Math.max(0, s.sides.L.reps ?? 0) : 0;
    const rReps = s.sides.R.done ? Math.max(0, s.sides.R.reps ?? 0) : 0;
    return lReps + rReps;
  }
  let baseReps = 0;
  if (s.reps !== null && s.reps !== undefined) {
    baseReps = s.reps > 0 ? s.reps : 0;
  } else if (s.clusters) {
    for (let i = 0; i < s.clusters.length; i++) {
      const r = s.clusters[i].reps;
      if (r > 0) baseReps += r;
    }
  }
  let dropReps = 0;
  if (s.drops) {
    for (let i = 0; i < s.drops.length; i++) {
      const r = s.drops[i].reps;
      if (r > 0) dropReps += r;
    }
  }
  return baseReps + dropReps;
}

function extractBestDurationSecFast(s: WorkoutSet): number | null {
  if (s.sides) {
    const lDur = s.sides.L.done && (s.sides.L.durationSec ?? 0) > 0 ? (s.sides.L.durationSec ?? 0) : 0;
    const rDur = s.sides.R.done && (s.sides.R.durationSec ?? 0) > 0 ? (s.sides.R.durationSec ?? 0) : 0;
    if (lDur > 0 || rDur > 0) {
      return lDur > 0 && rDur > 0 ? Math.min(lDur, rDur) : Math.max(lDur, rDur);
    }
  }
  const dur = s.durationSec ?? 0;
  return dur > 0 ? dur : null;
}

interface SessionExSummary {
  exerciseId: string;
  nameSnapshot: string;
  bestE1rm: number | null;
  topWeight: number;
  bestDuration: number | null;
  totalReps: number;
}

interface PreparedSessionEntry {
  ts: number;
  exercises: SessionExSummary[];
}

interface PreparedHistoryCache {
  len: number;
  first: WorkoutSession | undefined;
  last: WorkoutSession | undefined;
  entries: PreparedSessionEntry[];
}

const sessionExSummaryCache = new WeakMap<WorkoutSession, SessionExSummary[]>();
const preparedHistoryCache = new WeakMap<WorkoutSession[], PreparedHistoryCache>();

function getSessionExSummaries(session: WorkoutSession): SessionExSummary[] {
  const cached = sessionExSummaryCache.get(session);
  if (cached) return cached;

  const scratch = new Map<string, SessionExSummary>();
  const exList = session.exercises;
  for (let j = 0; j < exList.length; j++) {
    const ex = exList[j];
    const sets = ex.sets;
    const effOpts = {
      dbLoad: ex.dbLoadSnapshot,
      bodyweightKg: session.bodyWeightKgSnapshot,
      loadPct: ex.bodyweightLoadPctSnapshot,
      mode: ex.bodyweightModeSnapshot,
    };

    let sc = scratch.get(ex.exerciseId);
    for (let k = 0; k < sets.length; k++) {
      const s = sets[k];
      if (!s.done || s.phase === 'warmup') continue;

      if (!sc) {
        sc = {
          exerciseId: ex.exerciseId,
          nameSnapshot: ex.nameSnapshot,
          bestE1rm: null,
          topWeight: 0,
          bestDuration: null,
          totalReps: 0,
        };
        scratch.set(ex.exerciseId, sc);
      }

      sc.totalReps += extractSetRepsFast(s);
      const bestDur = extractBestDurationSecFast(s);
      if (bestDur !== null && (sc.bestDuration === null || bestDur > sc.bestDuration)) {
        sc.bestDuration = bestDur;
      }

      const eff = effectiveSetWeightAndReps(s, effOpts);
      if (!eff || eff.weightKg <= 0) continue;

      if (eff.weightKg > sc.topWeight) {
        sc.topWeight = round2(eff.weightKg);
      }

      const e1rm = estimate1RM(eff.weightKg, eff.reps, eff.rir);
      if (e1rm !== null && (sc.bestE1rm === null || e1rm > sc.bestE1rm)) {
        sc.bestE1rm = e1rm;
      }
    }
  }

  const out = Array.from(scratch.values());
  sessionExSummaryCache.set(session, out);
  return out;
}

function getPreparedHistory(sessions: WorkoutSession[]): PreparedSessionEntry[] {
  const len = sessions.length;
  const first = len > 0 ? sessions[0] : undefined;
  const last = len > 0 ? sessions[len - 1] : undefined;
  const cached = preparedHistoryCache.get(sessions);
  if (cached && cached.len === len && cached.first === first && cached.last === last) {
    return cached.entries;
  }

  const sorted = sessions.slice().sort((a, b) => {
    if (a.finishedAt !== b.finishedAt) return a.finishedAt - b.finishedAt;
    if (a.startedAt !== b.startedAt) return a.startedAt - b.startedAt;
    return a.id.localeCompare(b.id);
  });

  const entries = new Array<PreparedSessionEntry>(len);
  for (let i = 0; i < len; i++) {
    const s = sorted[i];
    entries[i] = {
      ts: s.finishedAt || s.startedAt,
      exercises: getSessionExSummaries(s),
    };
  }

  preparedHistoryCache.set(sessions, { len, first, last, entries });
  return entries;
}

interface ExerciseAccum {
  fallbackName: string;
  sessionCount: number;
  bestE1rmKg: number | null;
  e1rmSeries: number[];
  weightSeries: number[];
  durationSeries: number[];
  repsSeries: number[];
}

export function computeMainExercises(
  sessions: WorkoutSession[],
  catalogById: Map<string, CatalogExercise>,
  range: MainExercisesRange,
  referenceNowMs: number = Date.now(),
): MainExerciseRankRow[] {
  if (sessions.length === 0) return [];
  const cutoffMs =
    range === 'all'
      ? -Infinity
      : referenceNowMs - RANGE_DAYS[range] * 86_400_000;

  const entries = getPreparedHistory(sessions);
  const accByEx = new Map<string, ExerciseAccum>();

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (entry.ts < cutoffMs) continue;
    const exSummaries = entry.exercises;
    for (let j = 0; j < exSummaries.length; j++) {
      const sc = exSummaries[j];
      const exerciseId = sc.exerciseId;
      let acc = accByEx.get(exerciseId);
      if (!acc) {
        acc = {
          fallbackName: sc.nameSnapshot,
          sessionCount: 0,
          bestE1rmKg: null,
          e1rmSeries: [],
          weightSeries: [],
          durationSeries: [],
          repsSeries: [],
        };
        accByEx.set(exerciseId, acc);
      }

      acc.sessionCount += 1;
      if (sc.bestE1rm !== null) {
        if (acc.bestE1rmKg === null || sc.bestE1rm > acc.bestE1rmKg) {
          acc.bestE1rmKg = sc.bestE1rm;
        }
        if (Number.isFinite(sc.bestE1rm) && sc.bestE1rm > 0) {
          acc.e1rmSeries.push(sc.bestE1rm);
        }
      }
      if (Number.isFinite(sc.topWeight) && sc.topWeight > 0) {
        acc.weightSeries.push(sc.topWeight);
      }
      if (sc.bestDuration !== null && Number.isFinite(sc.bestDuration) && sc.bestDuration > 0) {
        acc.durationSeries.push(sc.bestDuration);
      }
      if (Number.isFinite(sc.totalReps) && sc.totalReps > 0) {
        acc.repsSeries.push(sc.totalReps);
      }
    }
  }

  const rows: MainExerciseRankRow[] = [];
  for (const [exerciseId, acc] of accByEx.entries()) {
    const { e1rmSeries, weightSeries, durationSeries, repsSeries } = acc;

    // Keep one consistent metric on the sparkline axis (never mix e1RM and raw weight)
    const sparkline =
      e1rmSeries.length >= 2
        ? e1rmSeries
        : weightSeries.length >= 2
          ? weightSeries
          : durationSeries.length >= 2
            ? durationSeries
            : repsSeries.length >= 2
              ? repsSeries
              : e1rmSeries.length > 0
                ? e1rmSeries
                : weightSeries.length > 0
                  ? weightSeries
                  : durationSeries.length > 0
                    ? durationSeries
                    : repsSeries;

    const latestVal = sparkline.length > 0 ? sparkline[sparkline.length - 1] : null;
    const firstVal = sparkline.length > 0 ? sparkline[0] : null;
    const trend: MainExerciseRankRow['trend'] =
      sparkline.length >= 2 && latestVal !== null && firstVal !== null && latestVal > firstVal
        ? 'progressing'
        : 'maintaining';

    const meta = catalogById.get(exerciseId);
    rows.push({
      exerciseId,
      name: meta?.name ?? acc.fallbackName ?? exerciseId,
      artSlug: meta?.artSlug,
      sessionCount: acc.sessionCount,
      trend,
      sparkline,
      latestE1rmKg: acc.bestE1rmKg ?? (weightSeries[weightSeries.length - 1] ?? null),
    });
  }

  return rows.sort(
    (a, b) =>
      b.sessionCount - a.sessionCount ||
      (b.latestE1rmKg ?? 0) - (a.latestE1rmKg ?? 0) ||
      a.name.localeCompare(b.name),
  );
}
