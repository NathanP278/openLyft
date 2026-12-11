'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Lock } from 'lucide-react';
import { useTimerStore } from '@/lib/pwa/timer-store';
import { acquireWakeLock, releaseWakeLock } from '@/lib/pwa/wakelock';
import { formatClockMs } from '@/components/workout/rest-bar';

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
  const evaluateTick = useTimerStore((s) => s.evaluateTick);

  const [display, setDisplay] = useState('Ready');
  const [holdPct, setHoldPct] = useState(0);
  const holdTimerRef = useRef<number | null>(null);
  const holdStartRef = useRef<number>(0);

  useEffect(() => {
    if (!open) return;
    void acquireWakeLock('pocket-lock');
    return () => {
      void releaseWakeLock('pocket-lock');
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onUnlock();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onUnlock]);

  useEffect(() => {
    if (!open) return;
    const update = () => {
      if (mode === 'idle' || endsAt === null) {
        setDisplay('Ready');
        return;
      }
      const tick = evaluateTick(Date.now());
      setDisplay(
        tick.expired ? `+${formatClockMs(tick.overtimeMs)}` : formatClockMs(tick.remainingMs),
      );
    };
    update();
    const id = window.setInterval(update, 250);
    return () => window.clearInterval(id);
  }, [open, mode, endsAt, evaluateTick]);

  const stopHold = () => {
    if (holdTimerRef.current !== null) {
      window.clearInterval(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    setHoldPct(0);
  };

  const startHold = () => {
    stopHold();
    holdStartRef.current = Date.now();
    holdTimerRef.current = window.setInterval(() => {
      const elapsed = Date.now() - holdStartRef.current;
      const pct = Math.min(100, Math.round((elapsed / HOLD_UNLOCK_MS) * 100));
      setHoldPct(pct);
      if (elapsed >= HOLD_UNLOCK_MS) {
        stopHold();
        onUnlock();
      }
    }, 40);
  };

  useEffect(() => stopHold, []);

  if (!open) return null;

  return (
    <div
      data-testid="oled-pocket-lock"
      role="dialog"
      aria-modal="true"
      aria-label="OLED Pocket Lock"
      className="fixed inset-0 z-50 bg-black text-white flex flex-col items-center justify-between px-6 py-14 select-none"
    >
      <div className="flex items-center gap-2 text-xs font-medium text-neutral-400">
        <Lock className="w-3.5 h-3.5" aria-hidden="true" />
        <span>OLED Pocket Lock</span>
      </div>

      <div className="text-center space-y-4">
        <p className="text-xs uppercase tracking-widest text-neutral-500">
          {mode === 'idle' ? 'Next Set' : label}
        </p>
        <p className="text-7xl font-bold tracking-tight tabular-nums text-white">
          {display}
        </p>
        <p className="text-sm text-neutral-400 max-w-xs mx-auto">
          {nextSetSummary}
        </p>
      </div>

      <button
        type="button"
        onPointerDown={startHold}
        onPointerUp={stopHold}
        onPointerLeave={stopHold}
        onPointerCancel={stopHold}
        className="relative overflow-hidden touch-target px-8 py-4 rounded-full border border-neutral-800 bg-neutral-950 text-sm font-semibold text-neutral-200"
      >
        <span
          aria-hidden="true"
          className="absolute inset-y-0 left-0 bg-cobalt/40 transition-[width] duration-75"
          style={{ width: `${holdPct}%` }}
        />
        <span className="relative z-10">Hold to Unlock</span>
      </button>
    </div>
  );
}
