import { performance } from 'node:perf_hooks';
import {
  computeExerciseHistory,
  computeExerciseSummary,
  computeRepMaxLadder,
} from '@/lib/analytics/exercise-stats';
import { detectLiveSetPrs } from '@/lib/analytics/live-prs';
import { computeMainExercises } from '@/lib/analytics/main-exercises';
import { buildMonthlyReport, buildPeriodReport } from '@/lib/analytics/monthly-report';
import { buildContributionMatrix, computeWeeklyStreak } from '@/lib/analytics/streaks';
import { buildWorkoutRecap } from '@/lib/analytics/workout-recap';
import { filterAndRankExercises } from '@/lib/exercises/catalog-search';
import { exportWorkoutsCsv } from '@/lib/export/csv-export';
import { encodeWorkoutFit } from '@/lib/export/fit-export';
import { isDuplicateImportedWorkout } from '@/lib/import/commit-import';
import { buildExerciseMatches } from '@/lib/import/exercise-matcher';
import {
  parseCsvNumber,
  parseDelimitedRows,
  parseFlexibleDate,
  type ImportedWorkout,
} from '@/lib/import/types';
import { computeLast7DaysStrip, computeMuscleSetDistribution } from '@/lib/muscles/distribution';
import { computeRoutineMuscleLoad } from '@/lib/routines/routine-muscle-map';
import {
  DEFAULT_KG_PLATE_PAIRS,
  DEFAULT_LB_PLATE_PAIRS,
  plateDelta,
  snapToEquipment,
  solvePlates,
} from '@/lib/training/plates';
import { nextPrescription } from '@/lib/training/progression';
import { computeMuscleRecovery } from '@/lib/training/recovery';
import { generateWarmupRamp } from '@/lib/training/warmups';
import { startWorkoutFromRoutine } from '@/lib/workout/session-starters';
import {
  BENCH_NOW_MS,
  BENCH_TODAY_ISO,
  buildRealisticHistory,
} from './fixture';

function measure(name: string, fn: () => void, iters = 7): { name: string; medianMs: number } {
  fn(); // warmup
  const samples: number[] = [];
  for (let i = 0; i < iters; i++) {
    const t0 = performance.now();
    fn();
    samples.push(performance.now() - t0);
  }
  samples.sort((a, b) => a - b);
  return { name, medianMs: Math.round(samples[Math.floor(samples.length / 2)] * 1000) / 1000 };
}

const bundle = buildRealisticHistory(420);
const { catalog, catalogById, sessions, restDays, activeExercises, gymProfile, exerciseConfigs, routine } = bundle;
const favIds = new Set(catalog.filter((_, i) => i % 11 === 0).map((e) => e.id));
const usedIds = new Set(catalog.filter((_, i) => i % 7 === 0).map((e) => e.id));

const queries = [
  'b', 'be', 'ben', 'bench', 'bench press', 'incline dumbbell', 'barbell squat',
  'romanian deadlift', 'lat pulldown', 'cable fly', 'lateral raise', 'tricep pushdown',
  'bicep curl', 'bulgarian split', 'hip thrust', 'rdl', '', 'press', 'curl', 'row',
];

const latestSession = sessions[sessions.length - 1];
const priorSessions = sessions.slice(0, sessions.length - 1);
const csvText = exportWorkoutsCsv(sessions.slice(0, 260), 'kg');

const syntheticNames: string[] = [
  ...activeExercises.slice(0, 40).map((e) => e.name),
  ...activeExercises.slice(40, 70).map((e) => `${e.name} (Dumbbell)`),
  'Incline DB Bench Press', 'Barbell Back Squat Heavy', 'Romanian Deadlift RDL',
  'Cable Lateral Deltoid Raise', 'Overhead Barbell Shoulder Press', 'Weighted Chin Up Strict',
  'Single Arm Dumbbell Bent Row', 'Seated Cable Row Close Grip', 'Bulgarian Split Squat Dumbbell',
  'Standing Smith Calf Raise', 'EZ Bar Preacher Bicep Curl', 'Rope Triceps Pushdown Cable',
  'Totally Custom Weird Movement Alpha', 'Unmatched Specialty Machine Beta',
  'Experimental Mobility Flow Gamma', 'Iso Lateral Chest Press Plate Loaded',
  'Decline Hammer Strength Press', 'Pendulum Squat Machine Deep',
  'Bayesian Cable Bicep Curl', 'Katana Cable Tricep Extension',
];
const importedWorkouts: ImportedWorkout[] = Array.from({ length: 60 }, (_, w) => ({
  fingerprint: `fp_${w}`,
  date: sessions[w].date,
  startedAt: sessions[w].startedAt,
  finishedAt: sessions[w].finishedAt,
  durationSec: sessions[w].durationSec,
  name: `Imported ${w}`,
  exercises: Array.from({ length: 6 }, (_, j) => ({
    sourceName: syntheticNames[(w * 3 + j) % syntheticNames.length],
    sets: [
      { phase: 'work', type: 'normal', weightKg: 60 + j * 5, reps: 8 },
      { phase: 'work', type: 'normal', weightKg: 65 + j * 5, reps: 8 },
    ],
  })),
}));

const customInv = { '25': 4, '20': 4, '15': 2, '10': 2, '5': 2, '2.5': 2, '1.25': 2, '0.5': 2 };
const stackWeights = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 67.5, 75, 82.5, 90, 100];

