'use client';

import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Award, Calendar, Share2, Trophy } from 'lucide-react';
import { SPRING_PILL, triggerHaptic, usePillLayoutId } from '@/lib/motion';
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
  sidePanel?: React.ReactNode;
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

function formatCompactBarValue(metric: BarMetric, val: number, unit: WeightUnit): string {
  if (val <= 0) return '';
  if (metric === 'volumeKg') {
    const displayed = unit === 'lb' ? val * 2.20462 : val;
    if (displayed >= 1000) return `${(displayed / 1000).toFixed(displayed >= 10000 ? 0 : 1)}k`;
    return String(Math.round(displayed));
  }
  if (metric === 'durationSec') {
    const mins = Math.round(val / 60);
    if (mins >= 60) return `${(mins / 60).toFixed(1)}h`;
    return `${mins}m`;
  }
  return String(Math.round(val));
}

export function MonthlyReportView({
  sessions,
  catalogById,
  unit,
  bodyMapSex,
  onInspectExercise,
  sidePanel,
}: MonthlyReportViewProps) {
  const [range, setRange] = useState<RangeMode>('month');
  const rangePillId = usePillLayoutId('report-range-pill');
  const metricPillId = usePillLayoutId('report-metric-pill');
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
      {/* Period Controls Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div
          role="group"
          aria-label="Report timeframe"
          className="inline-flex rounded-lg p-0.5 bg-surface-sub border border-border gap-0.5"
        >
          {(['month', 'quarter', 'year'] as const).map((m) => {
            const active = range === m;
            return (
              <button
                key={m}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  triggerHaptic(6);
                  setRange(m);
                  setSelectedPeriod('');
                }}
                className={`relative touch-target h-8 px-3 rounded-md text-xs font-medium capitalize inline-flex items-center transition-colors ${
                  active
                    ? 'text-foreground font-semibold'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {active ? (
                  <motion.span
                    layoutId={rangePillId}
                    transition={SPRING_PILL}
                    aria-hidden="true"
                    className="absolute inset-0 rounded-md segmented-pill-active"
                  />
                ) : null}
                <span className="relative z-10">{m === 'year' ? 'Year' : m}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Select report period"
            value={activeKey}
            onChange={(e) => setSelectedPeriod(e.target.value)}
            className="liquid-input-well px-3 py-2 rounded-lg text-xs font-semibold text-foreground tabular-nums cursor-pointer"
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
            className={`touch-target h-9 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
              report.workoutCount > 0 ? 'liquid-pill-primary' : 'liquid-pill-glass text-foreground'
            }`}
          >
            <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Share Report</span>
          </button>
        </div>
      </div>

      {/* Period Heading + Zenith 4-KPI Row */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-lg font-bold tracking-tight text-foreground">
            {report.periodLabel}
          </h2>
          <span className="text-xs text-muted-foreground tabular-nums">
            {report.activeDates.length} active {report.activeDates.length === 1 ? 'day' : 'days'} ·{' '}
            {report.longestWeeklyStreak}w streak
          </span>
        </div>

        <div className="grid grid-cols-2 xl:grid-cols-4 gap-4 tabular-nums">
          {[
            { label: 'Workouts', value: String(report.workoutCount), delta: report.workoutsDeltaPct },
            { label: 'Duration', value: formatHours(report.totalDurationSec), delta: report.durationDeltaPct },
            { label: 'Volume', value: formatWeight(report.totalVolumeKg, unit), delta: report.volumeDeltaPct },
            { label: 'Working Sets', value: String(report.totalWorkingSets), delta: report.setsDeltaPct },
          ].map((stat) => (
            <div key={stat.label} className="surface-glass-card rounded-xl p-4 space-y-1">
              <p className="text-xs font-medium text-muted-foreground">{stat.label}</p>
              <p className="text-xl font-bold text-foreground">{stat.value}</p>
              <p
                className={`text-[11px] font-medium ${
                  stat.delta === null
                    ? 'text-muted-foreground'
                    : stat.delta > 0
                      ? 'text-emerald'
                      : stat.delta < 0
                        ? 'text-coral'
                        : 'text-muted-foreground'
                }`}
              >
                {formatDelta(stat.delta)} vs prev
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Primary Analytics Grid: 6-Month Trend (7 cols) + Personal Records (5 cols) — stretched flush */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <section className="xl:col-span-7 surface-glass-card rounded-xl p-5 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-foreground">6-Month Comparison</h3>
              <p className="text-xs text-muted-foreground">Monthly performance trend</p>
            </div>
            <div
              role="group"
              aria-label="Comparison metric"
              className="inline-flex rounded-lg p-0.5 bg-surface-sub border border-border gap-0.5"
            >
              {(
                [
                  ['volumeKg', 'Volume'],
                  ['workouts', 'Workouts'],
                  ['workingSets', 'Sets'],
                  ['durationSec', 'Time'],
                ] as const
              ).map(([key, label]) => {
                const active = metric === key;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      triggerHaptic(6);
                      setMetric(key);
                    }}
                    className={`relative touch-target h-7 px-2.5 rounded-md text-xs font-medium inline-flex items-center transition-colors ${
                      active
                        ? 'text-foreground font-semibold'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {active ? (
                      <motion.span
                        layoutId={metricPillId}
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

          <div className="relative flex-1 flex flex-col justify-center min-h-[196px]">
            <svg
              viewBox="0 0 560 190"
              role="img"
              aria-label="6-month training comparison chart"
              className="w-full h-48 xl:h-full xl:min-h-[210px]"
            >
              {[
                { y: 28, label: formatCompactBarValue(metric, maxBarValue, unit) },
                { y: 92, label: formatCompactBarValue(metric, maxBarValue / 2, unit) },
                { y: 156, label: '0' },
              ].map((tick) => (
                <g key={tick.y}>
                  <line
                    x1="40"
                    y1={tick.y}
                    x2="548"
                    y2={tick.y}
                    stroke="currentColor"
                    className="text-border"
                    strokeWidth="1"
                    strokeDasharray={tick.y < 156 ? '3 3' : undefined}
                  />
                  {report.sixMonthBars.some((b) => b[metric] > 0) && tick.label ? (
                    <text
                      x="34"
                      y={tick.y + 4}
                      textAnchor="end"
                      fill="currentColor"
                      className="text-[11px] fill-muted-foreground tabular-nums"
                    >
                      {tick.label}
                    </text>
                  ) : null}
                </g>
              ))}
              {report.sixMonthBars.map((bar, idx) => {
                const val = bar[metric];
                const h = val > 0 ? Math.max(10, Math.round((val / maxBarValue) * 124)) : 4;
                const scaleY = h / 124;
                const slotW = (548 - 44) / Math.max(1, report.sixMonthBars.length);
                const barW = Math.min(52, Math.max(30, Math.round(slotW * 0.56)));
                const x = Math.round(44 + idx * slotW + (slotW - barW) / 2);
                const y = 156 - h;
                const isSelected =
                  range === 'month'
                    ? bar.yearMonth === activeKey
                    : idx === report.sixMonthBars.length - 1;
                const valLabel = formatCompactBarValue(metric, val, unit);
                return (
                  <g key={bar.yearMonth} data-selected-bar={isSelected ? 'true' : 'false'}>
                    <title>{`${bar.label}: ${val}`}</title>
                    <rect
                      x={x}
                      y={32}
                      width={barW}
                      height={124}
                      rx={4}
                      className="bar-chart-rect"
                      style={{ transform: `scaleY(${scaleY.toFixed(4)})` }}
                      fill={
                        isSelected
                          ? 'var(--accent-cobalt, #6c8eff)'
                          : 'color-mix(in srgb, var(--muted-foreground) 32%, transparent)'
                      }
                    />
                    {val > 0 && valLabel ? (
                      <text
                        x={x + barW / 2}
                        y={Math.max(16, y - 6)}
                        textAnchor="middle"
                        fill="currentColor"
                        className={`text-[11px] font-medium tabular-nums ${
                          isSelected ? 'fill-foreground' : 'fill-muted-foreground'
                        }`}
                      >
                        {valLabel}
                      </text>
                    ) : null}
                    <text
                      x={x + barW / 2}
                      y={178}
                      textAnchor="middle"
                      fill="currentColor"
                      className={`text-[11px] ${
                        isSelected ? 'fill-foreground font-semibold' : 'fill-muted-foreground'
                      }`}
                    >
                      {bar.label}
                    </text>
                  </g>
                );
              })}
            </svg>
            {report.sixMonthBars.every((b) => b[metric] === 0) ? (
              <p className="absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-xs text-muted-foreground pointer-events-none">
                Complete a workout to chart your 6-month trend
              </p>
            ) : null}
          </div>
        </section>

        {/* Personal Records Card */}
        <section className="xl:col-span-5 surface-glass-card rounded-xl overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-border flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-foreground inline-flex items-center gap-1.5">
              <Trophy className="w-4 h-4 text-amber" aria-hidden="true" />
              <span>Personal Records ({report.prs.length})</span>
            </h3>
            <span className="text-xs text-muted-foreground inline-flex items-center gap-1 tabular-nums">
              <Calendar className="w-3.5 h-3.5 text-emerald" aria-hidden="true" />
              {report.activeDates.length}d
            </span>
          </div>

          {report.prs.length === 0 ? (
            <div className="flex-1 flex items-center justify-center px-5 py-8 text-center">
              <p className="text-xs text-muted-foreground max-w-[260px]">
                Log workouts in this period to track new estimated 1RM and session volume PRs.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border flex-1">
              {report.prs.slice(0, 6).map((pr) => (
                <button
                  key={`${pr.exerciseId}-${pr.kind}-${pr.workoutId}`}
                  type="button"
                  onClick={() => onInspectExercise(pr.exerciseId)}
                  className="touch-target w-full text-left hover:bg-surface-elevated/60 px-5 py-2.5 flex items-center justify-between gap-2 transition-colors"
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
      </div>

      {/* Muscle Balance + Main Exercises Side Slot — stretched flush */}
      <div className={sidePanel ? 'grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch' : ''}>
        <section
          className={`${sidePanel ? 'xl:col-span-7 ' : ''}surface-glass-card rounded-xl p-5 flex flex-col justify-between gap-5`}
        >
          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-foreground inline-flex items-center gap-1.5">
              <Award className="w-4 h-4 text-cobalt" aria-hidden="true" />
              <span>Muscle Focus</span>
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-center">
            <div className="flex justify-center">
              <BodyMap
                mode="volume"
                size="compact"
                showViewToggle
                sex={bodyMapSex}
                values={normalizedMuscleMap}
                valueLabels={muscleValueLabels}
                selected={selectedMuscle ? [selectedMuscle] : undefined}
                onSelectMuscle={(slug) =>
                  setSelectedMuscle((prev) => (prev === slug ? null : slug))
                }
                className="w-full max-w-[260px]"
              />
            </div>

            <MuscleRadarChart
              current={currentRadar}
              previous={previousRadar}
              currentLabel="Current Period"
              previousLabel="Previous Period"
            />
          </div>
          </div>

          <div className="border-t border-border pt-4">
            <MuscleDistributionBars
              rows={distributionRows.slice(0, 8)}
              selected={selectedMuscle}
              onSelectMuscle={(slug) =>
                setSelectedMuscle((prev) => (prev === slug ? null : slug))
              }
              emptyMessage="No muscle volume recorded for this period yet."
            />
          </div>
        </section>

        {sidePanel ? <div className="xl:col-span-5">{sidePanel}</div> : null}
      </div>

      <ShareCardCarousel
        open={shareOpen}
        report={report}
        unit={unit}
        bodyMapSex={bodyMapSex}
        onClose={() => setShareOpen(false)}
      />
    </div>
  );
}
