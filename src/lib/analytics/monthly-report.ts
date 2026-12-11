import { effectiveSetWeightAndReps, estimate1RM } from '@/lib/training/effort';
import { computeWorkingVolumeKg, countWorkingSets } from '@/lib/workout/training-days';
import type { CatalogExercise, MuscleSlug } from '@/types/exercise';
import type { WorkoutSession } from '@/types/workout';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const;

const SHORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
] as const;

export interface MonthlyPrEntry {
  exerciseId: string;
  exerciseName: string;
  kind: '1rm' | 'rep-max' | 'session-volume';
  value: number;
  detail: string;
  date: string;
  workoutId: string;
}

export interface SixMonthBar {
  yearMonth: string;
  label: string;
  workouts: number;
  durationSec: number;
  volumeKg: number;
  workingSets: number;
}

export interface MonthlyReport {
  periodKey: string;
  periodLabel: string;
  workoutCount: number;
  totalDurationSec: number;
  totalVolumeKg: number;
  totalWorkingSets: number;
  volumeComparison: string;
  workoutsDeltaPct: number | null;
  durationDeltaPct: number | null;
  volumeDeltaPct: number | null;
  setsDeltaPct: number | null;
  activeDates: string[];
  longestWeeklyStreak: number;
  sixMonthBars: SixMonthBar[];
  prs: MonthlyPrEntry[];
  muscleLoad: Partial<Record<MuscleSlug, number>>;
  prevMuscleLoad: Partial<Record<MuscleSlug, number>>;
  topMuscles: Array<{ slug: MuscleSlug; sets: number }>;
  topExercises: Array<{
    exerciseId: string;
    name: string;
    sets: number;
    sessions: number;
    volumeKg: number;
  }>;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function calcDeltaPct(current: number, previous: number): number | null {
  if (!Number.isFinite(previous) || previous <= 0) return null;
  return round1(((current - previous) / previous) * 100);
}

function shiftYearMonth(yearMonth: string, deltaMonths: number): string {
  const [y, m] = yearMonth.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + deltaMonths, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function formatMonthLabel(yearMonth: string): string {
  const [y, m] = yearMonth.split('-').map(Number);
  return `${MONTH_NAMES[(m - 1) % 12] ?? 'Month'} ${y}`;
}

function formatShortMonth(yearMonth: string): string {
  const [, m] = yearMonth.split('-').map(Number);
  return SHORT_MONTHS[(m - 1) % 12] ?? yearMonth;
}

export function describeVolumeEquivalent(volumeKg: number): string {
  if (volumeKg <= 0) return 'Fresh slate — log your first session';
  if (volumeKg < 2500) return `≈ ${round1(volumeKg / 350)} grand pianos`;
  if (volumeKg < 25000) return `≈ ${round1(volumeKg / 1400)} compact cars`;
  if (volumeKg < 100000) return `≈ ${round1(volumeKg / 5500)} African elephants`;
  return `≈ ${round1(volumeKg / 45000)} blue whales`;
}

export function getAvailableReportMonths(sessions: WorkoutSession[]): string[] {
  const set = new Set<string>();
  for (const s of sessions) {
    if (s.date.length >= 7) set.add(s.date.slice(0, 7));
  }
  return Array.from(set).sort((a, b) => b.localeCompare(a));
}

export function getAvailableQuarters(sessions: WorkoutSession[]): string[] {
  const set = new Set<string>();
  for (const s of sessions) {
    const [y, m] = s.date.split('-').map(Number);
    if (y && m) set.add(`${y}-Q${Math.ceil(m / 3)}`);
  }
  return Array.from(set).sort((a, b) => b.localeCompare(a));
}

export function getAvailableYears(sessions: WorkoutSession[]): string[] {
  const set = new Set<string>();
  for (const s of sessions) {
    if (s.date.length >= 4) set.add(s.date.slice(0, 4));
  }
  return Array.from(set).sort((a, b) => b.localeCompare(a));
}

function aggregateMuscleLoad(
  sessions: WorkoutSession[],
  catalogById: Map<string, CatalogExercise>,
): Partial<Record<MuscleSlug, number>> {
  const totals: Partial<Record<MuscleSlug, number>> = {};
  for (const session of sessions) {
    for (const ex of session.exercises) {
      const meta = catalogById.get(ex.exerciseId);
      if (!meta) continue;
      const workCount = ex.sets.filter((s) => s.done && s.phase !== 'warmup').length;
      if (workCount <= 0) continue;

      totals[meta.primaryMuscle] = round2((totals[meta.primaryMuscle] ?? 0) + workCount);
      const seen = new Set<MuscleSlug>([meta.primaryMuscle]);
      for (const sec of meta.secondaryMuscles) {
        if (seen.has(sec)) continue;
        seen.add(sec);
        totals[sec] = round2((totals[sec] ?? 0) + workCount * 0.4);
      }
    }
  }
  return totals;
}

function computeWeeklyStreak(dates: string[]): number {
  if (dates.length === 0) return 0;
  const weekIndices = Array.from(
    new Set(
      dates.map((iso) => {
        const ms = Date.parse(`${iso}T00:00:00Z`);
        // Offset so Monday starts each ISO-style week
        return Math.floor((ms + 3 * 86_400_000) / (7 * 86_400_000));
      }),
    ),
  ).sort((a, b) => a - b);

  let best = 1;
  let current = 1;
  for (let i = 1; i < weekIndices.length; i++) {
    if (weekIndices[i] === weekIndices[i - 1] + 1) {
      current += 1;
      if (current > best) best = current;
    } else {
      current = 1;
    }
  }
  return best;
}

function detectPeriodPrs(
  periodSessions: WorkoutSession[],
  priorSessions: WorkoutSession[],
): MonthlyPrEntry[] {
  const bestPrior1RM = new Map<string, number>();
  const bestPriorSessionVol = new Map<string, number>();

  for (const session of priorSessions) {
    const volByEx = new Map<string, number>();
    for (const ex of session.exercises) {
      const exVol = computeWorkingVolumeKg({ exercises: [ex] });
      volByEx.set(ex.exerciseId, (volByEx.get(ex.exerciseId) ?? 0) + exVol);
      for (const s of ex.sets) {
        const eff = effectiveSetWeightAndReps(s, { dbLoad: ex.dbLoadSnapshot });
        if (!eff || eff.weightKg <= 0) continue;
        const e1rm = estimate1RM(eff.weightKg, eff.reps, eff.rir);
        if (e1rm && e1rm > (bestPrior1RM.get(ex.exerciseId) ?? 0)) {
          bestPrior1RM.set(ex.exerciseId, e1rm);
        }
      }
    }
    for (const [exId, vol] of volByEx.entries()) {
      if (vol > (bestPriorSessionVol.get(exId) ?? 0)) {
        bestPriorSessionVol.set(exId, vol);
      }
    }
  }

  const running1RM = new Map(bestPrior1RM);
  const runningVol = new Map(bestPriorSessionVol);
  const prsByExercise = new Map<string, MonthlyPrEntry>();

  const ordered = [...periodSessions].sort((a, b) => a.finishedAt - b.finishedAt);
  for (const session of ordered) {
    for (const ex of session.exercises) {
      let bestSetE1rm = 0;
      let bestSetDetail = '';
      for (const s of ex.sets) {
        const eff = effectiveSetWeightAndReps(s, { dbLoad: ex.dbLoadSnapshot });
        if (!eff || eff.weightKg <= 0) continue;
        const e1rm = estimate1RM(eff.weightKg, eff.reps, eff.rir);
        if (e1rm && e1rm > bestSetE1rm) {
          bestSetE1rm = e1rm;
          bestSetDetail = `${round1(eff.weightKg)} kg × ${eff.reps}`;
        }
      }

      const prev1RM = running1RM.get(ex.exerciseId) ?? 0;
      if (bestSetE1rm > prev1RM) {
        running1RM.set(ex.exerciseId, bestSetE1rm);
        prsByExercise.set(`${ex.exerciseId}:1rm`, {
          exerciseId: ex.exerciseId,
          exerciseName: ex.nameSnapshot,
          kind: '1rm',
          value: bestSetE1rm,
          detail: `Est. 1RM ${bestSetE1rm} kg (${bestSetDetail})`,
          date: session.date,
          workoutId: session.id,
        });
      }

      const exVol = computeWorkingVolumeKg({ exercises: [ex] });
      const prevVol = runningVol.get(ex.exerciseId) ?? 0;
      if (exVol > 0 && prevVol > 0 && exVol > prevVol) {
        runningVol.set(ex.exerciseId, exVol);
        prsByExercise.set(`${ex.exerciseId}:vol`, {
          exerciseId: ex.exerciseId,
          exerciseName: ex.nameSnapshot,
          kind: 'session-volume',
          value: exVol,
          detail: `Session volume ${round1(exVol)} kg`,
          date: session.date,
          workoutId: session.id,
        });
      } else if (exVol > prevVol) {
        runningVol.set(ex.exerciseId, exVol);
      }
    }
  }

  return Array.from(prsByExercise.values()).sort((a, b) => b.date.localeCompare(a.date));
}

function buildReportCore(
  periodKey: string,
  periodLabel: string,
  periodSessions: WorkoutSession[],
  prevPeriodSessions: WorkoutSession[],
  priorSessions: WorkoutSession[],
  sixMonthAnchor: string,
  allSessions: WorkoutSession[],
  catalogById: Map<string, CatalogExercise>,
): MonthlyReport {
  const workoutCount = periodSessions.length;
  const totalDurationSec = periodSessions.reduce((s, w) => s + Math.max(0, w.durationSec), 0);
  const totalVolumeKg = round2(periodSessions.reduce((s, w) => s + computeWorkingVolumeKg(w), 0));
  const totalWorkingSets = periodSessions.reduce((s, w) => s + countWorkingSets(w), 0);

  const prevCount = prevPeriodSessions.length;
  const prevDuration = prevPeriodSessions.reduce((s, w) => s + Math.max(0, w.durationSec), 0);
  const prevVolume = prevPeriodSessions.reduce((s, w) => s + computeWorkingVolumeKg(w), 0);
  const prevSets = prevPeriodSessions.reduce((s, w) => s + countWorkingSets(w), 0);

  const activeDates = Array.from(new Set(periodSessions.map((w) => w.date))).sort();

  const sixMonthBars: SixMonthBar[] = [];
  for (let offset = -5; offset <= 0; offset++) {
    const ym = shiftYearMonth(sixMonthAnchor, offset);
    const inMonth = allSessions.filter((s) => s.date.startsWith(ym));
    sixMonthBars.push({
      yearMonth: ym,
      label: formatShortMonth(ym),
      workouts: inMonth.length,
      durationSec: inMonth.reduce((sum, w) => sum + Math.max(0, w.durationSec), 0),
      volumeKg: round2(inMonth.reduce((sum, w) => sum + computeWorkingVolumeKg(w), 0)),
      workingSets: inMonth.reduce((sum, w) => sum + countWorkingSets(w), 0),
    });
  }

  const muscleLoad = aggregateMuscleLoad(periodSessions, catalogById);
  const prevMuscleLoad = aggregateMuscleLoad(prevPeriodSessions, catalogById);
  const topMuscles = (Object.entries(muscleLoad) as Array<[MuscleSlug, number]>)
    .filter(([, sets]) => sets > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([slug, sets]) => ({ slug, sets }));

  const exStats = new Map<
    string,
    { exerciseId: string; name: string; sets: number; sessions: number; volumeKg: number }
  >();
  for (const session of periodSessions) {
    const seenInSession = new Set<string>();
    for (const ex of session.exercises) {
      const sets = ex.sets.filter((s) => s.done && s.phase !== 'warmup').length;
      if (sets <= 0) continue;
      const vol = computeWorkingVolumeKg({ exercises: [ex] });
      const cur = exStats.get(ex.exerciseId) ?? {
        exerciseId: ex.exerciseId,
        name: ex.nameSnapshot,
        sets: 0,
        sessions: 0,
        volumeKg: 0,
      };
      cur.sets += sets;
      cur.volumeKg = round2(cur.volumeKg + vol);
      if (!seenInSession.has(ex.exerciseId)) {
        cur.sessions += 1;
        seenInSession.add(ex.exerciseId);
      }
      exStats.set(ex.exerciseId, cur);
    }
  }
  const topExercises = Array.from(exStats.values())
    .sort((a, b) => b.sets - a.sets || b.volumeKg - a.volumeKg)
    .slice(0, 5);

  return {
    periodKey,
    periodLabel,
    workoutCount,
    totalDurationSec,
    totalVolumeKg,
    totalWorkingSets,
    volumeComparison: describeVolumeEquivalent(totalVolumeKg),
    workoutsDeltaPct: calcDeltaPct(workoutCount, prevCount),
    durationDeltaPct: calcDeltaPct(totalDurationSec, prevDuration),
    volumeDeltaPct: calcDeltaPct(totalVolumeKg, prevVolume),
    setsDeltaPct: calcDeltaPct(totalWorkingSets, prevSets),
    activeDates,
    longestWeeklyStreak: computeWeeklyStreak(activeDates),
    sixMonthBars,
    prs: detectPeriodPrs(periodSessions, priorSessions),
    muscleLoad,
    prevMuscleLoad,
    topMuscles,
    topExercises,
  };
}

export function buildMonthlyReport(
  yearMonth: string,
  sessions: WorkoutSession[],
  catalogById: Map<string, CatalogExercise>,
): MonthlyReport {
  const prevMonth = shiftYearMonth(yearMonth, -1);
  const startDate = `${yearMonth}-01`;
  const periodSessions = sessions.filter((s) => s.date.startsWith(yearMonth));
  const prevSessions = sessions.filter((s) => s.date.startsWith(prevMonth));
  const priorSessions = sessions.filter((s) => s.date < startDate);

  return buildReportCore(
    yearMonth,
    formatMonthLabel(yearMonth),
    periodSessions,
    prevSessions,
    priorSessions,
    yearMonth,
    sessions,
    catalogById,
  );
}

export function buildPeriodReport(
  range: 'quarter' | 'year',
  key: string,
  sessions: WorkoutSession[],
  catalogById: Map<string, CatalogExercise>,
): MonthlyReport {
  if (range === 'year') {
    const year = Number(key);
    const prevKey = String(year - 1);
    const periodSessions = sessions.filter((s) => s.date.startsWith(`${year}-`));
    const prevSessions = sessions.filter((s) => s.date.startsWith(`${prevKey}-`));
    const priorSessions = sessions.filter((s) => s.date < `${year}-01-01`);
    return buildReportCore(
      key,
      `Year in Review · ${year}`,
      periodSessions,
      prevSessions,
      priorSessions,
      `${year}-12`,
      sessions,
      catalogById,
    );
  }

  const match = /^(\d{4})-Q([1-4])$/.exec(key);
  const year = match ? Number(match[1]) : new Date().getFullYear();
  const q = match ? Number(match[2]) : 1;
  const startM = (q - 1) * 3 + 1;
  const months = [0, 1, 2].map((o) => `${year}-${String(startM + o).padStart(2, '0')}`);
  const prevEnd = shiftYearMonth(months[0], -1);
  const prevMonths = [-2, -1, 0].map((o) => shiftYearMonth(prevEnd, o));

  const inPeriod = new Set(months);
  const inPrev = new Set(prevMonths);
  const startDate = `${months[0]}-01`;

  return buildReportCore(
    key,
    `Q${q} ${year}`,
    sessions.filter((s) => inPeriod.has(s.date.slice(0, 7))),
    sessions.filter((s) => inPrev.has(s.date.slice(0, 7))),
    sessions.filter((s) => s.date < startDate),
    months[2],
    sessions,
    catalogById,
  );
}
