'use client';

import React, { useId } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowDown, ArrowUp, Copy, Trash2, X } from 'lucide-react';
import { useDialogA11y } from '@/lib/a11y/use-dialog-a11y';
import {
  OVERLAY_BACKDROP_VARIANTS,
  SHEET_PANEL_VARIANTS,
  isTestEnvironment,
} from '@/lib/motion';
import type { SetPhase, SetType } from '@/types/workout';

export interface SetOptionsSheetProps {
  open: boolean;
  title: string;
  currentPhase: SetPhase;
  currentType: SetType;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  canDelete?: boolean;
  canSelectWarmup?: boolean;
  zIndexClass?: string;
  onSelectKind: (phase: SetPhase, type: SetType) => void;
  onDuplicate?: () => void;
  onMove?: (delta: -1 | 1) => void;
  onDelete?: () => void;
  onClose: () => void;
}

interface SetKindOption {
  label: string;
  subtitle: string;
  badge: string;
  phase: SetPhase;
  type: SetType;
  badgeToneClass: string;
  activeBorderClass: string;
}

const SET_KIND_OPTIONS: ReadonlyArray<SetKindOption> = [
  {
    label: 'Normal',
    subtitle: 'Standard working set',
    badge: '1',
    phase: 'work',
    type: 'normal',
    badgeToneClass: 'bg-surface-sub border-border text-foreground',
    activeBorderClass: 'border-foreground/45 bg-surface-sub ring-1 ring-foreground/20',
  },
  {
    label: 'Warmup',
    subtitle: 'Excluded from volume',
    badge: 'W',
    phase: 'warmup',
    type: 'normal',
    badgeToneClass: 'bg-amber/15 border-amber/35 text-amber',
    activeBorderClass: 'border-amber/60 bg-amber/10 ring-1 ring-amber/30',
  },
  {
    label: 'Drop',
    subtitle: 'Strip weight, keep going',
    badge: 'D',
    phase: 'work',
    type: 'drop',
    badgeToneClass: 'bg-cobalt/15 border-cobalt/35 text-cobalt',
    activeBorderClass: 'border-cobalt/60 bg-cobalt/10 ring-1 ring-cobalt/30',
  },
  {
    label: 'Failure',
    subtitle: 'Taken to muscle failure',
    badge: 'F',
    phase: 'work',
    type: 'failure',
    badgeToneClass: 'bg-coral/15 border-coral/35 text-coral',
    activeBorderClass: 'border-coral/60 bg-coral/10 ring-1 ring-coral/30',
  },
  {
    label: 'Rest-Pause',
    subtitle: 'Brief pause, extra reps',
    badge: 'RP',
    phase: 'work',
    type: 'restPause',
    badgeToneClass: 'bg-violet/15 border-violet/35 text-violet',
    activeBorderClass: 'border-violet/60 bg-violet/10 ring-1 ring-violet/30',
  },
  {
    label: 'Cluster',
    subtitle: 'Intra-set mini rests',
    badge: 'C',
    phase: 'work',
    type: 'cluster',
    badgeToneClass: 'bg-violet/15 border-violet/35 text-violet',
    activeBorderClass: 'border-violet/60 bg-violet/10 ring-1 ring-violet/30',
  },
];

