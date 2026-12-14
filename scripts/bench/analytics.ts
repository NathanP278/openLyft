import {
  computeExerciseHistory,
  computeExerciseSummary,
  computeRepMaxLadder,
} from '@/lib/analytics/exercise-stats';
import { detectLiveSetPrs } from '@/lib/analytics/live-prs';
import { computeMainExercises } from '@/lib/analytics/main-exercises';
import {
  buildMonthlyReport,
  buildPeriodReport,
} from '@/lib/analytics/monthly-report';
import {
  buildContributionMatrix,
  computeWeeklyStreak,
} from '@/lib/analytics/streaks';
import { buildWorkoutRecap } from '@/lib/analytics/workout-recap';
import {
  BENCH_NOW_MS,
  BENCH_TODAY_ISO,
  buildRealisticHistory,
  DeterministicHasher,
} from './fixture';

export function runAnalyticsBench(): string {
  const { catalogById, sessions, restDays, activeExercises } = buildRealisticHistory(420);
  const hasher = new DeterministicHasher();

  // Compact witness calls so Fast Anything retains small replay witnesses
  const sampleSessions = sessions.slice(-12);
  const sampleExId = sampleSessions[sampleSessions.length - 1].exercises[0].exerciseId;
  hasher.updateNum(computeMainExercises(sampleSessions, catalogById, 'all', BENCH_NOW_MS).length);
  hasher.updateNum(buildMonthlyReport('2026-12', sampleSessions, catalogById, 'kg').workoutCount);
  hasher.updateNum(computeExerciseSummary(sampleExId, sampleSessions).sessionCount);
  hasher.updateNum(computeExerciseHistory(sampleExId, sampleSessions).entries.length);
  hasher.updateNum(computeRepMaxLadder(sampleExId, sampleSessions).length);

  // 1. Main exercises ranking across all 4 ranges (huge quadratic hotspot originally!)
  for (let r = 0; r < 6; r++) {
    for (const range of ['30d', '3m', 'year', 'all'] as const) {
      const ranked = computeMainExercises(sessions, catalogById, range, BENCH_NOW_MS);
      hasher.updateNum(ranked.length);
      for (let i = 0; i < Math.min(15, ranked.length); i++) {
        const row = ranked[i];
        hasher.updateStr(row.exerciseId);
        hasher.updateNum(row.sessionCount);
        hasher.updateNum(row.latestE1rmKg);
        hasher.updateStr(row.trend);
        hasher.updateNum(row.sparkline.length);
      }
    }
  }

  // 2. Monthly, Quarterly, and Yearly reports
  for (let r = 0; r < 5; r++) {
    for (const ym of ['2026-11', '2026-10', '2026-09']) {
      const rep = buildMonthlyReport(ym, sessions, catalogById, 'kg');
      hasher.updateNum(rep.workoutCount);
      hasher.updateNum(rep.totalVolumeKg);
      hasher.updateNum(rep.totalWorkingSets);
      hasher.updateNum(rep.prs.length);
      hasher.updateNum(rep.topExercises.length);
    }
    const qRep = buildPeriodReport('quarter', '2026-Q3', sessions, catalogById, 'kg');
    hasher.updateNum(qRep.totalVolumeKg);
    hasher.updateNum(qRep.prs.length);

    const yRep = buildPeriodReport('year', '2026', sessions, catalogById, 'kg');
    hasher.updateNum(yRep.totalVolumeKg);
    hasher.updateNum(yRep.prs.length);
  }

  // 3. Per-exercise summary, history, and rep-max ladder
  for (let r = 0; r < 4; r++) {
    for (let i = 0; i < 12; i++) {
      const exId = activeExercises[i * 3].id;
      const summary = computeExerciseSummary(exId, sessions);
      const history = computeExerciseHistory(exId, sessions);
      const ladder = computeRepMaxLadder(exId, sessions);
      hasher.updateNum(summary.sessionCount);
      hasher.updateNum(summary.bestE1rmKg);
      hasher.updateNum(history.entries.length);
      hasher.updateNum(ladder.length);
    }
  }

  // 4. Live PR detection during an active workout (simulating WorkoutStage's sessionPrCount loop)
  const latestSession = sessions[sessions.length - 1];
  const priorSessions = sessions.slice(0, sessions.length - 1);
  for (let tap = 0; tap < 40; tap++) {
    const peaks = new Map<string, number>();
    for (const ex of latestSession.exercises) {
      for (const s of ex.sets) {
        if (!s.done || s.phase === 'warmup') continue;
        const hits = detectLiveSetPrs(ex, s, priorSessions, peaks, latestSession.bodyWeightKgSnapshot);
        hasher.updateNum(hits.length);
      }
    }
  }

  // 5. Workout recap & streaks & contribution matrix
  for (let r = 0; r < 6; r++) {
    const recap = buildWorkoutRecap(
      latestSession,
      priorSessions,
      restDays,
      catalogById,
      4,
      'kg',
      BENCH_TODAY_ISO,
    );
    hasher.updateNum(recap.kpis.volumeKg);
    hasher.updateNum(recap.prs.length);
    hasher.updateNum(recap.exerciseHighlights.length);

    const streak = computeWeeklyStreak(sessions, restDays, BENCH_TODAY_ISO);
    hasher.updateNum(streak.activeWeeklyStreak);
    hasher.updateNum(streak.longestWeeklyStreak);

    const matrix = buildContributionMatrix('2026-01-01', '2026-12-15', sessions, restDays, BENCH_TODAY_ISO);
    hasher.updateNum(matrix.summary.activeDays);
    hasher.updateNum(matrix.summary.totalWorkingSets);
  }

  return `analytics:sessions=${sessions.length}:hash=${hasher.hex()}`;
}

const isMain = process.argv[1]?.replace(/\\/g, '/').endsWith('analytics.ts');
if (isMain) {
  console.log(runAnalyticsBench());
}
