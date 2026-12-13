'use client';

import React, { useMemo, useState } from 'react';
import { Award, Calendar, Share2, Trophy } from 'lucide-react';
import {
  buildMonthlyReport,
  buildPeriodReport,
  getAvailableQuarters,
  getAvailableReportMonths,
  getAvailableYears,
} from '@/lib/analytics/monthly-report';
import { MUSCLE_METADATA } from '@/lib/muscles/muscles';
import {
  RADAR_AXES,
  type MuscleDistributionRow,
  type RadarAxis,
} from '@/lib/muscles/distribution';
import { formatWeight, getTodayIsoDate, type WeightUnit } from '@/lib/units';
import { BodyMap } from '@/components/muscles/body-map';
import { MuscleDistributionBars } from '@/components/muscles/muscle-distribution-bars';
import { MuscleRadarChart } from '@/components/muscles/muscle-radar-chart';
import { ShareCardCarousel } from '@/components/stats/share-card-carousel';
import type { CatalogExercise, MuscleSlug } from '@/types/exercise';
import type { WorkoutSession } from '@/types/workout';

type RangeMode = 'month' | 'quarter' | 'year';
type BarMetric = 'workouts' | 'volumeKg' | 'workingSets' | 'durationSec';

export interface MonthlyReportViewProps {
  sessions: WorkoutSession[];
  catalogById: Map<string, CatalogExercise>;
  unit: WeightUnit;
  bodyMapSex: 'male' | 'female';
  onInspectExercise: (exerciseId: string) => void;
}

function formatHours(sec: number): string {
  const safe = Math.max(0, Math.round(sec));
  const totalMins = Math.round(safe / 60);
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hrs > 0 && mins > 0) return `${hrs}h ${mins}m`;
  if (hrs > 0) return `${hrs}h`;
  return `${mins}m`;
}

function formatDelta(pct: number | null): string {
  if (pct === null || !Number.isFinite(pct)) return '—';
  return `${pct >= 0 ? '+' : ''}${pct}%`;
}

function buildRadarGroupsFromLoad(
  load: Partial<Record<MuscleSlug, number>>,
): Record<RadarAxis, number> {
  const out: Record<RadarAxis, number> = {
    back: 0,
    chest: 0,
    core: 0,
    shoulders: 0,
    arms: 0,
    legs: 0,
  };
  for (const axis of RADAR_AXES) {
    let sum = 0;
    for (const slug of axis.muscles) {
      sum += load[slug] ?? 0;
    }
    out[axis.key] = Math.round(sum * 10) / 10;
  }
  return out;
}

