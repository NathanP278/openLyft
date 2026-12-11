'use client';

import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, CheckCircle2, Clock, RefreshCw, X } from 'lucide-react';
import { db } from '@/lib/db/openlyft-db';
import { useDialogA11y } from '@/lib/a11y/use-dialog-a11y';
import { GlassSwitch } from '@/components/ui/glass-switch';
import {
  DURATION_EXIT,
  EASE_EXPRESSIVE,
  SPRING_SHEET,
  isTestEnvironment,
} from '@/lib/motion';
import {
  checkForgottenEndTime,
  computeActiveDurationSec,
  computeRoutineDiff,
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
  onClose: () => void;
  onFinished: (session: WorkoutSession) => void;
}

export function FinishSheet(props: FinishSheetProps) {
  return (
    <AnimatePresence>
      {props.open ? (
        <FinishSheetInner
          key={`${props.draft.updatedAt}-${props.openedAt}`}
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

  const routineDiff = useMemo(
    () => (sourceRoutine ? computeRoutineDiff(draft, sourceRoutine, openedAt) : null),
    [draft, sourceRoutine, openedAt],
  );
  const [applyRoutineUpdate, setApplyRoutineUpdate] = useState(
    Boolean(routineDiff?.hasChanges),
  );

  const effectiveFinishedAt = trimToLastSet
    ? forgotten.suggestedFinishedAt
    : openedAt;
  const { durationSec: elapsedSec } = computeActiveDurationSec(draft, effectiveFinishedAt, {
    trimmedToLastSet: trimToLastSet,
  });
  const workingSets = countWorkingSets(draft);
  const volumeKg = computeWorkingVolumeKg(draft);

  const handleConfirm = async () => {
    setSaving(true);
    try {
      const session = await finishActiveWorkout(draft, {
        finishedAt: effectiveFinishedAt,
        name: name.trim() || draft.name,
        note: note.trim() || null,
      });

      if (applyRoutineUpdate && routineDiff?.hasChanges) {
        await db.routines.put(routineDiff.updatedRoutine);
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
        className="surface-elevated-sheet w-full sm:max-w-lg max-h-[88dvh] rounded-t-3xl sm:rounded-3xl p-5 overflow-y-auto space-y-4"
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
            className="touch-target w-9 h-9 rounded-full liquid-pill-glass inline-flex items-center justify-center"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Summary Metrics */}
        <div className="grid grid-cols-3 gap-2">
          <div className="surface-glass-card rounded-2xl p-3 text-center">
            <p className="text-[11px] text-muted-foreground">Duration</p>
            <p className="text-base font-bold tabular-nums text-foreground">
              {Math.max(1, Math.round(elapsedSec / 60))}m
            </p>
          </div>
          <div className="surface-glass-card rounded-2xl p-3 text-center">
            <p className="text-[11px] text-muted-foreground">Working Sets</p>
            <p className="text-base font-bold tabular-nums text-foreground">
              {workingSets}
            </p>
          </div>
          <div className="surface-glass-card rounded-2xl p-3 text-center">
            <p className="text-[11px] text-muted-foreground">Volume</p>
            <p className="text-base font-bold tabular-nums text-foreground">
              {formatWeight(volumeKg, unit)}
            </p>
          </div>
        </div>

        {/* Zero-working-sets caution */}
        {workingSets === 0 ? (
          <div className="surface-glass-card rounded-2xl p-3.5 flex items-start gap-2.5 text-xs">
            <AlertTriangle className="w-4 h-4 text-amber shrink-0 mt-0.5" aria-hidden="true" />
            <p className="text-muted-foreground">
              No completed working sets logged yet. You can still save this session or go back to mark sets done.
            </p>
          </div>
        ) : null}

        {/* Forgotten-End-Time Trimmer */}
        {forgotten.shouldPrompt ? (
          <div className="surface-glass-card rounded-2xl p-3.5 flex items-start justify-between gap-3">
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

        {/* 1-Tap Update Routine Template Diff */}
        {routineDiff?.hasChanges ? (
          <div className="surface-glass-card rounded-2xl p-3.5 flex items-start justify-between gap-3">
            <div className="space-y-1 text-xs min-w-0">
              <p className="font-semibold text-cobalt inline-flex items-center gap-1.5">
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Update Routine Template</span>
              </p>
              <ul className="list-disc list-inside text-muted-foreground space-y-0.5">
                {routineDiff.summary.slice(0, 4).map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </div>
            <GlassSwitch
              ariaLabel="Update routine template"
              checked={applyRoutineUpdate}
              onChange={() => setApplyRoutineUpdate((v) => !v)}
            />
          </div>
        ) : null}

        <div className="space-y-2.5">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-muted-foreground">Session Title</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="liquid-input-well w-full px-3.5 py-2 rounded-xl text-sm text-foreground"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-muted-foreground">Notes</span>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="How did the session feel?"
              className="liquid-input-well w-full px-3.5 py-2 rounded-xl text-sm text-foreground resize-none"
            />
          </label>
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={() => void handleConfirm()}
          className="touch-target w-full py-3 rounded-full liquid-pill-primary text-sm font-semibold disabled:opacity-50"
        >
          {saving ? 'Saving...' : 'Finish & Save Workout'}
        </button>
      </motion.div>
    </motion.div>
  );
}
