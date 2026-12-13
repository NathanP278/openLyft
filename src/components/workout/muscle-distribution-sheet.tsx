'use client';

import React, { useId, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { useDialogA11y } from '@/lib/a11y/use-dialog-a11y';
import { DURATION_EXIT, EASE_EXPRESSIVE, SPRING_SHEET, isTestEnvironment } from '@/lib/motion';
import { BodyMap } from '@/components/muscles/body-map';
import { MuscleDistributionBars } from '@/components/muscles/muscle-distribution-bars';
import type { MuscleSetDistribution } from '@/lib/muscles/distribution';
import type { MuscleSlug } from '@/types/exercise';

export interface MuscleDistributionSheetProps {
  open: boolean;
  distribution: MuscleSetDistribution;
  sex: 'male' | 'female';
  onClose: () => void;
}

function MuscleDistributionSheetContent({
  distribution,
  sex,
  onClose,
}: Omit<MuscleDistributionSheetProps, 'open'>): React.ReactElement {
  const titleId = useId();
  const [selectedMuscle, setSelectedMuscle] = useState<MuscleSlug | null>(null);
  const dialogRef = useDialogA11y(true, onClose);

  const valueLabels = useMemo(() => {
    const map: Partial<Record<MuscleSlug, string>> = {};
    for (const row of distribution.rows) {
      const label = Number.isInteger(row.sets) ? String(row.sets) : row.sets.toFixed(1);
      map[row.slug] = `${label} ${row.sets === 1 ? 'set' : 'sets'}`;
    }
    return map;
  }, [distribution.rows]);

  const skipMotion = isTestEnvironment();
  const handleToggleMuscle = (slug: MuscleSlug) => {
    setSelectedMuscle((prev) => (prev === slug ? null : slug));
  };

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      initial={skipMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={skipMotion ? undefined : { opacity: 0 }}
      transition={{ duration: DURATION_EXIT, ease: EASE_EXPRESSIVE }}
      className="modal-viewport-overlay fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[var(--surface-scrim)]"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <motion.div
        ref={dialogRef}
        tabIndex={-1}
        initial={skipMotion ? false : { opacity: 0, y: 24, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={skipMotion ? undefined : { opacity: 0, y: 16, scale: 0.98 }}
        transition={SPRING_SHEET}
        className="surface-elevated-sheet overscroll-contain w-full sm:max-w-lg max-h-[88dvh] rounded-t-3xl sm:rounded-3xl p-5 overflow-y-auto space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 id={titleId} className="text-base font-bold text-foreground">
              Muscle Distribution
            </h2>
            <p className="text-xs text-muted-foreground tabular-nums">
              {distribution.totalWeightedSets > 0
                ? `${distribution.totalWeightedSets} weighted ${distribution.totalWeightedSets === 1 ? 'set' : 'sets'} completed · Primary 1.0 · Secondary 0.5`
                : 'Live workout breakdown · Primary 1.0 · Secondary 0.5'}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close muscle distribution"
            onClick={onClose}
            className="touch-target w-9 h-9 rounded-full liquid-pill-glass inline-flex items-center justify-center text-foreground"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex justify-center">
          <BodyMap
            mode="volume"
            sex={sex}
            size="hero"
            showViewToggle
            values={distribution.mapValues}
            valueLabels={valueLabels}
            selected={selectedMuscle ? [selectedMuscle] : undefined}
            onSelectMuscle={handleToggleMuscle}
            className="w-full max-w-[340px]"
          />
        </div>

        <div className="surface-glass-card rounded-2xl p-3.5">
          <MuscleDistributionBars
            rows={distribution.rows}
            selected={selectedMuscle}
            onSelectMuscle={handleToggleMuscle}
            emptyMessage="Complete your first working set to see live muscle distribution."
          />
        </div>
      </motion.div>
    </motion.div>
  );
}

export function MuscleDistributionSheet({
  open,
  distribution,
  sex,
  onClose,
}: MuscleDistributionSheetProps): React.ReactElement | null {
  return (
    <AnimatePresence>
      {open ? (
        <MuscleDistributionSheetContent
          key="muscle-distribution-sheet"
          distribution={distribution}
          sex={sex}
          onClose={onClose}
        />
      ) : null}
    </AnimatePresence>
  );
}

export default MuscleDistributionSheet;
