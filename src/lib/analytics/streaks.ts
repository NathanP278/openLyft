import { computeWorkingVolumeKg, countWorkingSets } from '@/lib/workout/training-days';
import type { RestDayEntry, WorkoutSession } from '@/types/workout';

export type CalendarZoom = 'month' | 'quarter' | 'year';
export type HeatmapIntensity = 0 | 1 | 2 | 3 | 4;

export interface WeeklyStreakStats {
  activeWeeklyStreak: number;
  longestWeeklyStreak: number;
  thisWeekWorkouts: number;
  restDaysCount: number;
}

export interface CalendarDayCell {
  dateIso: string;
  dayOfMonth: number;
  inMonth: boolean;
  workoutCount: number;
  workingSets: number;
  intensity: HeatmapIntensity;
  sessions: WorkoutSession[];
  isRestDay: boolean;
  isToday: boolean;
}

export interface ContributionCell {
  dateIso: string;
  inRange: boolean;
  isToday: boolean;
  isFuture: boolean;
  workoutCount: number;
  workingSets: number;
  volumeKg: number;
  isRestDay: boolean;
  intensity: HeatmapIntensity;
}

export interface ContributionMatrix {
  weeks: ContributionCell[][];
  monthLabels: Array<{ weekIndex: number; label: string }>;
  summary: {
    activeDays: number;
    totalWorkouts: number;
    totalWorkingSets: number;
  };
}

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export function computeDayIntensityLevel(
  workingSets: number,
  workoutCount: number,
): HeatmapIntensity {
  if (workoutCount <= 0) return 0;
  if (workingSets <= 6) return 1;
  if (workingSets <= 14) return 2;
  if (workingSets <= 22) return 3;
  return 4;
}

export function getQuarterDateRange(
  year: number,
  quarter: 1 | 2 | 3 | 4,
): { startDateIso: string; endDateIso: string; label: string } {
  const startMonthIndex = (quarter - 1) * 3;
  const endMonthIndex = startMonthIndex + 2;
  const start = new Date(Date.UTC(year, startMonthIndex, 1));
  const end = new Date(Date.UTC(year, endMonthIndex + 1, 0));
  return {
    startDateIso: formatUtcIso(start),
    endDateIso: formatUtcIso(end),
    label: `Q${quarter} ${year} (${SHORT_MONTHS[startMonthIndex]} – ${SHORT_MONTHS[endMonthIndex]})`,
  };
}

const MS_PER_DAY = 86_400_000;
const MS_PER_WEEK = 7 * MS_PER_DAY;

/**
 * Pure integer days-since-1970-01-01 from `YYYY-MM-DD` (Howard Hinnant's civil-to-days).
 * Zero `Date` allocations and zero `.split()` array allocations.
 */
