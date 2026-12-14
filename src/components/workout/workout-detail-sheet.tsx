'use client';

import React, { useMemo } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BookmarkPlus,
  ChevronRight,
  Clock,
  Edit3,
  Repeat,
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
import type { BodyweightMode, CatalogExercise, EquipmentKind } from '@/types/exercise';
import type { EffortScale } from '@/types/settings';
import type { WorkoutSession, WorkoutSet } from '@/types/workout';

export interface WorkoutDetailSheetProps {
  session: WorkoutSession | null;
  allSessions: WorkoutSession[];
  catalogById: Map<string, CatalogExercise>;
  unit: WeightUnit;
  effortScale?: EffortScale;
  onEdit: (session: WorkoutSession) => void;
  onRepeat: (session: WorkoutSession) => void;
  onSaveAsRoutine: (session: WorkoutSession) => void;
  onDelete?: (session: WorkoutSession) => void;
  onInspectExercise?: (exerciseId: string) => void;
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
): string {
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
    return isWeightedEquipment(equipment) ? '—' : 'BW';
  }
  const val = unit === 'lb' ? round2(kgToLb(kg)) : round2(kg);
  return `${val} ${unit}`;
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
  onEdit,
  onRepeat,
  onSaveAsRoutine,
  onDelete,
  onInspectExercise,
  onClose,
}: WorkoutDetailSheetProps): React.ReactElement | null {
  const dialogRef = useDialogA11y(Boolean(session), onClose);

  const muscleSplits = useMemo(() => {
    if (!session) return [];
    const dist = computeMuscleSetDistribution([session], catalogById);
    const total = dist.rows.reduce((sum, r) => sum + r.sets, 0);
    if (total <= 0) return [];
    const top = dist.rows.slice(0, 6).map((row) => ({
      slug: row.slug as string,
      label: row.label,
      sets: row.sets,
      pct: Math.round((row.sets / total) * 100),
    }));
    const remainderSets = dist.rows.slice(6).reduce((sum, r) => sum + r.sets, 0);
    if (remainderSets > 0) {
      top.push({
        slug: 'other',
        label: 'Other',
        sets: remainderSets,
        pct: Math.max(1, Math.round((remainderSets / total) * 100)),
      });
    }
    return top;
  }, [session, catalogById]);

  const prBySetId = useMemo(() => {
    const map = new Map<string, { weight: boolean; e1rm: boolean }>();
    if (!session) return map;
    const seenExercises = new Set<string>();
    for (const ex of session.exercises) {
      if (seenExercises.has(ex.exerciseId)) continue;
      seenExercises.add(ex.exerciseId);
      const history = computeExerciseHistory(ex.exerciseId, allSessions);
      const entry = history.entries.find((e) => e.workoutId === session.id);
      if (!entry) continue;
      for (const s of entry.sets) {
        if (s.isPrWeight || s.isPrE1rm) {
          map.set(s.id, { weight: s.isPrWeight, e1rm: s.isPrE1rm });
        }
      }
    }
    return map;
  }, [session, allSessions]);

  const workingSets = session ? countWorkingSets(session) : 0;
  const volumeKg = session ? computeWorkingVolumeKg(session) : 0;
  const prCount = prBySetId.size;
  const skipMotion = isTestEnvironment();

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
            <p className="text-sm font-bold text-amber">{prCount}</p>
          </div>
        </div>

        {/* Muscle Split % */}
        {muscleSplits.length > 0 ? (
          <section className="rounded-xl border border-border bg-surface-sub/60 p-3.5 space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Muscle Split %
            </h3>
            <div className="h-2 w-full rounded-full bg-[var(--surface-track)] overflow-hidden flex">
              {muscleSplits.map((m, idx) => {
                const barColors = [
                  'bg-cobalt',
                  'bg-emerald',
                  'bg-violet',
                  'bg-amber',
                  'bg-coral',
                  'bg-muted-foreground',
                ];
                return (
                  <div
                    key={m.slug}
                    style={{ flexGrow: Math.max(0.1, m.sets), flexBasis: 0 }}
                    className={`h-full min-w-[4px] ${barColors[idx % barColors.length]}`}
                  />
                );
              })}
            </div>
            <div className="flex flex-wrap gap-1.5 text-xs tabular-nums">
              {muscleSplits.map((m) => (
                <span
                  key={m.slug}
                  className="bg-card border border-border px-2 py-0.5 rounded-md text-foreground"
                >
                  {m.label} <strong className="text-cobalt">{m.pct}%</strong>
                </span>
              ))}
            </div>
          </section>
        ) : null}

        {session.note ? (
          <p className="text-xs text-muted-foreground rounded-lg border border-border bg-surface-sub px-3.5 py-2.5">
            {session.note}
          </p>
        ) : null}

        {/* Exercise Set Tables */}
        <div className="space-y-3">
          {session.exercises.map((ex) => {
            const exEquipment = catalogById.get(ex.exerciseId)?.equipment;
            let workIdx = 0;
            return (
              <div key={ex.id} className="rounded-xl border border-border bg-card p-3.5 space-y-2">
                <div className="space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    {onInspectExercise ? (
                      <button
                        type="button"
                        onClick={() => onInspectExercise(ex.exerciseId)}
                        className="inline-flex items-center gap-1 text-sm font-semibold text-foreground hover:text-cobalt transition-colors text-left"
                      >
                        <span>{ex.nameSnapshot}</span>
                        <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" aria-hidden="true" />
                      </button>
                    ) : (
                      <h3 className="text-sm font-semibold text-foreground">{ex.nameSnapshot}</h3>
                    )}
                  </div>
                  {ex.note?.trim() ? (
                    <p className="text-xs text-muted-foreground">{ex.note.trim()}</p>
                  ) : null}
                </div>

                <div className="overflow-x-auto rounded-xl border border-border/40">
                  <table className="w-full text-left text-xs tabular-nums">
                    <thead className="bg-surface-sub/60 text-[11px] uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="px-2.5 py-1.5 w-12">Set</th>
                        <th className="px-2.5 py-1.5">Weight</th>
                        <th className="px-2.5 py-1.5">Reps</th>
                        <th className="px-2.5 py-1.5">{effortScale.toUpperCase()}</th>
                        <th className="px-2.5 py-1.5 text-right">PR</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ex.sets.map((s) => {
                        if (s.phase !== 'warmup') workIdx += 1;
                        const badge = formatSetBadge(s, workIdx);
                        const pr = prBySetId.get(s.id);
                        const formatSingleEffort = (rir: number | null | undefined): string => {
                          if (rir == null) return '—';
                          return effortScale === 'rpe' ? String(round2(10 - rir)) : String(rir);
                        };
                        const effortVal = s.sides
                          ? s.sides.L.rir != null || s.sides.R.rir != null
                            ? `${formatSingleEffort(s.sides.L.rir)}/${formatSingleEffort(s.sides.R.rir)}`
                            : formatSingleEffort(s.rir)
                          : formatSingleEffort(s.rir);
                        const formatSideRepsOrHold = (side: NonNullable<WorkoutSet['sides']>['L']) =>
                          side.durationSec ? `${side.durationSec}s` : (side.reps ?? '—');
                        return (
                          <tr
                            key={s.id}
                            className="odd:bg-transparent even:bg-surface-sub/45"
                          >
                            <td className={`px-2.5 py-1.5 font-bold ${badge.tone}`}>
                              {badge.text}
                            </td>
                            <td className="px-2.5 py-1.5 font-medium text-foreground">
                              {s.sides
                                ? `L:${formatSetWeight(s.sides.L.weightKg, unit, exEquipment, {
                                    bodyweightKg: session.bodyWeightKgSnapshot,
                                    loadPct: ex.bodyweightLoadPctSnapshot,
                                    mode: ex.bodyweightModeSnapshot,
                                  })} / R:${formatSetWeight(s.sides.R.weightKg, unit, exEquipment, {
                                    bodyweightKg: session.bodyWeightKgSnapshot,
                                    loadPct: ex.bodyweightLoadPctSnapshot,
                                    mode: ex.bodyweightModeSnapshot,
                                  })}`
                                : formatSetWeight(s.weightKg, unit, exEquipment, {
                                    bodyweightKg: session.bodyWeightKgSnapshot,
                                    loadPct: ex.bodyweightLoadPctSnapshot,
                                    mode: ex.bodyweightModeSnapshot,
                                  })}
                            </td>
                            <td className="px-2.5 py-1.5 text-foreground">
                              {s.sides
                                ? `${formatSideRepsOrHold(s.sides.L)}/${formatSideRepsOrHold(s.sides.R)}`
                                : s.durationSec
                                  ? `${s.durationSec}s`
                                  : (s.reps ?? '—')}
                              {s.partialReps ? ` + ${s.partialReps}p` : ''}
                            </td>
                            <td className="px-2.5 py-1.5 text-muted-foreground">{effortVal}</td>
                            <td className="px-2.5 py-1.5 text-right">
                              {pr ? (
                                <span
                                  data-pr-medal="true"
                                  className="inline-flex items-center gap-1 rounded-full bg-amber/15 px-2 py-0.5 text-[10px] font-bold text-amber"
                                >
                                  <Trophy className="w-3 h-3" aria-hidden="true" />
                                  <span>
                                    {pr.weight && pr.e1rm
                                      ? 'Weight & 1RM'
                                      : pr.weight
                                        ? 'Weight PR'
                                        : '1RM PR'}
                                  </span>
                                </span>
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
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

        {/* Action Buttons */}
        <div className={`grid grid-cols-1 ${onDelete ? 'sm:grid-cols-4' : 'sm:grid-cols-3'} gap-2 pt-1`}>
          <button
            type="button"
            onClick={() => onEdit(session)}
            className="touch-target py-2.5 px-4 rounded-lg liquid-pill-glass text-xs font-semibold text-foreground inline-flex items-center justify-center gap-1.5"
          >
            <Edit3 className="w-3.5 h-3.5 text-cobalt" aria-hidden="true" />
            <span>Edit Workout</span>
          </button>
          <button
            type="button"
            onClick={() => onRepeat(session)}
            className="touch-target py-2.5 px-4 rounded-lg liquid-pill-primary text-xs font-semibold inline-flex items-center justify-center gap-1.5"
          >
            <Repeat className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Repeat Workout</span>
          </button>
          <button
            type="button"
            onClick={() => onSaveAsRoutine(session)}
            className="touch-target py-2.5 px-4 rounded-lg liquid-pill-glass text-xs font-semibold text-foreground inline-flex items-center justify-center gap-1.5"
          >
            <BookmarkPlus className="w-3.5 h-3.5 text-emerald" aria-hidden="true" />
            <span>Save as Routine</span>
          </button>
          {onDelete ? (
            <button
              type="button"
              onClick={() => onDelete(session)}
              className="touch-target py-2.5 px-4 rounded-lg bg-coral/15 border border-coral/35 hover:bg-coral/25 text-xs font-semibold text-coral inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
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
