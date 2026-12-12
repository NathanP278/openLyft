'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LayoutGroup, MotionConfig } from 'motion/react';
import { Settings } from 'lucide-react';
import { BottomNav } from './bottom-nav';
import { CommandPalette } from './command-palette';
import { DesktopSidebar } from './desktop-sidebar';
import { UndoToast } from './undo-toast';
import { OnboardingWizardGate } from '@/components/onboarding/onboarding-wizard-gate';
import { LiveSessionPill } from '@/components/workout/live-session-pill';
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

export function AppShell({ children }: AppShellProps) {
  const pathname = usePathname() ?? '/';
  const router = useRouter();
  const isWorkoutRoute = pathname === '/workout' || pathname.startsWith('/workout/');
  const [initialSyncDone, setInitialSyncDone] = useState<boolean>(() => isTestEnvironment());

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
    router.push('/workout');
  };

  return (
    <MotionConfig reducedMotion="user" transition={SPRING_EXPRESSIVE}>
      <LayoutGroup id="openlyft-root">
        <div className="min-h-dvh bg-background text-foreground lg:flex lg:items-start">
          {/* Safe-area top fill without live backdrop-filter */}
          <div
            aria-hidden="true"
            className="fixed top-0 left-0 right-0 z-40 h-[env(safe-area-inset-top)] bg-background/90 pointer-events-none"
          />

          <DesktopSidebar onQuickStart={handleQuickStart} />

          <div
            data-testid="app-shell-container"
            className={`flex-1 min-w-0 w-full max-w-6xl mx-auto min-h-dvh flex flex-col relative pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] ${
              isWorkoutRoute
                ? 'pb-[calc(1.5rem+env(safe-area-inset-bottom))] lg:pb-8'
                : 'pb-[calc(6.25rem+env(safe-area-inset-bottom))] sm:pb-[calc(6.75rem+env(safe-area-inset-bottom))] lg:pb-8'
            }`}
          >
            {/* Mobile top header with brand mark & Settings icon */}
            {!isWorkoutRoute && (
              <header className="lg:hidden flex items-center justify-between px-4 sm:px-6 pt-3 pb-1">
                <Link
                  href="/"
                  onClick={() => triggerHaptic(6)}
                  className="inline-flex items-center gap-2 rounded-full py-1 pr-2"
                >
                  <span className="w-7 h-7 rounded-full liquid-pill-primary flex items-center justify-center text-[11px] font-bold tracking-tight shrink-0">
                    oL
                  </span>
                  <span className="text-sm font-bold tracking-tight text-foreground">
                    openLyft
                  </span>
                </Link>

                <Link
                  href="/settings"
                  onClick={() => triggerHaptic(8)}
                  aria-label="Settings"
                  className="touch-target tactile-press w-9 h-9 rounded-full liquid-pill-glass flex items-center justify-center text-muted-foreground hover:text-foreground"
                >
                  <Settings className="w-4 h-4" aria-hidden="true" />
                </Link>
              </header>
            )}

            <OnboardingWizardGate initialSyncDone={initialSyncDone} />
            <CommandPalette />

            <main
              style={{ viewTransitionName: 'route-stage' }}
              className="flex-1 flex flex-col w-full"
            >
              {children}
            </main>

            <UndoToast />
            <LiveSessionPill />
            <BottomNav onQuickStart={handleQuickStart} />
          </div>
        </div>
      </LayoutGroup>
    </MotionConfig>
  );
}
