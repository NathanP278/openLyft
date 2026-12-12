'use client';

import React, { useState } from 'react';
import {
  ArrowLeftRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Plus,
  Trash2,
} from 'lucide-react';
import { ExerciseArt } from '@/components/exercises/exercise-art';
import { SetRow, type PreviousSetHint } from '@/components/workout/set-row';
import { formatWeight, type WeightUnit } from '@/lib/units';
import type { EffortScale } from '@/types/settings';
import type { SetPhase, SetType, WorkoutExercise } from '@/types/workout';

export interface ExerciseCardProps {
  exercise: WorkoutExercise;
  artSlug?: string;
  unit: WeightUnit;
  prevHints: PreviousSetHint[];
  showEffort: boolean;
  effortScale: EffortScale;
  showIntensifiers: boolean;
  /** Plan 03 plugs stateless progression target + DP plate delta / pin stack readout here */
  contextStrip?: React.ReactNode;
  onCopyPrev: (setIdx: number) => void;
  onEditField: (setIdx: number, field: 'weightKg' | 'reps' | 'rir', side?: 'L' | 'R') => void;
  onToggleDone: (setIdx: number, side?: 'L' | 'R') => void;
  onChangeSetKind: (setIdx: number, phase: SetPhase, type: SetType) => void;
  onDuplicateSet: (setIdx: number) => void;
  onMoveSet: (setIdx: number, delta: -1 | 1) => void;
  onDeleteSet: (setIdx: number) => void;
  onAddSet: () => void;
  onSwapExercise: () => void;
  onRemoveExercise: () => void;
  onInspectExercise?: () => void;
}

function buildCollapsedSummary(exercise: WorkoutExercise, unit: WeightUnit): string {
  const workSets = exercise.sets.filter((s) => s.phase !== 'warmup' && s.done);
  if (workSets.length === 0) return `${exercise.sets.length} sets ✓`;
  const topWeight = workSets.reduce((m, s) => {
    const w = s.sides
      ? Math.max(s.sides.L.weightKg ?? 0, s.sides.R.weightKg ?? 0)
      : (s.weightKg ?? 0);
    return Math.max(m, w);
  }, 0);
  const first = workSets[0];
  const sampleReps = first.sides
    ? (first.sides.L.reps ?? first.sides.R.reps)
    : first.reps;
  const repsPart = sampleReps != null ? `×${sampleReps}` : '';
  const weightPart = topWeight > 0 ? ` @ ${formatWeight(topWeight, unit)}` : '';
  return `${workSets.length}${repsPart}${weightPart} ✓`;
}

