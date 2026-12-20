'use client';

import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BookmarkPlus,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Edit3,
  Link2,
  Repeat,
  Share2,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import { useDialogA11y } from '@/lib/a11y/use-dialog-a11y';
import {
  OVERLAY_BACKDROP_VARIANTS,
  SHEET_PANEL_VARIANTS,
  isTestEnvironment,
} from '@/lib/motion';
import { computeExerciseHistory } from '@/lib/analytics/exercise-stats';
import { computeMuscleSetDistribution } from '@/lib/muscles/distribution';
import { computeWorkingVolumeKg, countWorkingSets } from '@/lib/workout/training-days';
import { computeEffectiveLoadKg, formatBodyweightSetLabel } from '@/lib/training/bodyweight-load';
import { formatWeight, kgToLb, round2, type WeightUnit } from '@/lib/units';
import { isWeightedEquipment } from '@/lib/exercises/format';
import { ExerciseArt } from '@/components/exercises/exercise-art';
import type { SessionPrSummary, SetPrFlags } from '@/lib/sessions/session-metrics';
import type { BodyweightMode, CatalogExercise, CustomExercise, EquipmentKind } from '@/types/exercise';
import type { EffortScale } from '@/types/settings';
import type { SideSetData, WorkoutExercise, WorkoutSession, WorkoutSet } from '@/types/workout';

export interface WorkoutDetailSheetProps {
  session: WorkoutSession | null;
  allSessions: WorkoutSession[];
  catalogById: Map<string, CatalogExercise>;
  unit: WeightUnit;
  effortScale?: EffortScale;
  prSummary?: SessionPrSummary;
  onEdit: (session: WorkoutSession) => void;
  onRepeat: (session: WorkoutSession) => void;
  onSaveAsRoutine: (session: WorkoutSession) => void;
  onShareRecap?: (session: WorkoutSession) => void;
  onDelete?: (session: WorkoutSession) => void;
  onInspectExercise?: (exerciseId: string) => void;
  suspended?: boolean;
  onClose: () => void;
}

