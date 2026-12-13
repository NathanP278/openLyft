import type { RestDayEntry, WorkoutSession } from '@/types/workout';

export type CalendarZoom = 'month' | 'year' | 'multi-year';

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
  sessions: WorkoutSession[];
  isRestDay: boolean;
  isToday: boolean;
}

const MS_PER_DAY = 86_400_000;
const MS_PER_WEEK = 7 * MS_PER_DAY;

function parseIsoUtc(dateIso: string): Date {
  const [y, m, d] = dateIso.split('-').map(Number);
  return new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
}

function formatUtcIso(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Returns the Monday-based ISO week ordinal (monotonic integer across all years & leap years).
 */
export function getIsoWeekOrdinal(dateIso: string): number {
  const d = parseIsoUtc(dateIso);
  const isoDay = (d.getUTCDay() + 6) % 7; // Monday = 0, Sunday = 6
  const mondayMs = d.getTime() - isoDay * MS_PER_DAY;
  return Math.floor(mondayMs / MS_PER_WEEK);
}

/**
 * Returns canonical ISO-8601 week key (`YYYY-Www`), safe across year rollovers.
 */
export function getIsoWeekKey(dateIso: string): string {
  const d = parseIsoUtc(dateIso);
  const isoDay = (d.getUTCDay() + 6) % 7; // Mon=0..Sun=6
  // Thursday of the same ISO week determines the ISO week-numbering year
  const thursday = new Date(d.getTime() + (3 - isoDay) * MS_PER_DAY);
  const isoYear = thursday.getUTCFullYear();
  const jan4 = new Date(Date.UTC(isoYear, 0, 4));
  const jan4IsoDay = (jan4.getUTCDay() + 6) % 7;
  const week1MondayMs = jan4.getTime() - jan4IsoDay * MS_PER_DAY;
  const curMondayMs = d.getTime() - isoDay * MS_PER_DAY;
  const weekNum = Math.floor((curMondayMs - week1MondayMs) / MS_PER_WEEK) + 1;
  return `${isoYear}-W${String(weekNum).padStart(2, '0')}`;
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

  for (const s of sessions) {
    if (!s.date || s.date > referenceDateIso) continue;
    trainedDates.add(s.date);
    const ord = getIsoWeekOrdinal(s.date);
    trainedWeeks.add(ord);
    if (ord === refOrdinal) thisWeekWorkouts += 1;
  }

  const uniqueRestDates = new Set(
    restDays
      .map((r) => r.date)
      .filter((d) => Boolean(d) && d <= referenceDateIso && !trainedDates.has(d)),
  );

  // Active streak: if current week has a workout, count back from refOrdinal;
  // if current week is still in progress (0 workouts so far), count back from refOrdinal - 1.
  let activeWeeklyStreak = 0;
  let cursor = trainedWeeks.has(refOrdinal) ? refOrdinal : refOrdinal - 1;
  while (trainedWeeks.has(cursor)) {
    activeWeeklyStreak += 1;
    cursor -= 1;
  }

  // Longest streak across all history
  const sortedOrdinals = Array.from(trainedWeeks).sort((a, b) => a - b);
  let longestWeeklyStreak = 0;
  let currentRun = 0;
  let prev: number | null = null;
  for (const ord of sortedOrdinals) {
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
    restDaysCount: uniqueRestDates.size,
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
  for (const s of sessions) {
    const list = sessionsByDate.get(s.date) ?? [];
    list.push(s);
    sessionsByDate.set(s.date, list);
  }
  const restSet = new Set(restDays.map((r) => r.date));

  const firstOfMonth = new Date(Date.UTC(year, monthIndex, 1));
  const startOffset = (firstOfMonth.getUTCDay() + 6) % 7; // Monday = 0
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;

  const cells: CalendarDayCell[] = [];
  for (let i = 0; i < totalCells; i++) {
    const d = new Date(Date.UTC(year, monthIndex, 1 - startOffset + i));
    const dateIso = formatUtcIso(d);
    const daySessions = sessionsByDate.get(dateIso) ?? [];
    cells.push({
      dateIso,
      dayOfMonth: d.getUTCDate(),
      inMonth: d.getUTCMonth() === monthIndex && d.getUTCFullYear() === year,
      workoutCount: daySessions.length,
      sessions: daySessions,
      isRestDay: restSet.has(dateIso),
      isToday: Boolean(referenceDateIso && dateIso === referenceDateIso),
    });
  }

  return cells;
}
