import { detectPeriodPrs, type MonthlyPrEntry } from '@/lib/analytics/period-prs';
import { MUSCLES_22 } from '@/lib/muscles/muscles';
import { computeWorkingVolumeKg, countWorkingSets } from '@/lib/workout/training-days';
import type { WeightUnit } from '@/lib/units';
import type { CatalogExercise, MuscleSlug } from '@/types/exercise';
import type { WorkoutSession } from '@/types/workout';

export type { MonthlyPrEntry };

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const;

const SHORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
] as const;

const MUSCLE_INDEX = new Map<MuscleSlug, number>(MUSCLES_22.map((m, i) => [m, i]));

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

interface SessionTotalsCacheEntry {
  volumeKg: number;
  workingSets: number;
}

const sessionTotalsCache = new WeakMap<WorkoutSession, SessionTotalsCacheEntry>();

function getSessionTotals(session: WorkoutSession): SessionTotalsCacheEntry {
  const cached = sessionTotalsCache.get(session);
  if (cached) return cached;
  const entry = {
    volumeKg: computeWorkingVolumeKg(session),
    workingSets: countWorkingSets(session),
  };
  sessionTotalsCache.set(session, entry);
  return entry;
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
  const dashIdx = yearMonth.indexOf('-');
  const y = Number(yearMonth.slice(0, dashIdx));
  const m = Number(yearMonth.slice(dashIdx + 1));
  const totalMonths = y * 12 + (m - 1) + deltaMonths;
  const ny = Math.floor(totalMonths / 12);
  const nm = ((totalMonths % 12) + 12) % 12 + 1;
  return nm < 10 ? `${ny}-0${nm}` : `${ny}-${nm}`;
}

function formatMonthLabel(yearMonth: string): string {
  const dashIdx = yearMonth.indexOf('-');
  const y = Number(yearMonth.slice(0, dashIdx));
  const m = Number(yearMonth.slice(dashIdx + 1));
  return `${MONTH_NAMES[(m - 1) % 12] ?? 'Month'} ${y}`;
}

function formatShortMonth(yearMonth: string): string {
  const dashIdx = yearMonth.indexOf('-');
  const m = Number(yearMonth.slice(dashIdx + 1));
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
  for (let i = 0; i < sessions.length; i++) {
    const d = sessions[i].date;
    if (d.length >= 7) set.add(d.slice(0, 7));
  }
  return Array.from(set).sort((a, b) => (a === b ? 0 : b < a ? -1 : 1));
}

export function getAvailableQuarters(sessions: WorkoutSession[]): string[] {
  const set = new Set<string>();
  for (let i = 0; i < sessions.length; i++) {
    const d = sessions[i].date;
    if (d.length >= 7) {
      const y = Number(d.slice(0, 4));
      const m = Number(d.slice(5, 7));
      if (y && m) set.add(`${y}-Q${Math.ceil(m / 3)}`);
    }
  }
  return Array.from(set).sort((a, b) => (a === b ? 0 : b < a ? -1 : 1));
}

export function getAvailableYears(sessions: WorkoutSession[]): string[] {
  const set = new Set<string>();
  for (let i = 0; i < sessions.length; i++) {
    const d = sessions[i].date;
    if (d.length >= 4) set.add(d.slice(0, 4));
  }
  return Array.from(set).sort((a, b) => (a === b ? 0 : b < a ? -1 : 1));
}

function aggregateMuscleLoad(
  sessions: WorkoutSession[],
  catalogById: Map<string, CatalogExercise>,
): Partial<Record<MuscleSlug, number>> {
  const buckets = new Float64Array(MUSCLES_22.length);
  let touchedMask = 0;

  for (let i = 0; i < sessions.length; i++) {
    const exList = sessions[i].exercises;
    for (let j = 0; j < exList.length; j++) {
      const ex = exList[j];
      const meta = catalogById.get(ex.exerciseId);
      if (!meta) continue;

      let workCount = 0;
      const sets = ex.sets;
      for (let k = 0; k < sets.length; k++) {
        const s = sets[k];
        if (s.done && s.phase !== 'warmup') workCount++;
      }
      if (workCount <= 0) continue;

      const pIdx = MUSCLE_INDEX.get(meta.primaryMuscle);
      let seenMask = 0;
      if (pIdx !== undefined) {
        buckets[pIdx] = round2(buckets[pIdx] + workCount);
        seenMask = 1 << pIdx;
        touchedMask |= seenMask;
      }

      const secList = meta.secondaryMuscles;
      const halfWork = workCount * 0.5;
      for (let sIdx = 0; sIdx < secList.length; sIdx++) {
        const idx = MUSCLE_INDEX.get(secList[sIdx]);
        if (idx === undefined) continue;
        const bit = 1 << idx;
        if ((seenMask & bit) !== 0) continue;
        seenMask |= bit;
        touchedMask |= bit;
        buckets[idx] = round2(buckets[idx] + halfWork);
      }
    }
  }

  const totals: Partial<Record<MuscleSlug, number>> = {};
  let mask = touchedMask;
  while (mask !== 0) {
    const lsb = mask & -mask;
    const idx = 31 - Math.clz32(lsb);
    mask ^= lsb;
    totals[MUSCLES_22[idx]] = buckets[idx];
  }
  return totals;
}

