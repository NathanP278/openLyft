'use client';

import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useDialogA11y } from '@/lib/a11y/use-dialog-a11y';
import {
  DURATION_EXIT,
  EASE_EXPRESSIVE,
  SPRING_SHEET,
  isTestEnvironment,
} from '@/lib/motion';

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

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Workout in progress"
          initial={isTestEnvironment() ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={isTestEnvironment() ? undefined : { opacity: 0 }}
          transition={{ duration: DURATION_EXIT, ease: EASE_EXPRESSIVE }}
          className="modal-viewport-overlay fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-[var(--surface-scrim)]"
          onClick={onClose}
        >
          <motion.div
            ref={dialogRef}
            tabIndex={-1}
            initial={isTestEnvironment() ? false : { opacity: 0, y: 20, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={isTestEnvironment() ? undefined : { opacity: 0, y: 14, scale: 0.96 }}
            transition={SPRING_SHEET}
            className="surface-elevated-sheet w-full sm:max-w-sm rounded-xl p-5 space-y-4"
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
                className="touch-target w-full py-2.5 rounded-lg liquid-pill-primary text-xs font-semibold"
              >
                Resume Current Workout
              </button>
              <button
                type="button"
                onClick={onReplace}
                className="touch-target w-full py-2.5 rounded-lg bg-coral/15 border border-coral/35 hover:bg-coral/25 text-xs font-semibold text-coral transition-colors"
              >
                Replace Active Session
              </button>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
