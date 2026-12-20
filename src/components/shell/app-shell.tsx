'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { LayoutGroup, MotionConfig } from 'motion/react';
import { Activity, Dumbbell, Monitor, Moon, Plus, Search, Settings, Sun } from 'lucide-react';
import { BottomNav } from './bottom-nav';
import { CommandPalette } from './command-palette';
import { DesktopSidebar } from './desktop-sidebar';
import { UndoToast } from './undo-toast';
import { OnboardingWizardGate } from '@/components/onboarding/onboarding-wizard-gate';
import { LiveSessionPill } from '@/components/workout/live-session-pill';
import { StartWorkoutSheet } from '@/components/workout/start-workout-sheet';
import {
  WorkoutLauncherProvider,
  useWorkoutLauncher,
} from '@/components/workout/workout-launcher-context';
import { formatClockMs } from '@/components/workout/rest-bar';
import { useOptionalTheme } from '@/components/theme/theme-provider';
import { db } from '@/lib/db/openlyft-db';
import { computeActiveDurationSec } from '@/lib/workout/session-engine';
import { useTimerStore } from '@/lib/pwa/timer-store';
import { playRestChime } from '@/lib/pwa/sound';
import { useUiStore } from '@/stores/ui-store';
import {
  isCloudSyncEnabled,
  isLocalOnlyMode,
  isSyncAuthLocked,
  syncWithServer,
} from '@/lib/db/cloud-sync';
import { loadExerciseCatalog } from '@/lib/exercises/catalog-client';
import { maybeRunDailyWebdavBackup } from '@/lib/backup/webdav';
import { maybeAutoSyncSuite } from '@/lib/suite/auto-sync';
import {
  SPRING_EXPRESSIVE,
  isTestEnvironment,
  triggerHaptic,
} from '@/lib/motion';

export const INITIAL_SYNC_TIMEOUT_MS = 8000;

export async function awaitInitialSyncWithTimeout(
  syncFn: () => Promise<unknown>,
  timeoutMs = INITIAL_SYNC_TIMEOUT_MS,
): Promise<void> {
  let timerId: ReturnType<typeof setTimeout> | null = null;
  try {
    await Promise.race([
      Promise.resolve()
        .then(() => syncFn())
        .catch(() => {}),
      new Promise<void>((resolve) => {
        timerId = setTimeout(resolve, timeoutMs);
      }),
    ]);
  } finally {
    if (timerId !== null) {
      clearTimeout(timerId);
    }
  }
}

export interface AppShellProps {
  children: React.ReactNode;
}

