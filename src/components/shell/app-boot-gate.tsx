'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  isLocalOnlyMode,
  setUserLocalOnly,
} from '@/lib/config/local-only';
import { setSyncAuthLocked, syncWithServer } from '@/lib/db/cloud-sync';
import { isTestEnvironment } from '@/lib/motion';
import {
  BootSplashOverlay,
  type BootSplashOverlayProps,
} from './boot-splash-overlay';

export interface AppBootGateProps {
  children: React.ReactNode;
  forceGate?: boolean;
}

type BootPhase = 'checking' | 'locked' | 'confirmed' | 'revealing' | 'ready';

const MIN_HOLD_MS = 0;
const MIN_HOLD_REDUCED_MS = 0;
const CONFIRM_MS = 35;
const CONFIRM_REDUCED_MS = 20;
const EXIT_MS = 120;
const EXIT_REDUCED_MS = 60;
const FETCH_TIMEOUT_MS = 1200;
const BOOT_VERIFIED_SESSION_KEY = 'openlyft_boot_verified_v1';
const BOOT_OK_LOCAL_KEY = 'openlyft_boot_ok_v1';

function hasFastBootEligibility(): boolean {
  if (typeof window === 'undefined') return false;
  if (isLocalOnlyMode()) return true;
  try {
    if (window.sessionStorage?.getItem(BOOT_VERIFIED_SESSION_KEY) === '1') return true;
    if (window.localStorage?.getItem(BOOT_OK_LOCAL_KEY) === '1') return true;
  } catch {
    // Ignore restricted storage errors
  }
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function markBootSessionVerified(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage?.setItem(BOOT_VERIFIED_SESSION_KEY, '1');
    window.localStorage?.setItem(BOOT_OK_LOCAL_KEY, '1');
  } catch {
    // Ignore restricted storage errors
  }
}

