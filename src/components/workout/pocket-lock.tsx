'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Lock } from 'lucide-react';
import { getTimerSnapshot, useTimerStore } from '@/lib/pwa/timer-store';
import { acquireWakeLock, releaseWakeLock } from '@/lib/pwa/wakelock';
import { formatClockMs, formatOvertimeMs } from '@/components/workout/rest-bar';
import { useDialogA11y } from '@/lib/a11y/use-dialog-a11y';
import {
  EASE_EXIT,
  EASE_OUT_EXPO,
  isTestEnvironment,
  triggerHaptic,
} from '@/lib/motion';

const HOLD_UNLOCK_MS = 800;

export interface PocketLockProps {
  open: boolean;
  nextSetSummary: string;
  onUnlock: () => void;
}

export function PocketLock({ open, nextSetSummary, onUnlock }: PocketLockProps) {
  const mode = useTimerStore((s) => s.mode);
  const endsAt = useTimerStore((s) => s.endsAt);
  const label = useTimerStore((s) => s.label);

  const [display, setDisplay] = useState('Ready');
  const [holdPct, setHoldPct] = useState(0);
  const holdTimerRef = useRef<number | null>(null);
  const holdRafRef = useRef<number | null>(null);
  const holdStartRef = useRef<number>(0);
  const fillBarRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!open) return;
    void acquireWakeLock('pocket-lock');
    return () => {
      void releaseWakeLock('pocket-lock');
    };
  }, [open]);

  const dialogRef = useDialogA11y(open, onUnlock);

  useEffect(() => {
    if (!open) return;
    const update = () => {
      if (mode === 'idle' || endsAt === null) {
        setDisplay('Ready');
        return;
      }
      const snap = getTimerSnapshot({ mode, endsAt }, Date.now());
      setDisplay(
        snap.expired ? `+${formatOvertimeMs(snap.overtimeMs)}` : formatClockMs(snap.remainingMs),
      );
    };
    update();
    const id = window.setInterval(update, 250);
    return () => window.clearInterval(id);
  }, [open, mode, endsAt]);

  const stopHold = () => {
    if (holdTimerRef.current !== null) {
      window.clearInterval(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (holdRafRef.current !== null) {
      window.cancelAnimationFrame(holdRafRef.current);
      holdRafRef.current = null;
    }
    if (fillBarRef.current) {
      fillBarRef.current.style.transform = 'scaleX(0)';
    }
    setHoldPct(0);
  };

  const startHold = () => {
    stopHold();
    holdStartRef.current = Date.now();
    if (isTestEnvironment()) {
      holdTimerRef.current = window.setInterval(() => {
        const elapsed = Date.now() - holdStartRef.current;
        const pct = Math.min(100, Math.round((elapsed / HOLD_UNLOCK_MS) * 100));
        setHoldPct(pct);
        if (elapsed >= HOLD_UNLOCK_MS) {
          stopHold();
          onUnlock();
        }
      }, 40);
      return;
    }

    const step = () => {
      const elapsed = Date.now() - holdStartRef.current;
      const ratio = Math.min(1, elapsed / HOLD_UNLOCK_MS);
      if (fillBarRef.current) {
        fillBarRef.current.style.transform = `scaleX(${ratio.toFixed(4)})`;
      }
      if (elapsed >= HOLD_UNLOCK_MS) {
        triggerHaptic(14);
        stopHold();
        onUnlock();
        return;
      }
      holdRafRef.current = window.requestAnimationFrame(step);
    };
    holdRafRef.current = window.requestAnimationFrame(step);
  };

  useEffect(() => stopHold, []);

  const skipMotion = isTestEnvironment();

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          key="oled-pocket-lock"
          ref={dialogRef}
          tabIndex={-1}
          data-testid="oled-pocket-lock"
          role="dialog"
          aria-modal="true"
          aria-label="OLED Pocket Lock"
          initial={skipMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: 0.22, ease: EASE_OUT_EXPO } }}
          exit={skipMotion ? undefined : { opacity: 0, transition: { duration: 0.14, ease: EASE_EXIT } }}
          className="fixed inset-0 z-50 bg-black text-white flex flex-col items-center justify-between px-6 py-14 select-none"
        >
          <div className="flex items-center gap-2 text-xs font-medium text-neutral-400">
            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            <span>OLED Pocket Lock</span>
          </div>

          <div className="text-center space-y-4">
            <p className="text-xs uppercase tracking-widest text-neutral-400">
              {mode === 'idle' ? 'Next Set' : label}
            </p>
            <p className="text-7xl font-bold tracking-tight tabular-nums text-white">
              {display}
            </p>
            <p className="text-sm text-neutral-300 max-w-xs mx-auto">
              {nextSetSummary}
            </p>
          </div>

          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onPointerDown={startHold}
              onPointerUp={stopHold}
              onPointerLeave={stopHold}
              onPointerCancel={stopHold}
              onBlur={stopHold}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  stopHold();
                  onUnlock();
                }
              }}
              style={{ touchAction: 'none' }}
              className="relative overflow-hidden touch-target px-8 py-4 rounded-full border border-neutral-700 bg-neutral-950 text-sm font-semibold text-neutral-100"
            >
              <span
                ref={fillBarRef}
                aria-hidden="true"
                className="absolute inset-0 origin-left bg-cobalt/40"
                style={{ transform: `scaleX(${holdPct / 100})` }}
              />
              <span className="relative z-10">Hold to Unlock</span>
            </button>
            <p className="text-[11px] text-neutral-400">Or press Escape / Enter to unlock</p>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