function SetOptionsSheetContent({
  title,
  currentPhase,
  currentType,
  canMoveUp = true,
  canMoveDown = true,
  canDelete = true,
  canSelectWarmup = true,
  zIndexClass = 'z-50',
  onSelectKind,
  onDuplicate,
  onMove,
  onDelete,
  onClose,
}: Omit<SetOptionsSheetProps, 'open'>): React.ReactElement {
  const titleId = useId();
  const dialogRef = useDialogA11y(true, onClose);
  const skipMotion = isTestEnvironment();
  const hasSecondaryActions = Boolean(onDuplicate || onMove);

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      variants={OVERLAY_BACKDROP_VARIANTS}
      initial={skipMotion ? false : 'hidden'}
      animate="visible"
      exit={skipMotion ? undefined : 'hidden'}
      className={`modal-viewport-overlay fixed inset-0 ${zIndexClass} flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[var(--surface-scrim)]`}
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <motion.div
        ref={dialogRef}
        tabIndex={-1}
        variants={SHEET_PANEL_VARIANTS}
        initial={skipMotion ? false : 'hidden'}
        animate="visible"
        exit={skipMotion ? undefined : 'hidden'}
        className="surface-elevated-sheet modal-viewport-sheet overscroll-contain w-full sm:max-w-md max-h-[88dvh] overflow-y-auto rounded-t-2xl sm:rounded-xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <h2 id={titleId} className="text-base font-bold text-foreground truncate">
            {title}
          </h2>
          <button
            type="button"
            aria-label="Close set options"
            onClick={onClose}
            className="touch-target w-9 h-9 rounded-lg liquid-pill-glass inline-flex items-center justify-center text-foreground shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Set Type
          </p>
          <div className="grid grid-cols-2 gap-2">
            {SET_KIND_OPTIONS.map((option) => {
              const isSelected =
                option.phase === 'warmup'
                  ? currentPhase === 'warmup'
                  : currentPhase === 'work' && currentType === option.type;
              const isDisabled = option.phase === 'warmup' && !canSelectWarmup;

              return (
                <button
                  key={`${option.phase}-${option.type}`}
                  type="button"
                  disabled={isDisabled}
                  aria-pressed={isSelected}
                  onClick={() => {
                    if (isDisabled) return;
                    onSelectKind(option.phase, option.type);
                    onClose();
                  }}
                  className={`touch-target flex items-start gap-2.5 p-3 rounded-xl border text-left transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                    isSelected
                      ? option.activeBorderClass
                      : 'border-border bg-surface-sub/60 hover:bg-surface-sub'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`w-7 h-7 rounded-lg border text-xs font-bold tabular-nums inline-flex items-center justify-center shrink-0 mt-0.5 ${option.badgeToneClass}`}
                  >
                    {option.badge}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-foreground leading-tight">
                      {option.label}
                    </span>
                    <span className="block text-[11px] text-muted-foreground leading-snug mt-0.5">
                      {option.subtitle}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {hasSecondaryActions ? (
          <div className="border-t border-border pt-3 flex flex-wrap items-center gap-2">
            {onDuplicate ? (
              <button
                type="button"
                onClick={() => {
                  onDuplicate();
                  onClose();
                }}
                className="touch-target flex-1 min-w-[6.5rem] h-10 px-3 rounded-lg liquid-pill-glass text-xs font-semibold text-foreground inline-flex items-center justify-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Duplicate</span>
              </button>
            ) : null}
            {onMove ? (
              <>
                <button
                  type="button"
                  disabled={!canMoveUp}
                  onClick={() => {
                    if (!canMoveUp) return;
                    onMove(-1);
                    onClose();
                  }}
                  className="touch-target flex-1 min-w-[6.5rem] h-10 px-3 rounded-lg liquid-pill-glass text-xs font-semibold text-foreground inline-flex items-center justify-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Move Up</span>
                </button>
                <button
                  type="button"
                  disabled={!canMoveDown}
                  onClick={() => {
                    if (!canMoveDown) return;
                    onMove(1);
                    onClose();
                  }}
                  className="touch-target flex-1 min-w-[6.5rem] h-10 px-3 rounded-lg liquid-pill-glass text-xs font-semibold text-foreground inline-flex items-center justify-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Move Down</span>
                </button>
              </>
            ) : null}
          </div>
        ) : null}

        {onDelete ? (
          <div className={hasSecondaryActions ? '' : 'border-t border-border pt-3'}>
            <button
              type="button"
              disabled={!canDelete}
              onClick={() => {
                if (!canDelete) return;
                onDelete();
                onClose();
              }}
              className="touch-target w-full h-11 rounded-lg border border-coral/35 bg-coral/12 hover:bg-coral/20 text-coral text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
              <span>Delete Set</span>
            </button>
          </div>
        ) : null}
      </motion.div>
    </motion.div>
  );
}

export function SetOptionsSheet({
  open,
  title,
  currentPhase,
  currentType,
  canMoveUp,
  canMoveDown,
  canDelete,
  canSelectWarmup,
  zIndexClass,
  onSelectKind,
  onDuplicate,
  onMove,
  onDelete,
  onClose,
}: SetOptionsSheetProps): React.ReactElement {
  return (
    <AnimatePresence>
      {open ? (
        <SetOptionsSheetContent
          key="set-options-sheet"
          title={title}
          currentPhase={currentPhase}
          currentType={currentType}
          canMoveUp={canMoveUp}
          canMoveDown={canMoveDown}
          canDelete={canDelete}
          canSelectWarmup={canSelectWarmup}
          zIndexClass={zIndexClass}
          onSelectKind={onSelectKind}
          onDuplicate={onDuplicate}
          onMove={onMove}
          onDelete={onDelete}
          onClose={onClose}
        />
      ) : null}
    </AnimatePresence>
  );
}

export default SetOptionsSheet;