function DesktopTopBar({
  pathname,
  onQuickStart,
}: {
  pathname: string;
  onQuickStart: () => void;
}) {
  const setCommandPaletteOpen = useUiStore((s) => s.setCommandPaletteOpen);
  const themeCtx = useOptionalTheme();
  const activeDraft = useLiveQuery(() => db.activeWorkout.get('current'), []);
  const timerMode = useTimerStore((s) => s.mode);
  const timerEndsAt = useTimerStore((s) => s.endsAt);
  const timerIsSwitchSides = useTimerStore((s) => s.isSwitchSides);
  const hydrateFromDraft = useTimerStore((s) => s.hydrateFromDraft);
  const [nowMs, setNowMs] = useState(0);

  useEffect(() => {
    if (!activeDraft) return;
    if (
      useTimerStore.getState().mode === 'idle' &&
      (activeDraft.restEndsAt || activeDraft.holdEndsAt)
    ) {
      hydrateFromDraft(activeDraft);
    }
  }, [activeDraft, hydrateFromDraft]);

  useEffect(() => {
    if (!activeDraft) return;
    const tick = () => setNowMs(Date.now());
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [activeDraft]);

  const pageOwnsPrimaryCta =
    pathname === '/' ||
    pathname === '/routines' ||
    pathname.startsWith('/routines/') ||
    pathname === '/exercises' ||
    pathname.startsWith('/exercises/');

  const cycleTheme = () => {
    if (!themeCtx) return;
    triggerHaptic(6);
    const next =
      themeCtx.theme === 'dark' ? 'light' : themeCtx.theme === 'light' ? 'system' : 'dark';
    themeCtx.setTheme(next);
  };

  let timerDisplay = '';
  if (activeDraft) {
    const { durationSec } =
      nowMs > 0 ? computeActiveDurationSec(activeDraft, nowMs) : { durationSec: 0 };
    const m = Math.floor(durationSec / 60);
    const s = durationSec % 60;
    const timerPrefix =
      timerMode === 'hold' ? 'Hold' : timerIsSwitchSides ? 'Switch' : 'Rest';
    timerDisplay =
      timerMode !== 'idle' && timerEndsAt && nowMs > 0 && timerEndsAt > nowMs
        ? `${timerPrefix} ${formatClockMs(timerEndsAt - nowMs)}`
        : `${activeDraft.pausedAt ? 'Paused ' : ''}${m}:${String(s).padStart(2, '0')}`;
  }

  const ThemeIcon =
    themeCtx?.theme === 'light' ? Sun : themeCtx?.theme === 'system' ? Monitor : Moon;

  return (
    <header
      data-testid="desktop-top-bar"
      className="hidden lg:flex h-14 sticky top-[env(safe-area-inset-top)] z-30 border-b border-border bg-background/95 items-center shrink-0"
    >
      <div className="w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => {
            triggerHaptic(6);
            setCommandPaletteOpen(true);
          }}
          className="w-64 h-9 px-3 rounded-lg bg-surface-sub border border-border hover:border-border-focus text-xs text-muted-foreground hover:text-foreground flex items-center justify-between gap-2 transition-colors"
        >
          <span className="inline-flex items-center gap-2 truncate">
            <Search className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Quick jump…</span>
          </span>
          <kbd className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-surface-elevated border border-border text-muted-foreground">
            ⌘K
          </kbd>
        </button>

        <div className="flex items-center gap-2">
          {activeDraft ? (
            <Link
              href="/workout"
              data-testid="desktop-live-session-link"
              className="h-9 px-3.5 rounded-lg bg-card border border-cobalt/40 hover:border-cobalt/75 text-xs font-medium text-foreground inline-flex items-center gap-2 transition-colors"
            >
              <span
                className={`w-2 h-2 rounded-full bg-emerald shrink-0 ${
                  activeDraft.pausedAt ? 'opacity-50' : 'live-dot-pulse'
                }`}
                aria-hidden="true"
              />
              <Activity className="w-3.5 h-3.5 text-cobalt shrink-0" aria-hidden="true" />
              <span className="truncate max-w-[180px]">{activeDraft.name}</span>
              <span className="font-semibold text-cobalt tabular-nums">{timerDisplay}</span>
            </Link>
          ) : (
            <button
              type="button"
              onClick={onQuickStart}
              aria-label="Start Workout"
              className={`h-9 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
                pageOwnsPrimaryCta
                  ? 'liquid-pill-glass text-foreground'
                  : 'liquid-pill-primary'
              }`}
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.25]" aria-hidden="true" />
              <span>Quick Workout</span>
            </button>
          )}

          {themeCtx && (
            <button
              type="button"
              onClick={cycleTheme}
              aria-label={`Switch theme (current: ${themeCtx.theme})`}
              title={`Theme: ${themeCtx.theme}`}
              className="h-9 w-9 rounded-lg liquid-pill-glass inline-flex items-center justify-center text-muted-foreground hover:text-foreground"
            >
              <ThemeIcon className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

export function AppShell({ children }: AppShellProps) {
  return (
    <WorkoutLauncherProvider>
      <AppShellInner>{children}</AppShellInner>
    </WorkoutLauncherProvider>
  );
}

function AppShellInner({ children }: AppShellProps) {
  const pathname = usePathname() ?? '/';
  const { openLauncher } = useWorkoutLauncher();
  const isWorkoutRoute = pathname === '/workout' || pathname.startsWith('/workout/');
  const hasActiveDraft = useLiveQuery(
    async () => (isWorkoutRoute ? false : Boolean(await db.activeWorkout.get('current'))),
    [isWorkoutRoute],
    false,
  );
  const hasMinimizedWorkout = !isWorkoutRoute && Boolean(hasActiveDraft);
  const [initialSyncDone, setInitialSyncDone] = useState<boolean>(() => isTestEnvironment());
  const timerMode = useTimerStore((s) => s.mode);
  const timerEndsAt = useTimerStore((s) => s.endsAt);
  const evaluateTick = useTimerStore((s) => s.evaluateTick);
  const skipTimer = useTimerStore((s) => s.skipTimer);

  // Chime & clear expired rest/hold timers when navigated away from /workout
  useEffect(() => {
    if (isWorkoutRoute || timerMode === 'idle' || timerEndsAt === null) return;

    const checkTimer = () => {
      const res = evaluateTick(Date.now());
      if (res.shouldChime) {
        playRestChime({ respectSilentSwitch: false });
      }
      if (res.expired) {
        skipTimer();
        void db.activeWorkout
          .get('current')
          .then((cur) => {
            if (!cur || (cur.restEndsAt == null && cur.holdEndsAt == null)) return;
            return db.activeWorkout.put({
              ...cur,
              restEndsAt: null,
              holdEndsAt: null,
              updatedAt: Date.now(),
            });
          })
          .catch(() => {});
      }
    };

    checkTimer();
    const id = window.setInterval(checkTimer, 250);
    window.addEventListener('focus', checkTimer);
    document.addEventListener('visibilitychange', checkTimer);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('focus', checkTimer);
      document.removeEventListener('visibilitychange', checkTimer);
    };
  }, [isWorkoutRoute, timerMode, timerEndsAt, evaluateTick, skipTimer]);

  // Restore & persist per-route scroll position
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const key = `openlyft_scroll_${pathname}`;
    try {
      const y = parseInt(window.sessionStorage?.getItem(key) ?? '', 10);
      if (Number.isFinite(y) && y > 0) {
        requestAnimationFrame(() =>
          window.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior })
        );
      }
    } catch {
      // sessionStorage unavailable
    }

    let timer: number | null = null;
    const persistScroll = () => {
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
      try {
        window.sessionStorage?.setItem(key, String(Math.round(window.scrollY)));
      } catch {
        // Ignore storage errors
      }
    };
    const onScroll = () => {
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(persistScroll, 250);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('pagehide', persistScroll);
    return () => {
      persistScroll();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('pagehide', persistScroll);
    };
  }, [pathname]);

  // Warm the 900-exercise catalog during idle without blocking first paint
  useEffect(() => {
    if (typeof window === 'undefined' || isTestEnvironment()) return;
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    const triggerWarm = () => {
      void loadExerciseCatalog().catch(() => {});
      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        void maybeRunDailyWebdavBackup().catch(() => {});
      }
    };
    if (typeof win.requestIdleCallback === 'function') {
      const id = win.requestIdleCallback(triggerWarm, { timeout: 1500 });
      return () => win.cancelIdleCallback?.(id);
    }
    const id = window.setTimeout(triggerWarm, 1500);
    return () => window.clearTimeout(id);
  }, []);

  // Sync-gated onboarding & automatic openSuite triggers on boot/focus/online
  useEffect(() => {
    if (typeof window === 'undefined' || isTestEnvironment()) return;

    let cancelled = false;
    const SYNC_COOLDOWN_MS = 3000;
    let lastSyncAttemptAt = 0;

    const canRunCloudSync = () =>
      !isLocalOnlyMode() &&
      !isSyncAuthLocked() &&
      isCloudSyncEnabled() &&
      (typeof navigator === 'undefined' || navigator.onLine !== false);

    const triggerSync = (force = false, suiteTrigger?: 'focus' | 'online') => {
      if (canRunCloudSync()) {
        const now = Date.now();
        if (force || now - lastSyncAttemptAt >= SYNC_COOLDOWN_MS) {
          lastSyncAttemptAt = now;
          void syncWithServer().catch(() => {});
        }
      }
      if (suiteTrigger) {
        void maybeAutoSyncSuite(suiteTrigger).catch(() => {});
      }
    };

    const runInitialSync = async () => {
      if (!canRunCloudSync()) {
        if (!cancelled) {
          setInitialSyncDone(true);
          void maybeAutoSyncSuite('boot').catch(() => {});
        }
        return;
      }

      lastSyncAttemptAt = Date.now();
      try {
        await awaitInitialSyncWithTimeout(() => syncWithServer());
      } finally {
        if (!cancelled) {
          setInitialSyncDone(true);
          void maybeAutoSyncSuite('boot').catch(() => {});
        }
      }
    };

    void runInitialSync();

    const onFocus = () => triggerSync(false, 'focus');
    const onOnline = () => triggerSync(true, 'online');
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        triggerSync(false, 'focus');
      }
    };

    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const handleQuickStart = () => {
    openLauncher();
  };

  return (
    <MotionConfig reducedMotion="user" transition={SPRING_EXPRESSIVE}>
      <LayoutGroup id="openlyft-root">
        <div className="min-h-dvh w-full max-w-full overflow-x-clip bg-background text-foreground lg:flex lg:items-start">
          {/* Safe-area top fill without live backdrop-filter */}
          <div
            aria-hidden="true"
            className="fixed top-0 left-0 right-0 z-40 h-[env(safe-area-inset-top)] bg-background/95 pointer-events-none"
          />

          <DesktopSidebar onQuickStart={handleQuickStart} />

          <div
            data-testid="app-shell-container"
            className={`flex-1 min-w-0 w-full lg:w-auto min-h-dvh flex flex-col relative pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] ${
              isWorkoutRoute
                ? 'pb-[calc(1.5rem+env(safe-area-inset-bottom))] lg:pb-8'
                : hasMinimizedWorkout
                  ? 'pb-[calc(9.5rem+env(safe-area-inset-bottom))] sm:pb-[calc(10rem+env(safe-area-inset-bottom))] lg:pb-8'
                  : 'pb-[calc(6.25rem+env(safe-area-inset-bottom))] sm:pb-[calc(6.75rem+env(safe-area-inset-bottom))] lg:pb-8'
            }`}
          >
            {/* Desktop sticky top bar (edge-to-edge beside docked sidebar) */}
            {!isWorkoutRoute && (
              <DesktopTopBar
                pathname={pathname}
                onQuickStart={handleQuickStart}
              />
            )}

            {/* Mobile top header with brand mark, Exercises & Settings icons */}
            {!isWorkoutRoute && (
              <header className="lg:hidden h-14 border-b border-border flex items-center justify-between px-4 sm:px-6 shrink-0">
                <Link
                  href="/"
                  onClick={() => triggerHaptic(6)}
                  className="inline-flex items-center gap-2 rounded-lg py-1 pr-2"
                >
                  <span className="w-7 h-7 rounded-lg bg-cobalt text-primary-foreground flex items-center justify-center text-[11px] font-bold tracking-tight shrink-0">
                    oL
                  </span>
                  <span className="text-sm font-semibold tracking-tight text-foreground">
                    openLyft
                  </span>
                </Link>

                <div className="flex items-center gap-1.5">
                  <Link
                    href="/exercises"
                    onClick={() => triggerHaptic(8)}
                    aria-label="Exercises"
                    className="touch-target tactile-press w-9 h-9 rounded-lg liquid-pill-glass flex items-center justify-center text-muted-foreground hover:text-foreground"
                  >
                    <Dumbbell className="w-4 h-4" aria-hidden="true" />
                  </Link>
                  <Link
                    href="/settings"
                    onClick={() => triggerHaptic(8)}
                    aria-label="Settings"
                    className="touch-target tactile-press w-9 h-9 rounded-lg liquid-pill-glass flex items-center justify-center text-muted-foreground hover:text-foreground"
                  >
                    <Settings className="w-4 h-4" aria-hidden="true" />
                  </Link>
                </div>
              </header>
            )}

            <OnboardingWizardGate initialSyncDone={initialSyncDone} />
            <StartWorkoutSheet />
            <CommandPalette />

            <main
              className={
                isWorkoutRoute
                  ? 'flex-1 min-w-0 flex flex-col w-full'
                  : 'flex-1 min-w-0 flex flex-col w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6'
              }
            >
              {children}
            </main>

            <UndoToast hasMinimizedWorkout={hasMinimizedWorkout} />
            <LiveSessionPill />
            <BottomNav onQuickStart={handleQuickStart} />
          </div>
        </div>
      </LayoutGroup>
    </MotionConfig>
  );
}
