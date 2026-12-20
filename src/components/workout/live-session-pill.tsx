'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'motion/react';
import { Activity, ChevronRight } from 'lucide-react';
import { db } from '@/lib/db/openlyft-db';
import { computeActiveDurationSec } from '@/lib/workout/session-engine';
import { useTimerStore } from '@/lib/pwa/timer-store';
import { formatClockMs } from '@/components/workout/rest-bar';
import { FLOATING_BAR_VARIANTS, isTestEnvironment } from '@/lib/motion';

export function LiveSessionPill() {
  const pathname = usePathname() ?? '/';
  const isWorkoutRoute =
    pathname === '/workout' || pathname.startsWith('/workout/');
  const activeDraft = useLiveQuery(
    async () => (isWorkoutRoute ? undefined : db.activeWorkout.get('current')),
    [isWorkoutRoute],
  );
  const timerMode = useTimerStore((s) => s.mode);
  const timerEndsAt = useTimerStore((s) => s.endsAt);
  const timerIsSwitchSides = useTimerStore((s) => s.isSwitchSides);
  const hydrateFromDraft = useTimerStore((s) => s.hydrateFromDraft);

  const [nowMs, setNowMs] = useState(0);

  const visible = Boolean(activeDraft) && !isWorkoutRoute;

  useEffect(() => {
    if (!activeDraft) return;
    if (useTimerStore.getState().mode === 'idle' && (activeDraft.restEndsAt || activeDraft.holdEndsAt)) {
      hydrateFromDraft(activeDraft);
    }
  }, [activeDraft, hydrateFromDraft]);

  useEffect(() => {
    if (!visible) return;
    const tick = () => setNowMs(Date.now());
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [visible]);

  const elapsedSec =
    visible && activeDraft && nowMs > 0
      ? computeActiveDurationSec(activeDraft, nowMs).durationSec
      : 0;
  const elapsedMin = Math.floor(elapsedSec / 60);
  const elapsedRem = elapsedSec % 60;

  const timerPrefix =
    timerMode === 'hold' ? 'Hold' : timerIsSwitchSides ? 'Switch' : 'Rest';
  const timerDisplay =
    activeDraft
      ? timerMode !== 'idle' && timerEndsAt && nowMs > 0 && timerEndsAt > nowMs
        ? `${timerPrefix} ${formatClockMs(timerEndsAt - nowMs)}`
        : `${activeDraft.pausedAt ? 'Paused ' : ''}${elapsedMin}:${String(elapsedRem).padStart(2, '0')}`
      : '';

  return (
    <AnimatePresence>
      {visible && activeDraft ? (
        <motion.div
          key="live-session-pill"
          data-testid="live-session-pill"
          variants={FLOATING_BAR_VARIANTS}
          initial={isTestEnvironment() ? false : 'hidden'}
          animate="visible"
          exit={isTestEnvironment() ? undefined : 'hidden'}
          className="mobile-bottom-chrome fixed left-4 right-4 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] lg:hidden z-[35] flex justify-center pointer-events-none"
        >
          <Link
            href="/workout"
            className="pointer-events-auto touch-target tactile-press surface-floating-bar rounded-xl px-3.5 py-2.5 flex items-center gap-2.5 max-w-sm w-full"
          >
            <span
              className={`w-2.5 h-2.5 rounded-full bg-emerald shrink-0 ${
                activeDraft.pausedAt ? 'opacity-50' : 'live-dot-pulse'
              }`}
              aria-hidden="true"
            />
            <Activity className="w-4 h-4 text-cobalt shrink-0" aria-hidden="true" />
            <span className="text-xs font-semibold text-foreground truncate flex-1">
              {activeDraft.name}
            </span>
            <span className="text-xs font-bold tabular-nums text-cobalt shrink-0">
              {timerDisplay}
            </span>
            <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" aria-hidden="true" />
          </Link>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
