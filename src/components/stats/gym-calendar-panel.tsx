'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Flame,
  Moon,
  Plus,
  X,
} from 'lucide-react';
import { SPRING_PILL, triggerHaptic, usePillLayoutId } from '@/lib/motion';
import {
  buildCalendarDays,
  buildContributionMatrix,
  computeWeeklyStreak,
  getQuarterDateRange,
  type CalendarZoom,
  type ContributionCell,
  type HeatmapIntensity,
} from '@/lib/analytics/streaks';
import { countWorkingSets } from '@/lib/workout/training-days';
import type { RestDayEntry, WorkoutSession } from '@/types/workout';

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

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

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

const HEATMAP_TILE_CLASS: Record<HeatmapIntensity, string> = {
  0: 'bg-surface-elevated border border-border/60',
  1: 'bg-cobalt/25 border border-cobalt/35',
  2: 'bg-cobalt/50 border border-cobalt/55',
  3: 'bg-cobalt/75 border border-cobalt/80',
  4: 'bg-cobalt border border-cobalt',
};

const REST_TILE_CLASS = 'bg-amber/30 border border-amber/45';

function shiftIsoDate(dateIso: string, deltaDays: number): string {
  const [y, m, d] = dateIso.split('-').map(Number);
  if (!y || !m || !d) return dateIso;
  const next = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}-${String(next.getUTCDate()).padStart(2, '0')}`;
}

function formatReadableDate(dateIso: string): string {
  const [y, m, d] = dateIso.split('-').map(Number);
  if (!y || !m || !d) return dateIso;
  return `${SHORT_MONTHS[m - 1] ?? m} ${d}, ${y}`;
}

function buildContributionAriaLabel(cell: ContributionCell): string {
  const labelDate = formatReadableDate(cell.dateIso);
  if (cell.workoutCount > 0) {
    const wWord = cell.workoutCount === 1 ? 'workout' : 'workouts';
    const sWord = cell.workingSets === 1 ? 'working set' : 'working sets';
    return `${labelDate}: ${cell.workoutCount} ${wWord}, ${cell.workingSets} ${sWord}`;
  }
  if (cell.isRestDay) {
    return `${labelDate}: Rest day`;
  }
  return `${labelDate}: No workouts`;
}

function getContributionCellClass(cell: ContributionCell): string {
  if (cell.workoutCount > 0) {
    return HEATMAP_TILE_CLASS[cell.intensity];
  }
  if (cell.isRestDay) {
    return REST_TILE_CLASS;
  }
  return HEATMAP_TILE_CLASS[0];
}

export interface GymCalendarPanelProps {
  sessions: WorkoutSession[];
  restDays: RestDayEntry[];
  scheduledRestDates?: string[];
  referenceDateIso: string;
  onSelectSession: (session: WorkoutSession) => void;
  onStartBacklogWorkout: (dateIso: string) => void;
  onToggleRestDay: (dateIso: string) => void;
}

export function GymCalendarPanel({
  sessions,
  restDays,
  scheduledRestDates = [],
  referenceDateIso,
  onSelectSession,
  onStartBacklogWorkout,
  onToggleRestDay,
}: GymCalendarPanelProps): React.ReactElement {
  const [refYear, refMonth] = referenceDateIso.split('-').map(Number);
  const safeRefYear = refYear || 2026;
  const safeRefMonthIdx = Math.max(0, Math.min(11, (refMonth || 1) - 1));
  const initialQuarter = (Math.floor(safeRefMonthIdx / 3) + 1) as 1 | 2 | 3 | 4;

  const [zoom, setZoom] = useState<CalendarZoom>('month');
  const zoomPillId = usePillLayoutId('calendar-zoom-pill');
  const [viewYear, setViewYear] = useState<number>(safeRefYear);
  const [viewMonth, setViewMonth] = useState<number>(safeRefMonthIdx);
  const [viewQuarter, setViewQuarter] = useState<1 | 2 | 3 | 4>(initialQuarter);
  const [selectedDateIso, setSelectedDateIso] = useState<string | null>(null);
  const dayButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const contributionButtonRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const yearScrollRef = useRef<HTMLDivElement | null>(null);

  const effectiveRestDays = useMemo(() => {
    const byDate = new Map<string, RestDayEntry>();
    for (const r of restDays) byDate.set(r.date, r);
    for (const date of scheduledRestDates) {
      if (!byDate.has(date)) byDate.set(date, { date, updatedAt: 0 });
    }
    return Array.from(byDate.values());
  }, [restDays, scheduledRestDates]);

  const streak = useMemo(
    () => computeWeeklyStreak(sessions, effectiveRestDays, referenceDateIso),
    [sessions, effectiveRestDays, referenceDateIso],
  );

  const monthCells = useMemo(
    () => buildCalendarDays(viewYear, viewMonth, sessions, effectiveRestDays, referenceDateIso),
    [viewYear, viewMonth, sessions, effectiveRestDays, referenceDateIso],
  );

  const quarterRange = useMemo(
    () => getQuarterDateRange(viewYear, viewQuarter),
    [viewYear, viewQuarter],
  );

  const quarterMatrix = useMemo(
    () =>
      buildContributionMatrix(
        quarterRange.startDateIso,
        quarterRange.endDateIso,
        sessions,
        effectiveRestDays,
        referenceDateIso,
      ),
    [quarterRange, sessions, effectiveRestDays, referenceDateIso],
  );

  const yearMatrix = useMemo(
    () =>
      buildContributionMatrix(
        `${viewYear}-01-01`,
        `${viewYear}-12-31`,
        sessions,
        effectiveRestDays,
        referenceDateIso,
      ),
    [viewYear, sessions, effectiveRestDays, referenceDateIso],
  );

  const monthSummary = useMemo(() => {
    let activeDays = 0;
    let totalWorkouts = 0;
    let totalWorkingSets = 0;
    let restCount = 0;
    for (const cell of monthCells) {
      if (!cell.inMonth) continue;
      if (cell.workoutCount > 0) {
        activeDays += 1;
        totalWorkouts += cell.workoutCount;
        totalWorkingSets += cell.workingSets;
      } else if (cell.isRestDay) {
        restCount += 1;
      }
    }
    return { activeDays, totalWorkouts, totalWorkingSets, restDays: restCount };
  }, [monthCells]);

  const quarterRestDays = useMemo(() => {
    let count = 0;
    for (const week of quarterMatrix.weeks) {
      for (const cell of week) {
        if (cell.inRange && cell.workoutCount === 0 && cell.isRestDay) count += 1;
      }
    }
    return count;
  }, [quarterMatrix.weeks]);

  const yearRestDays = useMemo(() => {
    let count = 0;
    for (const week of yearMatrix.weeks) {
      for (const cell of week) {
        if (cell.inRange && cell.workoutCount === 0 && cell.isRestDay) count += 1;
      }
    }
    return count;
  }, [yearMatrix.weeks]);

  const todayYearWeekIdx = useMemo(
    () => yearMatrix.weeks.findIndex((col) => col.some((c) => c.inRange && c.isToday)),
    [yearMatrix.weeks],
  );

  // Auto-scroll Year contribution matrix to the current week only on entering Year view or switching years
  useEffect(() => {
    if (zoom !== 'year') return;
    const container = yearScrollRef.current;
    if (!container) return;
    if (viewYear !== safeRefYear) {
      container.scrollLeft = 0;
      return;
    }
    if (todayYearWeekIdx < 0) return;
    const approxWeekPx =
      container.scrollWidth > 0
        ? container.scrollWidth / Math.max(1, yearMatrix.weeks.length)
        : 15;
    const targetLeft = Math.max(0, todayYearWeekIdx * approxWeekPx - container.clientWidth / 2);
    container.scrollLeft = targetLeft;
  }, [zoom, viewYear, safeRefYear, todayYearWeekIdx, yearMatrix.weeks.length]);

  const sessionsByDate = useMemo(() => {
    const map = new Map<string, WorkoutSession[]>();
    for (const s of sessions) {
      const list = map.get(s.date) ?? [];
      list.push(s);
      map.set(s.date, list);
    }
    return map;
  }, [sessions]);

  const restDateSet = useMemo(
    () => new Set(effectiveRestDays.map((r) => r.date)),
    [effectiveRestDays],
  );

  const stepMonth = (delta: -1 | 1) => {
    const d = new Date(Date.UTC(viewYear, viewMonth + delta, 1));
    setViewYear(d.getUTCFullYear());
    setViewMonth(d.getUTCMonth());
    setSelectedDateIso(null);
  };

  const stepQuarter = (delta: -1 | 1) => {
    const nextRaw = viewQuarter + delta;
    if (nextRaw < 1) {
      setViewYear((y) => y - 1);
      setViewQuarter(4);
    } else if (nextRaw > 4) {
      setViewYear((y) => y + 1);
      setViewQuarter(1);
    } else {
      setViewQuarter(nextRaw as 1 | 2 | 3 | 4);
    }
    setSelectedDateIso(null);
  };

  const stepYear = (delta: -1 | 1) => {
    setViewYear((y) => y + delta);
    setSelectedDateIso(null);
  };

  const selectedSessions = selectedDateIso ? (sessionsByDate.get(selectedDateIso) ?? []) : [];
  const selectedIsRest = selectedDateIso ? restDateSet.has(selectedDateIso) : false;
  const selectedIsFuture = Boolean(selectedDateIso && selectedDateIso > referenceDateIso);

  const handleDayKeyDown = (idx: number, e: React.KeyboardEvent<HTMLButtonElement>) => {
    const deltaMap: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
    };
    const delta = deltaMap[e.key];
    if (delta === undefined) return;
    const targetIdx = idx + delta;
    if (targetIdx >= 0 && targetIdx < monthCells.length) {
      e.preventDefault();
      dayButtonRefs.current[targetIdx]?.focus();
    }
  };

  const handleContributionKeyDown = (
    dateIso: string,
    e: React.KeyboardEvent<HTMLButtonElement>,
  ) => {
    // In contribution matrices, columns are weeks (Left/Right = ±7d) and rows are Mon–Sun (Up/Down = ±1d)
    const deltaMap: Record<string, number> = {
      ArrowLeft: -7,
      ArrowRight: 7,
      ArrowUp: -1,
      ArrowDown: 1,
    };
    const delta = deltaMap[e.key];
    if (delta === undefined) return;
    const targetIso = shiftIsoDate(dateIso, delta);
    const targetBtn = contributionButtonRefs.current.get(targetIso);
    if (targetBtn) {
      e.preventDefault();
      targetBtn.focus();
    }
  };

  const toggleSelectedDate = (dateIso: string) => {
    setSelectedDateIso((prev) => (prev === dateIso ? null : dateIso));
  };

  const quarterMonthByWeek = useMemo(() => {
    const map = new Map<number, string>();
    for (const item of quarterMatrix.monthLabels) map.set(item.weekIndex, item.label);
    return map;
  }, [quarterMatrix.monthLabels]);

  const yearMonthByWeek = useMemo(() => {
    const map = new Map<number, string>();
    for (const item of yearMatrix.monthLabels) map.set(item.weekIndex, item.label);
    return map;
  }, [yearMatrix.monthLabels]);

  const renderDayInspector = () => {
    if (!selectedDateIso) return null;
    return (
      <div className="rounded-xl bg-surface-sub border border-border p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-foreground tabular-nums">
            {selectedDateIso}
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onToggleRestDay(selectedDateIso)}
              className="touch-target px-3 py-1.5 rounded-lg liquid-pill-glass text-[11px] font-medium text-foreground inline-flex items-center gap-1"
            >
              <Moon className="w-3 h-3 text-amber" aria-hidden="true" />
              <span>{selectedIsRest ? 'Remove Rest Day' : 'Mark Rest Day'}</span>
            </button>
            <button
              type="button"
              disabled={selectedIsFuture}
              title={selectedIsFuture ? 'Cannot log workouts on future dates' : undefined}
              onClick={() => onStartBacklogWorkout(selectedDateIso)}
              className="touch-target px-3 py-1.5 rounded-lg liquid-pill-primary text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-45"
            >
              <Plus className="w-3 h-3" aria-hidden="true" />
              <span>Log workout for this day</span>
            </button>
            <button
              type="button"
              aria-label="Close day details"
              onClick={() => setSelectedDateIso(null)}
              className="touch-target w-7 h-7 rounded-md liquid-pill-glass inline-flex items-center justify-center text-muted-foreground hover:text-foreground"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {selectedSessions.length > 0 ? (
          <div className="divide-y divide-border rounded-lg border border-border bg-card overflow-hidden">
            {selectedSessions.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => onSelectSession(s)}
                className="w-full text-left hover:bg-surface-elevated px-3 py-2 flex items-center justify-between gap-2 text-xs transition-colors"
              >
                <span className="font-semibold text-foreground truncate">{s.name}</span>
                <span className="text-muted-foreground tabular-nums shrink-0">
                  {countWorkingSets(s)} {countWorkingSets(s) === 1 ? 'set' : 'sets'} ·{' '}
                  {Math.max(1, Math.round(s.durationSec / 60))}m
                </span>
              </button>
            ))}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            {selectedIsRest
              ? 'Logged as a Rest Day.'
              : 'No workouts logged on this date.'}
          </p>
        )}
      </div>
    );
  };

  const monthSessions = useMemo(() => {
    const prefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-`;
    return sessions.filter((s) => s.date.startsWith(prefix)).slice(0, 4);
  }, [sessions, viewYear, viewMonth]);

  const quarterSessions = useMemo(
    () =>
      sessions
        .filter((s) => s.date >= quarterRange.startDateIso && s.date <= quarterRange.endDateIso)
        .slice(0, 4),
    [sessions, quarterRange.startDateIso, quarterRange.endDateIso],
  );

  const renderPeriodSummaryRail = (
    periodTitle: string,
    stats: { activeDays: number; totalWorkouts: number; totalWorkingSets: number; restDays: number },
    periodSessions: WorkoutSession[],
  ) => (
    <aside
      data-testid="calendar-side-panel"
      className="flex flex-col justify-between gap-4 lg:border-l lg:border-border lg:pl-6"
    >
      {selectedDateIso ? (
        renderDayInspector()
      ) : (
        <div className="space-y-4">
          <div className="space-y-0.5">
            <p className="text-xs font-semibold text-foreground">{periodTitle}</p>
            <p className="text-[11px] text-muted-foreground">
              Select any day to inspect sessions or log a workout.
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-px rounded-xl bg-border border border-border overflow-hidden tabular-nums">
            <div className="bg-surface-sub p-3 space-y-0.5">
              <p className="text-[11px] text-muted-foreground">Active Days</p>
              <p className="text-lg font-bold text-foreground">{stats.activeDays}</p>
            </div>
            <div className="bg-surface-sub p-3 space-y-0.5">
              <p className="text-[11px] text-muted-foreground">Workouts</p>
              <p className="text-lg font-bold text-foreground">{stats.totalWorkouts}</p>
            </div>
            <div className="bg-surface-sub p-3 space-y-0.5">
              <p className="text-[11px] text-muted-foreground">Working Sets</p>
              <p className="text-lg font-bold text-foreground">{stats.totalWorkingSets}</p>
            </div>
            <div className="bg-surface-sub p-3 space-y-0.5">
              <p className="text-[11px] text-muted-foreground">Rest Days</p>
              <p className="text-lg font-bold text-foreground">{stats.restDays}</p>
            </div>
          </div>

          {periodSessions.length > 0 ? (
            <div className="hidden lg:block space-y-2 pt-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Logged in Period
              </p>
              <div className="divide-y divide-border rounded-xl border border-border bg-surface-sub overflow-hidden">
                {periodSessions.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => onSelectSession(s)}
                    className="w-full text-left px-3 py-2 hover:bg-surface-elevated flex items-center justify-between gap-2 text-xs transition-colors"
                  >
                    <span className="font-medium text-foreground truncate">{s.name}</span>
                    <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">
                      {s.date.slice(5)} · {countWorkingSets(s)}s
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      )}
    </aside>
  );

  return (
    <section className="surface-glass-card rounded-xl p-4 sm:p-5 space-y-5">
      {/* Header + Streak Summary + Zoom Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-base font-bold text-foreground inline-flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-cobalt" aria-hidden="true" />
            <span>Gym Calendar &amp; Streaks</span>
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
            <span className="bg-emerald/12 px-2 py-0.5 rounded-md font-semibold text-emerald inline-flex items-center gap-1">
              <Flame className="w-3 h-3" aria-hidden="true" />
              <span>{streak.activeWeeklyStreak}-week streak</span>
            </span>
            <span className="text-muted-foreground">
              Best {streak.longestWeeklyStreak}w · {streak.restDaysCount} rest{' '}
              {streak.restDaysCount === 1 ? 'day' : 'days'}
            </span>
          </div>
        </div>

        <div
          role="group"
          aria-label="Calendar zoom"
          className="inline-flex rounded-lg p-0.5 bg-surface-sub border border-border gap-0.5"
        >
          {(
            [
              ['month', 'Month'],
              ['quarter', 'Quarter'],
              ['year', 'Year'],
            ] as const
          ).map(([id, label]) => {
            const active = zoom === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  triggerHaptic(6);
                  setZoom(id);
                  setSelectedDateIso(null);
                }}
                className={`relative touch-target h-8 px-3 rounded-md text-xs font-medium inline-flex items-center transition-colors ${
                  active
                    ? 'text-foreground font-semibold'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {active ? (
                  <motion.span
                    layoutId={zoomPillId}
                    transition={SPRING_PILL}
                    aria-hidden="true"
                    className="absolute inset-0 rounded-md segmented-pill-active"
                  />
                ) : null}
                <span className="relative z-10">{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* MONTH VIEW — 7-column intensity calendar + desktop side summary/inspector */}
      {zoom === 'month' ? (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-6 items-stretch">
          <div className="space-y-3 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                aria-label="Previous month"
                onClick={() => stepMonth(-1)}
                className="touch-target w-9 h-9 rounded-lg liquid-pill-glass inline-flex items-center justify-center text-foreground"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>
              <h3 className="text-sm font-semibold text-foreground tabular-nums">
                {MONTH_NAMES[viewMonth]} {viewYear}
              </h3>
              <button
                type="button"
                aria-label="Next month"
                onClick={() => stepMonth(1)}
                className="touch-target w-9 h-9 rounded-lg liquid-pill-glass inline-flex items-center justify-center text-foreground"
              >
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-muted-foreground">
              {WEEKDAYS.map((wd) => (
                <span key={wd} className="py-1">
                  {wd}
                </span>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {monthCells.map((cell, idx) => {
                const isSelected = selectedDateIso === cell.dateIso;
                const trained = cell.workoutCount > 0;
                const toneClass = !cell.inMonth
                  ? 'opacity-30 text-muted-foreground bg-surface-sub/50 border border-transparent'
                  : trained
                    ? `${HEATMAP_TILE_CLASS[cell.intensity]} ${
                        cell.intensity === 4 ? 'text-primary-foreground' : 'text-foreground'
                      }`
                    : cell.isRestDay
                      ? `${REST_TILE_CLASS} text-foreground`
                      : 'bg-surface-sub border border-border/50 text-foreground hover:bg-surface-elevated';

                return (
                  <button
                    key={cell.dateIso}
                    ref={(el) => {
                      dayButtonRefs.current[idx] = el;
                    }}
                    type="button"
                    aria-label={`${cell.dateIso}${
                      trained
                        ? `, ${cell.workoutCount} workout${cell.workoutCount === 1 ? '' : 's'}, ${cell.workingSets} working ${cell.workingSets === 1 ? 'set' : 'sets'}`
                        : cell.isRestDay
                          ? ', Rest day'
                          : ''
                    }`}
                    aria-pressed={isSelected}
                    onKeyDown={(e) => handleDayKeyDown(idx, e)}
                    onClick={() => toggleSelectedDate(cell.dateIso)}
                    className={`relative h-10 sm:h-11 rounded-lg flex flex-col items-center justify-center text-xs font-semibold tabular-nums transition-colors ${toneClass} ${
                      isSelected
                        ? 'ring-2 ring-foreground'
                        : cell.isToday
                          ? 'ring-2 ring-emerald'
                          : ''
                    }`}
                  >
                    <span>{cell.dayOfMonth}</span>
                    {cell.isRestDay && !trained ? (
                      <span aria-hidden="true" className="text-[11px] leading-none text-amber">
                        R
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>

          {renderPeriodSummaryRail(`${MONTH_NAMES[viewMonth]} Summary`, monthSummary, monthSessions)}
        </div>
      ) : zoom === 'quarter' ? (
        /* QUARTER VIEW — Responsive 7×13–14 zero-scroll GitHub contribution matrix + desktop side summary/inspector */
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-6 items-stretch">
          <div className="space-y-3 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                aria-label="Previous quarter"
                onClick={() => stepQuarter(-1)}
                className="touch-target w-9 h-9 rounded-lg liquid-pill-glass inline-flex items-center justify-center text-foreground shrink-0"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>
              <div className="text-center min-w-0">
                <h3 className="text-sm font-semibold text-foreground tabular-nums truncate">
                  {quarterRange.label}
                </h3>
                <p className="text-[11px] text-muted-foreground tabular-nums">
                  {quarterMatrix.summary.activeDays} active{' '}
                  {quarterMatrix.summary.activeDays === 1 ? 'day' : 'days'} ·{' '}
                  {quarterMatrix.summary.totalWorkingSets}{' '}
                  {quarterMatrix.summary.totalWorkingSets === 1 ? 'set' : 'sets'}
                </p>
              </div>
              <button
                type="button"
                aria-label="Next quarter"
                onClick={() => stepQuarter(1)}
                className="touch-target w-9 h-9 rounded-lg liquid-pill-glass inline-flex items-center justify-center text-foreground shrink-0"
              >
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div
              data-testid="quarter-heatmap-grid"
              className="grid grid-cols-[28px_minmax(0,1fr)] gap-2 items-stretch max-w-[620px] mx-auto"
            >
              {/* Top-left spacer + Mon/Wed/Fri weekday labels stretched to match tile row heights */}
              <div className="flex flex-col gap-1.5">
                <div className="h-4 shrink-0" aria-hidden="true" />
                <div className="flex-1 grid grid-rows-7 gap-1 sm:gap-1.5 text-[11px] font-medium text-muted-foreground leading-none">
                  <span className="flex items-center">Mon</span>
                  <span aria-hidden="true" />
                  <span className="flex items-center">Wed</span>
                  <span aria-hidden="true" />
                  <span className="flex items-center">Fri</span>
                  <span aria-hidden="true" />
                  <span aria-hidden="true" />
                </div>
              </div>

              {/* Responsive columns — shrinks smoothly at 360px and caps at 36px with uniform gutters on desktop */}
              <div className="space-y-1.5 min-w-0">
                <div
                  className="grid gap-1 sm:gap-1.5 h-4 items-center text-[11px] font-medium text-muted-foreground"
                  style={{
                    gridTemplateColumns: `repeat(${quarterMatrix.weeks.length}, minmax(0, 36px))`,
                  }}
                >
                  {quarterMatrix.weeks.map((_, wIdx) => (
                    <span key={wIdx} className="overflow-visible whitespace-nowrap leading-none">
                      {quarterMonthByWeek.get(wIdx) ?? ''}
                    </span>
                  ))}
                </div>
                <div
                  className="grid gap-1 sm:gap-1.5"
                  style={{
                    gridTemplateColumns: `repeat(${quarterMatrix.weeks.length}, minmax(0, 36px))`,
                  }}
                >
                  {quarterMatrix.weeks.map((week, wIdx) => (
                    <div key={wIdx} className="grid grid-rows-7 gap-1 sm:gap-1.5">
                      {week.map((cell) => {
                        if (!cell.inRange) {
                          return (
                            <span
                              key={cell.dateIso}
                              aria-hidden="true"
                              className="w-full aspect-square max-w-[36px] rounded-[4px] sm:rounded-[5px] opacity-0"
                            />
                          );
                        }
                        const isSelected = selectedDateIso === cell.dateIso;
                        return (
                          <button
                            key={cell.dateIso}
                            ref={(el) => {
                              if (el) contributionButtonRefs.current.set(cell.dateIso, el);
                              else contributionButtonRefs.current.delete(cell.dateIso);
                            }}
                            type="button"
                            aria-label={buildContributionAriaLabel(cell)}
                            aria-pressed={isSelected}
                            title={buildContributionAriaLabel(cell)}
                            onKeyDown={(e) => handleContributionKeyDown(cell.dateIso, e)}
                            onClick={() => toggleSelectedDate(cell.dateIso)}
                            className={`w-full aspect-square max-w-[36px] rounded-[4px] sm:rounded-[5px] transition-colors ${getContributionCellClass(
                              cell,
                            )} ${
                              isSelected
                                ? 'ring-2 ring-foreground'
                                : cell.isToday
                                  ? 'ring-1 ring-emerald'
                                  : ''
                            }`}
                          />
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {renderPeriodSummaryRail(
            `Q${viewQuarter} ${viewYear} Summary`,
            {
              activeDays: quarterMatrix.summary.activeDays,
              totalWorkouts: quarterMatrix.summary.totalWorkouts,
              totalWorkingSets: quarterMatrix.summary.totalWorkingSets,
              restDays: quarterRestDays,
            },
            quarterSessions,
          )}
        </div>
      ) : (
        /* YEAR VIEW — Full-width fluid 7×52–53 GitHub contribution heatmap (edge-to-edge on desktop, bounded scroll on mobile) */
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              aria-label="Previous year"
              onClick={() => stepYear(-1)}
              className="touch-target w-9 h-9 rounded-lg liquid-pill-glass inline-flex items-center justify-center text-foreground shrink-0"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>
            <div className="text-center min-w-0">
              <h3 className="text-sm font-bold text-foreground tabular-nums">{viewYear}</h3>
              <p className="text-[11px] text-muted-foreground tabular-nums">
                {yearMatrix.summary.activeDays} active{' '}
                {yearMatrix.summary.activeDays === 1 ? 'day' : 'days'} ·{' '}
                {yearMatrix.summary.totalWorkouts}{' '}
                {yearMatrix.summary.totalWorkouts === 1 ? 'workout' : 'workouts'}
              </p>
            </div>
            <button
              type="button"
              aria-label="Next year"
              onClick={() => stepYear(1)}
              className="touch-target w-9 h-9 rounded-lg liquid-pill-glass inline-flex items-center justify-center text-foreground shrink-0"
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-[28px_minmax(0,1fr)] gap-2 items-stretch">
            <div className="flex flex-col gap-1.5 pb-1.5">
              <div className="h-4 shrink-0" aria-hidden="true" />
              <div className="flex-1 grid grid-rows-7 gap-[3px] lg:gap-1 text-[11px] font-medium text-muted-foreground leading-none">
                <span className="flex items-center">Mon</span>
                <span aria-hidden="true" />
                <span className="flex items-center">Wed</span>
                <span aria-hidden="true" />
                <span className="flex items-center">Fri</span>
                <span aria-hidden="true" />
                <span aria-hidden="true" />
              </div>
            </div>

            <div
              ref={yearScrollRef}
              data-testid="year-heatmap-scroll"
              className="overflow-x-auto pb-1.5 min-w-0"
            >
              <div className="w-full min-w-[760px] space-y-1.5">
                <div
                  className="grid gap-[3px] lg:gap-1 h-4 items-center text-[11px] font-medium text-muted-foreground"
                  style={{
                    gridTemplateColumns: `repeat(${yearMatrix.weeks.length}, minmax(12px, 1fr))`,
                  }}
                >
                  {yearMatrix.weeks.map((_, wIdx) => {
                    const monthLabel = yearMonthByWeek.get(wIdx);
                    return (
                      <span key={wIdx} className="overflow-visible whitespace-nowrap leading-none">
                        {monthLabel ?? ''}
                      </span>
                    );
                  })}
                </div>
                <div
                  data-testid="year-heatmap-grid"
                  className="grid gap-[3px] lg:gap-1"
                  style={{
                    gridTemplateColumns: `repeat(${yearMatrix.weeks.length}, minmax(12px, 1fr))`,
                  }}
                >
                  {yearMatrix.weeks.map((week, wIdx) => (
                    <div key={wIdx} className="grid grid-rows-7 gap-[3px] lg:gap-1">
                      {week.map((cell) => {
                        if (!cell.inRange) {
                          return (
                            <span
                              key={cell.dateIso}
                              aria-hidden="true"
                              className="w-full aspect-square rounded-[2px] lg:rounded-[3px] opacity-0"
                            />
                          );
                        }
                        const isSelected = selectedDateIso === cell.dateIso;
                        return (
                          <button
                            key={cell.dateIso}
                            ref={(el) => {
                              if (el) contributionButtonRefs.current.set(cell.dateIso, el);
                              else contributionButtonRefs.current.delete(cell.dateIso);
                            }}
                            type="button"
                            aria-label={buildContributionAriaLabel(cell)}
                            aria-pressed={isSelected}
                            title={buildContributionAriaLabel(cell)}
                            onKeyDown={(e) => handleContributionKeyDown(cell.dateIso, e)}
                            onClick={() => toggleSelectedDate(cell.dateIso)}
                            className={`w-full aspect-square rounded-[2px] lg:rounded-[3px] transition-colors ${getContributionCellClass(
                              cell,
                            )} ${
                              isSelected
                                ? 'ring-1 ring-foreground'
                                : cell.isToday
                                  ? 'ring-1 ring-emerald'
                                  : ''
                            }`}
                          />
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-px rounded-xl bg-border border border-border overflow-hidden tabular-nums">
            <div className="bg-surface-sub px-3.5 py-2.5 space-y-0.5">
              <p className="text-[11px] text-muted-foreground">Active Days</p>
              <p className="text-base font-bold text-foreground">{yearMatrix.summary.activeDays}</p>
            </div>
            <div className="bg-surface-sub px-3.5 py-2.5 space-y-0.5">
              <p className="text-[11px] text-muted-foreground">Workouts</p>
              <p className="text-base font-bold text-foreground">{yearMatrix.summary.totalWorkouts}</p>
            </div>
            <div className="bg-surface-sub px-3.5 py-2.5 space-y-0.5">
              <p className="text-[11px] text-muted-foreground">Working Sets</p>
              <p className="text-base font-bold text-foreground">
                {yearMatrix.summary.totalWorkingSets}
              </p>
            </div>
            <div className="bg-surface-sub px-3.5 py-2.5 space-y-0.5">
              <p className="text-[11px] text-muted-foreground">Rest Days</p>
              <p className="text-base font-bold text-foreground">{yearRestDays}</p>
            </div>
          </div>

          {renderDayInspector()}
        </div>
      )}

      {/* Intensity Legend (shared across Month, Quarter, Year) */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-muted-foreground border-t border-border/60">
        <div className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className={`w-3 h-3 rounded-[3px] inline-block ${REST_TILE_CLASS}`}
          />
          <span>Rest day</span>
        </div>
        <div className="inline-flex items-center gap-1.5">
          <span>Less</span>
          {([0, 1, 2, 3, 4] as const).map((lvl) => (
            <span
              key={lvl}
              aria-hidden="true"
              className={`w-3 h-3 rounded-[3px] inline-block ${HEATMAP_TILE_CLASS[lvl]}`}
            />
          ))}
          <span>More</span>
        </div>
      </div>
    </section>
  );
}
