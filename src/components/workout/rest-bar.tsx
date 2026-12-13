'use client';

import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { SkipForward, Timer } from 'lucide-react';
import { useTimerStore } from '@/lib/pwa/timer-store';
import { playRestChime } from '@/lib/pwa/sound';
import { SPRING_SHEET, isTestEnvironment } from '@/lib/motion';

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
          initial={isTestEnvironment() ? false : { opacity: 0, y: 24, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={isTestEnvironment() ? undefined : { opacity: 0, y: 20, scale: 0.97 }}
          transition={SPRING_SHEET}
          className="mobile-bottom-chrome fixed left-4 right-4 lg:left-[calc(232px+1rem)] bottom-[calc(1rem+env(safe-area-inset-bottom))] z-30 max-w-2xl mx-auto surface-floating-bar rounded-xl px-4 py-3 space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Timer
                className={`w-4 h-4 ${tick.expired ? 'text-amber' : 'text-cobalt'}`}
                aria-hidden="true"
              />
              <span className="text-xs font-medium text-muted-foreground">{label}</span>
              <span
                className={`text-lg font-bold tabular-nums ${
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
              className={`h-full w-full rounded-full origin-left transition-transform duration-200 motion-reduce:transition-none ${
                tick.expired ? 'bg-amber' : 'bg-cobalt'
              }`}
              style={{ transform: `scaleX(${progressPct / 100})` }}
            />
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
