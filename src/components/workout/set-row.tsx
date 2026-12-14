'use client';

import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowDown, ArrowUp, Copy, Trash2 } from 'lucide-react';
import { kgToLb, round2, type WeightUnit } from '@/lib/units';
import {
  EASE_OUT_EXPO,
  POPOVER_VARIANTS,
  SPRING_SNAPPY,
  isTestEnvironment,
  triggerHaptic,
  usePrefersReducedMotion,
} from '@/lib/motion';
import { isWeightedEquipment } from '@/lib/exercises/format';
import { formatBodyweightSetLabel } from '@/lib/training/bodyweight-load';
import type { BodyweightMode, EquipmentKind } from '@/types/exercise';
import type { EffortScale } from '@/types/settings';
import type { SetPhase, SetType, WorkoutSet } from '@/types/workout';

export interface PreviousSetHint {
  weightKg?: number | null;
  reps?: number | null;
}

export interface SetRowProps {
  set: WorkoutSet;
  index: number;
  workingIndex: number;
  totalSets: number;
  unit: WeightUnit;
  equipment?: EquipmentKind;
  bodyweightMode?: BodyweightMode;
  prevHint?: PreviousSetHint;
  showEffort: boolean;
  effortScale: EffortScale;
  showIntensifiers: boolean;
  onCopyPrev: () => void;
  onEditField: (field: 'weightKg' | 'reps' | 'rir', side?: 'L' | 'R') => void;
  onToggleDone: (side?: 'L' | 'R') => void;
  onChangeKind: (phase: SetPhase, type: SetType) => void;
  onDuplicate: () => void;
  onMove: (delta: -1 | 1) => void;
  onDelete: () => void;
}

function getSetBadgeLabel(set: WorkoutSet, workingIndex: number): string {
  if (set.phase === 'warmup') return 'W';
  if (set.type === 'drop') return 'D';
  if (set.type === 'failure') return 'F';
  if (set.type === 'restPause') return 'RP';
  if (set.type === 'cluster') return 'C';
  return String(workingIndex);
}

function formatWeightNumber(
  kg: number | null | undefined,
  unit: WeightUnit,
  bodyweightMode: BodyweightMode = 'none',
): string {
  if (bodyweightMode === 'bodyweight') {
    if (kg === null || kg === undefined || kg <= 0) return 'BW';
    return `+${round2(unit === 'lb' ? kgToLb(kg) : kg)}`;
  }
  if (bodyweightMode === 'assisted') {
    if (kg === null || kg === undefined || kg <= 0) return '—';
    return `-${round2(unit === 'lb' ? kgToLb(kg) : kg)}`;
  }
  if (kg === null || kg === undefined) return '—';
  return String(round2(unit === 'lb' ? kgToLb(kg) : kg));
}

