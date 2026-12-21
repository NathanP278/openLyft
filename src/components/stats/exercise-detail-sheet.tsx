'use client';

import React, { useId, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'motion/react';
import { Pencil, Star, Trash2, Trophy, X } from 'lucide-react';
import {
  OVERLAY_BACKDROP_VARIANTS,
  SHEET_PANEL_VARIANTS,
  SPRING_PILL,
  isTestEnvironment,
  triggerHaptic,
  usePillLayoutId,
} from '@/lib/motion';
import { useDialogA11y } from '@/lib/a11y/use-dialog-a11y';
import {
  computeExerciseHistory,
  computeExerciseSummary,
  computeRepMaxLadder,
  formatRelativeDate,
  type ExerciseHistoryPoint,
  type ExerciseSessionLogEntry,
  type ExerciseSessionSetEntry,
} from '@/lib/analytics/exercise-stats';
import { db } from '@/lib/db/openlyft-db';
import { MUSCLE_METADATA } from '@/lib/muscles/muscles';
import { rirToRpe } from '@/lib/training/effort';
import { formatWeight, kgToLb, round2, type WeightUnit } from '@/lib/units';
import { computeEffectiveLoadKg, formatBodyweightSetLabel } from '@/lib/training/bodyweight-load';
import { formatEquipment, isBodyweightEquipment } from '@/lib/exercises/format';
import { ExerciseArt } from '@/components/exercises/exercise-art';
import { BodyMap } from '@/components/muscles/body-map';
import { GlassSwitch } from '@/components/ui/glass-switch';
import type { CatalogExercise, EquipmentKind, MuscleSlug } from '@/types/exercise';
import type { EffortScale } from '@/types/settings';
import type { SideSetData, WorkoutSession } from '@/types/workout';

export interface ExerciseDetailSheetProps {
  exerciseId: string | null;
  catalogById: Map<string, CatalogExercise>;
  sessions?: WorkoutSession[];
  unit: WeightUnit;
  effortScale?: EffortScale;
  bodyMapSex?: 'male' | 'female';
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
  onEditCustom?: () => void;
  onDeleteCustom?: () => void;
  zIndexClass?: string;
  onClose: () => void;
}

type DetailTab = 'summary' | 'history' | 'about';
type ExerciseDisplayMode = 'weighted' | 'timed' | 'bodyweight';
type TrendMetric = 'topWeight' | 'e1rm' | 'volume' | 'reps' | 'bestDuration' | 'totalDuration' | 'workingSets';
type TrendTimeframe = '3m' | '1y' | 'all';

const HISTORY_PAGE_SIZE = 20;

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

function formatCalendarDate(dateIso: string): string {
  const parts = dateIso.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return dateIso;
  const [year, month, day] = parts;
  return `${MONTH_SHORT[month - 1] ?? ''} ${day}, ${year}`.trim();
}

function formatDateWithRelative(
  dateIso: string,
  order: 'rel-first' | 'cal-first' = 'cal-first',
): string {
  const cal = formatCalendarDate(dateIso);
  const rel = formatRelativeDate(dateIso);
  if (rel === cal) return cal;
  return order === 'rel-first' ? `${rel} · ${cal}` : `${cal} · ${rel}`;
}

function parseLocalDateMs(dateIso: string, fallbackMs: number): number {
  const parts = dateIso.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return fallbackMs;
  const [year, month, day] = parts;
  return new Date(year, month - 1, day).getTime();
}

function formatDuration(sec: number): string {
  const whole = Math.max(0, Math.round(sec));
  if (whole < 60) return `${whole}s`;
  const mins = Math.floor(whole / 60);
  const rem = whole % 60;
  return rem === 0 ? `${mins}m` : `${mins}m ${String(rem).padStart(2, '0')}s`;
}

function formatDistance(meters: number): string {
  if (meters >= 1000) return `${round2(meters / 1000)} km`;
  return `${round2(meters)} m`;
}

function formatSignedDelta(
  value: number | null | undefined,
  kind: 'weight' | 'reps' | 'duration' | 'sets',
  unit: WeightUnit,
): { text: string; tone: 'positive' | 'negative' | 'neutral' } | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  if (value === 0) {
    return null;
  }
  const sign = value > 0 ? '+' : '-';
  const abs = Math.abs(value);
  const tone = value > 0 ? 'positive' : 'negative';

  if (kind === 'weight') {
    const converted = round2(unit === 'lb' ? kgToLb(abs) : abs);
    return { text: `${sign}${converted} ${unit}`, tone };
  }
  if (kind === 'duration') {
    return { text: `${sign}${formatDuration(abs)}`, tone };
  }
  return { text: `${sign}${round2(abs)}`, tone };
}

function getBestSetReps(entry: ExerciseSessionLogEntry): number {
  let best = 0;
  for (const s of entry.sets) {
    if (s.phase === 'warmup') continue;
    if (s.sides) {
      const l = s.sides.L.done ? Math.max(0, s.sides.L.reps ?? 0) : null;
      const r = s.sides.R.done ? Math.max(0, s.sides.R.reps ?? 0) : null;
      const sideReps = l !== null && r !== null ? Math.min(l, r) : (l ?? r ?? 0);
      if (sideReps > best) best = sideReps;
    } else if (s.reps !== null && s.reps !== undefined) {
      if (s.reps > best) best = s.reps;
    } else if (s.clusters && s.clusters.length > 0) {
      const clusterSum = s.clusters.reduce((sum, c) => sum + Math.max(0, c.reps), 0);
      if (clusterSum > best) best = clusterSum;
    }
  }
  return best;
}

function getMetricValue(point: ExerciseHistoryPoint, metric: TrendMetric): number | null {
  switch (metric) {
    case 'topWeight':
      return point.topWeightKg;
    case 'e1rm':
      return point.bestE1rmKg;
    case 'volume':
      return point.sessionVolumeKg;
    case 'reps':
      return point.totalReps;
    case 'bestDuration':
      return point.bestDurationSec;
    case 'totalDuration':
      return point.totalDurationSec;
    case 'workingSets':
      return point.workingSets;
  }
}

function formatMetricValue(value: number, metric: TrendMetric, unit: WeightUnit): string {
  switch (metric) {
    case 'topWeight':
    case 'e1rm':
    case 'volume':
      return formatWeight(value, unit);
    case 'reps':
      return `${Math.round(value)} reps`;
    case 'bestDuration':
    case 'totalDuration':
      return formatDuration(value);
    case 'workingSets':
      return `${Math.round(value)} ${Math.round(value) === 1 ? 'set' : 'sets'}`;
  }
}

