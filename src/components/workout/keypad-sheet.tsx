'use client';

import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Delete, Minus, Plus, X } from 'lucide-react';
import { kgToLb, lbToKg, round2, type WeightUnit } from '@/lib/units';
import { parsePlateShorthand } from '@/lib/training/plates';
import { useDialogA11y } from '@/lib/a11y/use-dialog-a11y';
import {
  DURATION_EXIT,
  EASE_EXPRESSIVE,
  SPRING_SHEET,
  isTestEnvironment,
} from '@/lib/motion';

export interface KeypadSheetProps {
  open: boolean;
  label: string;
  mode: 'weight' | 'reps' | 'rir';
  initialValue: number | null;
  unit: WeightUnit;
  stepValuesKg?: number[];
  barKg?: number | null;
  onChangeUnit?: (nextUnit: WeightUnit) => void;
  onConfirm: (value: number | null) => void;
  onClose: () => void;
}

function formatInitial(
  value: number | null,
  mode: 'weight' | 'reps' | 'rir',
  unit: WeightUnit,
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '';
  if (mode === 'weight') {
    return String(round2(unit === 'lb' ? kgToLb(value) : value));
  }
  return String(value);
}

export function KeypadSheet(props: KeypadSheetProps) {
  return (
    <AnimatePresence>
      {props.open ? (
        <KeypadSheetInner
          key={`${props.label}-${props.mode}-${props.initialValue ?? 'empty'}`}
          {...props}
        />
      ) : null}
    </AnimatePresence>
  );
}

