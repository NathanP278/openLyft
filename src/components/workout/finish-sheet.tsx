'use client';

import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, CheckCircle2, Clock, RefreshCw, Sparkles, Trophy, X } from 'lucide-react';
import { db } from '@/lib/db/openlyft-db';
import { useDialogA11y } from '@/lib/a11y/use-dialog-a11y';
import { GlassSwitch } from '@/components/ui/glass-switch';
import {
  buildUpdatedRoutineFromDraft,
  hasRoutineDiverged,
  summarizeRoutineDivergence,
} from '@/lib/routines/divergence';
import {
  DURATION_EXIT,
  EASE_EXPRESSIVE,
  SPRING_SHEET,
  isTestEnvironment,
} from '@/lib/motion';
import {
  checkForgottenEndTime,
  computeActiveDurationSec,
  finishActiveWorkout,
} from '@/lib/workout/session-engine';
import { computeWorkingVolumeKg, countWorkingSets } from '@/lib/workout/training-days';
import { formatWeight, type WeightUnit } from '@/lib/units';
import type { ActiveWorkoutDraft, Routine, WorkoutSession } from '@/types/workout';

export interface FinishSheetProps {
  open: boolean;
  openedAt: number;
  draft: ActiveWorkoutDraft;
  sourceRoutine: Routine | null;
  unit: WeightUnit;
  workoutMilestoneCount?: number;
  prCount?: number;
  onClose: () => void;
  onFinished: (session: WorkoutSession) => void;
}

export function FinishSheet(props: FinishSheetProps) {
  return (
    <AnimatePresence>
      {props.open ? (
        <FinishSheetInner
          key={props.openedAt}
          {...props}
        />
      ) : null}
    </AnimatePresence>
  );
}