function isoToEpochDays(dateIso: string): number {
  let y = 2026;
  let m = 1;
  let d = 1;
  if (dateIso.length >= 10 && dateIso.charCodeAt(4) === 45 && dateIso.charCodeAt(7) === 45) {
    const py =
      (dateIso.charCodeAt(0) - 48) * 1000 +
      (dateIso.charCodeAt(1) - 48) * 100 +
      (dateIso.charCodeAt(2) - 48) * 10 +
      (dateIso.charCodeAt(3) - 48);
    const pm = (dateIso.charCodeAt(5) - 48) * 10 + (dateIso.charCodeAt(6) - 48);
    const pd = (dateIso.charCodeAt(8) - 48) * 10 + (dateIso.charCodeAt(9) - 48);
    if (py >= 1900 && py <= 9999 && pm >= 1 && pm <= 12 && pd >= 1 && pd <= 31) {
      y = py;
      m = pm;
      d = pd;
    } else {
      const parts = dateIso.split('-').map(Number);
      y = parts[0] || 2026;
      m = parts[1] || 1;
      d = parts[2] || 1;
    }
  } else {
    const parts = dateIso.split('-').map(Number);
    y = parts[0] || 2026;
    m = parts[1] || 1;
    d = parts[2] || 1;
  }
  const yr = m <= 2 ? y - 1 : y;
  const era = Math.floor(yr / 400);
  const yoe = yr - era * 400;
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

function parseIsoUtc(dateIso: string): Date {
  return new Date(isoToEpochDays(dateIso) * MS_PER_DAY);
}

function formatUtcIso(d: Date): string {
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  return `${y}-${m < 10 ? '0' : ''}${m}-${day < 10 ? '0' : ''}${day}`;
}

/**
 * Returns the Monday-based ISO week ordinal (monotonic integer across all years & leap years).
 */
export function getIsoWeekOrdinal(dateIso: string): number {
  // 1970-01-01 was Thursday (isoDay = 3): (days + 3) % 7 gives Mon=0..Sun=6
  const days = isoToEpochDays(dateIso);
  const isoDay = (((days + 3) % 7) + 7) % 7;
  return Math.floor((days - isoDay) / 7);
}

/**
 * Returns canonical ISO-8601 week key (`YYYY-Www`), safe across year rollovers.
 */
export function getIsoWeekKey(dateIso: string): string {
  const d = parseIsoUtc(dateIso);
  const isoDay = (d.getUTCDay() + 6) % 7; // Mon=0..Sun=6
  const thursday = new Date(d.getTime() + (3 - isoDay) * MS_PER_DAY);
  const isoYear = thursday.getUTCFullYear();
  const jan4 = new Date(Date.UTC(isoYear, 0, 4));
  const jan4IsoDay = (jan4.getUTCDay() + 6) % 7;
  const week1MondayMs = jan4.getTime() - jan4IsoDay * MS_PER_DAY;
  const curMondayMs = d.getTime() - isoDay * MS_PER_DAY;
  const weekNum = Math.floor((curMondayMs - week1MondayMs) / MS_PER_WEEK) + 1;
  return `${isoYear}-W${weekNum < 10 ? '0' : ''}${weekNum}`;
}

export function computeWeeklyStreak(
  sessions: WorkoutSession[],
  restDays: RestDayEntry[],
  referenceDateIso: string,
): WeeklyStreakStats {
  const trainedWeeks = new Set<number>();
  const trainedDates = new Set<string>();
  const refOrdinal = getIsoWeekOrdinal(referenceDateIso);
  let thisWeekWorkouts = 0;

  for (let i = 0; i < sessions.length; i++) {
    const s = sessions[i];
    if (!s.date || s.date > referenceDateIso) continue;
    trainedDates.add(s.date);
    const ord = getIsoWeekOrdinal(s.date);
    trainedWeeks.add(ord);
    if (ord === refOrdinal) thisWeekWorkouts += 1;
  }

  let restDaysCount = 0;
  if (restDays.length > 0) {
    const uniqueRestDates = new Set<string>();
    for (let i = 0; i < restDays.length; i++) {
      const d = restDays[i].date;
      if (d && d <= referenceDateIso && !trainedDates.has(d)) {
        uniqueRestDates.add(d);
      }
    }
    restDaysCount = uniqueRestDates.size;
  }

  let activeWeeklyStreak = 0;
  let cursor = trainedWeeks.has(refOrdinal) ? refOrdinal : refOrdinal - 1;
  while (trainedWeeks.has(cursor)) {
    activeWeeklyStreak += 1;
    cursor -= 1;
  }

  const sortedOrdinals = Array.from(trainedWeeks).sort((a, b) => a - b);
  let longestWeeklyStreak = 0;
  let currentRun = 0;
  let prev: number | null = null;
  for (let i = 0; i < sortedOrdinals.length; i++) {
    const ord = sortedOrdinals[i];
    if (prev !== null && ord === prev + 1) {
      currentRun += 1;
    } else {
      currentRun = 1;
    }
    if (currentRun > longestWeeklyStreak) longestWeeklyStreak = currentRun;
    prev = ord;
  }

  return {
    activeWeeklyStreak,
    longestWeeklyStreak,
    thisWeekWorkouts,
    restDaysCount,
  };
}

export function buildCalendarDays(
  year: number,
  monthIndex: number,
  sessions: WorkoutSession[],
  restDays: RestDayEntry[],
  referenceDateIso?: string,
): CalendarDayCell[] {
  const sessionsByDate = new Map<string, WorkoutSession[]>();
  for (let i = 0; i < sessions.length; i++) {
    const s = sessions[i];
    let list = sessionsByDate.get(s.date);
    if (!list) {
      list = [s];
      sessionsByDate.set(s.date, list);
    } else {
      list.push(s);
    }
  }
  const restSet = new Set<string>();
  for (let i = 0; i < restDays.length; i++) restSet.add(restDays[i].date);

  const firstOfMonth = new Date(Date.UTC(year, monthIndex, 1));
  const startOffset = (firstOfMonth.getUTCDay() + 6) % 7; // Monday = 0
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;

  const cells = new Array<CalendarDayCell>(totalCells);
  for (let i = 0; i < totalCells; i++) {
    const d = new Date(Date.UTC(year, monthIndex, 1 - startOffset + i));
    const dateIso = formatUtcIso(d);
    const daySessions = sessionsByDate.get(dateIso);
    let workingSets = 0;
    const workoutCount = daySessions ? daySessions.length : 0;
    if (daySessions) {
      for (let j = 0; j < daySessions.length; j++) {
        workingSets += countWorkingSets(daySessions[j]);
      }
    }
    cells[i] = {
      dateIso,
      dayOfMonth: d.getUTCDate(),
      inMonth: d.getUTCMonth() === monthIndex && d.getUTCFullYear() === year,
      workoutCount,
      workingSets,
      intensity: computeDayIntensityLevel(workingSets, workoutCount),
      sessions: daySessions ?? [],
      isRestDay: restSet.has(dateIso),
      isToday: Boolean(referenceDateIso && dateIso === referenceDateIso),
    };
  }

  return cells;
}

export function buildContributionMatrix(
  startDateIso: string,
  endDateIso: string,
  sessions: WorkoutSession[],
  restDays: RestDayEntry[],
  referenceDateIso?: string,
): ContributionMatrix {
  const dayAgg = new Map<string, { workoutCount: number; workingSets: number; volumeKg: number }>();
  for (let i = 0; i < sessions.length; i++) {
    const s = sessions[i];
    if (!s.date || s.date < startDateIso || s.date > endDateIso) continue;
    let cur = dayAgg.get(s.date);
    if (!cur) {
      cur = { workoutCount: 0, workingSets: 0, volumeKg: 0 };
      dayAgg.set(s.date, cur);
    }
    cur.workoutCount += 1;
    cur.workingSets += countWorkingSets(s);
    cur.volumeKg += computeWorkingVolumeKg(s);
  }
  const restSet = new Set<string>();
  for (let i = 0; i < restDays.length; i++) {
    const d = restDays[i].date;
    if (d >= startDateIso && d <= endDateIso) restSet.add(d);
  }

  const startDays = isoToEpochDays(startDateIso);
  const endDays = isoToEpochDays(endDateIso);
  const startIsoDay = (((startDays + 3) % 7) + 7) % 7;
  const endIsoDay = (((endDays + 3) % 7) + 7) % 7;
  const gridStartMs = (startDays - startIsoDay) * MS_PER_DAY;
  const gridEndMs = (endDays + (6 - endIsoDay)) * MS_PER_DAY;

  const weeks: ContributionCell[][] = [];
  const monthLabels: Array<{ weekIndex: number; label: string }> = [];
  let lastMonthCode = -1;

  let activeDays = 0;
  let totalWorkouts = 0;
  let totalWorkingSets = 0;

  let weekIndex = 0;
  const d = new Date(0);
  for (let weekMs = gridStartMs; weekMs <= gridEndMs; weekMs += MS_PER_WEEK) {
    const column = new Array<ContributionCell>(7);
    for (let dayOffset = 0; dayOffset < 7; dayOffset++) {
      d.setTime(weekMs + dayOffset * MS_PER_DAY);
      const y = d.getUTCFullYear();
      const m = d.getUTCMonth();
      const day = d.getUTCDate();
      const dateIso = `${y}-${m + 1 < 10 ? '0' : ''}${m + 1}-${day < 10 ? '0' : ''}${day}`;
      const inRange = dateIso >= startDateIso && dateIso <= endDateIso;
      const agg = inRange ? dayAgg.get(dateIso) : undefined;
      const workoutCount = agg ? agg.workoutCount : 0;
      const workingSets = agg ? agg.workingSets : 0;
      const volumeKg = agg ? Math.round(agg.volumeKg * 100) / 100 : 0;
      const intensity = computeDayIntensityLevel(workingSets, workoutCount);

      if (inRange) {
        if (workoutCount > 0) {
          activeDays += 1;
          totalWorkouts += workoutCount;
          totalWorkingSets += workingSets;
        }
        const monthCode = y * 12 + m;
        if (monthCode !== lastMonthCode) {
          lastMonthCode = monthCode;
          monthLabels.push({ weekIndex, label: SHORT_MONTHS[m] });
        }
      }

      column[dayOffset] = {
        dateIso,
        inRange,
        isToday: inRange && Boolean(referenceDateIso && dateIso === referenceDateIso),
        isFuture: Boolean(referenceDateIso && dateIso > referenceDateIso),
        workoutCount,
        workingSets,
        volumeKg,
        isRestDay: inRange && restSet.has(dateIso),
        intensity,
      };
    }
    weeks.push(column);
    weekIndex += 1;
  }

  return {
    weeks,
    monthLabels,
    summary: {
      activeDays,
      totalWorkouts,
      totalWorkingSets,
    },
  };
}