function clearBootVerifiedMarker(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage?.removeItem(BOOT_VERIFIED_SESSION_KEY);
    window.localStorage?.removeItem(BOOT_OK_LOCAL_KEY);
  } catch {
    // Ignore restricted storage errors
  }
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export function AppBootGate({
  children,
  forceGate = false,
}: AppBootGateProps): React.ReactElement {
  const shouldBypass = !forceGate && isTestEnvironment();
  const [phase, setPhase] = useState<BootPhase>(() =>
    shouldBypass ? 'ready' : 'checking'
  );
  const [statusLabel, setStatusLabel] = useState<string>('Checking Cloud Sync…');

  const phaseRef = useRef<BootPhase>(phase);
  const timersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const mountedRef = useRef(true);

  const setPhaseSync = useCallback((next: BootPhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const scheduleTimer = useCallback((fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      timersRef.current.delete(id);
      if (mountedRef.current) {
        fn();
      }
    }, ms);
    timersRef.current.add(id);
    return id;
  }, []);

  const clearAllTimers = useCallback(() => {
    for (const id of timersRef.current) {
      clearTimeout(id);
    }
    timersRef.current.clear();
  }, []);

  const startRevealTransition = useCallback(
    (label: string, holdDelayMs = 0) => {
      const reduced = prefersReducedMotion();
      const confirmMs = reduced ? CONFIRM_REDUCED_MS : CONFIRM_MS;
      const exitMs = reduced ? EXIT_REDUCED_MS : EXIT_MS;

      const enterConfirmed = () => {
        if (!forceGate) {
          markBootSessionVerified();
        }
        setStatusLabel(label);
        setPhaseSync('confirmed');
        scheduleTimer(() => {
          setPhaseSync('revealing');
          scheduleTimer(() => {
            setPhaseSync('ready');
          }, exitMs);
        }, confirmMs);
      };

      if (holdDelayMs > 0) {
        scheduleTimer(enterConfirmed, holdDelayMs);
      } else {
        enterConfirmed();
      }
    },
    [forceGate, scheduleTimer, setPhaseSync]
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearAllTimers();
    };
  }, [clearAllTimers]);

  useEffect(() => {
    if (shouldBypass || phaseRef.current === 'ready') return;

    let cancelled = false;
    const controller = new AbortController();
    let fetchTimeoutId: ReturnType<typeof setTimeout> | null = null;
    const startedAt = Date.now();
    const minHoldMs = prefersReducedMotion() ? MIN_HOLD_REDUCED_MS : MIN_HOLD_MS;

    const getRemainingHold = () => Math.max(0, minHoldMs - (Date.now() - startedAt));

    async function runBootCheck() {
      if (!forceGate && hasFastBootEligibility()) {
        setSyncAuthLocked(false);
        await Promise.resolve();
        if (cancelled) return;
        setPhaseSync('ready');
        // Optimistic background verification: if server rotated passphrase, lock immediately
        if (
          !isLocalOnlyMode() &&
          (typeof navigator === 'undefined' || navigator.onLine !== false)
        ) {
          void (async () => {
            const bgController = new AbortController();
            const bgTimer = setTimeout(() => bgController.abort(), FETCH_TIMEOUT_MS);
            try {
              const res = await fetch('/api/auth/sync-session', {
                method: 'GET',
                cache: 'no-store',
                signal: bgController.signal,
              });
              if (!res.ok || cancelled) return;
              const bgData = (await res.json()) as {
                authRequired?: boolean;
                authenticated?: boolean;
              };
              if (!cancelled && bgData.authRequired === true && bgData.authenticated === false) {
                clearBootVerifiedMarker();
                setSyncAuthLocked(true);
                setStatusLabel('Passphrase Required');
                setPhaseSync('locked');
              }
            } catch {
              // Offline or unreachable -> remain in ready local mode
            } finally {
              clearTimeout(bgTimer);
            }
          })();
        }
        return;
      }

      if (isLocalOnlyMode()) {
        setSyncAuthLocked(false);
        if (!cancelled) {
          startRevealTransition('Local-Only Mode', getRemainingHold());
        }
        return;
      }

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setSyncAuthLocked(false);
        if (!cancelled) {
          startRevealTransition('Offline · Local Mode', getRemainingHold());
        }
        return;
      }

      let data: { authRequired?: boolean; authenticated?: boolean } | null = null;

      try {
        fetchTimeoutId = setTimeout(() => {
          controller.abort();
        }, FETCH_TIMEOUT_MS);

        const res = await fetch('/api/auth/sync-session', {
          method: 'GET',
          cache: 'no-store',
          signal: controller.signal,
        });

        if (res.ok) {
          data = (await res.json()) as {
            authRequired?: boolean;
            authenticated?: boolean;
          };
        }
      } catch {
        data = null;
      } finally {
        if (fetchTimeoutId !== null) {
          clearTimeout(fetchTimeoutId);
          fetchTimeoutId = null;
        }
      }

      if (cancelled) return;

      if (!data) {
        setSyncAuthLocked(false);
        startRevealTransition('Offline · Local Mode', getRemainingHold());
        return;
      }

      if (data.authRequired === true && data.authenticated === false) {
        clearBootVerifiedMarker();
        setSyncAuthLocked(true);
        setStatusLabel('Passphrase Required');
        setPhaseSync('locked');
        return;
      }

      setSyncAuthLocked(false);
      startRevealTransition(
        data.authRequired ? 'Cloud Sync Verified' : 'Ready',
        getRemainingHold()
      );
    }

    void runBootCheck();

    return () => {
      cancelled = true;
      if (fetchTimeoutId !== null) {
        clearTimeout(fetchTimeoutId);
      }
      controller.abort();
      clearAllTimers();
    };
  }, [clearAllTimers, forceGate, setPhaseSync, shouldBypass, startRevealTransition]);

  const handleUnlocked = useCallback(() => {
    if (phaseRef.current !== 'locked') return;
    setSyncAuthLocked(false);
    void syncWithServer().catch(() => {});
    startRevealTransition('Cloud Sync Verified');
  }, [startRevealTransition]);

  const handleContinueLocalOnly = useCallback(() => {
    if (phaseRef.current !== 'locked') return;
    setUserLocalOnly(true);
    setSyncAuthLocked(false);
    startRevealTransition('Local-Only Mode');
  }, [startRevealTransition]);

  if (shouldBypass) {
    return <>{children}</>;
  }

  const shouldMountChildren =
    phase === 'confirmed' || phase === 'revealing' || phase === 'ready';
  const overlayMode: BootSplashOverlayProps['mode'] | null =
    phase === 'ready' ? null : phase === 'revealing' ? 'exiting' : phase;

  return (
    <>
      {shouldMountChildren && (
        <div
          className={
            phase === 'revealing'
              ? 'boot-page-reveal flex-1 flex flex-col'
              : 'flex-1 flex flex-col'
          }
        >
          {children}
        </div>
      )}
      {overlayMode !== null && (
        <BootSplashOverlay
          mode={overlayMode}
          statusLabel={statusLabel}
          onUnlocked={handleUnlocked}
          onContinueLocalOnly={handleContinueLocalOnly}
        />
      )}
    </>
  );
}