function FinishSheetInner({
  openedAt,
  draft,
  sourceRoutine,
  unit,
  workoutMilestoneCount,
  prCount = 0,
  onClose,
  onFinished,
}: FinishSheetProps) {
  const [name, setName] = useState(draft.name);
  const [note, setNote] = useState(draft.note ?? '');
  const [saving, setSaving] = useState(false);

  const forgotten = useMemo(
    () => checkForgottenEndTime(draft, openedAt),
    [draft, openedAt],
  );
  const [trimToLastSet, setTrimToLastSet] = useState(forgotten.shouldPrompt);

  const diverged = useMemo(
    () => (sourceRoutine ? hasRoutineDiverged(sourceRoutine, draft) : false),
    [sourceRoutine, draft],
  );
  const updatedRoutinePreview = useMemo(
    () => (sourceRoutine && diverged ? buildUpdatedRoutineFromDraft(sourceRoutine, draft, openedAt) : null),
    [draft, sourceRoutine, diverged, openedAt],
  );
  const divergenceSummary = useMemo(
    () =>
      sourceRoutine && updatedRoutinePreview
        ? summarizeRoutineDivergence(sourceRoutine, updatedRoutinePreview)
        : [],
    [sourceRoutine, updatedRoutinePreview],
  );
  const [routineChoice, setRoutineChoice] = useState<'keep' | 'update'>('keep');

  const isReopened = Boolean(draft.reopenedFromWorkoutId);
  const effectiveFinishedAt = isReopened
    ? (draft.originalFinishedAt ?? openedAt)
    : trimToLastSet
      ? forgotten.suggestedFinishedAt
      : openedAt;
  const { durationSec: computedElapsedSec } = computeActiveDurationSec(draft, effectiveFinishedAt, {
    trimmedToLastSet: !isReopened && trimToLastSet,
  });
  const elapsedSec =
    isReopened && draft.originalDurationSec != null ? draft.originalDurationSec : computedElapsedSec;
  const workingSets = countWorkingSets(draft);
  const volumeKg = computeWorkingVolumeKg(draft);

  const handleConfirm = async () => {
    setSaving(true);
    try {
      const session = await finishActiveWorkout(draft, {
        finishedAt: isReopened ? undefined : effectiveFinishedAt,
        name: name.trim() || draft.name,
        note: note.trim() || null,
      });

      if (routineChoice === 'update' && sourceRoutine && diverged) {
        const updatedRoutine = buildUpdatedRoutineFromDraft(sourceRoutine, draft, effectiveFinishedAt);
        await db.routines.put(updatedRoutine);
      }

      onFinished(session);
    } finally {
      setSaving(false);
    }
  };

  const dialogRef = useDialogA11y(true, onClose);

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label="Finish Workout"
      initial={isTestEnvironment() ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={isTestEnvironment() ? undefined : { opacity: 0 }}
      transition={{ duration: DURATION_EXIT, ease: EASE_EXPRESSIVE }}
      className="modal-viewport-overlay fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[var(--surface-scrim)]"
      onClick={onClose}
    >
      <motion.div
        ref={dialogRef}
        tabIndex={-1}
        initial={isTestEnvironment() ? false : { opacity: 0, y: 28, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={isTestEnvironment() ? undefined : { opacity: 0, y: 18, scale: 0.97 }}
        transition={SPRING_SHEET}
        className="surface-elevated-sheet w-full sm:max-w-lg max-h-[88dvh] rounded-t-2xl sm:rounded-xl p-5 overflow-y-auto space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald" aria-hidden="true" />
            <h2 className="text-base font-bold text-foreground">Finish Workout</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close finish sheet"
            className="touch-target w-9 h-9 rounded-lg liquid-pill-glass inline-flex items-center justify-center"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Well Done Celebration Header */}
        <div className="rounded-xl p-3.5 bg-emerald/10 border border-emerald/25 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 text-sm font-bold text-foreground">
              <Sparkles className="w-4 h-4 text-emerald" aria-hidden="true" />
              <span>Well Done!</span>
            </div>
            {workoutMilestoneCount ? (
              <span className="bg-surface-sub border border-border px-2.5 py-0.5 rounded-md text-[11px] font-semibold text-cobalt tabular-nums">
                Workout #{workoutMilestoneCount}
              </span>
            ) : null}
          </div>
          {prCount > 0 ? (
            <p className="text-xs font-semibold text-amber inline-flex items-center gap-1.5 tabular-nums">
              <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {prCount} new {prCount === 1 ? 'PR' : 'PRs'} smashed in this session
              </span>
            </p>
          ) : null}
        </div>

        {/* Summary Metrics — Single divided strip */}
        <div className="grid grid-cols-3 divide-x divide-border rounded-xl border border-border bg-surface-sub overflow-hidden">
          <div className="p-3 text-center">
            <p className="text-[11px] text-muted-foreground">Duration</p>
            <p className="text-base font-bold tabular-nums text-foreground">
              {Math.max(1, Math.round(elapsedSec / 60))}m
            </p>
          </div>
          <div className="p-3 text-center">
            <p className="text-[11px] text-muted-foreground">Working Sets</p>
            <p className="text-base font-bold tabular-nums text-foreground">
              {workingSets}
            </p>
          </div>
          <div className="p-3 text-center">
            <p className="text-[11px] text-muted-foreground">Volume</p>
            <p className="text-base font-bold tabular-nums text-foreground">
              {formatWeight(volumeKg, unit)}
            </p>
          </div>
        </div>

        {/* Zero-working-sets caution */}
        {workingSets === 0 ? (
          <div className="rounded-xl border border-border bg-surface-sub p-3.5 flex items-start gap-2.5 text-xs">
            <AlertTriangle className="w-4 h-4 text-amber shrink-0 mt-0.5" aria-hidden="true" />
            <p className="text-muted-foreground">
              No completed working sets logged yet. You can still save this session or go back to mark sets done.
            </p>
          </div>
        ) : null}

        {/* Forgotten-End-Time Trimmer */}
        {forgotten.shouldPrompt ? (
          <div className="rounded-xl border border-border bg-surface-sub p-3.5 flex items-start justify-between gap-3">
            <div className="space-y-0.5 text-xs min-w-0">
              <p className="font-semibold text-amber inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Idle for {forgotten.idleMinutes}m — trim end time?</span>
              </p>
              <p className="text-muted-foreground">
                Sets workout end time to your last completed set so duration stays accurate.
              </p>
            </div>
            <GlassSwitch
              ariaLabel="Trim workout end time to last completed set"
              checked={trimToLastSet}
              onChange={() => setTrimToLastSet((v) => !v)}
            />
          </div>
        ) : null}

        {/* Conditional Update Routine vs. Keep Original Prompt */}
        {diverged && sourceRoutine ? (
          <div className="rounded-xl border border-border bg-surface-sub p-3.5 space-y-2.5">
            <div className="space-y-1 text-xs min-w-0">
              <p className="font-semibold text-cobalt inline-flex items-center gap-1.5">
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Routine changed during this workout</span>
              </p>
              {divergenceSummary.length > 0 ? (
                <ul className="list-disc list-inside text-muted-foreground space-y-0.5">
                  {divergenceSummary.slice(0, 4).map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground">
                  Exercises, set counts, or superset groups differ from &ldquo;{sourceRoutine.name}&rdquo;.
                </p>
              )}
            </div>
            <div role="group" aria-label="Routine update choice" className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={routineChoice === 'update'}
                onClick={() => setRoutineChoice('update')}
                className={`touch-target py-2 px-3 rounded-lg text-xs font-semibold ${
                  routineChoice === 'update'
                    ? 'liquid-pill-primary'
                    : 'liquid-pill-glass text-foreground'
                }`}
              >
                Update Routine
              </button>
              <button
                type="button"
                aria-pressed={routineChoice === 'keep'}
                onClick={() => setRoutineChoice('keep')}
                className={`touch-target py-2 px-3 rounded-lg text-xs font-semibold ${
                  routineChoice === 'keep'
                    ? 'liquid-pill-primary'
                    : 'liquid-pill-glass text-foreground'
                }`}
              >
                Keep Original
              </button>
            </div>
          </div>
        ) : null}

        <div className="space-y-2.5">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-muted-foreground">Session Title</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="liquid-input-well w-full px-3 py-2 rounded-lg text-sm text-foreground"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-muted-foreground">Notes</span>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="How did the session feel?"
              className="liquid-input-well w-full px-3 py-2 rounded-lg text-sm text-foreground resize-none"
            />
          </label>
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={() => void handleConfirm()}
          className="touch-target w-full py-2.5 rounded-lg liquid-pill-primary text-sm font-semibold disabled:opacity-50"
        >
          {saving ? 'Saving...' : 'Finish & Save Workout'}
        </button>
      </motion.div>
    </motion.div>
  );
}