export function ExerciseCard({
  exercise,
  artSlug,
  unit,
  prevHints,
  showEffort,
  effortScale,
  showIntensifiers,
  contextStrip,
  onCopyPrev,
  onEditField,
  onToggleDone,
  onChangeSetKind,
  onDuplicateSet,
  onMoveSet,
  onDeleteSet,
  onAddSet,
  onSwapExercise,
  onRemoveExercise,
  onInspectExercise,
}: ExerciseCardProps) {
  const allDone =
    exercise.sets.length > 0 && exercise.sets.every((s) => s.done);
  const [manualToggle, setManualToggle] = useState<boolean | null>(null);

  const isCollapsed = manualToggle !== null ? manualToggle : allDone;

  if (isCollapsed) {
    return (
      <section
        data-testid={`exercise-card-${exercise.id}`}
        data-collapsed="true"
        className="surface-glass-card rounded-2xl px-4 py-3"
      >
        <button
          type="button"
          onClick={() => setManualToggle(false)}
          className="w-full flex items-center justify-between gap-3 text-left touch-target"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald shrink-0" aria-hidden="true" />
            <span className="text-sm font-semibold text-foreground truncate">
              {exercise.nameSnapshot}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-medium text-muted-foreground tabular-nums">
              {buildCollapsedSummary(exercise, unit)}
            </span>
            <ChevronDown className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
          </div>
        </button>
      </section>
    );
  }

  const workingIndices = exercise.sets.reduce<number[]>((acc, set) => {
    const prev = acc.length > 0 ? acc[acc.length - 1] : 0;
    acc.push(set.phase === 'warmup' ? prev : prev + 1);
    return acc;
  }, []);

  return (
    <section
      data-testid={`exercise-card-${exercise.id}`}
      data-collapsed="false"
      className="surface-glass-card rounded-3xl p-4 space-y-3"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        {onInspectExercise ? (
          <button
            type="button"
            onClick={onInspectExercise}
            aria-label={`Inspect ${exercise.nameSnapshot}`}
            className="group flex items-center gap-2.5 min-w-0 flex-1 text-left rounded-xl py-0.5 pr-1 hover:text-cobalt transition-colors touch-target"
          >
            <ExerciseArt slug={artSlug} size={40} animate={false} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1 min-w-0">
                <h2 className="text-base font-bold text-foreground group-hover:text-cobalt transition-colors truncate">
                  {exercise.nameSnapshot}
                </h2>
                <ChevronRight
                  className="w-4 h-4 text-muted-foreground group-hover:text-cobalt shrink-0 transition-colors"
                  aria-hidden="true"
                />
              </div>
              {exercise.supersetGroupId ? (
                <span className="text-[11px] font-medium text-violet">
                  {exercise.supersetMode === 'jump' ? 'Jump Set' : 'Superset'}
                </span>
              ) : null}
            </div>
          </button>
        ) : (
          <div className="flex items-center gap-2.5 min-w-0">
            <ExerciseArt slug={artSlug} size={40} animate={false} />
            <div className="min-w-0">
              <h2 className="text-base font-bold text-foreground truncate">
                {exercise.nameSnapshot}
              </h2>
              {exercise.supersetGroupId ? (
                <span className="text-[11px] font-medium text-violet">
                  {exercise.supersetMode === 'jump' ? 'Jump Set' : 'Superset'}
                </span>
              ) : null}
            </div>
          </div>
        )}

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onSwapExercise}
            aria-label={`Swap ${exercise.nameSnapshot}`}
            className="touch-target w-9 h-9 rounded-full liquid-pill-glass inline-flex items-center justify-center text-muted-foreground hover:text-cobalt"
          >
            <ArrowLeftRight className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onRemoveExercise}
            aria-label={`Remove ${exercise.nameSnapshot}`}
            className="touch-target w-9 h-9 rounded-full liquid-pill-glass inline-flex items-center justify-center text-muted-foreground hover:text-coral"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Plan 03 Context Strip Slot */}
      {contextStrip ? <div>{contextStrip}</div> : null}

      {/* Column Headers */}
      <div
        className={`grid gap-1 sm:gap-1.5 px-1.5 sm:px-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground ${
          showEffort
            ? 'grid-cols-[38px_minmax(48px,1fr)_64px_52px_42px_40px] sm:grid-cols-[40px_1fr_72px_58px_46px_44px]'
            : 'grid-cols-[38px_minmax(64px,1fr)_72px_60px_42px] sm:grid-cols-[40px_1fr_76px_64px_44px]'
        }`}
      >
        <span className="text-center">SET</span>
        <span>PREV</span>
        <span className="text-center">{unit.toUpperCase()}</span>
        <span className="text-center">REPS</span>
        {showEffort ? (
          <span className="text-center">{effortScale.toUpperCase()}</span>
        ) : null}
        <span className="text-center">✓</span>
      </div>

      {/* Set Rows */}
      <div className="space-y-1.5">
        {exercise.sets.map((set, idx) => (
          <SetRow
            key={set.id}
            set={set}
            index={idx}
            workingIndex={workingIndices[idx]}
            totalSets={exercise.sets.length}
            unit={unit}
            prevHint={prevHints[idx]}
            showEffort={showEffort}
            effortScale={effortScale}
            showIntensifiers={showIntensifiers}
            onCopyPrev={() => onCopyPrev(idx)}
            onEditField={(field, side) => onEditField(idx, field, side)}
            onToggleDone={(side) => onToggleDone(idx, side)}
            onChangeKind={(phase, type) => onChangeSetKind(idx, phase, type)}
            onDuplicate={() => onDuplicateSet(idx)}
            onMove={(delta) => onMoveSet(idx, delta)}
            onDelete={() => onDeleteSet(idx)}
          />
        ))}
      </div>

      {/* Add Set CTA */}
      <button
        type="button"
        onClick={onAddSet}
        className="touch-target w-full py-2 rounded-2xl liquid-pill-glass text-xs font-semibold text-foreground inline-flex items-center justify-center gap-1.5"
      >
        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Add Set</span>
      </button>
    </section>
  );
}
