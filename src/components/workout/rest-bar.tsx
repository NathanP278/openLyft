'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Pencil, SkipForward, Timer } from 'lucide-react';
import { useTimerStore } from '@/lib/pwa/timer-store';
import { playRestChime, unlockAudio } from '@/lib/pwa/sound';
import { RestDurationPicker } from '@/components/workout/rest-duration-picker';
import {
  FLOATING_BAR_VARIANTS,
  isTestEnvironment,
  usePrefersReducedMotion,
} from '@/lib/motion';

const AUTO_CLEAR_EXPIRED_MS = 1800;

export function formatClockMs(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export interface RestBarProps {
  respectSilentSwitch?: boolean;
  onAdjustTimer?: (endsAt: number, durationSec: number, mode: 'rest' | 'hold') => void;
  onClearTimer?: () => void;
}

export function RestBar({
  respectSilentSwitch = false,
  onAdjustTimer,
  onClearTimer,
}: RestBarProps) {
  const mode = useTimerStore((s) => s.mode);
  const endsAt = useTimerStore((s) => s.endsAt);
  const durationSec = useTimerStore((s) => s.durationSec);
  const label = useTimerStore((s) => s.label);
  const setTimerDuration = useTimerStore((s) => s.setTimerDuration);
  const adjustTimer = useTimerStore((s) => s.adjustTimer);
  const skipTimer = useTimerStore((s) => s.skipTimer);
  const evaluateTick = useTimerStore((s) => s.evaluateTick);

  const [tick, setTick] = useState<{
    endsAt: number | null;
    remainingMs: number;
    expired: boolean;
  }>({ endsAt: null, remainingMs: 0, expired: false });
  const [pickerForEndsAt, setPickerForEndsAt] = useState<number | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const onClearTimerRef = useRef(onClearTimer);
  const reducedMotion = usePrefersReducedMotion();

  useEffect(() => {
    onClearTimerRef.current = onClearTimer;
  }, [onClearTimer]);

  useEffect(() => {
    if (mode === 'idle' || endsAt === null) return;

    const run = () => {
      const res = evaluateTick(Date.now());
      setTick({
        endsAt,
        remainingMs: res.remainingMs,
        expired: res.expired,
      });
      if (res.shouldChime) {
        playRestChime({ respectSilentSwitch });
      }
    };

    run();
    const id = window.setInterval(run, 250);
    window.addEventListener('focus', run);
    document.addEventListener('visibilitychange', run);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('focus', run);
      document.removeEventListener('visibilitychange', run);
    };
  }, [mode, endsAt, evaluateTick, respectSilentSwitch]);

  const isActive = mode !== 'idle' && endsAt !== null;
  const pickerOpen = isActive && pickerForEndsAt !== null && pickerForEndsAt === endsAt;
  const liveRemainingMs = tick.endsAt === endsAt ? tick.remainingMs : durationSec * 1000;
  const isExpired = isActive && tick.endsAt === endsAt && tick.expired;

  useEffect(() => {
    if (!isActive || !isExpired || pickerOpen) return;
    const id = window.setTimeout(() => {
      skipTimer();
      onClearTimerRef.current?.();
    }, AUTO_CLEAR_EXPIRED_MS);
    return () => window.clearTimeout(id);
  }, [isActive, isExpired, endsAt, pickerOpen, skipTimer]);

  // Drive the visual progress sweep at 60fps directly on the compositor thread
  // without causing 60Hz React re-renders (pauses when hidden or reduced-motion).
  useEffect(() => {
    if (!isActive || endsAt === null || reducedMotion || isTestEnvironment()) return;
    let rafId = 0;
    const totalMs = Math.max(1, durationSec * 1000);

    const step = () => {
      if (document.visibilityState === 'visible' && progressBarRef.current) {
        const remaining = Math.max(0, endsAt - Date.now());
        const ratio = Math.min(1, Math.max(0, (totalMs - remaining) / totalMs));
        progressBarRef.current.style.transform = `scaleX(${ratio.toFixed(4)})`;
        if (remaining > 0) {
          rafId = window.requestAnimationFrame(step);
        }
      }
    };

    rafId = window.requestAnimationFrame(step);
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        window.cancelAnimationFrame(rafId);
        rafId = window.requestAnimationFrame(step);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [isActive, endsAt, durationSec, reducedMotion]);

  const progressPct = isExpired
    ? 100
    : Math.min(
        100,
        Math.max(0, ((durationSec * 1000 - liveRemainingMs) / Math.max(1, durationSec * 1000)) * 100),
      );

  const handleAdjust = (deltaSec: number) => {
    if (deltaSec < 0 && isExpired) return;
    unlockAudio();
    adjustTimer(deltaSec);
    const next = useTimerStore.getState();
    if (next.endsAt !== null && next.mode !== 'idle') {
      onAdjustTimer?.(next.endsAt, next.durationSec, next.mode);
    }
  };

  const handleSelectDuration = (nextSec: number) => {
    if (nextSec <= 0) return;
    unlockAudio();
    setPickerForEndsAt(null);
    setTimerDuration(nextSec);
    const next = useTimerStore.getState();
    if (next.endsAt !== null && next.mode !== 'idle') {
      onAdjustTimer?.(next.endsAt, next.durationSec, next.mode);
    }
  };

  const handleSkip = () => {
    setPickerForEndsAt(null);
    skipTimer();
    onClearTimerRef.current?.();
  };

  const statusLabel = isExpired
    ? mode === 'hold'
      ? 'Hold complete'
      : 'Rest complete'
    : label;

  return (
    <>
      <AnimatePresence>
        {isActive ? (
          <motion.div
            key="rest-bar"
            data-testid="rest-bar"
            variants={FLOATING_BAR_VARIANTS}
            initial={isTestEnvironment() ? false : 'hidden'}
            animate="visible"
            exit={isTestEnvironment() ? undefined : 'hidden'}
            className="mobile-bottom-chrome fixed left-4 right-4 lg:left-[calc(232px+1rem)] bottom-[calc(1rem+env(safe-area-inset-bottom))] z-30 max-w-2xl mx-auto surface-floating-bar rounded-xl px-4 py-3 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Timer
                  className={`w-4 h-4 shrink-0 transition-colors duration-200 ${
                    isExpired ? 'text-emerald' : 'text-cobalt'
                  }`}
                  aria-hidden="true"
                />
                <span
                  className={`text-xs font-medium truncate ${
                    isExpired ? 'text-emerald font-semibold' : 'text-muted-foreground'
                  }`}
                >
                  {statusLabel}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    unlockAudio();
                    if (endsAt !== null) setPickerForEndsAt(endsAt);
                  }}
                  aria-label={mode === 'hold' ? 'Edit hold timer duration' : 'Edit rest timer duration'}
                  className={`touch-target inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-lg font-bold tabular-nums transition-colors duration-200 hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cobalt ${
                    isExpired ? 'text-emerald' : 'text-foreground'
                  }`}
                >
                  <span>{isExpired ? '0:00' : formatClockMs(liveRemainingMs)}</span>
                  <Pencil className="w-3 h-3 opacity-60 shrink-0" aria-hidden="true" />
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isExpired}
                  onClick={() => handleAdjust(-15)}
                  className="touch-target px-3 py-1.5 rounded-lg liquid-pill-glass text-xs font-semibold tabular-nums disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  -15s
                </button>
                <button
                  type="button"
                  onClick={() => handleAdjust(15)}
                  className="touch-target px-3 py-1.5 rounded-lg liquid-pill-glass text-xs font-semibold tabular-nums"
                >
                  +15s
                </button>
                <button
                  type="button"
                  onClick={handleSkip}
                  aria-label="Skip timer"
                  className="touch-target px-3 py-1.5 rounded-lg liquid-pill-primary text-xs font-semibold inline-flex items-center gap-1"
                >
                  <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Skip</span>
                </button>
              </div>
            </div>

            <div className="h-1 w-full rounded-full bg-[var(--surface-track)] overflow-hidden">
              <div
                ref={progressBarRef}
                className={`h-full w-full rounded-full origin-left transition-colors duration-200 ${
                  reducedMotion ? 'motion-reduce:transition-none' : ''
                } ${isExpired ? 'bg-emerald' : 'bg-cobalt'}`}
                style={{ transform: `scaleX(${(progressPct / 100).toFixed(4)})` }}
              />
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <RestDurationPicker
        open={pickerOpen}
        title={mode === 'hold' ? 'Edit Hold Timer' : 'Edit Rest Timer'}
        valueSec={durationSec > 0 ? durationSec : null}
        allowOff={false}
        onSelect={handleSelectDuration}
        onClose={() => setPickerForEndsAt(null)}
      />
    </>
  );
}
