'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Activity, ArrowLeft, ChevronDown, Lock, Pause, Play, Plus, Trash2 } from 'lucide-react';
import { formatWeight, type WeightUnit } from '@/lib/units';
import { computeActiveDurationSec } from '@/lib/workout/session-engine';
import { WorkoutLauncherContent } from '@/components/workout/start-workout-sheet';
import type { MuscleSlug } from '@/types/exercise';
import type { ActiveWorkoutDraft } from '@/types/workout';

function formatElapsedMmSs(durationSec: number): string {
  const m = Math.floor(durationSec / 60);
  const s = durationSec % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

function LiveElapsedClock({
  draft,
  fallbackLabel,
}: {
  draft?: ActiveWorkoutDraft;
  fallbackLabel?: string;
}) {
  const [label, setLabel] = useState(() =>
    draft
      ? formatElapsedMmSs(computeActiveDurationSec(draft, Date.now()).durationSec)
      : (fallbackLabel ?? '0:00'),
  );

  useEffect(() => {
    if (!draft) return;
    const tick = () => {
      const { durationSec } = computeActiveDurationSec(draft, Date.now());
      setLabel(formatElapsedMmSs(durationSec));
    };
    tick();
    if (draft.pausedAt) return;
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [draft]);

  return <>{draft ? label : (fallbackLabel ?? '0:00')}</>;
}

export function EmptyWorkoutView({ onStartFreestyle }: { onStartFreestyle?: () => void }) {
  void onStartFreestyle;
  return (
    <div className="px-4 sm:px-6 py-6 sm:py-8 max-w-2xl mx-auto w-full space-y-5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground">Start Workout</h1>
          <p className="text-xs text-muted-foreground">
            Pick a routine, copy a recent workout, or start fresh.
          </p>
        </div>
        <Link
          href="/"
          className="touch-target inline-flex items-center gap-1.5 px-3 py-2 rounded-lg liquid-pill-glass text-xs font-medium text-foreground shrink-0"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Home</span>
        </Link>
      </div>
      <WorkoutLauncherContent embedded />
    </div>
  );
}

export function WorkoutStageHeader({
  name,
  paused,
  draft,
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
  draft?: ActiveWorkoutDraft;
  elapsedLabel?: string;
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
    <header className="sticky top-[env(safe-area-inset-top)] z-20 border-b border-border bg-background/95">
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
              {paused ? 'Paused · ' : ''}
              <LiveElapsedClock draft={draft} fallbackLabel={elapsedLabel} /> · {workingSets}{' '}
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