function computeWeeklyStreak(dates: string[]): number {
  if (dates.length === 0) return 0;
  const weekSet = new Set<number>();
  for (let i = 0; i < dates.length; i++) {
    const iso = dates[i];
    const ms = Date.parse(`${iso}T00:00:00Z`);
    weekSet.add(Math.floor((ms + 3 * 86_400_000) / (7 * 86_400_000)));
  }
  const weekIndices = Array.from(weekSet).sort((a, b) => a - b);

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

function buildReportCore(
  periodKey: string,
  periodLabel: string,
  periodSessions: WorkoutSession[],
  prevPeriodSessions: WorkoutSession[],
  priorSessions: WorkoutSession[],
  sixMonthAnchor: string,
  allSessions: WorkoutSession[],
  catalogById: Map<string, CatalogExercise>,
  unit: WeightUnit = 'kg',
): MonthlyReport {
  const workoutCount = periodSessions.length;
  let totalDurationSec = 0;
  let totalVolumeRaw = 0;
  let totalWorkingSets = 0;
  const activeDatesSet = new Set<string>();

  for (let i = 0; i < periodSessions.length; i++) {
    const w = periodSessions[i];
    if (w.durationSec > 0) totalDurationSec += w.durationSec;
    const t = getSessionTotals(w);
    totalVolumeRaw += t.volumeKg;
    totalWorkingSets += t.workingSets;
    activeDatesSet.add(w.date);
  }
  const totalVolumeKg = round2(totalVolumeRaw);

  const prevCount = prevPeriodSessions.length;
  let prevDuration = 0;
  let prevVolume = 0;
  let prevSets = 0;
  for (let i = 0; i < prevPeriodSessions.length; i++) {
    const w = prevPeriodSessions[i];
    if (w.durationSec > 0) prevDuration += w.durationSec;
    const t = getSessionTotals(w);
    prevVolume += t.volumeKg;
    prevSets += t.workingSets;
  }

  const activeDates = Array.from(activeDatesSet).sort();

  // Bucket all 6 trailing months in ONE single pass over allSessions
  const sixMonthBars: SixMonthBar[] = new Array(6);
  const barIndexByYm = new Map<string, number>();
  for (let offset = -5; offset <= 0; offset++) {
    const ym = shiftYearMonth(sixMonthAnchor, offset);
    const idx = offset + 5;
    barIndexByYm.set(ym, idx);
    sixMonthBars[idx] = {
      yearMonth: ym,
      label: formatShortMonth(ym),
      workouts: 0,
      durationSec: 0,
      volumeKg: 0,
      workingSets: 0,
    };
  }
  const minYm = sixMonthBars[0].yearMonth;
  const maxYm = sixMonthBars[5].yearMonth;
  for (let i = 0; i < allSessions.length; i++) {
    const s = allSessions[i];
    const ym = s.date.slice(0, 7);
    if (ym < minYm || ym > maxYm) continue;
    const idx = barIndexByYm.get(ym);
    if (idx === undefined) continue;
    const bar = sixMonthBars[idx];
    bar.workouts += 1;
    if (s.durationSec > 0) bar.durationSec += s.durationSec;
    const t = getSessionTotals(s);
    bar.volumeKg += t.volumeKg;
    bar.workingSets += t.workingSets;
  }
  for (let i = 0; i < 6; i++) {
    sixMonthBars[i].volumeKg = round2(sixMonthBars[i].volumeKg);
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
  const seenInSession = new Set<string>();
  for (let i = 0; i < periodSessions.length; i++) {
    const session = periodSessions[i];
    seenInSession.clear();
    const exList = session.exercises;
    for (let j = 0; j < exList.length; j++) {
      const ex = exList[j];
      let sets = 0;
      const exSets = ex.sets;
      for (let k = 0; k < exSets.length; k++) {
        const s = exSets[k];
        if (s.done && s.phase !== 'warmup') sets++;
      }
      if (sets <= 0) continue;
      const vol = computeWorkingVolumeKg({
        exercises: [ex],
        bodyWeightKgSnapshot: session.bodyWeightKgSnapshot,
      });
      let cur = exStats.get(ex.exerciseId);
      if (!cur) {
        cur = {
          exerciseId: ex.exerciseId,
          name: ex.nameSnapshot,
          sets: 0,
          sessions: 0,
          volumeKg: 0,
        };
        exStats.set(ex.exerciseId, cur);
      }
      cur.sets += sets;
      cur.volumeKg = round2(cur.volumeKg + vol);
      if (!seenInSession.has(ex.exerciseId)) {
        cur.sessions += 1;
        seenInSession.add(ex.exerciseId);
      }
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
    prs: detectPeriodPrs(periodSessions, priorSessions, unit),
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
  unit: WeightUnit = 'kg',
): MonthlyReport {
  const prevMonth = shiftYearMonth(yearMonth, -1);
  const startDate = `${yearMonth}-01`;
  const periodSessions: WorkoutSession[] = [];
  const prevSessions: WorkoutSession[] = [];
  const priorSessions: WorkoutSession[] = [];

  for (let i = 0; i < sessions.length; i++) {
    const s = sessions[i];
    const d = s.date;
    if (d.startsWith(yearMonth)) periodSessions.push(s);
    if (d.startsWith(prevMonth)) prevSessions.push(s);
    if (d < startDate) priorSessions.push(s);
  }

  return buildReportCore(
    yearMonth,
    formatMonthLabel(yearMonth),
    periodSessions,
    prevSessions,
    priorSessions,
    yearMonth,
    sessions,
    catalogById,
    unit,
  );
}

export function buildPeriodReport(
  range: 'quarter' | 'year',
  key: string,
  sessions: WorkoutSession[],
  catalogById: Map<string, CatalogExercise>,
  unit: WeightUnit = 'kg',
): MonthlyReport {
  if (range === 'year') {
    const year = Number(key);
    const yearPrefix = `${year}-`;
    const prevPrefix = `${year - 1}-`;
    const startDate = `${year}-01-01`;
    const periodSessions: WorkoutSession[] = [];
    const prevSessions: WorkoutSession[] = [];
    const priorSessions: WorkoutSession[] = [];

    for (let i = 0; i < sessions.length; i++) {
      const s = sessions[i];
      const d = s.date;
      if (d.startsWith(yearPrefix)) periodSessions.push(s);
      if (d.startsWith(prevPrefix)) prevSessions.push(s);
      if (d < startDate) priorSessions.push(s);
    }

    return buildReportCore(
      key,
      `Year in Review · ${year}`,
      periodSessions,
      prevSessions,
      priorSessions,
      `${year}-12`,
      sessions,
      catalogById,
      unit,
    );
  }

  const match = /^(\d{4})-Q([1-4])$/.exec(key);
  const year = match ? Number(match[1]) : new Date().getFullYear();
  const q = match ? Number(match[2]) : 1;
  const startM = (q - 1) * 3 + 1;
  const m0 = `${year}-${String(startM).padStart(2, '0')}`;
  const m1 = `${year}-${String(startM + 1).padStart(2, '0')}`;
  const m2 = `${year}-${String(startM + 2).padStart(2, '0')}`;
  const prevEnd = shiftYearMonth(m0, -1);
  const pm0 = shiftYearMonth(prevEnd, -2);
  const pm1 = shiftYearMonth(prevEnd, -1);
  const pm2 = prevEnd;

  const startDate = `${m0}-01`;
  const periodSessions: WorkoutSession[] = [];
  const prevSessions: WorkoutSession[] = [];
  const priorSessions: WorkoutSession[] = [];

  for (let i = 0; i < sessions.length; i++) {
    const s = sessions[i];
    const ym = s.date.slice(0, 7);
    if (ym === m0 || ym === m1 || ym === m2) periodSessions.push(s);
    if (ym === pm0 || ym === pm1 || ym === pm2) prevSessions.push(s);
    if (s.date < startDate) priorSessions.push(s);
  }

  return buildReportCore(
    key,
    `Q${q} ${year}`,
    periodSessions,
    prevSessions,
    priorSessions,
    m2,
    sessions,
    catalogById,
    unit,
  );
}