function formatDuration(sec: number): string {
  const safe = Math.max(0, Math.round(sec));
  const totalMins = Math.round(safe / 60);
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${Math.max(1, m)}m`;
}

function formatSetWeight(
  kg: number | null | undefined,
  unit: WeightUnit,
  equipment?: EquipmentKind,
  bwOpts?: {
    bodyweightKg?: number | null;
    loadPct?: number | null;
    mode?: BodyweightMode;
  },
): string | null {
  const isBw = Boolean(bwOpts?.mode && bwOpts.mode !== 'none' && (bwOpts.loadPct ?? 0) > 0);
  if (isBw && bwOpts?.mode) {
    const hasBw = typeof bwOpts.bodyweightKg === 'number' && bwOpts.bodyweightKg > 0;
    const effKg = computeEffectiveLoadKg(kg, bwOpts);
    return formatBodyweightSetLabel({
      externalWeightKg: kg ?? null,
      effectiveWeightKg: effKg,
      mode: bwOpts.mode,
      hasBodyweightSnapshot: hasBw,
      unit,
    });
  }
  if (kg == null || (kg <= 0 && isWeightedEquipment(equipment))) {
    return isWeightedEquipment(equipment) ? null : 'BW';
  }
  if (kg <= 0) return 'BW';
  const val = unit === 'lb' ? round2(kgToLb(kg)) : round2(kg);
  return `${val} ${unit}`;
}

function formatSideReadout(
  side: SideSetData,
  unit: WeightUnit,
  equipment?: EquipmentKind,
  bwOpts?: {
    bodyweightKg?: number | null;
    loadPct?: number | null;
    mode?: BodyweightMode;
  },
): string {
  if (!side.done) return '—';
  const wStr = formatSetWeight(side.weightKg, unit, equipment, bwOpts);
  if ((side.durationSec ?? 0) > 0 && side.reps == null) {
    return wStr && wStr !== 'BW' ? `${wStr} × ${side.durationSec}s` : `${side.durationSec}s`;
  }
  if (side.reps != null) {
    const repUnit = side.reps === 1 ? 'rep' : 'reps';
    if (wStr) return `${wStr} × ${side.reps} ${repUnit}`;
    return `${side.reps} ${repUnit}`;
  }
  return wStr ?? '—';
}

function formatSetReadout(
  set: WorkoutSet,
  ex: WorkoutExercise,
  bodyweightKg: number | null | undefined,
  unit: WeightUnit,
  equipment?: EquipmentKind,
): string {
  const bwOpts = {
    bodyweightKg,
    loadPct: ex.bodyweightLoadPctSnapshot,
    mode: ex.bodyweightModeSnapshot,
  };

  if (set.sides) {
    const lStr = formatSideReadout(set.sides.L, unit, equipment, bwOpts);
    const rStr = formatSideReadout(set.sides.R, unit, equipment, bwOpts);
    return `L: ${lStr} / R: ${rStr}`;
  }

  const isBw = Boolean(
    ex.bodyweightModeSnapshot &&
      ex.bodyweightModeSnapshot !== 'none' &&
      (ex.bodyweightLoadPctSnapshot ?? 0) > 0,
  );
  const eachSuffix = !isBw && ex.dbLoadSnapshot === 'each' ? ' ea' : '';
  const rawW = formatSetWeight(set.weightKg, unit, equipment, bwOpts);
  const weightStr = rawW && eachSuffix && rawW !== 'BW' ? `${rawW}${eachSuffix}` : rawW;

  let repSegment: string | null = null;
  if (set.reps != null) {
    const partial = set.partialReps ? ` + ${set.partialReps}p` : '';
    const unitLabel = set.reps === 1 && !partial ? 'rep' : 'reps';
    repSegment = `${set.reps}${partial} ${unitLabel}`;
  } else if (set.clusters && set.clusters.length > 0) {
    repSegment = `${set.clusters.map((c) => c.reps).join('+')} reps`;
  }

  let main = '';
  if (weightStr && repSegment) {
    main = `${weightStr} × ${repSegment}`;
  } else if (repSegment) {
    main = repSegment;
  } else if (weightStr && (set.durationSec ?? 0) > 0) {
    main = weightStr === 'BW' ? `${set.durationSec}s` : `${weightStr} × ${set.durationSec}s`;
  } else if ((set.durationSec ?? 0) > 0) {
    main = `${set.durationSec}s`;
  } else if (weightStr) {
    main = weightStr;
  }

  if (set.drops && set.drops.length > 0) {
    const dropsStr = set.drops
      .map((d) => {
        const dw = formatSetWeight(d.weightKg, unit, equipment, bwOpts);
        const dwText = dw && eachSuffix && dw !== 'BW' ? `${dw}${eachSuffix}` : (dw ?? '—');
        return `${dwText} × ${d.reps}`;
      })
      .join(' → ');
    main = main ? `${main} → ${dropsStr}` : dropsStr;
  }

  if ((set.durationSec ?? 0) > 0 && repSegment) {
    main = `${main} · ${set.durationSec}s`;
  }

  return main || '—';
}

function formatInlineEffort(set: WorkoutSet, effortScale: EffortScale): string | null {
  const fmt = (rir: number): string =>
    effortScale === 'rpe' ? `${round2(10 - rir)} RPE` : `${rir} RIR`;

  if (set.sides) {
    const l = set.sides.L.rir;
    const r = set.sides.R.rir;
    if (l != null && r != null) {
      if (l === r) return `@ ${fmt(l)}`;
      const lVal = effortScale === 'rpe' ? round2(10 - l) : l;
      const rVal = effortScale === 'rpe' ? round2(10 - r) : r;
      return `@ ${lVal}/${rVal} ${effortScale.toUpperCase()}`;
    }
    const single = l ?? r ?? set.rir;
    return single != null ? `@ ${fmt(single)}` : null;
  }
  return set.rir != null ? `@ ${fmt(set.rir)}` : null;
}

function formatSetBadge(set: WorkoutSet, workIdx: number): { text: string; tone: string } {
  if (set.phase === 'warmup') return { text: 'W', tone: 'text-amber' };
  if (set.type === 'drop') return { text: 'D', tone: 'text-cobalt' };
  if (set.type === 'failure') return { text: 'F', tone: 'text-coral' };
  if (set.type === 'restPause') return { text: 'RP', tone: 'text-violet' };
  if (set.type === 'cluster') return { text: 'C', tone: 'text-violet' };
  return { text: String(workIdx), tone: 'text-foreground' };
}

export function WorkoutDetailSheet({
  session,
  allSessions,
  catalogById,
  unit,
  effortScale = 'rir',
  prSummary,
  onEdit,
  onRepeat,
  onSaveAsRoutine,
  onShareRecap,
  onDelete,
  onInspectExercise,
  suspended = false,
  onClose,
}: WorkoutDetailSheetProps): React.ReactElement | null {
  const dialogRef = useDialogA11y(Boolean(session), onClose, { suspended });
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(null);
  const musclesExpanded = Boolean(session && expandedSessionId === session.id);

  const muscleSplits = useMemo(() => {
    if (!session) return [];
    const dist = computeMuscleSetDistribution([session], catalogById);
    const total = dist.rows.reduce((sum, r) => sum + r.sets, 0);
    if (total <= 0) return [];
    return dist.rows.map((row) => ({
      slug: row.slug,
      label: row.label,
      sets: row.sets,
      pct: Math.max(1, Math.round((row.sets / total) * 100)),
    }));
  }, [session, catalogById]);

  const prBySetId = useMemo(() => {
    if (prSummary) return prSummary.bySetId;
    const map = new Map<string, SetPrFlags>();
    if (!session) return map;
    const seenExercises = new Set<string>();
    for (const ex of session.exercises) {
      if (seenExercises.has(ex.exerciseId)) continue;
      seenExercises.add(ex.exerciseId);
      const history = computeExerciseHistory(ex.exerciseId, allSessions);
      const entry = history.entries.find((e) => e.workoutId === session.id);
      if (!entry) continue;
      for (const s of entry.sets) {
        if (s.isPrWeight || s.isPrVolume || s.isPrE1rm) {
          map.set(s.id, {
            weight: s.isPrWeight,
            volume: s.isPrVolume,
            e1rm: s.isPrE1rm,
          });
        }
      }
    }
    return map;
  }, [prSummary, session, allSessions]);

  const workingSets = session ? countWorkingSets(session) : 0;
  const volumeKg = session ? computeWorkingVolumeKg(session) : 0;
  const prCount = prSummary ? prSummary.count : prBySetId.size;
  const skipMotion = isTestEnvironment();

  const visibleMuscles = musclesExpanded ? muscleSplits : muscleSplits.slice(0, 3);
  const hiddenMuscleCount = Math.max(0, muscleSplits.length - 3);

  const actionButtonCount = 3 + (onShareRecap ? 1 : 0) + (onDelete ? 1 : 0);
  const actionGridCols =
    actionButtonCount >= 5
      ? 'sm:grid-cols-5'
      : actionButtonCount === 4
        ? 'sm:grid-cols-4'
        : 'sm:grid-cols-3';

  return (
    <AnimatePresence>
      {session ? (
        <motion.div
          key={session.id}
          role="dialog"
          aria-modal="true"
          aria-label={`Workout details: ${session.name}`}
          variants={OVERLAY_BACKDROP_VARIANTS}
          initial={skipMotion ? false : 'hidden'}
          animate="visible"
          exit={skipMotion ? undefined : 'hidden'}
          className="modal-viewport-overlay fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[var(--surface-scrim)]"
          onClick={onClose}
        >
          <motion.div
            ref={dialogRef}
            tabIndex={-1}
            variants={SHEET_PANEL_VARIANTS}
            initial={skipMotion ? false : 'hidden'}
            animate="visible"
            exit={skipMotion ? undefined : 'hidden'}
            onClick={(e) => e.stopPropagation()}
            className="surface-elevated-sheet overscroll-contain w-full sm:max-w-2xl max-h-[90dvh] rounded-t-2xl sm:rounded-xl p-5 overflow-y-auto space-y-5"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-lg font-bold text-foreground truncate">{session.name}</h2>
                <p className="text-xs text-muted-foreground tabular-nums inline-flex items-center gap-1.5">
                  <span>{session.date}</span>
                  <span>·</span>
                  <Clock className="w-3 h-3" aria-hidden="true" />
                  <span>{formatDuration(session.durationSec)}</span>
                </p>
              </div>
              <button
                type="button"
                aria-label="Close workout details"
                onClick={onClose}
                className="touch-target w-9 h-9 rounded-lg liquid-pill-glass inline-flex items-center justify-center text-muted-foreground hover:text-foreground shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {/* Summary Stats */}
            <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-border rounded-xl border border-border bg-surface-sub tabular-nums overflow-hidden">
              <div className="p-3 text-center">
                <p className="text-[11px] text-muted-foreground">Duration</p>
                <p className="text-sm font-bold text-foreground">{formatDuration(session.durationSec)}</p>
              </div>
              <div className="p-3 text-center">
                <p className="text-[11px] text-muted-foreground">Volume</p>
                <p className="text-sm font-bold text-foreground">{formatWeight(volumeKg, unit)}</p>
              </div>
              <div className="p-3 text-center">
                <p className="text-[11px] text-muted-foreground">Sets</p>
                <p className="text-sm font-bold text-foreground">{workingSets}</p>
              </div>
              <div className="p-3 text-center">
                <p className="text-[11px] text-muted-foreground">PRs</p>
                <p className={`text-sm font-bold ${prCount > 0 ? 'text-amber' : 'text-foreground'}`}>
                  {prCount}
                </p>
              </div>
            </div>

            {/* 21-Muscle Granular Horizontal Split Bars */}
            {muscleSplits.length > 0 ? (
              <section
                data-testid="muscle-split-section"
                className="rounded-xl border border-border bg-surface-sub/60 p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Muscle Split
                  </h3>
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {muscleSplits.length} {muscleSplits.length === 1 ? 'muscle' : 'muscles'}
                  </span>
                </div>
                <div className="space-y-2">
                  {visibleMuscles.map((m) => (
                    <div
                      key={m.slug}
                      data-testid="muscle-split-bar"
                      className="grid grid-cols-[minmax(0,108px)_1fr_38px] items-center gap-2.5 text-xs tabular-nums"
                    >
                      <span className="text-foreground font-medium truncate">{m.label}</span>
                      <div className="h-2 w-full rounded-full bg-[var(--surface-track)] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-cobalt transition-[width] duration-200 motion-reduce:transition-none"
                          style={{ width: `${Math.min(100, Math.max(4, m.pct))}%` }}
                        />
                      </div>
                      <span className="text-right font-semibold text-muted-foreground">{m.pct}%</span>
                    </div>
                  ))}
                </div>
                {hiddenMuscleCount > 0 ? (
                  <button
                    type="button"
                    aria-expanded={musclesExpanded}
                    onClick={() =>
                      setExpandedSessionId((prev) => (prev === session.id ? null : session.id))
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-cobalt hover:underline pt-0.5"
                  >
                    {musclesExpanded ? (
                      <>
                        <span>Show less</span>
                        <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                      </>
                    ) : (
                      <>
                        <span>Show {hiddenMuscleCount} more</span>
                        <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                      </>
                    )}
                  </button>
                ) : null}
              </section>
            ) : null}

            {session.note ? (
              <p className="text-xs text-muted-foreground rounded-lg border border-border bg-surface-sub px-3.5 py-2.5">
                {session.note}
              </p>
            ) : null}

            {/* Hevy-Style Exercise Breakdown Cards */}
            <div className="space-y-3">
              {session.exercises.map((ex) => {
                const catalogEx = catalogById.get(ex.exerciseId) as CustomExercise | undefined;
                const exEquipment = catalogEx?.equipment;
                let workIdx = 0;

                return (
                  <div
                    key={ex.id}
                    className="rounded-xl border border-border bg-card p-3.5 space-y-2.5"
                  >
                    <div className="flex items-start gap-2.5">
                      <ExerciseArt
                        slug={catalogEx?.artSlug}
                        photoDataUrl={catalogEx?.photoDataUrl}
                        size={36}
                        animate={false}
                        className="rounded-lg bg-surface-sub border border-border/60 p-0.5 text-foreground/80"
                      />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          {onInspectExercise ? (
                            <button
                              type="button"
                              onClick={() => onInspectExercise(ex.exerciseId)}
                              className="inline-flex items-center gap-1 text-sm font-semibold text-cobalt hover:underline transition-colors text-left min-w-0"
                            >
                              <span className="truncate">{ex.nameSnapshot}</span>
                              <ChevronRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            </button>
                          ) : (
                            <h3 className="text-sm font-semibold text-cobalt truncate">
                              {ex.nameSnapshot}
                            </h3>
                          )}
                          {ex.supersetGroupId ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-violet/15 border border-violet/30 px-2 py-0.5 text-[10px] font-semibold text-violet shrink-0">
                              <Link2 className="w-2.5 h-2.5" aria-hidden="true" />
                              {ex.supersetMode === 'jump' ? 'Jump Set' : 'Superset'}
                            </span>
                          ) : null}
                        </div>
                        {ex.note?.trim() ? (
                          <p className="text-xs text-muted-foreground leading-snug">
                            {ex.note.trim()}
                          </p>
                        ) : null}
                      </div>
                    </div>

                    <div className="overflow-hidden rounded-xl border border-border/40">
                      <table className="w-full text-left text-xs tabular-nums">
                        <thead className="bg-surface-sub/60 text-[10px] uppercase tracking-wider text-muted-foreground">
                          <tr>
                            <th className="px-3 py-1.5 w-12 font-semibold">SET</th>
                            <th className="px-3 py-1.5 font-semibold">WEIGHT &amp; REPS</th>
                          </tr>
                        </thead>
                        <tbody>
                          {ex.sets.map((s) => {
                            if (s.phase !== 'warmup') workIdx += 1;
                            const badge = formatSetBadge(s, workIdx);
                            const pr = prBySetId.get(s.id);
                            const isSkippedBilateral = !s.sides && !s.done;
                            const readout = formatSetReadout(
                              s,
                              ex,
                              session.bodyWeightKgSnapshot,
                              unit,
                              exEquipment,
                            );
                            const effortText = formatInlineEffort(s, effortScale);
                            const prPills: string[] = [];
                            if (pr?.weight) prPills.push('Weight');
                            if (pr?.volume) prPills.push('Volume');
                            if (pr?.e1rm) prPills.push('1RM');

                            return (
                              <tr
                                key={s.id}
                                className={`odd:bg-transparent even:bg-surface-sub/45${
                                  isSkippedBilateral ? ' opacity-60' : ''
                                }`}
                              >
                                <td className={`px-3 py-2 align-top font-bold ${badge.tone}`}>
                                  {badge.text}
                                </td>
                                <td className="px-3 py-2 align-top">
                                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                    <span className="font-medium text-foreground">{readout}</span>
                                    {effortText ? (
                                      <span className="text-[11px] text-muted-foreground font-medium">
                                        {effortText}
                                      </span>
                                    ) : null}
                                    {isSkippedBilateral ? (
                                      <span className="inline-flex items-center rounded-full bg-surface-sub border border-border px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                                        Skipped
                                      </span>
                                    ) : null}
                                  </div>
                                  {prPills.length > 0 ? (
                                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                      {prPills.map((label) => (
                                        <span
                                          key={label}
                                          data-pr-medal="true"
                                          className="inline-flex items-center gap-1 rounded-full bg-amber/15 border border-amber/30 px-2 py-0.5 text-[10px] font-bold text-amber"
                                        >
                                          <Trophy className="w-2.5 h-2.5" aria-hidden="true" />
                                          <span>{label}</span>
                                        </span>
                                      ))}
                                    </div>
                                  ) : null}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Action Bar */}
            <div className={`grid grid-cols-1 ${actionGridCols} gap-2 pt-1`}>
              <button
                type="button"
                onClick={() => onEdit(session)}
                className="touch-target py-2.5 px-3 rounded-lg liquid-pill-glass text-xs font-semibold text-foreground inline-flex items-center justify-center gap-1.5"
              >
                <Edit3 className="w-3.5 h-3.5 text-cobalt shrink-0" aria-hidden="true" />
                <span>Edit Workout</span>
              </button>
              <button
                type="button"
                onClick={() => onRepeat(session)}
                className="touch-target py-2.5 px-3 rounded-lg liquid-pill-primary text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Repeat className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Repeat Workout</span>
              </button>
              <button
                type="button"
                onClick={() => onSaveAsRoutine(session)}
                className="touch-target py-2.5 px-3 rounded-lg liquid-pill-glass text-xs font-semibold text-foreground inline-flex items-center justify-center gap-1.5"
              >
                <BookmarkPlus className="w-3.5 h-3.5 text-emerald shrink-0" aria-hidden="true" />
                <span>Save as Routine</span>
              </button>
              {onShareRecap ? (
                <button
                  type="button"
                  onClick={() => onShareRecap(session)}
                  className="touch-target py-2.5 px-3 rounded-lg liquid-pill-glass text-xs font-semibold text-foreground inline-flex items-center justify-center gap-1.5"
                >
                  <Share2 className="w-3.5 h-3.5 text-cobalt shrink-0" aria-hidden="true" />
                  <span>Share Recap</span>
                </button>
              ) : null}
              {onDelete ? (
                <button
                  type="button"
                  onClick={() => onDelete(session)}
                  className="touch-target py-2.5 px-3 rounded-lg bg-coral/15 border border-coral/35 hover:bg-coral/25 text-xs font-semibold text-coral inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Delete</span>
                </button>
              ) : null}
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