export function SetRow({
  set,
  index,
  workingIndex,
  totalSets,
  unit,
  equipment,
  bodyweightMode = 'none',
  prevHint,
  showEffort,
  effortScale,
  showIntensifiers,
  onCopyPrev,
  onEditField,
  onToggleDone,
  onChangeKind,
  onDuplicate,
  onMove,
  onDelete,
}: SetRowProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [lockPulseKey, setLockPulseKey] = useState(0);
  const reducedMotion = usePrefersReducedMotion();
  const skipMotion = isTestEnvironment() || reducedMotion;

  const triggerCompletionDetent = () => {
    if (skipMotion) return;
    setLockPulseKey((k) => k + 1);
  };

  const badge = getSetBadgeLabel(set, workingIndex);
  const badgeTone =
    set.phase === 'warmup'
      ? 'text-amber'
      : set.type === 'drop'
        ? 'text-cobalt'
        : set.type === 'restPause' || set.type === 'cluster'
          ? 'text-violet'
          : set.type === 'failure'
            ? 'text-coral'
            : 'text-foreground';

  const prevHasPositiveWeight = prevHint?.weightKg != null && prevHint.weightKg > 0;
  const prevLabel =
    prevHint && (prevHasPositiveWeight || prevHint.reps != null)
      ? bodyweightMode !== 'none'
        ? `${formatBodyweightSetLabel({
            externalWeightKg: prevHint.weightKg ?? null,
            effectiveWeightKg: 0,
            mode: bodyweightMode,
            hasBodyweightSnapshot: false,
            unit,
            compact: true,
          })} × ${prevHint.reps ?? '—'}`
        : prevHasPositiveWeight
          ? `${formatWeightNumber(prevHint.weightKg!, unit)} ${unit} × ${prevHint.reps ?? '—'}`
          : isWeightedEquipment(equipment)
            ? `${prevHint.reps ?? '—'} reps`
            : `BW × ${prevHint.reps ?? '—'}`
      : '—';

  const effectiveRir =
    set.rir !== null && set.rir !== undefined
      ? set.rir
      : set.sides
        ? (set.sides.L.rir ?? set.sides.R.rir ?? null)
        : null;
  const effortDisplay =
    effectiveRir === null || effectiveRir === undefined
      ? '—'
      : effortScale === 'rpe'
        ? String(round2(10 - effectiveRir))
        : String(effectiveRir);

  return (
    <div className="space-y-1.5">
      <div
        data-completed={set.done ? 'true' : 'false'}
        className={`relative overflow-hidden grid items-center gap-1 sm:gap-2 rounded-lg px-1 sm:px-2 py-1.5 transition-colors duration-200 ${
          showEffort
            ? 'grid-cols-[30px_minmax(52px,1fr)_54px_46px_36px_34px] sm:grid-cols-[42px_minmax(110px,1fr)_96px_76px_56px_46px]'
            : 'grid-cols-[30px_minmax(64px,1fr)_64px_54px_34px] sm:grid-cols-[42px_minmax(110px,1fr)_104px_82px_46px]'
        } ${set.done ? 'bg-emerald/10 border border-emerald/25' : 'bg-transparent border border-transparent hover:bg-surface-sub/60'}`}
      >
        {/* SET Badge */}
        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          aria-expanded={menuOpen}
          aria-label={`Set ${index + 1} options`}
          className={`touch-target h-8 w-full sm:h-9 rounded-md liquid-pill-glass text-xs font-semibold tabular-nums ${badgeTone}`}
        >
          {badge}
        </button>

        {/* PREV Tap-to-Copy */}
        <button
          type="button"
          disabled={prevLabel === '—'}
          onClick={onCopyPrev}
          aria-label={
            prevLabel === '—'
              ? `No previous data for set ${index + 1}`
              : `Copy previous ${prevLabel} for set ${index + 1}`
          }
          className="touch-target text-left px-1.5 py-1 rounded-lg text-xs text-muted-foreground hover:text-foreground disabled:opacity-50 truncate tabular-nums"
        >
          {prevLabel}
        </button>

        {/* WEIGHT */}
        {set.sides ? (
          <div className="flex flex-col gap-1">
            {(['L', 'R'] as const).map((side) => (
              <button
                key={side}
                type="button"
                onClick={() => onEditField('weightKg', side)}
                aria-label={`Set ${index + 1} ${side} weight`}
                className="touch-target liquid-input-well h-8 px-1 rounded-lg text-xs font-semibold tabular-nums text-foreground truncate"
              >
                {side}:{formatWeightNumber(set.sides?.[side].weightKg, unit, bodyweightMode)}
              </button>
            ))}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onEditField('weightKg')}
            aria-label={`Set ${index + 1} weight`}
            className={`touch-target liquid-input-well h-9 rounded-md text-sm font-semibold tabular-nums ${
              bodyweightMode === 'bodyweight' && (set.weightKg == null || set.weightKg <= 0)
                ? 'text-muted-foreground'
                : 'text-foreground'
            }`}
          >
            {formatWeightNumber(set.weightKg, unit, bodyweightMode)}
          </button>
        )}

        {/* REPS */}
        {set.sides ? (
          <div className="flex flex-col gap-1">
            {(['L', 'R'] as const).map((side) => (
              <button
                key={side}
                type="button"
                onClick={() => onEditField('reps', side)}
                aria-label={`Set ${index + 1} ${side} reps`}
                className="touch-target liquid-input-well h-8 rounded-lg text-xs font-semibold tabular-nums text-foreground"
              >
                {set.sides?.[side].reps ?? '—'}
              </button>
            ))}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onEditField('reps')}
            aria-label={`Set ${index + 1} reps`}
            className="touch-target liquid-input-well h-9 rounded-md text-sm font-semibold tabular-nums text-foreground"
          >
            {set.reps === null || set.reps === undefined ? '—' : set.reps}
          </button>
        )}

        {/* Optional Effort (RIR / RPE) */}
        {showEffort ? (
          <button
            type="button"
            onClick={() => onEditField('rir')}
            aria-label={`Set ${index + 1} ${effortScale.toUpperCase()}`}
            className="touch-target liquid-input-well h-9 rounded-md text-xs font-medium tabular-nums text-muted-foreground"
          >
            {effortDisplay}
          </button>
        ) : null}

        {/* Done Checkmark (or L/R Unilateral Pills) */}
        {set.sides ? (
          <div className="flex flex-col gap-1">
            {(['L', 'R'] as const).map((side) => {
              const sideDone = Boolean(set.sides?.[side].done);
              return (
                <motion.button
                  key={side}
                  type="button"
                  whileTap={skipMotion ? undefined : { scale: 0.91 }}
                  transition={SPRING_SNAPPY}
                  onClick={() => {
                    triggerHaptic(8);
                    if (!sideDone) triggerCompletionDetent();
                    onToggleDone(side);
                  }}
                  aria-label={`Complete set ${index + 1} side ${side}`}
                  aria-pressed={sideDone}
                  className={`touch-target h-8 w-full rounded-md text-[11px] font-bold transition-colors duration-150 ${
                    sideDone
                      ? 'bg-emerald text-primary-foreground'
                      : set.halfDone
                        ? 'liquid-pill-primary'
                        : 'liquid-pill-glass text-muted-foreground'
                  }`}
                >
                  {side}
                </motion.button>
              );
            })}
          </div>
        ) : (
          <motion.button
            type="button"
            whileTap={skipMotion ? undefined : { scale: 0.91 }}
            transition={SPRING_SNAPPY}
            onClick={() => {
              triggerHaptic(8);
              if (!set.done) triggerCompletionDetent();
              onToggleDone();
            }}
            aria-label={`Complete set ${index + 1}`}
            aria-pressed={set.done}
            className={`touch-target h-9 w-full rounded-md border inline-flex items-center justify-center transition-[background-color,border-color,color] duration-150 [transition-timing-function:var(--ease-out-expo)] ${
              set.done
                ? 'bg-emerald border-emerald text-primary-foreground'
                : 'bg-card border-border text-muted-foreground hover:bg-surface-elevated hover:border-border-focus hover:text-foreground'
            }`}
          >
            <motion.svg
              viewBox="0 0 16 16"
              fill="none"
              aria-hidden="true"
              className="w-4 h-4"
              animate={skipMotion ? undefined : { scale: set.done ? [0.88, 1.06, 1] : 1 }}
              transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
            >
              <motion.path
                d="M3.2 8.4L6.4 11.6L12.8 4.8"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
                animate={
                  lockPulseKey > 0 && !skipMotion
                    ? { pathLength: [0.001, 1] }
                    : { pathLength: 1 }
                }
                transition={{ duration: 0.19, ease: EASE_OUT_EXPO }}
              />
            </motion.svg>
          </motion.button>
        )}

        {lockPulseKey > 0 ? (
          <span
            key={lockPulseKey}
            aria-hidden="true"
            onAnimationEnd={() => setLockPulseKey(0)}
            className="set-lock-sweep pointer-events-none absolute inset-0 rounded-lg"
          />
        ) : null}
      </div>

      {/* Quick SET Popover */}
      <AnimatePresence>
        {menuOpen ? (
          <motion.div
            variants={POPOVER_VARIANTS}
            initial={isTestEnvironment() ? false : 'hidden'}
            animate="visible"
            exit={isTestEnvironment() ? undefined : 'hidden'}
            className="bg-surface-sub border border-border rounded-lg p-2 flex flex-wrap items-center gap-1.5 text-xs"
          >
          <button
            type="button"
            onClick={() => { onChangeKind('work', 'normal'); setMenuOpen(false); }}
            className="touch-target px-2.5 py-1.5 rounded-md liquid-pill-glass"
          >
            Normal
          </button>
          <button
            type="button"
            onClick={() => { onChangeKind('warmup', 'normal'); setMenuOpen(false); }}
            className="touch-target px-2.5 py-1.5 rounded-md liquid-pill-glass text-amber"
          >
            Warmup (W)
          </button>
          {showIntensifiers ? (
            <>
              <button
                type="button"
                onClick={() => { onChangeKind('work', 'drop'); setMenuOpen(false); }}
                className="touch-target px-2.5 py-1.5 rounded-md liquid-pill-glass text-cobalt"
              >
                Drop (D)
              </button>
              <button
                type="button"
                onClick={() => { onChangeKind('work', 'failure'); setMenuOpen(false); }}
                className="touch-target px-2.5 py-1.5 rounded-md liquid-pill-glass text-coral"
              >
                Failure (F)
              </button>
              <button
                type="button"
                onClick={() => { onChangeKind('work', 'restPause'); setMenuOpen(false); }}
                className="touch-target px-2.5 py-1.5 rounded-md liquid-pill-glass text-violet"
              >
                Rest-Pause (RP)
              </button>
              <button
                type="button"
                onClick={() => { onChangeKind('work', 'cluster'); setMenuOpen(false); }}
                className="touch-target px-2.5 py-1.5 rounded-md liquid-pill-glass text-violet"
              >
                Cluster (C)
              </button>
            </>
          ) : null}
          <span className="flex-1" />
          <button
            type="button"
            aria-label="Duplicate set"
            onClick={() => { onDuplicate(); setMenuOpen(false); }}
            className="touch-target w-9 h-9 rounded-md liquid-pill-glass inline-flex items-center justify-center"
          >
            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={index === 0}
            aria-label="Move set up"
            onClick={() => { onMove(-1); setMenuOpen(false); }}
            className="touch-target w-9 h-9 rounded-md liquid-pill-glass inline-flex items-center justify-center disabled:opacity-40"
          >
            <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={index === totalSets - 1}
            aria-label="Move set down"
            onClick={() => { onMove(1); setMenuOpen(false); }}
            className="touch-target w-9 h-9 rounded-md liquid-pill-glass inline-flex items-center justify-center disabled:opacity-40"
          >
            <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Delete set"
            onClick={() => { onDelete(); setMenuOpen(false); }}
            className="touch-target w-9 h-9 rounded-md liquid-pill-glass inline-flex items-center justify-center text-coral"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </motion.div>
      ) : null}
      </AnimatePresence>
    </div>
  );
}
