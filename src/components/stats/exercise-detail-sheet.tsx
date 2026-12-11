'use client';

import React, { useEffect, useMemo } from 'react';
import { Trophy, X } from 'lucide-react';
import {
  computeExerciseSummary,
  computeRepMaxLadder,
} from '@/lib/analytics/exercise-stats';
import { formatWeight, type WeightUnit } from '@/lib/units';
import { ExerciseArt } from '@/components/exercises/exercise-art';
import type { CatalogExercise } from '@/types/exercise';
import type { WorkoutSession } from '@/types/workout';

export interface ExerciseDetailSheetProps {
  exerciseId: string | null;
  catalogById: Map<string, CatalogExercise>;
  sessions: WorkoutSession[];
  unit: WeightUnit;
  onClose: () => void;
}

export function ExerciseDetailSheet({
  exerciseId,
  catalogById,
  sessions,
  unit,
  onClose,
}: ExerciseDetailSheetProps) {
  const exercise = exerciseId ? catalogById.get(exerciseId) : undefined;
  const summary = useMemo(
    () => (exerciseId ? computeExerciseSummary(exerciseId, sessions) : null),
    [exerciseId, sessions],
  );
  const ladder = useMemo(
    () => (exerciseId ? computeRepMaxLadder(exerciseId, sessions) : []),
    [exerciseId, sessions],
  );

  useEffect(() => {
    if (!exerciseId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [exerciseId, onClose]);

  if (!exerciseId || !summary) return null;

  const points = summary.historyPoints.filter((p) => p.bestE1rmKg !== null);
  const maxE1rm = Math.max(1, ...points.map((p) => p.bestE1rmKg ?? 0));
  const minE1rm = Math.min(...points.map((p) => p.bestE1rmKg ?? maxE1rm), maxE1rm);
  const span = Math.max(1, maxE1rm - minE1rm);

  const coords = points.map((pt, idx) => ({
    key: `${pt.workoutId}-${idx}`,
    x: points.length === 1 ? 150 : (idx / (points.length - 1)) * 280 + 10,
    y: points.length === 1 ? 40 : 70 - (((pt.bestE1rmKg ?? minE1rm) - minE1rm) / span) * 56,
  }));
  const polyline = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={exercise?.name ?? exerciseId}
      className="modal-viewport-overlay fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/55"
      onClick={onClose}
    >
      <div
        className="surface-elevated-sheet w-full sm:max-w-lg max-h-[88dvh] rounded-t-3xl sm:rounded-3xl p-5 overflow-y-auto space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <ExerciseArt slug={exercise?.artSlug} size={48} animate />
            <div className="min-w-0">
              <h2 className="text-base font-bold text-foreground truncate">
                {exercise?.name ?? exerciseId}
              </h2>
              <p className="text-xs text-muted-foreground tabular-nums">
                {summary.sessionCount} sessions · {summary.totalWorkingSets} working sets
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close exercise stats"
            onClick={onClose}
            className="touch-target w-9 h-9 rounded-full liquid-pill-glass inline-flex items-center justify-center"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* All-Time PR Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center tabular-nums">
          {[
            { label: 'Best e1RM', val: summary.bestE1rmKg ? formatWeight(summary.bestE1rmKg, unit) : '—' },
            { label: 'Heaviest', val: summary.heaviestWeightKg ? formatWeight(summary.heaviestWeightKg, unit) : '—' },
            { label: 'Best Session', val: summary.bestSessionVolumeKg ? formatWeight(summary.bestSessionVolumeKg, unit) : '—' },
            { label: 'Most Reps', val: summary.mostReps !== null ? String(summary.mostReps) : '—' },
          ].map((item) => (
            <div key={item.label} className="surface-glass-card rounded-2xl p-2.5">
              <p className="text-[10px] text-muted-foreground">{item.label}</p>
              <p className="text-sm font-bold text-foreground">{item.val}</p>
            </div>
          ))}
        </div>

        {/* e1RM Sparkline */}
        {points.length > 0 ? (
          <div className="surface-glass-card rounded-2xl p-3 space-y-1">
            <p className="text-[11px] font-semibold text-muted-foreground">Estimated 1RM Trend</p>
            <svg viewBox="0 0 300 80" className="w-full h-20" role="img" aria-label="Estimated 1RM trend">
              {coords.length > 1 ? (
                <polyline
                  fill="none"
                  stroke="var(--accent-cobalt, #6c8eff)"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={polyline}
                />
              ) : null}
              {coords.map((c) => (
                <circle key={c.key} cx={c.x} cy={c.y} r={3.5} fill="var(--accent-cobalt, #6c8eff)" />
              ))}
            </svg>
          </div>
        ) : null}

        {/* Rep-Max Set Records Ladder */}
        <div className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground inline-flex items-center gap-1.5">
            <Trophy className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
            <span>Rep-Max Records Ladder</span>
          </h3>
          {ladder.length === 0 ? (
            <p className="text-xs text-muted-foreground">No weighted working sets logged yet.</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 tabular-nums">
              {ladder.map((rec) => (
                <div key={rec.reps} className="surface-glass-card rounded-2xl p-2.5 space-y-0.5">
                  <p className="text-[11px] font-bold text-cobalt">{rec.reps}RM</p>
                  <p className="text-sm font-bold text-foreground">
                    {formatWeight(rec.weightKg, unit)}
                  </p>
                  <p className="text-[10px] text-muted-foreground">{rec.date}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