function KeypadSheetInner({
  label,
  mode,
  initialValue,
  unit,
  stepValuesKg,
  barKg,
  onChangeUnit,
  onConfirm,
  onClose,
}: KeypadSheetProps) {
  const [activeUnit, setActiveUnit] = useState<WeightUnit>(unit);
  const [raw, setRaw] = useState<string>(() =>
    formatInitial(initialValue, mode, unit),
  );

  const numericValue = raw === '' ? 0 : Number(raw);

  const handleToggleUnit = () => {
    const nextUnit: WeightUnit = activeUnit === 'kg' ? 'lb' : 'kg';
    if (raw !== '' && Number.isFinite(numericValue)) {
      const converted =
        nextUnit === 'lb' ? kgToLb(numericValue) : lbToKg(numericValue);
      setRaw(String(round2(converted)));
    }
    setActiveUnit(nextUnit);
    onChangeUnit?.(nextUnit);
  };

  const handleStep = (direction: -1 | 1) => {
    if (mode === 'weight' && stepValuesKg && stepValuesKg.length > 0) {
      const currentKg = activeUnit === 'lb' ? lbToKg(numericValue) : numericValue;
      const sorted = [...stepValuesKg].sort((a, b) => a - b);
      const nextKg =
        direction > 0
          ? (sorted.find((v) => v > currentKg + 0.01) ?? sorted[sorted.length - 1])
          : ([...sorted].reverse().find((v) => v < currentKg - 0.01) ?? sorted[0]);
      setRaw(String(round2(activeUnit === 'lb' ? kgToLb(nextKg) : nextKg)));
      return;
    }

    const step =
      mode === 'weight' ? (activeUnit === 'lb' ? 5 : 2.5) : mode === 'rir' ? 0.5 : 1;
    const next = Math.max(0, round2(numericValue + direction * step));
    setRaw(String(next));
  };

  const allowDecimal = mode === 'weight' || mode === 'rir';

  const appendKey = (key: string) => {
    if (key === '.' && (!allowDecimal || raw.includes('.'))) return;
    if (raw.length >= 6) return;
    setRaw((prev) => (prev === '0' && key !== '.' ? key : `${prev}${key}`));
  };

  const handleBackspace = () => {
    setRaw((prev) => prev.slice(0, -1));
  };

  const handleDone = () => {
    if (raw.trim() === '') {
      onConfirm(null);
      onClose();
      return;
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < 0) {
      onClose();
      return;
    }
    const canonical =
      mode === 'weight' && activeUnit === 'lb'
        ? round2(lbToKg(parsed))
        : round2(parsed);
    onConfirm(canonical);
    onClose();
  };

  const dialogRef = useDialogA11y(true, onClose);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        appendKey(e.key);
      } else if (e.key === '.' && allowDecimal) {
        e.preventDefault();
        appendKey('.');
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        handleDone();
      } else if (e.key === 'ArrowUp' || e.key === '+') {
        e.preventDefault();
        handleStep(1);
      } else if (e.key === 'ArrowDown' || e.key === '-') {
        e.preventDefault();
        handleStep(-1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={label}
      initial={isTestEnvironment() ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={isTestEnvironment() ? undefined : { opacity: 0 }}
      transition={{ duration: DURATION_EXIT, ease: EASE_EXPRESSIVE }}
      className="modal-viewport-overlay fixed inset-0 z-50 flex items-end justify-center bg-[var(--surface-scrim)]"
      onClick={onClose}
    >
      <motion.div
        ref={dialogRef}
        tabIndex={-1}
        initial={isTestEnvironment() ? false : { opacity: 0, y: 40 }}
        animate={{ opacity: 1, y: 0 }}
        exit={isTestEnvironment() ? undefined : { opacity: 0, y: 28 }}
        transition={SPRING_SHEET}
        className="surface-elevated-sheet w-full max-w-md rounded-t-2xl sm:rounded-xl p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {label}
          </span>
          <div className="flex items-center gap-1.5">
            {mode === 'weight' ? (
              <button
                type="button"
                onClick={handleToggleUnit}
                className="touch-target px-2.5 py-1 rounded-md liquid-pill-glass text-xs font-semibold uppercase text-cobalt"
              >
                {activeUnit}
              </button>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close keypad"
              className="touch-target w-8 h-8 rounded-lg liquid-pill-glass inline-flex items-center justify-center"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Display + Stepper */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Decrease value"
            onClick={() => handleStep(-1)}
            className="touch-target w-12 h-12 rounded-lg liquid-pill-glass inline-flex items-center justify-center"
          >
            <Minus className="w-5 h-5" aria-hidden="true" />
          </button>
          <div className="liquid-input-well flex-1 h-12 rounded-lg flex items-center justify-center text-2xl font-bold tabular-nums text-foreground">
            {raw === '' ? '0' : raw}
            {mode === 'weight' ? (
              <span className="ml-1.5 text-xs font-medium text-muted-foreground">
                {activeUnit}
              </span>
            ) : null}
          </div>
          <button
            type="button"
            aria-label="Increase value"
            onClick={() => handleStep(1)}
            className="touch-target w-12 h-12 rounded-lg liquid-pill-glass inline-flex items-center justify-center"
          >
            <Plus className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Optional plate-count shorthand quick pills (1p / 2p / 3p) */}
        {mode === 'weight' && barKg != null && barKg > 0 ? (
          <div className="flex items-center justify-center gap-1.5">
            {['1p', '2p', '3p'].map((code) => {
              const stdPlate = activeUnit === 'lb' ? 45 : 20;
              const barDisplay = activeUnit === 'lb' ? round2(kgToLb(barKg)) : barKg;
              const val = parsePlateShorthand(code, barDisplay, stdPlate);
              if (val === null) return null;
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => setRaw(String(val))}
                  className="px-2.5 py-1 rounded-md liquid-pill-glass text-[11px] font-semibold text-cobalt tabular-nums"
                >
                  {code} ({val})
                </button>
              );
            })}
          </div>
        ) : null}

        {/* 3x4 Numeric Keypad */}
        <div className="grid grid-cols-3 gap-2">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
            <button
              key={digit}
              type="button"
              onClick={() => appendKey(digit)}
              className="touch-target h-12 rounded-lg liquid-pill-glass text-lg font-semibold tabular-nums text-foreground"
            >
              {digit}
            </button>
          ))}
          <button
            type="button"
            disabled={!allowDecimal}
            onClick={() => appendKey('.')}
            className="touch-target h-12 rounded-lg liquid-pill-glass text-lg font-semibold disabled:opacity-30"
          >
            .
          </button>
          <button
            type="button"
            onClick={() => appendKey('0')}
            className="touch-target h-12 rounded-lg liquid-pill-glass text-lg font-semibold tabular-nums"
          >
            0
          </button>
          <button
            type="button"
            aria-label="Backspace"
            onClick={handleBackspace}
            className="touch-target h-12 rounded-lg liquid-pill-glass inline-flex items-center justify-center"
          >
            <Delete className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={() => setRaw('')}
            className="touch-target px-4 h-11 rounded-lg liquid-pill-glass text-xs font-medium text-muted-foreground"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={handleDone}
            className="touch-target flex-1 h-11 rounded-lg liquid-pill-primary text-sm font-semibold"
          >
            Done
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