function formatSideData(
  side: SideSetData,
  unit: WeightUnit,
  bwOpts?: {
    bodyweightKg?: number | null;
    loadPct?: number | null;
    mode?: 'bodyweight' | 'assisted' | 'none';
  },
): string {
  if (!side.done) return '—';
  const parts: string[] = [];
  const isBw = Boolean(bwOpts?.mode && bwOpts.mode !== 'none' && (bwOpts.loadPct ?? 0) > 0);
  if (isBw && bwOpts?.mode) {
    const effKg = computeEffectiveLoadKg(side.weightKg, bwOpts);
    parts.push(
      formatBodyweightSetLabel({
        externalWeightKg: side.weightKg ?? null,
        effectiveWeightKg: effKg,
        mode: bwOpts.mode,
        hasBodyweightSnapshot: Boolean(bwOpts.bodyweightKg && bwOpts.bodyweightKg > 0),
        unit,
      }),
    );
  } else if ((side.weightKg ?? 0) > 0) {
    parts.push(formatWeight(side.weightKg ?? 0, unit));
  }
  if (side.reps !== null && side.reps !== undefined) {
    parts.push(parts.length > 0 ? `× ${side.reps}` : `${side.reps} reps`);
  }
  if ((side.durationSec ?? 0) > 0) {
    parts.push(formatDuration(side.durationSec ?? 0));
  }
  return parts.length > 0 ? parts.join(' ') : '—';
}

function formatSetMainText(
  set: ExerciseSessionSetEntry,
  entry: ExerciseSessionLogEntry,
  unit: WeightUnit,
  equipment?: EquipmentKind,
): string {
  const bwMode = set.bodyweightModeSnapshot ?? entry.bodyweightModeSnapshot ?? 'none';
  const bwPct = set.bodyweightLoadPctSnapshot ?? entry.bodyweightLoadPctSnapshot ?? 0;
  const isBw = bwMode !== 'none' && bwPct > 0;
  const bwOpts = isBw
    ? { bodyweightKg: entry.bodyWeightKgSnapshot, loadPct: bwPct, mode: bwMode }
    : undefined;

  if (set.sides) {
    return `L: ${formatSideData(set.sides.L, unit, bwOpts)} / R: ${formatSideData(set.sides.R, unit, bwOpts)}`;
  }

  const isEach = !isBw && (set.dbLoadSnapshot ?? entry.dbLoadSnapshot) === 'each';
  const eachSuffix = isEach ? ' ea' : '';
  const weightText = isBw
    ? formatBodyweightSetLabel({
        externalWeightKg: set.weightKg ?? null,
        effectiveWeightKg:
          set.effectiveWeightKg ?? computeEffectiveLoadKg(set.weightKg, bwOpts),
        mode: bwMode,
        hasBodyweightSnapshot: Boolean(entry.bodyWeightKgSnapshot && entry.bodyWeightKgSnapshot > 0),
        unit,
      })
    : (set.weightKg ?? 0) > 0
      ? `${formatWeight(set.weightKg ?? 0, unit)}${eachSuffix}`
      : null;

  let repsText: string | null = null;
  if (set.reps !== null && set.reps !== undefined) {
    repsText =
      (set.partialReps ?? 0) > 0 ? `${set.reps} + ${set.partialReps}` : String(set.reps);
  } else if (set.clusters && set.clusters.length > 0) {
    repsText = set.clusters.map((c) => c.reps).join('+');
  }

  let primarySegment = '';
  if (weightText && repsText !== null) {
    primarySegment = `${weightText} × ${repsText}`;
  } else if (weightText) {
    primarySegment = weightText;
  } else if (repsText !== null) {
    primarySegment = isBodyweightEquipment(equipment) ? `BW × ${repsText}` : `${repsText} reps`;
  }

  if (set.drops && set.drops.length > 0) {
    const dropStr = set.drops
      .map((d) => {
        if (isBw) {
          const dropLabel = formatBodyweightSetLabel({
            externalWeightKg: d.weightKg,
            effectiveWeightKg: computeEffectiveLoadKg(d.weightKg, bwOpts),
            mode: bwMode,
            hasBodyweightSnapshot: Boolean(entry.bodyWeightKgSnapshot && entry.bodyWeightKgSnapshot > 0),
            unit,
          });
          return `${dropLabel} × ${d.reps}`;
        }
        return `${formatWeight(d.weightKg, unit)}${eachSuffix} × ${d.reps}`;
      })
      .join(' → ');
    primarySegment = primarySegment ? `${primarySegment} → ${dropStr}` : dropStr;
  }

  const segments: string[] = [];
  if (primarySegment) segments.push(primarySegment);
  if ((set.durationSec ?? 0) > 0) {
    segments.push(formatDuration(set.durationSec ?? 0));
  }
  if ((set.distanceM ?? 0) > 0) {
    segments.push(formatDistance(set.distanceM ?? 0));
  }

  return segments.length > 0 ? segments.join(' · ') : 'Completed';
}

function getSetTypeBadge(type: ExerciseSessionSetEntry['type']): { label: string; className: string } | null {
  switch (type) {
    case 'drop':
      return { label: 'Drop', className: 'bg-violet/15 text-violet' };
    case 'failure':
      return { label: 'Fail', className: 'bg-destructive/15 text-destructive' };
    case 'restPause':
      return { label: 'RP', className: 'bg-violet/15 text-violet' };
    case 'cluster':
      return { label: 'Cluster', className: 'bg-violet/15 text-violet' };
    default:
      return null;
  }
}

interface SheetUiState {
  pickedTab: DetailTab | null;
  visibleHistoryCount: number;
  workingSetsOnly: boolean;
  metric: TrendMetric | null;
  timeframe: TrendTimeframe;
  selectedPointKey: string | null;
}

const DEFAULT_UI_STATE: SheetUiState = {
  pickedTab: null,
  visibleHistoryCount: HISTORY_PAGE_SIZE,
  workingSetsOnly: false,
  metric: null,
  timeframe: 'all',
  selectedPointKey: null,
};

function DeltaPill({
  delta,
}: {
  delta: { text: string; tone: 'positive' | 'negative' | 'neutral' } | null;
}) {
  if (!delta) return null;
  const toneClass =
    delta.tone === 'positive'
      ? 'bg-emerald/15 text-emerald'
      : delta.tone === 'negative'
        ? 'bg-destructive/15 text-destructive'
        : 'bg-surface-sub text-muted-foreground';

  return (
    <span
      className={`inline-flex items-center px-1.5 py-0.5 rounded-full text-[11px] font-semibold tabular-nums ${toneClass}`}
    >
      {delta.text}
    </span>
  );
}

