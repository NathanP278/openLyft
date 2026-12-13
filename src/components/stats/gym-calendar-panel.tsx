'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Flame,
  Moon,
  Plus,
  X,
} from 'lucide-react';
import {
  buildCalendarDays,
  computeWeeklyStreak,
  type CalendarZoom,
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

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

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
  const [zoom, setZoom] = useState<CalendarZoom>('month');
  const [viewYear, setViewYear] = useState<number>(refYear || 2026);
  const [viewMonth, setViewMonth] = useState<number>((refMonth || 1) - 1);
  const [selectedDateIso, setSelectedDateIso] = useState<string | null>(null);
  const dayButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);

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

  const multiYearList = useMemo(() => {
    const years = new Set<number>([refYear || 2026, (refYear || 2026) - 1]);
    for (const s of sessions) {
      const y = Number(s.date.slice(0, 4));
      if (Number.isFinite(y) && y > 1990) years.add(y);
    }
    for (const r of effectiveRestDays) {
      const y = Number(r.date.slice(0, 4));
      if (Number.isFinite(y) && y > 1990) years.add(y);
    }
    return Array.from(years).sort((a, b) => b - a);
  }, [sessions, effectiveRestDays, refYear]);

  const stepMonth = (delta: -1 | 1) => {
    const d = new Date(Date.UTC(viewYear, viewMonth + delta, 1));
    setViewYear(d.getUTCFullYear());
    setViewMonth(d.getUTCMonth());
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

  return (
    <section className="surface-glass-card rounded-xl p-5 space-y-5">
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
              ['year', 'Year'],
              ['multi-year', 'Multi-Year'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={zoom === id}
              onClick={() => setZoom(id)}
              className={`touch-target h-8 px-3 rounded-md text-xs font-medium inline-flex items-center transition-colors ${
                zoom === id
                  ? 'bg-surface-elevated text-foreground font-semibold'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* MONTH VIEW */}
      {zoom === 'month' ? (
        <div className="space-y-3">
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
              return (
                <button
                  key={cell.dateIso}
                  ref={(el) => {
                    dayButtonRefs.current[idx] = el;
                  }}
                  type="button"
                  aria-label={`${cell.dateIso}${trained ? `, ${cell.workoutCount} workout${cell.workoutCount === 1 ? '' : 's'}` : cell.isRestDay ? ', Rest day' : ''}`}
                  aria-pressed={isSelected}
                  onKeyDown={(e) => handleDayKeyDown(idx, e)}
                  onClick={() =>
                    setSelectedDateIso((prev) => (prev === cell.dateIso ? null : cell.dateIso))
                  }
                  className={`relative h-10 rounded-lg flex flex-col items-center justify-center text-xs font-semibold tabular-nums transition-colors ${
                    !cell.inMonth
                      ? 'opacity-30 text-muted-foreground'
                      : trained
                        ? 'bg-cobalt text-primary-foreground'
                        : cell.isRestDay
                          ? 'bg-amber/12 text-amber border border-amber/35'
                          : 'bg-surface-sub text-foreground hover:bg-surface-elevated'
                  } ${cell.isToday ? 'ring-2 ring-emerald' : ''} ${
                    isSelected ? 'ring-2 ring-foreground' : ''
                  }`}
                >
                  <span>{cell.dayOfMonth}</span>
                  {cell.isRestDay && !trained ? (
                    <span aria-hidden="true" className="text-[9px] leading-none">
                      R
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {/* Selected Day Drawer */}
          {selectedDateIso ? (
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
                        {countWorkingSets(s)} sets · {Math.max(1, Math.round(s.durationSec / 60))}m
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
          ) : null}
        </div>
      ) : zoom === 'year' ? (
        /* YEAR VIEW — Crisp Flat Heatmap */
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              aria-label="Previous year"
              onClick={() => setViewYear((y) => y - 1)}
              className="touch-target w-9 h-9 rounded-lg liquid-pill-glass inline-flex items-center justify-center text-foreground"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>
            <h3 className="text-sm font-bold text-foreground tabular-nums">{viewYear}</h3>
            <button
              type="button"
              aria-label="Next year"
              onClick={() => setViewYear((y) => y + 1)}
              className="touch-target w-9 h-9 rounded-lg liquid-pill-glass inline-flex items-center justify-center text-foreground"
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {MONTH_NAMES.map((monthLabel, mIdx) => {
              const cells = buildCalendarDays(viewYear, mIdx, sessions, effectiveRestDays, referenceDateIso);
              const firstInMonthIdx = cells.findIndex((c) => c.inMonth);
              let lastInMonthIdx = cells.length - 1;
              while (lastInMonthIdx > firstInMonthIdx && !cells[lastInMonthIdx].inMonth) {
                lastInMonthIdx -= 1;
              }
              const alignedCells =
                firstInMonthIdx >= 0 ? cells.slice(0, lastInMonthIdx + 1) : [];
              const trainedDays = alignedCells.filter((c) => c.inMonth && c.workoutCount > 0).length;
              return (
                <button
                  key={monthLabel}
                  type="button"
                  onClick={() => {
                    setViewMonth(mIdx);
                    setZoom('month');
                  }}
                  className="flex flex-col items-stretch justify-start rounded-xl bg-surface-sub hover:border-border-focus border border-border p-3 text-left space-y-2 transition-colors"
                >
                  <div className="w-full flex items-center justify-between text-xs">
                    <span className="font-semibold text-foreground">{monthLabel}</span>
                    <span className="text-[11px] text-cobalt font-semibold tabular-nums">
                      {trainedDays}d
                    </span>
                  </div>
                  <div className="w-full grid grid-cols-7 gap-1">
                    {alignedCells.map((c) =>
                      c.inMonth ? (
                        <span
                          key={c.dateIso}
                          className={`h-2.5 rounded-[3px] ${
                            c.workoutCount > 0
                              ? 'bg-cobalt'
                              : c.isRestDay
                                ? 'bg-amber/40'
                                : 'bg-surface-elevated'
                          }`}
                        />
                      ) : (
                        <span key={c.dateIso} aria-hidden="true" className="h-2.5" />
                      ),
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        /* MULTI-YEAR VIEW */
        <div className="space-y-3">
          {multiYearList.map((yr) => {
            const yearPrefix = `${yr}-`;
            const yearSessions = sessions.filter((s) => s.date.startsWith(yearPrefix));
            const uniqueDays = new Set(yearSessions.map((s) => s.date)).size;
            const monthlyCounts = Array.from({ length: 12 }, (_, mIdx) => {
              const ym = `${yr}-${String(mIdx + 1).padStart(2, '0')}`;
              return yearSessions.filter((s) => s.date.startsWith(ym)).length;
            });
            const maxMonth = Math.max(1, ...monthlyCounts);
            return (
              <button
                key={yr}
                type="button"
                onClick={() => {
                  setViewYear(yr);
                  setZoom('year');
                }}
                className="w-full rounded-xl bg-surface-sub hover:border-border-focus border border-border p-4 text-left space-y-2.5 transition-colors"
              >
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="text-sm font-bold text-foreground">{yr}</span>
                  <span className="text-muted-foreground">
                    {yearSessions.length} workouts · {uniqueDays} active days
                  </span>
                </div>
                <div className="grid grid-cols-12 gap-1 items-end h-9">
                  {monthlyCounts.map((count, mIdx) => (
                    <div key={mIdx} className="h-full flex items-end">
                      <div
                        className={`w-full rounded-[3px] ${count > 0 ? 'bg-cobalt' : 'bg-surface-elevated'}`}
                        style={{
                          height: count > 0 ? `${Math.max(20, Math.round((count / maxMonth) * 100))}%` : '12%',
                        }}
                      />
                    </div>
                  ))}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
