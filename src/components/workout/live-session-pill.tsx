'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { Activity, ChevronRight } from 'lucide-react';
import { db } from '@/lib/db/openlift-db';
import { useTimerStore } from '@/lib/pwa/timer-store';
import { formatClockMs } from '@/components/workout/rest-bar';

export function LiveSessionPill() {
  const pathname = usePathname() ?? '/';
  const activeDraft = useLiveQuery(() => db.activeWorkout.get('current'), []);
  const timerMode = useTimerStore((s) => s.mode);
  const timerEndsAt = useTimerStore((s) => s.endsAt);

  const [nowMs, setNowMs] = useState(0);

  const isWorkoutRoute =
    pathname === '/workout' || pathname.startsWith('/workout/');
  const visible = Boolean(activeDraft) && !isWorkoutRoute;

  useEffect(() => {
    if (!visible) return;
    const tick = () => setNowMs(Date.now());
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [visible]);

  if (!visible || !activeDraft) return null;

  const elapsedSec =
    nowMs > 0
      ? Math.max(
          0,
          Math.round((nowMs - activeDraft.startedAt) / 1000) - activeDraft.pausedSec,
        )
      : 0;
  const elapsedMin = Math.floor(elapsedSec / 60);
  const elapsedRem = elapsedSec % 60;

  const timerDisplay =
    timerMode !== 'idle' && timerEndsAt && nowMs > 0
      ? timerEndsAt > nowMs
        ? `Rest ${formatClockMs(timerEndsAt - nowMs)}`
        : `Rest +${formatClockMs(nowMs - timerEndsAt)}`
      : `${elapsedMin}:${String(elapsedRem).padStart(2, '0')}`;

  return (
    <div
      data-testid="live-session-pill"
      className="fixed left-4 right-4 bottom-[calc(4.9rem+env(safe-area-inset-bottom))] lg:bottom-6 lg:left-auto lg:right-6 z-30 flex justify-center lg:justify-end pointer-events-none"
    >
      <Link
        href="/workout"
        className="pointer-events-auto touch-target surface-floating-bar rounded-full px-4 py-2.5 flex items-center gap-3 max-w-sm w-full lg:w-auto"
      >
        <span className="w-2.5 h-2.5 rounded-full bg-emerald shrink-0" aria-hidden="true" />
        <Activity className="w-4 h-4 text-cobalt shrink-0" aria-hidden="true" />
        <span className="text-xs font-semibold text-foreground truncate flex-1">
          {activeDraft.name}
        </span>
        <span className="text-xs font-bold tabular-nums text-cobalt shrink-0">
          {timerDisplay}
        </span>
        <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" aria-hidden="true" />
      </Link>
    </div>
  );
}
