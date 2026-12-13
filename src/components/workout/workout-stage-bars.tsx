'use client';

import React from 'react';
import Link from 'next/link';
import { Activity, ArrowLeft, ChevronDown, Lock, Pause, Play, Plus, Trash2 } from 'lucide-react';
import { formatWeight, type WeightUnit } from '@/lib/units';
import type { MuscleSlug } from '@/types/exercise';

export function EmptyWorkoutView({ onStartFreestyle }: { onStartFreestyle: () => void }) {
  return (
    <div className="px-4 sm:px-6 py-10 max-w-lg mx-auto w-full text-center space-y-4">
      <div className="flex justify-start lg:hidden">
        <Link
          href="/"
          className="touch-target inline-flex items-center gap-1.5 px-3 py-2 rounded-lg liquid-pill-glass text-xs font-medium text-foreground"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Back to Home</span>
        </Link>
      </div>
      <div className="surface-glass-card rounded-xl p-6 space-y-4">
        <h1 className="text-lg font-bold text-foreground">No active workout</h1>
        <p className="text-sm text-muted-foreground">
          Start a blank freestyle session or choose a scheduled routine.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={onStartFreestyle}
            className="touch-target px-4 py-2.5 rounded-lg liquid-pill-primary text-xs font-semibold"
          >
            Start Freestyle
          </button>
          <Link
            href="/routines"
            className="touch-target px-4 py-2.5 rounded-lg liquid-pill-glass text-xs font-medium text-foreground"
          >
            Pick Routine
          </Link>
        </div>
      </div>
    </div>
  );
}

export function WorkoutStageHeader({
  name,
  paused,
  elapsedLabel,
  workingSets,
  volumeKg,
  unit,
  onOpenMuscleDistribution,
  onMinimize,
  onTogglePause,
  onOpenPocketLock,
  onFinish,
}: {
  name: string;
  paused: boolean;
  elapsedLabel: string;
  workingSets: number;
  volumeKg: number;
  unit: WeightUnit;
  muscleValues?: Partial<Record<MuscleSlug, number>>;
  bodyMapSex?: 'male' | 'female';
  onOpenMuscleDistribution?: () => void;
  onMinimize?: () => void;
  onTogglePause: () => void;
  onOpenPocketLock: () => void;
  onFinish: () => void;
}) {
  return (
    <header className="sticky top-0 z-20 border-b border-border bg-background/95">
      <div className="max-w-3xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-1.5 sm:gap-2">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {onMinimize ? (
            <button
              type="button"
              onClick={onMinimize}
              aria-label="Minimize workout to Home"
              className="touch-target w-8 h-8 sm:w-9 sm:h-9 rounded-lg liquid-pill-glass inline-flex items-center justify-center text-muted-foreground hover:text-foreground shrink-0"
            >
              <ChevronDown className="w-4 h-4" aria-hidden="true" />
            </button>
          ) : null}
          <div className="min-w-0 flex-1">
            <h1 className="text-sm sm:text-base font-semibold text-foreground truncate leading-tight">
              {name}
            </h1>
            <p className="text-[11px] font-medium text-muted-foreground tabular-nums truncate">
              {paused ? `Paused · ${elapsedLabel}` : elapsedLabel} · {workingSets}{' '}
              {workingSets === 1 ? 'set' : 'sets'} · {formatWeight(volumeKg, unit)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {onOpenMuscleDistribution ? (
            <button
              type="button"
              onClick={onOpenMuscleDistribution}
              aria-label="Muscle distribution"
              title="Live muscle distribution"
              className="touch-target h-8 sm:h-9 px-2 sm:px-2.5 rounded-lg liquid-pill-glass inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground shrink-0"
            >
              <Activity className="w-4 h-4 text-cobalt" aria-hidden="true" />
              <span className="hidden sm:inline">Muscles</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={onTogglePause}
            aria-label={paused ? 'Resume timer' : 'Pause timer'}
            className="touch-target w-8 h-8 sm:w-9 sm:h-9 rounded-lg liquid-pill-glass inline-flex items-center justify-center text-muted-foreground hover:text-foreground"
          >
            {paused ? (
              <Play className="w-4 h-4 fill-current" aria-hidden="true" />
            ) : (
              <Pause className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={onOpenPocketLock}
            aria-label="OLED Pocket Lock"
            className="touch-target w-8 h-8 sm:w-9 sm:h-9 rounded-lg liquid-pill-glass inline-flex items-center justify-center text-muted-foreground hover:text-foreground"
          >
            <Lock className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onFinish}
            className="touch-target h-8 sm:h-9 px-3 sm:px-3.5 rounded-lg liquid-pill-primary text-xs font-semibold"
          >
            Finish
          </button>
        </div>
      </div>
    </header>
  );
}

export function WorkoutStageActions({
  confirmDiscard,
  onAddExercise,
  onRequestDiscard,
  onConfirmDiscard,
  onCancelDiscard,
}: {
  confirmDiscard: boolean;
  onAddExercise: () => void;
  onRequestDiscard: () => void;
  onConfirmDiscard: () => void;
  onCancelDiscard: () => void;
}) {
  return (
    <div className="flex items-center gap-2 pt-1">
      <button
        type="button"
        onClick={onAddExercise}
        className="touch-target flex-1 h-10 px-4 rounded-lg bg-surface-elevated border border-border hover:border-border-focus text-xs font-semibold text-foreground inline-flex items-center justify-center gap-1.5 transition-colors"
      >
        <Plus className="w-4 h-4 stroke-[2]" aria-hidden="true" />
        <span>Add Exercise</span>
      </button>

      {confirmDiscard ? (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onConfirmDiscard}
            className="touch-target h-10 px-3.5 rounded-lg bg-coral/15 border border-coral/40 hover:bg-coral/25 text-coral text-xs font-semibold transition-colors"
          >
            Confirm Discard
          </button>
          <button
            type="button"
            onClick={onCancelDiscard}
            className="touch-target h-10 px-3 rounded-lg liquid-pill-glass text-xs font-medium text-foreground"
          >
            Cancel
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={onRequestDiscard}
          aria-label="Discard workout"
          className="touch-target h-10 px-3.5 rounded-lg liquid-pill-glass text-xs font-medium text-coral inline-flex items-center gap-1.5"
        >
          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Discard</span>
        </button>
      )}
    </div>
  );
}
