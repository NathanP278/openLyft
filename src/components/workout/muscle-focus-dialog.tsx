'use client';

import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { useDialogA11y } from '@/lib/a11y/use-dialog-a11y';
import {
  DURATION_EXIT,
  EASE_EXPRESSIVE,
  SPRING_SHEET,
  isTestEnvironment,
} from '@/lib/motion';
import { MUSCLE_METADATA } from '@/lib/muscles/muscles';
import { BodyMap } from '@/components/muscles/body-map';
import type { MuscleSlug } from '@/types/exercise';

export interface MuscleFocusDialogProps {
  open: boolean;
  bodyMapSex: 'male' | 'female';
  selectedMuscles: MuscleSlug[];
  onToggleMuscle: (slug: MuscleSlug) => void;
  onStart: () => void;
  onClose: () => void;
}

export function MuscleFocusDialog({
  open,
  bodyMapSex,
  selectedMuscles,
  onToggleMuscle,
  onStart,
  onClose,
}: MuscleFocusDialogProps) {
  const dialogRef = useDialogA11y(open, onClose);

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Tap muscles to train"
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
            className="surface-elevated-sheet w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl p-5 space-y-4 max-h-[88dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-foreground">Tap Muscles to Train</h2>
            <p className="text-xs text-muted-foreground">
              Select up to 3 target muscles to generate a session.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close muscle picker"
            onClick={onClose}
            className="touch-target w-9 h-9 rounded-full liquid-pill-glass inline-flex items-center justify-center"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="w-full max-w-[320px] mx-auto">
          <BodyMap
            mode="volume"
            size="default"
            showViewToggle
            sex={bodyMapSex}
            values={Object.fromEntries(selectedMuscles.map((m) => [m, 1]))}
            selected={selectedMuscles}
            onSelectMuscle={onToggleMuscle}
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {selectedMuscles.map((slug) => (
            <span
              key={slug}
              className="surface-glass-pill px-3 py-1 rounded-full text-xs font-medium text-cobalt"
            >
              {MUSCLE_METADATA[slug].label}
            </span>
          ))}
        </div>

            <button
              type="button"
              disabled={selectedMuscles.length === 0}
              onClick={onStart}
              className="touch-target w-full py-3 rounded-full liquid-pill-primary text-sm font-semibold disabled:opacity-40"
            >
              Start Targeted Workout ({selectedMuscles.length})
            </button>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
