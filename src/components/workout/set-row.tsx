'use client';

import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowDown, ArrowUp, Check, Copy, Trash2 } from 'lucide-react';
import { kgToLb, round2, type WeightUnit } from '@/lib/units';
import {
  DURATION_EXIT,
  EASE_EXPRESSIVE,
  SPRING_SNAPPY,
  isTestEnvironment,
  triggerHaptic,
} from '@/lib/motion';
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

function formatWeightNumber(kg: number | null | undefined, unit: WeightUnit): string {
  if (kg === null || kg === undefined) return '—';
  return String(round2(unit === 'lb' ? kgToLb(kg) : kg));
}

export function SetRow({
  set,
  index,
  workingIndex,
  totalSets,
  unit,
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

  const prevLabel =
    prevHint && (prevHint.weightKg != null || prevHint.reps != null)
      ? `${prevHint.weightKg != null ? `${formatWeightNumber(prevHint.weightKg, unit)} ${unit}` : 'BW'} × ${prevHint.reps ?? '—'}`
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
        className={`grid items-center gap-1 sm:gap-1.5 rounded-2xl px-1.5 sm:px-2 py-1.5 transition-colors ${
          showEffort
            ? 'grid-cols-[38px_minmax(48px,1fr)_64px_52px_42px_40px] sm:grid-cols-[40px_1fr_72px_58px_46px_44px]'
            : 'grid-cols-[38px_minmax(64px,1fr)_72px_60px_42px] sm:grid-cols-[40px_1fr_76px_64px_44px]'
        } ${set.done ? 'bg-emerald/12 border border-emerald/25' : 'bg-surface-sub/40 border border-transparent'}`}
      >
        {/* SET Badge */}
        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          aria-expanded={menuOpen}
          aria-label={`Set ${index + 1} options`}
          className={`touch-target h-9 w-9 rounded-xl liquid-pill-glass text-xs font-bold tabular-nums ${badgeTone}`}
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
                className="touch-target liquid-input-well h-8 rounded-lg text-xs font-semibold tabular-nums text-foreground"
              >
                {side}:{formatWeightNumber(set.sides?.[side].weightKg, unit)}
              </button>
            ))}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onEditField('weightKg')}
            aria-label={`Set ${index + 1} weight`}
            className="touch-target liquid-input-well h-9 rounded-xl text-sm font-semibold tabular-nums text-foreground"
          >
            {formatWeightNumber(set.weightKg, unit)}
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
            className="touch-target liquid-input-well h-9 rounded-xl text-sm font-semibold tabular-nums text-foreground"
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
            className="touch-target liquid-input-well h-9 rounded-xl text-xs font-medium tabular-nums text-muted-foreground"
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
                <button
                  key={side}
                  type="button"
                  onClick={() => onToggleDone(side)}
                  aria-label={`Complete set ${index + 1} side ${side}`}
                  aria-pressed={sideDone}
                  className={`touch-target h-8 w-10 rounded-lg text-[11px] font-bold transition-colors ${
                    sideDone
                      ? 'bg-emerald text-[#0b130f]'
                      : set.halfDone
                        ? 'liquid-pill-primary'
                        : 'liquid-pill-glass text-muted-foreground'
                  }`}
                >
                  {side}
                </button>
              );
            })}
          </div>
        ) : (
          <motion.button
            type="button"
            whileTap={isTestEnvironment() ? undefined : { scale: 0.9 }}
            transition={SPRING_SNAPPY}
            onClick={() => {
              triggerHaptic(8);
              onToggleDone();
            }}
            aria-label={`Complete set ${index + 1}`}
            aria-pressed={set.done}
            className={`touch-target h-9 w-10 rounded-xl inline-flex items-center justify-center transition-colors ${
              set.done
                ? 'bg-emerald text-[#0b130f]'
                : 'liquid-pill-glass text-muted-foreground hover:text-foreground'
            }`}
          >
            <motion.span
              key={set.done ? 'done' : 'idle'}
              initial={isTestEnvironment() ? false : { scale: set.done ? 0.65 : 1 }}
              animate={{ scale: 1 }}
              transition={SPRING_SNAPPY}
              className="inline-flex items-center justify-center"
            >
              <Check className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
            </motion.span>
          </motion.button>
        )}
      </div>

      {/* Quick SET Popover */}
      <AnimatePresence>
        {menuOpen ? (
          <motion.div
            initial={isTestEnvironment() ? false : { opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={isTestEnvironment() ? undefined : { opacity: 0, y: -4 }}
            transition={{ duration: DURATION_EXIT, ease: EASE_EXPRESSIVE }}
            className="surface-glass-card rounded-2xl p-2.5 flex flex-wrap items-center gap-1.5 text-xs"
          >
          <button
            type="button"
            onClick={() => { onChangeKind('work', 'normal'); setMenuOpen(false); }}
            className="touch-target px-3 py-1.5 rounded-full liquid-pill-glass"
          >
            Normal
          </button>
          <button
            type="button"
            onClick={() => { onChangeKind('warmup', 'normal'); setMenuOpen(false); }}
            className="touch-target px-3 py-1.5 rounded-full liquid-pill-glass text-amber"
          >
            Warmup (W)
          </button>
          {showIntensifiers ? (
            <>
              <button
                type="button"
                onClick={() => { onChangeKind('work', 'drop'); setMenuOpen(false); }}
                className="touch-target px-3 py-1.5 rounded-full liquid-pill-glass text-cobalt"
              >
                Drop (D)
              </button>
              <button
                type="button"
                onClick={() => { onChangeKind('work', 'failure'); setMenuOpen(false); }}
                className="touch-target px-3 py-1.5 rounded-full liquid-pill-glass text-coral"
              >
                Failure (F)
              </button>
              <button
                type="button"
                onClick={() => { onChangeKind('work', 'restPause'); setMenuOpen(false); }}
                className="touch-target px-3 py-1.5 rounded-full liquid-pill-glass text-violet"
              >
                Rest-Pause (RP)
              </button>
              <button
                type="button"
                onClick={() => { onChangeKind('work', 'cluster'); setMenuOpen(false); }}
                className="touch-target px-3 py-1.5 rounded-full liquid-pill-glass text-violet"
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
            className="touch-target w-8 h-8 rounded-full liquid-pill-glass inline-flex items-center justify-center"
          >
            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={index === 0}
            aria-label="Move set up"
            onClick={() => { onMove(-1); setMenuOpen(false); }}
            className="touch-target w-8 h-8 rounded-full liquid-pill-glass inline-flex items-center justify-center disabled:opacity-40"
          >
            <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={index === totalSets - 1}
            aria-label="Move set down"
            onClick={() => { onMove(1); setMenuOpen(false); }}
            className="touch-target w-8 h-8 rounded-full liquid-pill-glass inline-flex items-center justify-center disabled:opacity-40"
          >
            <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Delete set"
            onClick={() => { onDelete(); setMenuOpen(false); }}
            className="touch-target w-8 h-8 rounded-full liquid-pill-glass inline-flex items-center justify-center text-coral"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </motion.div>
      ) : null}
      </AnimatePresence>
    </div>
  );
}
