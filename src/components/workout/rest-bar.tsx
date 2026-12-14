'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { SkipForward, Timer } from 'lucide-react';
import { useTimerStore } from '@/lib/pwa/timer-store';
import { playRestChime } from '@/lib/pwa/sound';
import {
  FLOATING_BAR_VARIANTS,
  isTestEnvironment,
  usePrefersReducedMotion,
} from '@/lib/motion';

export function formatClockMs(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatOvertimeMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export interface RestBarProps {
  respectSilentSwitch?: boolean;
  onAdjustTimer?: (endsAt: number, durationSec: number) => void;
  onClearTimer?: () => void;
}

export function RestBar({
  respectSilentSwitch = true,
  onAdjustTimer,
  onClearTimer,
}: RestBarProps) {
  const mode = useTimerStore((s) => s.mode);
  const endsAt = useTimerStore((s) => s.endsAt);
  const durationSec = useTimerStore((s) => s.durationSec);
  const label = useTimerStore((s) => s.label);
  const adjustTimer = useTimerStore((s) => s.adjustTimer);
  const skipTimer = useTimerStore((s) => s.skipTimer);
  const evaluateTick = useTimerStore((s) => s.evaluateTick);

  const [tick, setTick] = useState({ remainingMs: 0, overtimeMs: 0, expired: false });
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const reducedMotion = usePrefersReducedMotion();

  useEffect(() => {
    if (mode === 'idle' || endsAt === null) return;

    const run = () => {
      const res = evaluateTick(Date.now());
      setTick({
        remainingMs: res.remainingMs,
        overtimeMs: res.overtimeMs,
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

  const progressPct = tick.expired
    ? 100
    : Math.min(
        100,
        Math.max(0, ((durationSec * 1000 - tick.remainingMs) / Math.max(1, durationSec * 1000)) * 100),
      );

  const handleAdjust = (deltaSec: number) => {
    adjustTimer(deltaSec);
    const next = useTimerStore.getState();
    if (next.endsAt !== null) {
      onAdjustTimer?.(next.endsAt, next.durationSec);
    }
  };

  const handleSkip = () => {
    skipTimer();
    onClearTimer?.();
  };

  return (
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
            <div className="flex items-center gap-2">
              <Timer
                className={`w-4 h-4 transition-colors duration-200 ${
                  tick.expired ? 'text-amber live-dot-pulse' : 'text-cobalt'
                }`}
                aria-hidden="true"
              />
              <span className="text-xs font-medium text-muted-foreground">{label}</span>
              <span
                className={`text-lg font-bold tabular-nums transition-colors duration-200 ${
                  tick.expired ? 'text-amber' : 'text-foreground'
                }`}
              >
                {tick.expired ? `+${formatOvertimeMs(tick.overtimeMs)}` : formatClockMs(tick.remainingMs)}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleAdjust(-15)}
                className="touch-target px-3 py-1.5 rounded-lg liquid-pill-glass text-xs font-semibold tabular-nums"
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
              } ${tick.expired ? 'bg-amber' : 'bg-cobalt'}`}
              style={{ transform: `scaleX(${(progressPct / 100).toFixed(4)})` }}
            />
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