export function ExerciseDetailSheet(props: ExerciseDetailSheetProps) {
  const { exerciseId, catalogById, zIndexClass = 'z-50', onClose } = props;
  const baseId = useId();
  const dialogRef = useDialogA11y(Boolean(exerciseId), onClose);

  const exercise = exerciseId ? catalogById.get(exerciseId) : undefined;
  const titleId = `${baseId}-title`;
  const skipMotion = isTestEnvironment();

  return (
    <AnimatePresence>
      {exerciseId ? (
        <motion.div
          key={exerciseId}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          variants={OVERLAY_BACKDROP_VARIANTS}
          initial={skipMotion ? false : 'hidden'}
          animate="visible"
          exit={skipMotion ? undefined : 'hidden'}
          className={`modal-viewport-overlay fixed inset-0 ${zIndexClass} flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[var(--surface-scrim)]`}
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
        >
          <motion.div
            ref={dialogRef}
            tabIndex={-1}
            variants={SHEET_PANEL_VARIANTS}
            initial={skipMotion ? false : 'hidden'}
            animate="visible"
            exit={skipMotion ? undefined : 'hidden'}
            className="surface-elevated-sheet overscroll-contain w-full sm:max-w-lg max-h-[88dvh] rounded-t-2xl sm:rounded-xl p-5 pb-7 overflow-y-auto space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <ExerciseDetailSheetBody
              key={exerciseId}
              {...props}
              exerciseId={exerciseId}
              exercise={exercise}
              baseId={baseId}
              titleId={titleId}
            />
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

interface ExerciseDetailSheetBodyProps extends Omit<ExerciseDetailSheetProps, 'exerciseId'> {
  exerciseId: string;
  exercise: CatalogExercise | undefined;
  baseId: string;
  titleId: string;
}

function ExerciseDetailSheetBody({
  exerciseId,
  exercise,
  sessions,
  unit,
  effortScale = 'rir',
  bodyMapSex = 'male',
  isFavorite,
  onToggleFavorite,
  onEditCustom,
  onDeleteCustom,
  baseId,
  titleId,
  onClose,
}: ExerciseDetailSheetBodyProps) {
  const detailTabPillId = usePillLayoutId(`${baseId}-tab-pill`);
  const [currentUi, setUiState] = useState<SheetUiState>(DEFAULT_UI_STATE);
  const tabButtonRefs = useRef<Partial<Record<DetailTab, HTMLButtonElement | null>>>({});
  const chartPointRefs = useRef<Array<SVGGElement | null>>([]);

  // On-demand uncapped IndexedDB fallback when callers omit `sessions`
  const needsLiveSessions = sessions === undefined;
  const liveSessions = useLiveQuery<WorkoutSession[] | null>(
    () => (needsLiveSessions ? db.workouts.toArray() : null),
    [needsLiveSessions],
  );

  const sessionsLoaded =
    sessions !== undefined || (liveSessions !== undefined && liveSessions !== null);
  const effectiveSessions = useMemo(
    () => sessions ?? liveSessions ?? [],
    [sessions, liveSessions],
  );

  const summary = useMemo(
    () => (sessionsLoaded ? computeExerciseSummary(exerciseId, effectiveSessions) : null),
    [exerciseId, sessionsLoaded, effectiveSessions],
  );

  const history = useMemo(
    () => (sessionsLoaded ? computeExerciseHistory(exerciseId, effectiveSessions) : null),
    [exerciseId, sessionsLoaded, effectiveSessions],
  );

  const ladder = useMemo(
    () => (sessionsLoaded ? computeRepMaxLadder(exerciseId, effectiveSessions) : []),
    [exerciseId, sessionsLoaded, effectiveSessions],
  );

  const muscleValues = useMemo(() => {
    if (!exercise) return {};
    const vals: Partial<Record<MuscleSlug, number>> = { [exercise.primaryMuscle]: 1.0 };
    for (const sec of exercise.secondaryMuscles) vals[sec] = 0.45;
    return vals;
  }, [exercise]);

  const patchUi = (partial: Partial<SheetUiState>) => {
    setUiState((prev) => ({ ...prev, ...partial }));
  };

  const sessionCount = summary?.sessionCount ?? 0;
  const defaultTab: DetailTab = sessionCount > 0 ? 'summary' : 'about';
  const activeTab: DetailTab = currentUi.pickedTab ?? defaultTab;

  const titleText = exercise?.name ?? history?.entries[0]?.nameSnapshot ?? exerciseId;

  const subtitleParts: string[] = [];
  if (exercise) {
    subtitleParts.push(MUSCLE_METADATA[exercise.primaryMuscle].label);
    subtitleParts.push(formatEquipment(exercise.equipment));
  }
  if (sessionsLoaded) {
    subtitleParts.push(`${sessionCount} ${sessionCount === 1 ? 'session' : 'sessions'}`);
  }

  const tabs: Array<{ id: DetailTab; label: string }> = [
    { id: 'summary', label: 'Summary' },
    { id: 'history', label: `History (${sessionCount})` },
    { id: 'about', label: 'About' },
  ];

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, currentIdx: number) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') nextIdx = (currentIdx + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') nextIdx = (currentIdx - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = tabs.length - 1;
    if (nextIdx === null) return;
    e.preventDefault();
    const nextTab = tabs[nextIdx].id;
    patchUi({ pickedTab: nextTab });
    tabButtonRefs.current[nextTab]?.focus();
  };

  // Determine adaptive mode for Summary tiles & chart
  const hasWeighted = (history?.entries ?? []).some((e) => e.topWeightKg > 0);
  const hasDuration = (history?.entries ?? []).some((e) => e.totalDurationSec > 0);
  const displayMode: ExerciseDisplayMode = hasWeighted
    ? 'weighted'
    : hasDuration
      ? 'timed'
      : 'bodyweight';

  const metricOptions: Array<{ id: TrendMetric; label: string }> =
    displayMode === 'weighted'
      ? [
          { id: 'topWeight', label: 'Top Weight' },
          { id: 'e1rm', label: 'e1RM' },
          { id: 'volume', label: 'Volume' },
          { id: 'reps', label: 'Reps' },
        ]
      : displayMode === 'timed'
        ? [
            { id: 'bestDuration', label: 'Duration' },
            { id: 'totalDuration', label: 'Total Time' },
            { id: 'workingSets', label: 'Sets' },
          ]
        : [
            { id: 'reps', label: 'Reps' },
            { id: 'workingSets', label: 'Sets' },
          ];

  const activeMetric: TrendMetric =
    currentUi.metric && metricOptions.some((opt) => opt.id === currentUi.metric)
      ? currentUi.metric
      : metricOptions[0].id;

  // Prepare filtered trend chart points
  const allHistoryPoints = summary?.historyPoints ?? [];
  const hasPositiveWeightHistory = allHistoryPoints.some((pt) => pt.topWeightKg > 0);
  const filteredPoints = (() => {
    const withValue = allHistoryPoints
      .map((pt, idx) => {
        let value = getMetricValue(pt, activeMetric);
        // Avoid plotting 0 kg spikes from unsnapshotted legacy sessions on weighted/BW load charts
        if (
          hasPositiveWeightHistory &&
          (activeMetric === 'topWeight' || activeMetric === 'volume') &&
          value !== null &&
          value <= 0
        ) {
          value = null;
        }
        return {
          point: pt,
          value,
          key: `${pt.workoutId}-${idx}`,
          dateMs: parseLocalDateMs(pt.date, pt.finishedAt),
        };
      })
      .filter((item): item is { point: ExerciseHistoryPoint; value: number; key: string; dateMs: number } => item.value !== null);

    if (currentUi.timeframe === 'all' || withValue.length === 0) return withValue;

    const latestMs = withValue[withValue.length - 1].dateMs;
    const windowDays = currentUi.timeframe === '3m' ? 90 : 365;
    const cutoffMs = latestMs - windowDays * 86_400_000;
    return withValue.filter((item) => item.dateMs >= cutoffMs);
  })();

  const selectedPointIdx = (() => {
    if (filteredPoints.length === 0) return -1;
    if (currentUi.selectedPointKey) {
      const idx = filteredPoints.findIndex((p) => p.key === currentUi.selectedPointKey);
      if (idx !== -1) return idx;
    }
    return filteredPoints.length - 1;
  })();

  const selectedPoint = selectedPointIdx >= 0 ? filteredPoints[selectedPointIdx] : null;

  // Chart geometry
  const chartW = 320;
  const chartH = 104;
  const padX = 16;
  const padTop = 14;
  const padBottom = 16;
  const plotW = chartW - padX * 2;
  const plotH = chartH - padTop - padBottom;

  const chartVals = filteredPoints.map((p) => p.value);
  const maxVal = chartVals.length > 0 ? Math.max(...chartVals) : 1;
  const minVal = chartVals.length > 0 ? Math.min(...chartVals) : 0;
  const valSpan = Math.max(0.01, maxVal - minVal);

  const chartCoords = filteredPoints.map((item, idx) => {
    const x =
      filteredPoints.length === 1
        ? padX + plotW / 2
        : padX + (idx / (filteredPoints.length - 1)) * plotW;
    const y =
      filteredPoints.length === 1 || maxVal === minVal
        ? padTop + plotH / 2
        : padTop + plotH - ((item.value - minVal) / valSpan) * plotH;
    return { ...item, x, y };
  });

  const polylinePoints = chartCoords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const areaPath =
    chartCoords.length > 1
      ? `M ${chartCoords[0].x.toFixed(1)},${(padTop + plotH).toFixed(1)} ` +
        chartCoords.map((c) => `L ${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ') +
        ` L ${chartCoords[chartCoords.length - 1].x.toFixed(1)},${(padTop + plotH).toFixed(1)} Z`
      : '';

  const handleChartPointKeyDown = (e: React.KeyboardEvent<SVGGElement>, idx: number) => {
    if (chartCoords.length === 0) return;
    let nextIdx: number | null = null;
    if (e.key === 'ArrowLeft') nextIdx = Math.max(0, idx - 1);
    else if (e.key === 'ArrowRight') nextIdx = Math.min(chartCoords.length - 1, idx + 1);
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = chartCoords.length - 1;
    if (nextIdx === null || nextIdx === idx) return;
    e.preventDefault();
    patchUi({ selectedPointKey: chartCoords[nextIdx].key });
    chartPointRefs.current[nextIdx]?.focus();
  };

  // Build adaptive Most Recent Session tiles
  const comparison = history?.recentComparison ?? null;
  const latest = comparison?.latest ?? null;
  const previous = comparison?.previous ?? null;
  const deltas = comparison?.deltas ?? null;

  const recentTiles: Array<{
    label: string;
    value: string;
    subLabel?: string;
    delta: { text: string; tone: 'positive' | 'negative' | 'neutral' } | null;
  }> = (() => {
    if (!latest) return [];
    if (displayMode === 'weighted') {
      return [
        {
          label: 'Top Weight',
          value: latest.topWeightKg > 0 ? formatWeight(latest.topWeightKg, unit) : '—',
          delta: formatSignedDelta(deltas?.topWeightKg, 'weight', unit),
        },
        {
          label: 'Best e1RM',
          value: latest.bestE1rmKg !== null ? formatWeight(latest.bestE1rmKg, unit) : '—',
          delta: formatSignedDelta(deltas?.bestE1rmKg, 'weight', unit),
        },
        {
          label: 'Session Volume',
          value: formatWeight(latest.sessionVolumeKg, unit),
          delta: formatSignedDelta(deltas?.sessionVolumeKg, 'weight', unit),
        },
        {
          label: 'Total Reps',
          value: String(latest.totalReps),
          subLabel: `${latest.workingSets} working ${latest.workingSets === 1 ? 'set' : 'sets'}`,
          delta: formatSignedDelta(deltas?.totalReps, 'reps', unit),
        },
      ];
    }

    if (displayMode === 'timed') {
      const avgHold = Math.round(latest.totalDurationSec / Math.max(1, latest.workingSets));
      return [
        {
          label: 'Best Duration',
          value: latest.bestDurationSec !== null ? formatDuration(latest.bestDurationSec) : '—',
          delta: formatSignedDelta(deltas?.bestDurationSec, 'duration', unit),
        },
        {
          label: 'Total Duration',
          value: formatDuration(latest.totalDurationSec),
          delta: formatSignedDelta(deltas?.totalDurationSec, 'duration', unit),
        },
        {
          label: 'Working Sets',
          value: String(latest.workingSets),
          delta: previous
            ? formatSignedDelta(latest.workingSets - previous.workingSets, 'sets', unit)
            : null,
        },
        latest.totalDistanceM > 0
          ? {
              label: 'Distance',
              value: formatDistance(latest.totalDistanceM),
              delta: null,
            }
          : {
              label: 'Avg Hold',
              value: formatDuration(avgHold),
              delta: null,
            },
      ];
    }

    // bodyweight / unweighted
    const latestBestSetReps = getBestSetReps(latest);
    const prevBestSetReps = previous ? getBestSetReps(previous) : null;
    return [
      {
        label: 'Load',
        value:
          exercise?.assisted || exercise?.bodyweightMode === 'assisted'
            ? 'Assisted'
            : isBodyweightEquipment(exercise?.equipment)
              ? 'Bodyweight'
              : 'Unweighted',
        delta: null,
      },
      {
        label: 'Best Set Reps',
        value: String(latestBestSetReps),
        delta:
          prevBestSetReps !== null
            ? formatSignedDelta(latestBestSetReps - prevBestSetReps, 'reps', unit)
            : null,
      },
      {
        label: 'Total Reps',
        value: String(latest.totalReps),
        delta: formatSignedDelta(deltas?.totalReps, 'reps', unit),
      },
      {
        label: 'Working Sets',
        value: String(latest.workingSets),
        delta: previous
          ? formatSignedDelta(latest.workingSets - previous.workingSets, 'sets', unit)
          : null,
      },
    ];
  })();

  const historyEntries = history?.entries ?? [];
  const visibleEntries = historyEntries.slice(0, currentUi.visibleHistoryCount);
  const hasMoreHistory = historyEntries.length > currentUi.visibleHistoryCount;
  const chartGradientId = `${baseId}-area`;

  const exercisePhotoUrl =
    exercise && 'photoDataUrl' in exercise
      ? (exercise as { photoDataUrl?: string | null }).photoDataUrl
      : null;

  return (
    <>
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <ExerciseArt slug={exercise?.artSlug} photoDataUrl={exercisePhotoUrl} size={48} animate />
            <div className="min-w-0">
              <h2 id={titleId} className="text-base font-bold text-foreground truncate">
                {titleText}
              </h2>
              <p className="text-xs text-muted-foreground tabular-nums truncate">
                {subtitleParts.join(' · ')}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {onEditCustom ? (
              <button
                type="button"
                onClick={onEditCustom}
                aria-label={`Edit ${titleText}`}
                className="touch-target w-9 h-9 rounded-lg liquid-pill-glass inline-flex items-center justify-center text-muted-foreground hover:text-foreground"
              >
                <Pencil className="w-4 h-4" aria-hidden="true" />
              </button>
            ) : null}
            {onDeleteCustom ? (
              <button
                type="button"
                onClick={onDeleteCustom}
                aria-label={`Delete ${titleText}`}
                className="touch-target w-9 h-9 rounded-lg liquid-pill-glass inline-flex items-center justify-center text-muted-foreground hover:text-coral"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
              </button>
            ) : null}
            {onToggleFavorite ? (
              <button
                type="button"
                onClick={onToggleFavorite}
                aria-label={`${isFavorite ? 'Unfavorite' : 'Favorite'} ${titleText}`}
                aria-pressed={Boolean(isFavorite)}
                className="touch-target w-9 h-9 rounded-lg liquid-pill-glass inline-flex items-center justify-center text-muted-foreground hover:text-amber"
              >
                <Star
                  className={`w-4 h-4 ${isFavorite ? 'fill-amber text-amber' : ''}`}
                  aria-hidden="true"
                />
              </button>
            ) : null}
            <button
              type="button"
              aria-label="Close exercise details"
              onClick={onClose}
              className="touch-target w-9 h-9 rounded-lg liquid-pill-glass inline-flex items-center justify-center text-foreground"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Loading skeleton while uncapped on-demand query resolves */}
        {!sessionsLoaded ? (
          <div data-testid="exercise-detail-loading" aria-busy="true" className="space-y-3 py-2">
            <div className="h-10 rounded-lg bg-surface-elevated/70 animate-pulse" />
            <div className="h-28 rounded-xl bg-surface-elevated/60 animate-pulse" />
            <div className="h-32 rounded-xl bg-surface-elevated/50 animate-pulse" />
          </div>
        ) : (
          <>
            {/* Segmented Tab Bar */}
            <div
              role="tablist"
              aria-label="Exercise detail sections"
              className="grid grid-cols-3 rounded-lg p-1 bg-surface-sub border border-border gap-1"
            >
              {tabs.map((tab, idx) => {
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    ref={(el) => {
                      tabButtonRefs.current[tab.id] = el;
                    }}
                    id={`${baseId}-tab-${tab.id}`}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-controls={`${baseId}-panel-${tab.id}`}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => {
                      triggerHaptic(6);
                      patchUi({ pickedTab: tab.id });
                    }}
                    onKeyDown={(e) => handleTabKeyDown(e, idx)}
                    className={`touch-target relative px-3 py-1.5 rounded-md text-xs font-medium text-center transition-colors tabular-nums ${
                      selected
                        ? 'text-foreground'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {selected ? (
                      <motion.span
                        layoutId={detailTabPillId}
                        transition={SPRING_PILL}
                        aria-hidden="true"
                        className="absolute inset-0 rounded-md bg-surface-elevated border border-border-focus/60"
                      />
                    ) : null}
                    <span className="relative z-10 block truncate">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Tab 1: Summary */}
            {activeTab === 'summary' ? (
              <div
                id={`${baseId}-panel-summary`}
                role="tabpanel"
                aria-labelledby={`${baseId}-tab-summary`}
                className="space-y-4"
              >
                {!latest ? (
                  <div className="surface-glass-card rounded-xl p-6 text-center space-y-1.5">
                    <p className="text-sm font-semibold text-foreground">No completed sets yet</p>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      Log at least one completed working set on this exercise to unlock recent
                      session stats, trend charts, and PR tracking.
                    </p>
                  </div>
                ) : (
                  <>
                    {/* Most Recent Session Card */}
                    <section className="surface-glass-card rounded-xl p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-xs font-semibold text-foreground">
                              Most Recent Session
                            </h3>
                            {latest.isDeload || previous?.isDeload ? (
                              <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber/15 text-amber">
                                Deload
                              </span>
                            ) : null}
                          </div>
                          <p className="text-xs text-muted-foreground tabular-nums truncate">
                            {formatDateWithRelative(latest.date, 'rel-first')} ·{' '}
                            {latest.workoutName}
                          </p>
                        </div>
                      </div>

                      <div
                        data-testid="recent-session-grid"
                        className="grid grid-cols-2 sm:grid-cols-4 gap-px rounded-xl bg-border overflow-hidden tabular-nums"
                      >
                        {recentTiles.map((tile) => (
                          <div key={tile.label} className="bg-surface-sub p-2.5 space-y-1">
                            <p className="text-[11px] text-muted-foreground">{tile.label}</p>
                            <p className="text-sm font-bold text-foreground">{tile.value}</p>
                            <div className="flex items-center gap-1.5 flex-wrap min-h-[18px]">
                              <DeltaPill delta={tile.delta} />
                              {tile.subLabel ? (
                                <span className="text-[11px] text-muted-foreground">
                                  {tile.subLabel}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>

                    {/* Interactive Trend Comparison Chart */}
                    <section className="surface-glass-card rounded-xl p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="inline-flex items-center gap-0.5 rounded-lg p-0.5 bg-surface-sub border border-border" role="group" aria-label="Trend metric">
                          {metricOptions.map((opt) => {
                            const pressed = activeMetric === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                aria-pressed={pressed}
                                onClick={() => patchUi({ metric: opt.id, selectedPointKey: null })}
                                className={`touch-target px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                                  pressed
                                    ? 'bg-surface-elevated text-foreground font-semibold'
                                    : 'text-muted-foreground hover:text-foreground'
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                        <div className="inline-flex items-center gap-0.5 rounded-lg p-0.5 bg-surface-sub border border-border" role="group" aria-label="Trend timeframe">
                          {(
                            [
                              ['3m', '3M'],
                              ['1y', '1Y'],
                              ['all', 'All'],
                            ] as const
                          ).map(([tf, label]) => {
                            const pressed = currentUi.timeframe === tf;
                            return (
                              <button
                                key={tf}
                                type="button"
                                aria-pressed={pressed}
                                onClick={() => patchUi({ timeframe: tf, selectedPointKey: null })}
                                className={`touch-target px-2 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                                  pressed
                                    ? 'bg-surface-elevated text-foreground'
                                    : 'text-muted-foreground hover:text-foreground'
                                }`}
                              >
                                {label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {selectedPoint ? (
                        <div
                          data-testid="trend-chart-readout"
                          className="flex items-baseline justify-between gap-2 text-xs tabular-nums"
                        >
                          <span className="font-bold text-foreground">
                            {formatMetricValue(selectedPoint.value, activeMetric, unit)}
                          </span>
                          <span className="text-muted-foreground truncate">
                            {formatCalendarDate(selectedPoint.point.date)} ·{' '}
                            {selectedPoint.point.workoutName}
                          </span>
                        </div>
                      ) : null}

                      {chartCoords.length > 0 ? (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
                            <span>Max {formatMetricValue(maxVal, activeMetric, unit)}</span>
                            <span>Min {formatMetricValue(minVal, activeMetric, unit)}</span>
                          </div>
                          <svg
                            viewBox={`0 0 ${chartW} ${chartH}`}
                            className="w-full h-28 overflow-visible"
                            role="group"
                            aria-label="Exercise progression trend chart"
                          >
                            <defs>
                              <linearGradient id={chartGradientId} x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor="var(--accent-cobalt, #6c8eff)" stopOpacity="0.28" />
                                <stop offset="100%" stopColor="var(--accent-cobalt, #6c8eff)" stopOpacity="0" />
                              </linearGradient>
                            </defs>
                            {/* Subtle horizontal reference hairlines */}
                            {[padTop, padTop + plotH / 2, padTop + plotH].map((lineY, i) => (
                              <line
                                key={i}
                                x1={padX}
                                x2={chartW - padX}
                                y1={lineY}
                                y2={lineY}
                                stroke="var(--border)"
                                strokeOpacity="0.45"
                                strokeWidth="1"
                                strokeDasharray={i === 2 ? undefined : '3 3'}
                              />
                            ))}
                            {/* Vertical crosshair for selected point */}
                            {selectedPointIdx >= 0 && chartCoords[selectedPointIdx] ? (
                              <line
                                x1={chartCoords[selectedPointIdx].x}
                                x2={chartCoords[selectedPointIdx].x}
                                y1={chartCoords[selectedPointIdx].y}
                                y2={padTop + plotH}
                                stroke="var(--accent-cobalt, #6c8eff)"
                                strokeOpacity="0.4"
                                strokeWidth="1"
                                strokeDasharray="2 2"
                              />
                            ) : null}
                            {areaPath ? <path d={areaPath} fill={`url(#${chartGradientId})`} /> : null}
                            {chartCoords.length > 1 ? (
                              <polyline
                                fill="none"
                                stroke="var(--accent-cobalt, #6c8eff)"
                                strokeWidth="2.5"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                points={polylinePoints}
                              />
                            ) : null}
                            {chartCoords.map((c, idx) => {
                              const isSelected = idx === selectedPointIdx;
                              const pointLabel = `${formatCalendarDate(c.point.date)}: ${formatMetricValue(c.value, activeMetric, unit)} (${c.point.workoutName})`;
                              return (
                                <g
                                  key={c.key}
                                  ref={(el) => {
                                    chartPointRefs.current[idx] = el;
                                  }}
                                  data-testid="trend-chart-point"
                                  role="button"
                                  tabIndex={isSelected ? 0 : -1}
                                  aria-label={pointLabel}
                                  aria-pressed={isSelected}
                                  onClick={() => patchUi({ selectedPointKey: c.key })}
                                  onFocus={() => patchUi({ selectedPointKey: c.key })}
                                  onKeyDown={(e) => handleChartPointKeyDown(e, idx)}
                                  className="cursor-pointer focus-visible:[&_circle:last-child]:stroke-[var(--foreground)] focus-visible:[&_circle:last-child]:stroke-[2.5]"
                                >
                                  <circle cx={c.x} cy={c.y} r={16} fill="transparent" />
                                  {isSelected ? (
                                    <circle
                                      cx={c.x}
                                      cy={c.y}
                                      r={7.5}
                                      fill="var(--accent-cobalt, #6c8eff)"
                                      fillOpacity="0.22"
                                    />
                                  ) : null}
                                  <circle
                                    cx={c.x}
                                    cy={c.y}
                                    r={isSelected ? 4.5 : 3}
                                    fill={
                                      isSelected
                                        ? 'var(--foreground)'
                                        : 'var(--accent-cobalt, #6c8eff)'
                                    }
                                    stroke="var(--accent-cobalt, #6c8eff)"
                                    strokeWidth={isSelected ? 2 : 0}
                                  />
                                </g>
                              );
                            })}
                          </svg>
                          <div className="flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
                            <span>{formatCalendarDate(chartCoords[0].point.date)}</span>
                            <span>
                              {formatCalendarDate(chartCoords[chartCoords.length - 1].point.date)}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs text-muted-foreground py-3 text-center">
                          No data points for this metric in the selected timeframe.
                        </p>
                      )}
                    </section>

                    {/* All-Time PRs */}
                    {summary ? (
                      <section className="space-y-2">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          All-Time PRs
                        </h3>
                        <div
                          data-testid="all-time-prs-grid"
                          className="grid grid-cols-2 sm:grid-cols-4 gap-px rounded-xl bg-border text-center tabular-nums overflow-hidden"
                        >
                          {(() => {
                            if (displayMode === 'timed') {
                              const bestHold = historyEntries.reduce<number | null>(
                                (m, e) =>
                                  e.bestDurationSec !== null && (m === null || e.bestDurationSec > m)
                                    ? e.bestDurationSec
                                    : m,
                                null,
                              );
                              const bestTotalDur = historyEntries.reduce(
                                (m, e) => Math.max(m, e.totalDurationSec),
                                0,
                              );
                              const mostSets = historyEntries.reduce(
                                (m, e) => Math.max(m, e.workingSets),
                                0,
                              );
                              const bestDist = historyEntries.reduce(
                                (m, e) => Math.max(m, e.totalDistanceM),
                                0,
                              );
                              return [
                                {
                                  label: 'Best Hold',
                                  val: bestHold !== null ? formatDuration(bestHold) : '—',
                                },
                                {
                                  label: 'Best Session',
                                  val: bestTotalDur > 0 ? formatDuration(bestTotalDur) : '—',
                                },
                                {
                                  label: 'Most Sets',
                                  val: mostSets > 0 ? String(mostSets) : '—',
                                },
                                bestDist > 0
                                  ? { label: 'Best Distance', val: formatDistance(bestDist) }
                                  : { label: 'Sessions', val: String(summary.sessionCount) },
                              ];
                            }
                            if (displayMode === 'bodyweight') {
                              const bestSessionReps = historyEntries.reduce(
                                (m, e) => Math.max(m, e.totalReps),
                                0,
                              );
                              const mostSets = historyEntries.reduce(
                                (m, e) => Math.max(m, e.workingSets),
                                0,
                              );
                              return [
                                {
                                  label: 'Most Reps',
                                  val: summary.mostReps !== null ? String(summary.mostReps) : '—',
                                },
                                {
                                  label: 'Best Session',
                                  val: bestSessionReps > 0 ? `${bestSessionReps} reps` : '—',
                                },
                                {
                                  label: 'Most Sets',
                                  val: mostSets > 0 ? String(mostSets) : '—',
                                },
                                {
                                  label: 'Sessions',
                                  val: String(summary.sessionCount),
                                },
                              ];
                            }
                            return [
                              {
                                label: 'Best e1RM',
                                val: summary.bestE1rmKg ? formatWeight(summary.bestE1rmKg, unit) : '—',
                              },
                              {
                                label: 'Heaviest',
                                val: summary.heaviestWeightKg
                                  ? formatWeight(summary.heaviestWeightKg, unit)
                                  : '—',
                              },
                              {
                                label: 'Best Session',
                                val: summary.bestSessionVolumeKg
                                  ? formatWeight(summary.bestSessionVolumeKg, unit)
                                  : '—',
                              },
                              {
                                label: 'Most Reps',
                                val: summary.mostReps !== null ? String(summary.mostReps) : '—',
                              },
                            ];
                          })().map((item) => (
                            <div key={item.label} className="bg-surface-sub p-2.5">
                              <p className="text-[11px] text-muted-foreground">{item.label}</p>
                              <p className="text-sm font-bold text-foreground">{item.val}</p>
                            </div>
                          ))}
                        </div>
                      </section>
                    ) : null}

                    {/* Rep-Max Set Records Ladder */}
                    {displayMode === 'weighted' ? (
                      <section className="space-y-2">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground inline-flex items-center gap-1.5">
                          <Trophy className="w-3.5 h-3.5 text-amber" aria-hidden="true" />
                          <span>Rep-Max Records Ladder</span>
                        </h3>
                        {ladder.length === 0 ? (
                          <p className="text-xs text-muted-foreground">
                            No weighted working sets logged yet.
                          </p>
                        ) : (
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 tabular-nums pb-1">
                            {ladder.map((rec) => (
                              <div
                                key={rec.reps}
                                className="surface-glass-card rounded-xl p-2.5 space-y-0.5"
                              >
                                <p className="text-[11px] font-bold text-cobalt">{rec.reps}RM</p>
                                <p className="text-sm font-bold text-foreground">
                                  {formatWeight(rec.weightKg, unit)}
                                </p>
                                <p className="text-[11px] text-muted-foreground">{rec.date}</p>
                              </div>
                            ))}
                          </div>
                        )}
                      </section>
                    ) : null}
                  </>
                )}
              </div>
            ) : null}

            {/* Tab 2: History */}
            {activeTab === 'history' ? (
              <div
                id={`${baseId}-panel-history`}
                role="tabpanel"
                aria-labelledby={`${baseId}-tab-history`}
                className="space-y-3"
              >
                {historyEntries.length === 0 ? (
                  <div className="surface-glass-card rounded-xl p-6 text-center space-y-1.5">
                    <p className="text-sm font-semibold text-foreground">No sessions logged yet</p>
                    <p className="text-xs text-muted-foreground">
                      Completed workouts featuring this exercise will appear here chronologically.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between gap-3 px-1">
                      <span className="text-xs font-medium text-muted-foreground">
                        Working sets only
                      </span>
                      <GlassSwitch
                        checked={currentUi.workingSetsOnly}
                        onChange={() => patchUi({ workingSetsOnly: !currentUi.workingSetsOnly })}
                        ariaLabel="Working sets only"
                      />
                    </div>

                    <div className="space-y-3">
                      {visibleEntries.map((entry) => {
                        const visibleSets = currentUi.workingSetsOnly
                          ? entry.sets.filter((s) => s.phase !== 'warmup')
                          : entry.sets;
                        let workingIndex = 0;

                        return (
                          <article
                            key={entry.workoutId}
                            className="surface-glass-card rounded-xl p-3.5 space-y-2.5"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <h3 className="text-xs font-bold text-foreground truncate">
                                    {entry.workoutName}
                                  </h3>
                                  {entry.isDeload ? (
                                    <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber/15 text-amber">
                                      Deload
                                    </span>
                                  ) : null}
                                </div>
                                <p className="text-[11px] text-muted-foreground tabular-nums">
                                  {formatDateWithRelative(entry.date, 'cal-first')}
                                </p>
                              </div>
                              <div className="text-right text-[11px] text-muted-foreground tabular-nums shrink-0">
                                {entry.sessionVolumeKg > 0 ? (
                                  <p className="font-semibold text-foreground">
                                    Vol {formatWeight(entry.sessionVolumeKg, unit)}
                                  </p>
                                ) : entry.totalDurationSec > 0 ? (
                                  <p className="font-semibold text-foreground">
                                    {formatDuration(entry.totalDurationSec)}
                                  </p>
                                ) : entry.totalDistanceM > 0 ? (
                                  <p className="font-semibold text-foreground">
                                    {formatDistance(entry.totalDistanceM)}
                                  </p>
                                ) : entry.totalReps > 0 ? (
                                  <p className="font-semibold text-foreground">
                                    {entry.totalReps} reps
                                  </p>
                                ) : null}
                                {entry.bestE1rmKg !== null ? (
                                  <p>e1RM {formatWeight(entry.bestE1rmKg, unit)}</p>
                                ) : null}
                              </div>
                            </div>

                            <ul className="divide-y divide-border/35 tabular-nums">
                              {visibleSets.map((set) => {
                                const isWarmup = set.phase === 'warmup';
                                if (!isWarmup) workingIndex += 1;
                                const typeBadge = getSetTypeBadge(set.type);
                                const isPr = set.isPrWeight || set.isPrE1rm;

                                return (
                                  <li
                                    key={set.id}
                                    className="py-1.5 flex items-start sm:items-center justify-between gap-2 text-xs"
                                  >
                                    <div className="flex items-start sm:items-center gap-2 min-w-0 flex-wrap">
                                      <span
                                        className={`w-6 h-6 rounded-full inline-flex items-center justify-center text-[11px] font-bold shrink-0 ${
                                          isWarmup
                                            ? 'bg-amber/15 text-amber'
                                            : 'bg-surface-sub text-foreground'
                                        }`}
                                      >
                                        {isWarmup ? 'W' : workingIndex}
                                      </span>
                                      {typeBadge ? (
                                        <span
                                          className={`px-1.5 py-0.5 rounded-full text-[11px] font-semibold ${typeBadge.className}`}
                                        >
                                          {typeBadge.label}
                                        </span>
                                      ) : null}
                                      <span className="font-medium text-foreground break-words leading-snug">
                                        {formatSetMainText(set, entry, unit, exercise?.equipment)}
                                      </span>
                                    </div>

                                    <div className="flex items-center gap-1.5 shrink-0">
                                      {set.rir !== null ? (
                                        <span className="px-1.5 py-0.5 rounded-full text-[11px] font-medium bg-surface-sub text-muted-foreground">
                                          {effortScale === 'rpe'
                                            ? `RPE ${rirToRpe(set.rir)}`
                                            : `RIR ${set.rir}`}
                                        </span>
                                      ) : null}
                                      {isPr ? (
                                        <span
                                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[11px] font-bold bg-amber/15 text-amber"
                                          title={
                                            set.isPrWeight && set.isPrE1rm
                                              ? 'Weight & e1RM PR'
                                              : set.isPrWeight
                                                ? 'Weight PR'
                                                : 'e1RM PR'
                                          }
                                        >
                                          <Trophy className="w-3 h-3" aria-hidden="true" />
                                          <span>PR</span>
                                        </span>
                                      ) : null}
                                    </div>
                                  </li>
                                );
                              })}
                            </ul>

                            {entry.note ? (
                              <p className="text-xs text-muted-foreground whitespace-pre-line border-t border-border/35 pt-2">
                                {entry.note}
                              </p>
                            ) : null}
                          </article>
                        );
                      })}
                    </div>

                    {hasMoreHistory ? (
                      <div className="pt-1 flex justify-center">
                        <button
                          type="button"
                          onClick={() =>
                            patchUi({
                              visibleHistoryCount:
                                currentUi.visibleHistoryCount + HISTORY_PAGE_SIZE,
                            })
                          }
                          className="touch-target px-4 py-2 rounded-lg liquid-pill-glass text-xs font-semibold text-foreground"
                        >
                          Show older sessions
                        </button>
                      </div>
                    ) : null}
                  </>
                )}
              </div>
            ) : null}

            {/* Tab 3: About */}
            {activeTab === 'about' ? (
              <div
                id={`${baseId}-panel-about`}
                role="tabpanel"
                aria-labelledby={`${baseId}-tab-about`}
                className="space-y-4"
              >
                <div className="grid grid-cols-1 sm:grid-cols-[164px_1fr] gap-4 items-center">
                  <div className="rounded-xl border border-border bg-surface-sub p-4 flex items-center justify-center">
                    <ExerciseArt slug={exercise?.artSlug} photoDataUrl={exercisePhotoUrl} size={132} animate />
                  </div>
                  <div className="w-full max-w-[240px] mx-auto">
                    <BodyMap
                      mode="volume"
                      size="compact"
                      sex={bodyMapSex}
                      values={muscleValues}
                    />
                  </div>
                </div>

                {exercise ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="px-2.5 py-1 rounded-md text-xs font-semibold bg-cobalt/15 text-cobalt">
                      Primary: {MUSCLE_METADATA[exercise.primaryMuscle].label}
                    </span>
                    {exercise.secondaryMuscles.map((m) => (
                      <span
                        key={m}
                        className="px-2.5 py-1 rounded-md text-xs font-medium bg-surface-sub border border-border text-muted-foreground"
                      >
                        {MUSCLE_METADATA[m].label}
                      </span>
                    ))}
                  </div>
                ) : null}

                {exercise && (exercise.biomechanicsNote || (exercise.bodyweightLoadPct ?? 0) > 0) ? (
                  <section className="rounded-xl border border-border bg-surface-sub p-3.5 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Bodyweight Load Factor
                      </h3>
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-cobalt/15 text-cobalt tabular-nums">
                        {Math.round((exercise.bodyweightLoadPct ?? 0) * 100)}% BW
                        {exercise.bodyweightMode === 'assisted'
                          ? ' · Assisted'
                          : exercise.bodyweightMode === 'bodyweight'
                            ? ' · Bodyweight'
                            : ''}
                      </span>
                    </div>
                    {exercise.biomechanicsNote ? (
                      <p className="text-xs text-foreground/85 leading-relaxed">
                        {exercise.biomechanicsNote}
                      </p>
                    ) : null}
                  </section>
                ) : null}

                {exercise && exercise.instructions.length > 0 ? (
                  <section className="space-y-1.5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Form Cues
                    </h3>
                    <ol className="list-decimal list-inside space-y-1.5 text-xs text-foreground/90 leading-relaxed">
                      {exercise.instructions.map((step, i) => (
                        <li key={i}>{step}</li>
                      ))}
                    </ol>
                  </section>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    No form cues saved for this exercise yet.
                  </p>
                )}
              </div>
            ) : null}
          </>
        )}
    </>
  );
}