const results = [
  measure('catalog-search (20 queries × 900+ ex)', () => {
    for (const q of queries) filterAndRankExercises(catalog, q, { favIds, usedIds });
  }),
  measure('main-exercises (all 4 ranges, 420 sessions)', () => {
    for (const r of ['30d', '3m', 'year', 'all'] as const) {
      computeMainExercises(sessions, catalogById, r, BENCH_NOW_MS);
    }
  }),
  measure('monthly+quarter+year reports (420 sessions)', () => {
    buildMonthlyReport('2026-11', sessions, catalogById, 'kg');
    buildPeriodReport('quarter', '2026-Q3', sessions, catalogById, 'kg');
    buildPeriodReport('year', '2026', sessions, catalogById, 'kg');
  }),
  measure('exercise-stats (12 ex summary+history+ladder)', () => {
    for (let i = 0; i < 12; i++) {
      const id = activeExercises[i * 3].id;
      computeExerciseSummary(id, sessions);
      computeExerciseHistory(id, sessions);
      computeRepMaxLadder(id, sessions);
    }
  }),
  measure('live-prs (active workout tap × 10)', () => {
    for (let t = 0; t < 10; t++) {
      const peaks = new Map<string, number>();
      for (const ex of latestSession.exercises) {
        for (const s of ex.sets) {
          if (!s.done || s.phase === 'warmup') continue;
          detectLiveSetPrs(ex, s, priorSessions, peaks, latestSession.bodyWeightKgSnapshot);
        }
      }
    }
  }),
  measure('workout-recap + streak + contrib-matrix', () => {
    buildWorkoutRecap(latestSession, priorSessions, restDays, catalogById, 4, 'kg', BENCH_TODAY_ISO);
    computeWeeklyStreak(sessions, restDays, BENCH_TODAY_ISO);
    buildContributionMatrix('2026-01-01', '2026-12-15', sessions, restDays, BENCH_TODAY_ISO);
  }),
  measure('muscle-recovery (20 calls)', () => {
    for (let i = 0; i < 20; i++) computeMuscleRecovery(sessions, catalogById, {}, BENCH_NOW_MS - i * 86_400_000);
  }),
  measure('muscle-distribution + strip + routine-map (20 calls)', () => {
    for (let i = 0; i < 20; i++) {
      computeMuscleSetDistribution(sessions.slice(-30), catalogById, { includeZero: true });
      computeLast7DaysStrip(sessions, BENCH_TODAY_ISO, BENCH_TODAY_ISO);
      computeRoutineMuscleLoad(routine, catalogById);
    }
  }),
  measure('import-matcher (900+ catalog, fuzzy+exact)', () => {
    buildExerciseMatches(importedWorkouts, catalog);
  }),
  measure('csv-parse + dates + numbers (724KB CSV)', () => {
    const rows = parseDelimitedRows(csvText);
    for (let i = 1; i < rows.length; i++) {
      parseCsvNumber(rows[i][7]);
      if (i % 10 === 0) parseFlexibleDate(rows[i][0]);
    }
    for (let i = 0; i < 200; i++) parseFlexibleDate('Monday, Dec 10, 2026 at 9:00am');
  }),
  measure('csv-export + fit-export + dedup', () => {
    exportWorkoutsCsv(sessions.slice(0, 260), 'kg');
    for (let i = 0; i < 15; i++) encodeWorkoutFit(sessions[i], { catalogById, unit: 'kg' });
    for (const iw of importedWorkouts.slice(0, 20)) isDuplicateImportedWorkout(iw, sessions, 'hevy-csv');
  }),
  measure('plates-solver (200 targets + delta + snap + warmup)', () => {
    let prev: number[] = [];
    for (let target = 25; target <= 260; target += 2.5) {
      const r = solvePlates(target, 20, customInv, 'pairs');
      plateDelta(prev, r.perSide);
      prev = r.perSide;
    }
    for (let target = 45; target <= 405; target += 10) solvePlates(target, 45, DEFAULT_LB_PLATE_PAIRS, 'pairs');
    for (let target = 15; target <= 140; target += 5) solvePlates(target, 0, DEFAULT_KG_PLATE_PAIRS, 'single');
    for (let i = 0; i < 200; i++) {
      snapToEquipment(12 + (i % 95) * 1.1, { stackWeights, direction: 'nearest' });
      generateWarmupRamp(60 + (i % 140), 20, { dumbbellRack: gymProfile.dumbbellRackKg });
    }
  }),
  measure('progression (40 ex) + start-routine (20×)', () => {
    for (let i = 0; i < 40; i++) {
      const ex = activeExercises[i];
      nextPrescription(
        sessions,
        exerciseConfigs.get(ex.id)!,
        { id: `s_${i}`, exerciseId: ex.id, nameSnapshot: ex.name, sets: 4, repsMin: 6, repsMax: 10 },
        gymProfile,
        { equipment: ex.equipment, unit: 'kg' },
      );
    }
    for (let i = 0; i < 20; i++) {
      startWorkoutFromRoutine(routine, {
        gymId: gymProfile.id,
        prevHistory: sessions,
        exerciseConfigs,
        now: BENCH_NOW_MS,
      });
    }
  }),
];

console.log(JSON.stringify(results, null, 2));
const total = Math.round(results.reduce((s, r) => s + r.medianMs, 0) * 1000) / 1000;
console.log(`TOTAL_MEDIAN_MS=${total}`);
