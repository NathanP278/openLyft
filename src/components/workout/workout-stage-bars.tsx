'use client';

import React from 'react';
import Link from 'next/link';
import { Lock, Pause, Play, Plus, Trash2 } from 'lucide-react';
import { formatWeight, type WeightUnit } from '@/lib/units';

export function EmptyWorkoutView({ onStartFreestyle }: { onStartFreestyle: () => void }) {
  return (
    <div className="px-4 sm:px-6 py-12 max-w-lg mx-auto text-center">
      <div className="surface-glass-card rounded-3xl p-6 space-y-4">
        <h1 className="text-xl font-bold text-foreground">No active workout</h1>
        <p className="text-sm text-muted-foreground">
          Start a blank freestyle session or choose a scheduled routine.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={onStartFreestyle}
            className="touch-target px-5 py-2.5 rounded-full liquid-pill-primary text-sm font-semibold"
          >
            Start Freestyle
          </button>
          <Link
            href="/routines"
            className="touch-target px-4 py-2.5 rounded-full liquid-pill-glass text-sm font-medium text-foreground"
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
  onTogglePause: () => void;
  onOpenPocketLock: () => void;
  onFinish: () => void;
}) {
  return (
    <header className="flex items-center justify-between gap-2">
      <div className="min-w-0">
        <h1 className="text-lg font-bold text-foreground truncate">{name}</h1>
        <p className="text-xs font-medium text-muted-foreground tabular-nums">
          {paused ? `Paused · ${elapsedLabel}` : elapsedLabel} · {workingSets} sets ·{' '}
          {formatWeight(volumeKg, unit)}
        </p>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onTogglePause}
          aria-label={paused ? 'Resume timer' : 'Pause timer'}
          className="touch-target w-9 h-9 rounded-full liquid-pill-glass inline-flex items-center justify-center text-foreground"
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
          className="touch-target w-9 h-9 rounded-full liquid-pill-glass inline-flex items-center justify-center text-foreground"
        >
          <Lock className="w-4 h-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onFinish}
          className="touch-target px-4 py-2 rounded-full liquid-pill-primary text-xs font-semibold"
        >
          Finish
        </button>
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
        className="touch-target flex-1 py-3 rounded-2xl liquid-pill-primary text-sm font-semibold inline-flex items-center justify-center gap-1.5"
      >
        <Plus className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
        <span>Add Exercise</span>
      </button>

      {confirmDiscard ? (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onConfirmDiscard}
            className="touch-target px-3.5 py-3 rounded-2xl bg-coral text-white text-xs font-semibold"
          >
            Confirm Discard
          </button>
          <button
            type="button"
            onClick={onCancelDiscard}
            className="touch-target px-3 py-3 rounded-2xl liquid-pill-glass text-xs font-medium"
          >
            Cancel
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={onRequestDiscard}
          aria-label="Discard workout"
          className="touch-target px-4 py-3 rounded-2xl liquid-pill-glass text-xs font-medium text-coral inline-flex items-center gap-1.5"
        >
          <Trash2 className="w-4 h-4" aria-hidden="true" />
          <span>Discard</span>
        </button>
      )}
    </div>
  );
}
