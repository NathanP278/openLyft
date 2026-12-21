'use client';

import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { SPRING_PILL, triggerHaptic, usePillLayoutId } from '@/lib/motion';
import { MUSCLES_22, MUSCLE_METADATA } from '@/lib/muscles/muscles';
import {
  computeLast7DaysStrip,
  computeMuscleSetDistribution,
} from '@/lib/muscles/distribution';
import { computeMuscleRecovery } from '@/lib/training/recovery';
import { getTodayIsoDate } from '@/lib/units';
import { BodyMap, type BodyMapMode } from '@/components/muscles/body-map';
import { MuscleDistributionBars } from '@/components/muscles/muscle-distribution-bars';
import { SevenDayStrip } from '@/components/muscles/seven-day-strip';
import type { CatalogExercise, MuscleSlug } from '@/types/exercise';
import type { WorkoutSession } from '@/types/workout';

export interface MuscleRecoveryPanelProps {
  sessions: WorkoutSession[];
  catalogById: Map<string, CatalogExercise>;
  weeklyGoals: Partial<Record<MuscleSlug, number>>;
  bodyMapSex: 'male' | 'female';
  referenceNowMs: number;
  initialMode?: BodyMapMode;
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

function shiftLocalIsoDate(dateIso: string, deltaDays: number): string {
  const [y, m, d] = dateIso.split('-').map(Number);
  const next = new Date(y, m - 1, d + deltaDays);
  return getTodayIsoDate(next);
}

function formatShortDate(dateIso: string, includeYear = false): string {
  const [y, m, d] = dateIso.split('-').map(Number);
  const base = `${SHORT_MONTHS[(m - 1) % 12] ?? ''} ${d}`.trim();
  return includeYear ? `${base}, ${y}` : base;
}

export function MuscleRecoveryPanel({
  sessions,
  catalogById,
  weeklyGoals,
  bodyMapSex,
  referenceNowMs,
  initialMode,
}: MuscleRecoveryPanelProps) {
  const [mode, setMode] = useState<BodyMapMode>(initialMode ?? 'recovery');
  const modePillId = usePillLayoutId('muscle-mode-pill');
  const [showAll, setShowAll] = useState(false);
  const [weekOffset, setWeekOffset] = useState(0);
  const [selectedMuscle, setSelectedMuscle] = useState<MuscleSlug | null>(null);

  const todayIso = useMemo(
    () => getTodayIsoDate(new Date(referenceNowMs)),
    [referenceNowMs],
  );

  const windowEndIso = useMemo(
    () => shiftLocalIsoDate(todayIso, weekOffset * 7),
    [todayIso, weekOffset],
  );
  const windowStartIso = useMemo(
    () => shiftLocalIsoDate(windowEndIso, -6),
    [windowEndIso],
  );

  const sevenDayStrip = useMemo(
    () => computeLast7DaysStrip(sessions, windowEndIso, todayIso),
    [sessions, windowEndIso, todayIso],
  );

  const weekSessions = useMemo(
    () => sessions.filter((s) => s.date >= windowStartIso && s.date <= windowEndIso),
    [sessions, windowStartIso, windowEndIso],
  );

  const mergedWeeklyGoals = useMemo(() => {
    const out: Partial<Record<MuscleSlug, number>> = {};
    for (const slug of MUSCLES_22) {
      out[slug] = weeklyGoals[slug] ?? MUSCLE_METADATA[slug].weeklyTargetSets;
    }
    return out;
  }, [weeklyGoals]);

  const weekDistribution = useMemo(
    () =>
      computeMuscleSetDistribution(weekSessions, catalogById, {
        weeklyGoals: mergedWeeklyGoals,
      }),
    [weekSessions, catalogById, mergedWeeklyGoals],
  );

  const recoveryMap = useMemo(
    () => computeMuscleRecovery(sessions, catalogById, weeklyGoals, referenceNowMs),
    [sessions, catalogById, weeklyGoals, referenceNowMs],
  );

  const bodyValues = useMemo(() => {
    if (mode === 'volume') {
      return weekDistribution.mapValues;
    }
    const values: Partial<Record<MuscleSlug, number>> = {};
    for (const slug of MUSCLES_22) {
      const state = recoveryMap[slug];
      if (mode === 'recovery') {
        values[slug] = state.fatigue;
      } else {
        values[slug] =
          state.daysSinceTrained === null
            ? 1
            : Math.min(1, state.daysSinceTrained / 10);
      }
    }
    return values;
  }, [recoveryMap, mode, weekDistribution.mapValues]);

  const valueLabels = useMemo(() => {
    const out: Partial<Record<MuscleSlug, string>> = {};
    if (mode === 'volume') {
      const rowBySlug = new Map(weekDistribution.rows.map((r) => [r.slug, r]));
      for (const slug of MUSCLES_22) {
        const row = rowBySlug.get(slug);
        const sets = row?.sets ?? 0;
        const target = row?.target ?? mergedWeeklyGoals[slug];
        const setsStr = Number.isInteger(sets) ? String(sets) : sets.toFixed(1);
        out[slug] = target
          ? `${setsStr} / ${target} sets`
          : `${setsStr} ${sets === 1 ? 'set' : 'sets'}`;
      }
      return out;
    }
    for (const slug of MUSCLES_22) {
      const state = recoveryMap[slug];
      if (mode === 'recovery') {
        out[slug] = `${state.readinessPct}% ready${state.hoursToReady > 0 ? ` · ${state.hoursToReady}h` : ''}`;
      } else {
        out[slug] =
          state.daysSinceTrained === null
            ? 'Not logged yet'
            : state.daysSinceTrained === 0
              ? 'Trained today'
              : `${state.daysSinceTrained}d ago`;
      }
    }
    return out;
  }, [mode, weekDistribution.rows, mergedWeeklyGoals, recoveryMap]);

  const ranked = useMemo(() => {
    return MUSCLES_22.map((slug) => recoveryMap[slug])
      .filter((m) => showAll || !MUSCLE_METADATA[m.slug].isMinor || m.weeklyHardSets > 0)
      .sort((a, b) =>
        mode === 'recovery'
          ? b.fatigue - a.fatigue
          : (b.daysSinceTrained ?? 99) - (a.daysSinceTrained ?? 99),
      );
  }, [recoveryMap, mode, showAll]);

  const visibleCards = useMemo(() => {
    const base = showAll ? ranked : ranked.slice(0, 12);
    if (!selectedMuscle || base.some((item) => item.slug === selectedMuscle)) {
      return base;
    }
    const selectedState = recoveryMap[selectedMuscle];
    return selectedState ? [selectedState, ...base] : base;
  }, [showAll, ranked, selectedMuscle, recoveryMap]);

  const untrainedMajorMuscles = useMemo(() => {
    const trainedSlugs = new Set(weekDistribution.rows.map((r) => r.slug));
    return MUSCLES_22.filter((slug) => !MUSCLE_METADATA[slug].isMinor && !trainedSlugs.has(slug));
  }, [weekDistribution.rows]);

  const toggleMuscle = (slug: MuscleSlug) => {
    setSelectedMuscle((prev) => (prev === slug ? null : slug));
  };

  const spansYearBoundary =
    windowStartIso.slice(0, 4) !== windowEndIso.slice(0, 4) ||
    windowEndIso.slice(0, 4) !== todayIso.slice(0, 4);
  const weekLabel =
    weekOffset === 0
      ? 'Last 7 days'
      : `${formatShortDate(windowStartIso, spansYearBoundary)} – ${formatShortDate(windowEndIso, spansYearBoundary)}`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <h2 className="text-base font-bold text-foreground">Muscle Recovery &amp; Weekly Volume</h2>
          <p className="text-xs text-muted-foreground">
            Estimated muscle readiness and weekly working-set targets.
          </p>
        </div>

        <div
          role="group"
          aria-label="Muscle map view"
          className="inline-flex rounded-lg p-0.5 bg-surface-sub border border-border gap-0.5"
        >
          {(
            [
              ['recovery', 'Recovery'],
              ['volume', 'Weekly Sets'],
              ['untrained', 'Untrained'],
            ] as const
          ).map(([m, label]) => {
            const active = mode === m;
            return (
              <button
                key={m}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  triggerHaptic(6);
                  setMode(m);
                }}
                className={`relative touch-target h-8 px-3 rounded-md text-xs font-medium inline-flex items-center transition-colors ${
                  active
                    ? 'text-foreground font-semibold'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {active ? (
                  <motion.span
                    layoutId={modePillId}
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

      <section className="surface-glass-card rounded-xl p-5 sm:p-6">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-stretch">
          <div className="md:col-span-5 flex flex-col justify-between gap-5">
            {mode === 'volume' ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 max-w-sm mx-auto">
                  <button
                    type="button"
                    aria-label="Previous week"
                    onClick={() => setWeekOffset((w) => w - 1)}
                    className="touch-target w-8 h-8 rounded-lg liquid-pill-glass inline-flex items-center justify-center text-foreground"
                  >
                    <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <span className="text-xs font-semibold text-foreground tabular-nums">
                    {weekLabel}
                  </span>
                  <button
                    type="button"
                    aria-label="Next week"
                    disabled={weekOffset >= 0}
                    onClick={() => setWeekOffset((w) => Math.min(0, w + 1))}
                    className="touch-target w-8 h-8 rounded-lg liquid-pill-glass inline-flex items-center justify-center text-foreground disabled:opacity-40"
                  >
                    <ChevronRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
                <SevenDayStrip days={sevenDayStrip} className="max-w-sm mx-auto" />
              </div>
            ) : null}

            <div className="flex justify-center flex-1 items-center">
              <BodyMap
                mode={mode}
                size="hero"
                showViewToggle
                sex={bodyMapSex}
                values={bodyValues}
                valueLabels={valueLabels}
                selected={selectedMuscle ? [selectedMuscle] : undefined}
                onSelectMuscle={toggleMuscle}
                className="w-full max-w-[320px]"
              />
            </div>
          </div>

          <div className="md:col-span-7 flex flex-col justify-between gap-5">
            {mode === 'volume' ? (
              <>
                <div className="space-y-4">
                  <div className="grid grid-cols-3 gap-px rounded-xl bg-border border border-border overflow-hidden tabular-nums">
                    <div className="bg-surface-sub px-3.5 py-2.5">
                      <p className="text-[11px] text-muted-foreground">Weighted Sets</p>
                      <p className="text-base font-bold text-foreground">
                        {weekDistribution.totalWeightedSets}
                      </p>
                    </div>
                    <div className="bg-surface-sub px-3.5 py-2.5">
                      <p className="text-[11px] text-muted-foreground">Sessions</p>
                      <p className="text-base font-bold text-foreground">{weekSessions.length}</p>
                    </div>
                    <div className="bg-surface-sub px-3.5 py-2.5">
                      <p className="text-[11px] text-muted-foreground">Muscles Hit</p>
                      <p className="text-base font-bold text-foreground">
                        {weekDistribution.rows.length} / {MUSCLES_22.length}
                      </p>
                    </div>
                  </div>

                  <MuscleDistributionBars
                    rows={weekDistribution.rows}
                    selected={selectedMuscle}
                    onSelectMuscle={toggleMuscle}
                    emptyMessage="No completed working sets logged in this 7-day window."
                  />
                </div>

                {untrainedMajorMuscles.length > 0 ? (
                  <div className="border-t border-border pt-4 space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Untrained Major Muscles ({untrainedMajorMuscles.length})
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {untrainedMajorMuscles.map((slug) => {
                        const isSelected = selectedMuscle === slug;
                        return (
                          <button
                            key={slug}
                            type="button"
                            aria-label={`Highlight untrained ${MUSCLE_METADATA[slug].label}`}
                            aria-pressed={isSelected}
                            onClick={() => toggleMuscle(slug)}
                            className={`touch-target px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                              isSelected
                                ? 'bg-cobalt/15 border border-cobalt/45 text-cobalt'
                                : 'bg-surface-sub border border-border text-muted-foreground hover:text-foreground'
                            }`}
                          >
                            {MUSCLE_METADATA[slug].label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              </>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {visibleCards.map((item) => {
                    const isSelected = selectedMuscle === item.slug;
                    const overdueRatio =
                      item.daysSinceTrained === null
                        ? 1
                        : Math.min(1, item.daysSinceTrained / 10);
                    const statusColor =
                      mode === 'untrained'
                        ? overdueRatio >= 0.6
                          ? 'text-violet'
                          : overdueRatio > 0
                            ? 'text-amber'
                            : 'text-emerald'
                        : item.status === 'ready'
                          ? 'text-emerald'
                          : item.status === 'recovering'
                            ? 'text-amber'
                            : 'text-coral';
                    const barColor =
                      mode === 'untrained'
                        ? overdueRatio >= 0.6
                          ? 'bg-violet'
                          : overdueRatio > 0
                            ? 'bg-amber'
                            : 'bg-emerald'
                        : item.status === 'ready'
                          ? 'bg-emerald'
                          : item.status === 'recovering'
                            ? 'bg-amber'
                            : 'bg-coral';
                    const barScale =
                      mode === 'untrained'
                        ? overdueRatio
                        : Math.max(0, Math.min(1, item.readinessPct / 100));
                    return (
                      <button
                        key={item.slug}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => toggleMuscle(item.slug)}
                        className={`rounded-xl bg-surface-sub border p-3 space-y-1.5 text-left transition-colors ${
                          isSelected
                            ? 'border-cobalt ring-1 ring-cobalt/45 bg-cobalt/10'
                            : 'border-border hover:border-border-focus'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-foreground">
                            {MUSCLE_METADATA[item.slug].label}
                          </span>
                          <span className={`font-semibold tabular-nums ${statusColor}`}>
                            {mode === 'untrained'
                              ? item.daysSinceTrained === null
                                ? 'Not logged'
                                : item.daysSinceTrained === 0
                                  ? 'Trained today'
                                  : `${item.daysSinceTrained}d ago`
                              : `${item.readinessPct}% ready${item.hoursToReady > 0 ? ` · ${item.hoursToReady}h` : ''}`}
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-[var(--surface-track)] overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-transform duration-300 origin-left motion-reduce:transition-none ${barColor}`}
                            style={{
                              transform: `scaleX(${barScale})`,
                            }}
                          />
                        </div>
                        <p className="text-[11px] text-muted-foreground tabular-nums">
                          {item.weeklyHardSets} / {item.weeklyTarget} hard sets (7d)
                        </p>
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => setShowAll((v) => !v)}
                  className="touch-target px-3.5 py-2 rounded-lg liquid-pill-glass text-xs font-medium text-muted-foreground hover:text-foreground"
                >
                  {showAll ? 'Show top muscles' : `Show all ${MUSCLES_22.length} muscles`}
                </button>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