export function MonthlyReportView({
  sessions,
  catalogById,
  unit,
  bodyMapSex,
  onInspectExercise,
}: MonthlyReportViewProps) {
  const [range, setRange] = useState<RangeMode>('month');
  const [metric, setMetric] = useState<BarMetric>('volumeKg');
  const [shareOpen, setShareOpen] = useState(false);
  const [selectedMuscle, setSelectedMuscle] = useState<MuscleSlug | null>(null);

  const currentMonth = getTodayIsoDate().slice(0, 7);
  const availableMonths = useMemo(() => {
    const set = new Set(getAvailableReportMonths(sessions));
    if (set.size === 0) set.add(currentMonth);
    else if (!set.has(currentMonth)) set.add(currentMonth);
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [sessions, currentMonth]);

  const availableQuarters = useMemo(() => {
    const list = getAvailableQuarters(sessions);
    const [y, m] = currentMonth.split('-').map(Number);
    return list.length > 0 ? list : [`${y}-Q${Math.ceil(m / 3)}`];
  }, [sessions, currentMonth]);

  const availableYears = useMemo(() => {
    const list = getAvailableYears(sessions);
    return list.length > 0 ? list : [currentMonth.slice(0, 4)];
  }, [sessions, currentMonth]);

  const options =
    range === 'month'
      ? availableMonths
      : range === 'quarter'
        ? availableQuarters
        : availableYears;

  const [selectedPeriod, setSelectedPeriod] = useState<string>('');
  const defaultKey = useMemo(() => {
    if (range === 'month') {
      const withData = getAvailableReportMonths(sessions);
      return withData[0] ?? options[0];
    }
    return options[0];
  }, [range, sessions, options]);
  const activeKey = options.includes(selectedPeriod) ? selectedPeriod : defaultKey;

  const report = useMemo(() => {
    if (range === 'month') return buildMonthlyReport(activeKey, sessions, catalogById, unit);
    return buildPeriodReport(range, activeKey, sessions, catalogById, unit);
  }, [range, activeKey, sessions, catalogById, unit]);

  const normalizedMuscleMap = useMemo(() => {
    const entries = Object.entries(report.muscleLoad) as Array<[MuscleSlug, number]>;
    const maxVal = entries.reduce((m, [, v]) => Math.max(m, v), 0);
    if (maxVal <= 0) return {};
    const out: Partial<Record<MuscleSlug, number>> = {};
    for (const [slug, val] of entries) out[slug] = Math.min(1, val / maxVal);
    return out;
  }, [report.muscleLoad]);

  const distributionRows = useMemo<MuscleDistributionRow[]>(() => {
    const maxVal = report.topMuscles.reduce((m, r) => Math.max(m, r.sets), 0);
    if (maxVal <= 0) return [];
    return report.topMuscles.map((m) => ({
      slug: m.slug,
      label: MUSCLE_METADATA[m.slug].label,
      sets: Math.round(m.sets * 10) / 10,
      normalized: Math.min(1, m.sets / maxVal),
    }));
  }, [report.topMuscles]);

  const muscleValueLabels = useMemo(() => {
    const out: Partial<Record<MuscleSlug, string>> = {};
    for (const row of distributionRows) {
      const setsStr = Number.isInteger(row.sets) ? String(row.sets) : row.sets.toFixed(1);
      out[row.slug] = `${setsStr} ${row.sets === 1 ? 'set' : 'sets'}`;
    }
    return out;
  }, [distributionRows]);

  const currentRadar = useMemo(
    () => buildRadarGroupsFromLoad(report.muscleLoad),
    [report.muscleLoad],
  );
  const previousRadar = useMemo(
    () => buildRadarGroupsFromLoad(report.prevMuscleLoad),
    [report.prevMuscleLoad],
  );

  const maxBarValue = useMemo(
    () => Math.max(1, ...report.sixMonthBars.map((b) => b[metric])),
    [report.sixMonthBars, metric],
  );

  return (
    <div className="space-y-5">
      {/* Period Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="Report timeframe" className="inline-flex rounded-full p-1 surface-glass-pill gap-1">
          {(['month', 'quarter', 'year'] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={range === m}
              onClick={() => {
                setRange(m);
                setSelectedPeriod('');
              }}
              className={`touch-target h-8 px-3.5 rounded-full text-xs font-medium capitalize inline-flex items-center ${
                range === m ? 'liquid-pill-primary' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {m === 'year' ? 'Year' : m}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Select report period"
            value={activeKey}
            onChange={(e) => setSelectedPeriod(e.target.value)}
            className="touch-target liquid-pill-glass h-9 px-3.5 rounded-full !text-xs font-semibold text-foreground tabular-nums"
          >
            {options.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShareOpen(true)}
            className={`touch-target h-9 px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 ${
              report.workoutCount > 0 ? 'liquid-pill-primary' : 'liquid-pill-glass text-foreground'
            }`}
          >
            <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Share Report</span>
          </button>
        </div>
      </div>

      {/* Period Header + 4-Stat Hero Grid */}
      <section className="surface-glass-card rounded-3xl p-5 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-xl font-bold text-foreground">{report.periodLabel}</h2>
          <span
            className={`text-xs font-medium ${
              report.workoutCount > 0 ? 'text-emerald' : 'text-muted-foreground'
            }`}
          >
            {report.volumeComparison}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-border/40 rounded-2xl bg-surface-sub/45 tabular-nums">
          {[
            { label: 'Workouts', value: String(report.workoutCount), delta: report.workoutsDeltaPct },
            { label: 'Duration', value: formatHours(report.totalDurationSec), delta: report.durationDeltaPct },
            { label: 'Volume', value: formatWeight(report.totalVolumeKg, unit), delta: report.volumeDeltaPct },
            { label: 'Working Sets', value: String(report.totalWorkingSets), delta: report.setsDeltaPct },
          ].map((stat) => (
            <div key={stat.label} className="px-4 py-3 space-y-0.5">
              <p className="text-[11px] text-muted-foreground">{stat.label}</p>
              <p className="text-lg font-bold text-foreground">{stat.value}</p>
              <p
                className={`text-[11px] font-medium ${
                  stat.delta !== null && stat.delta >= 0 ? 'text-emerald' : 'text-muted-foreground'
                }`}
              >
                {formatDelta(stat.delta)} vs prev
              </p>
            </div>
          ))}
        </div>

        {/* 6-Month Comparison SVG Bar Chart */}
        <div className="space-y-2.5 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              6-Month Comparison
            </h3>
            <div role="group" aria-label="Comparison metric" className="flex flex-wrap gap-1.5">
              {(
                [
                  ['volumeKg', 'Volume'],
                  ['workouts', 'Workouts'],
                  ['workingSets', 'Sets'],
                  ['durationSec', 'Time'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={metric === key}
                  onClick={() => setMetric(key)}
                  className={`touch-target h-8 px-3 rounded-full text-xs font-medium inline-flex items-center ${
                    metric === key ? 'liquid-pill-primary' : 'liquid-pill-glass text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="relative">
            <svg
              viewBox="0 0 360 110"
              role="img"
              aria-label="6-month training comparison chart"
              className="w-full h-28"
            >
              <line
                x1="10"
                y1="86"
                x2="350"
                y2="86"
                stroke="currentColor"
                className="text-border"
                strokeWidth="1"
              />
              {report.sixMonthBars.map((bar, idx) => {
                const val = bar[metric];
                const h = val > 0 ? Math.max(8, Math.round((val / maxBarValue) * 74)) : 4;
                const x = 14 + idx * 58;
                const y = 86 - h;
                const isSelected = bar.yearMonth === activeKey || idx === report.sixMonthBars.length - 1;
                return (
                  <g key={bar.yearMonth}>
                    <rect
                      x={x}
                      y={y}
                      width={36}
                      height={h}
                      rx={8}
                      fill={isSelected ? 'var(--accent-cobalt, #6c8eff)' : 'color-mix(in srgb, var(--muted-foreground) 35%, transparent)'}
                    />
                    <text
                      x={x + 18}
                      y={104}
                      textAnchor="middle"
                      fill="currentColor"
                      className="text-[11px] fill-muted-foreground"
                    >
                      {bar.label}
                    </text>
                  </g>
                );
              })}
            </svg>
            {report.sixMonthBars.every((b) => b[metric] === 0) ? (
              <p className="absolute inset-x-0 top-6 text-center text-xs text-muted-foreground pointer-events-none">
                Complete a workout to chart your 6-month trend
              </p>
            ) : null}
          </div>
        </div>
      </section>

      {/* Consistency & PRs */}
      <section className="surface-glass-card rounded-3xl p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-foreground inline-flex items-center gap-1.5">
              <Trophy className="w-4 h-4 text-amber" aria-hidden="true" />
              <span>Personal Records ({report.prs.length})</span>
            </h3>
            <span className="text-xs text-muted-foreground inline-flex items-center gap-1 tabular-nums">
              <Calendar className="w-3.5 h-3.5 text-emerald" aria-hidden="true" />
              {report.activeDates.length} active days · {report.longestWeeklyStreak}w streak
            </span>
          </div>

          {report.prs.length === 0 ? (
            <p className="text-xs text-muted-foreground py-4">
              Log workouts in this period to celebrate new estimated 1RM and session volume PRs.
            </p>
          ) : (
            <div className="space-y-1.5">
              {report.prs.slice(0, 6).map((pr) => (
                <button
                  key={`${pr.exerciseId}-${pr.kind}-${pr.workoutId}`}
                  type="button"
                  onClick={() => onInspectExercise(pr.exerciseId)}
                  className="touch-target w-full text-left rounded-2xl bg-surface-sub/50 hover:bg-surface-sub px-3 py-2 flex items-center justify-between gap-2 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-foreground truncate">{pr.exerciseName}</p>
                    <p className="text-[11px] text-emerald truncate">{pr.detail}</p>
                  </div>
                  <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">
                    {pr.date}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Muscle Distribution + Radar + Top Exercises */}
        <section className="surface-glass-card rounded-3xl p-4 sm:p-5 space-y-5">
          <h3 className="text-sm font-semibold text-foreground inline-flex items-center gap-1.5">
            <Award className="w-4 h-4 text-cobalt" aria-hidden="true" />
            <span>Muscle Focus &amp; Top Lifts</span>
          </h3>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-center">
            <div className="flex justify-center">
              <BodyMap
                mode="volume"
                size="default"
                showViewToggle
                sex={bodyMapSex}
                values={normalizedMuscleMap}
                valueLabels={muscleValueLabels}
                selected={selectedMuscle ? [selectedMuscle] : undefined}
                onSelectMuscle={(slug) =>
                  setSelectedMuscle((prev) => (prev === slug ? null : slug))
                }
                className="w-full max-w-[300px]"
              />
            </div>

            <MuscleRadarChart
              current={currentRadar}
              previous={previousRadar}
              currentLabel="Current Period"
              previousLabel="Previous Period"
            />
          </div>

          <MuscleDistributionBars
            rows={distributionRows.slice(0, 8)}
            selected={selectedMuscle}
            onSelectMuscle={(slug) =>
              setSelectedMuscle((prev) => (prev === slug ? null : slug))
            }
            emptyMessage="No muscle volume recorded for this period yet. Logged sets light up all 21 muscles automatically."
          />

          {report.topExercises.length > 0 ? (
            <div className="pt-2 border-t border-border/40 space-y-1">
              {report.topExercises.map((ex) => (
                <button
                  key={ex.exerciseId}
                  type="button"
                  onClick={() => onInspectExercise(ex.exerciseId)}
                  className="w-full text-left px-2 py-1.5 rounded-xl hover:bg-surface-sub/60 flex items-center justify-between gap-2 text-xs"
                >
                  <span className="font-medium text-foreground truncate">{ex.name}</span>
                  <span className="text-muted-foreground tabular-nums shrink-0">
                    {ex.sets} sets · {formatWeight(ex.volumeKg, unit)}
                  </span>
                </button>
              ))}
            </div>
          ) : null}
        </section>

      <ShareCardCarousel
        open={shareOpen}
        report={report}
        unit={unit}
        onClose={() => setShareOpen(false)}
      />
    </div>
  );
}
