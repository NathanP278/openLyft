'use client';

import React from 'react';
import { useDialogA11y } from '@/lib/a11y/use-dialog-a11y';

export interface ActiveSessionConflictDialogProps {
  open: boolean;
  targetLabel: string;
  onResume: () => void;
  onReplace: () => void;
  onClose: () => void;
}

export function ActiveSessionConflictDialog({
  open,
  targetLabel,
  onResume,
  onReplace,
  onClose,
}: ActiveSessionConflictDialogProps) {
  const dialogRef = useDialogA11y(open, onClose);
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Workout in progress"
      className="modal-viewport-overlay fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-[var(--surface-scrim)]"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="surface-elevated-sheet w-full sm:max-w-sm rounded-3xl p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="space-y-1">
          <h2 className="text-base font-bold text-foreground">
            Workout already in progress
          </h2>
          <p className="text-xs text-muted-foreground">
            Starting &ldquo;{targetLabel}&rdquo; will replace your current active session.
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={onResume}
            className="touch-target w-full py-2.5 rounded-full liquid-pill-primary text-sm font-semibold"
          >
            Resume Current Workout
          </button>
          <button
            type="button"
            onClick={onReplace}
            className="touch-target w-full py-2.5 rounded-full liquid-pill-glass text-xs font-semibold text-coral"
          >
            Replace Active Session
          </button>
        </div>
      </div>
    </div>
  );
}
