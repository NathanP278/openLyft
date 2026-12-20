'use client';

import React, { useId, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Timer, X } from 'lucide-react';
import { useDialogA11y } from '@/lib/a11y/use-dialog-a11y';
import {
  OVERLAY_BACKDROP_VARIANTS,
  SHEET_PANEL_VARIANTS,
  isTestEnvironment,
} from '@/lib/motion';

const REST_PRESETS: ReadonlyArray<{ label: string; sec: number }> = [
  { label: '30s', sec: 30 },
  { label: '45s', sec: 45 },
  { label: '60s', sec: 60 },
  { label: '90s', sec: 90 },
  { label: '2m', sec: 120 },
  { label: '3m', sec: 180 },
  { label: '5m', sec: 300 },
];

export interface RestDurationPickerProps {
  open: boolean;
  title?: string;
  valueSec: number | null;
  allowOff?: boolean;
  zIndexClass?: string;
  onSelect: (nextSec: number) => void;
  onClose: () => void;
}

function RestDurationPickerContent({
  title = 'Rest Timer',
  valueSec,
  allowOff = false,
  zIndexClass = 'z-50',
  onSelect,
  onClose,
}: Omit<RestDurationPickerProps, 'open'>): React.ReactElement {
  const titleId = useId();
  const minInputId = useId();
  const secInputId = useId();
  const dialogRef = useDialogA11y(true, onClose);

  const initialSec = valueSec !== null && valueSec > 0 ? Math.round(valueSec) : 0;
  const [minutesInput, setMinutesInput] = useState(() => String(Math.floor(initialSec / 60)));
  const [secondsInput, setSecondsInput] = useState(() => String(initialSec % 60));

  const presets = allowOff
    ? [{ label: 'Off', sec: 0 }, ...REST_PRESETS]
    : REST_PRESETS;

  const parsedMin = Math.max(0, Number.parseInt(minutesInput, 10) || 0);
  const parsedSec = Math.max(0, Number.parseInt(secondsInput, 10) || 0);
  const customTotalSec = Math.min(3600, parsedMin * 60 + parsedSec);
  const canApply = allowOff ? customTotalSec >= 0 : customTotalSec > 0;

  const handlePresetClick = (sec: number) => {
    onSelect(sec);
    onClose();
  };

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canApply) return;
    onSelect(customTotalSec);
    onClose();
  };

  const skipMotion = isTestEnvironment();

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
        className="surface-elevated-sheet overscroll-contain w-full sm:max-w-sm rounded-t-2xl sm:rounded-xl p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Timer className="w-4 h-4 text-cobalt shrink-0" aria-hidden="true" />
            <h2 id={titleId} className="text-base font-bold text-foreground">
              {title}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close rest duration picker"
            onClick={onClose}
            className="touch-target w-9 h-9 rounded-lg liquid-pill-glass inline-flex items-center justify-center text-foreground"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-4 gap-2">
          {presets.map((preset) => {
            const isSelected =
              preset.sec === 0
                ? valueSec === 0 || valueSec === null
                : valueSec === preset.sec;
            return (
              <button
                key={preset.label}
                type="button"
                aria-pressed={isSelected}
                onClick={() => handlePresetClick(preset.sec)}
                className={`touch-target py-2.5 px-2 rounded-lg text-xs font-semibold tabular-nums transition-colors ${
                  isSelected
                    ? 'liquid-pill-primary'
                    : 'liquid-pill-glass text-foreground'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <form noValidate onSubmit={handleApply} className="border-t border-border pt-4 space-y-3">
          <p className="text-xs font-medium text-muted-foreground">Custom duration</p>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label
                htmlFor={minInputId}
                className="block text-[11px] font-medium text-muted-foreground"
              >
                Minutes
              </label>
              <input
                id={minInputId}
                type="number"
                inputMode="numeric"
                min={0}
                max={60}
                value={minutesInput}
                onChange={(e) => setMinutesInput(e.target.value)}
                className="liquid-input-well w-full h-10 rounded-lg px-3 text-sm font-semibold tabular-nums text-foreground"
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor={secInputId}
                className="block text-[11px] font-medium text-muted-foreground"
              >
                Seconds
              </label>
              <input
                id={secInputId}
                type="number"
                inputMode="numeric"
                min={0}
                max={59}
                value={secondsInput}
                onChange={(e) => setSecondsInput(e.target.value)}
                className="liquid-input-well w-full h-10 rounded-lg px-3 text-sm font-semibold tabular-nums text-foreground"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={!canApply}
            className="touch-target w-full h-10 rounded-lg liquid-pill-primary text-xs font-semibold disabled:opacity-40"
          >
            Apply
          </button>
        </form>
      </motion.div>
    </motion.div>
  );
}

export function RestDurationPicker({
  open,
  title,
  valueSec,
  allowOff,
  zIndexClass,
  onSelect,
  onClose,
}: RestDurationPickerProps): React.ReactElement {
  return (
    <AnimatePresence>
      {open ? (
        <RestDurationPickerContent
          key="rest-duration-picker"
          title={title}
          valueSec={valueSec}
          allowOff={allowOff}
          zIndexClass={zIndexClass}
          onSelect={onSelect}
          onClose={onClose}
        />
      ) : null}
    </AnimatePresence>
  );
}

export default RestDurationPicker;
