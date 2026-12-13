import { computeExerciseSummary } from '@/lib/analytics/exercise-stats';
import type { CatalogExercise } from '@/types/exercise';
import type { WorkoutSession } from '@/types/workout';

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

export function computeMainExercises(
  sessions: WorkoutSession[],
  catalogById: Map<string, CatalogExercise>,
  range: MainExercisesRange,
  referenceNowMs: number = Date.now(),
): MainExerciseRankRow[] {
  const cutoffMs =
    range === 'all'
      ? -Infinity
      : referenceNowMs - RANGE_DAYS[range] * 86_400_000;

  const filtered = sessions.filter((s) => (s.finishedAt || s.startedAt) >= cutoffMs);

  const exerciseIds = new Set<string>();
  const fallbackNames = new Map<string, string>();
  for (const s of filtered) {
    for (const ex of s.exercises) {
      if (ex.sets.some((set) => set.done && set.phase !== 'warmup')) {
        exerciseIds.add(ex.exerciseId);
        if (!fallbackNames.has(ex.exerciseId)) {
          fallbackNames.set(ex.exerciseId, ex.nameSnapshot);
        }
      }
    }
  }

  const rows: MainExerciseRankRow[] = [];
  for (const exerciseId of exerciseIds) {
    const summary = computeExerciseSummary(exerciseId, filtered);
    if (summary.sessionCount <= 0) continue;

    const e1rmSeries = summary.historyPoints
      .map((pt) => pt.bestE1rmKg)
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0);
    const weightSeries = summary.historyPoints
      .map((pt) => pt.topWeightKg)
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0);
    const durationSeries = summary.historyPoints
      .map((pt) => pt.bestDurationSec)
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0);
    const repsSeries = summary.historyPoints
      .map((pt) => pt.totalReps)
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0);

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
      name: meta?.name ?? fallbackNames.get(exerciseId) ?? exerciseId,
      artSlug: meta?.artSlug,
      sessionCount: summary.sessionCount,
      trend,
      sparkline,
      latestE1rmKg: summary.bestE1rmKg ?? (weightSeries[weightSeries.length - 1] ?? null),
    });
  }

  return rows.sort(
    (a, b) =>
      b.sessionCount - a.sessionCount ||
      (b.latestE1rmKg ?? 0) - (a.latestE1rmKg ?? 0) ||
      a.name.localeCompare(b.name),
  );
}
