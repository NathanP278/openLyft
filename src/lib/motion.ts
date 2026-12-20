import { useEffect, useState } from 'react';

export type TransitionDirection = 'forward' | 'backward' | null;

/**
 * Unified spring & easing physics for openLyft ("The Machined Iron Cockpit").
 * Crisp exponential deceleration, zero rubbery overshoot, and asymmetric
 * exits (faster departure than arrival) so gym-floor controls never feel sluggish.
 */
export const SPRING_EXPRESSIVE = {
  type: 'spring' as const,
  stiffness: 360,
  damping: 30,
  mass: 0.88,
};

export const SPRING_SNAPPY = {
  type: 'spring' as const,
  stiffness: 460,
  damping: 32,
  mass: 0.8,
};

export const SPRING_PILL = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 34,
  mass: 0.82,
};

export const SPRING_SHEET = {
  type: 'spring' as const,
  stiffness: 360,
  damping: 32,
  mass: 0.88,
};

export const EASE_OUT_EXPO = [0.16, 1, 0.3, 1] as const;
export const EASE_EXPRESSIVE = [0.22, 1, 0.36, 1] as const;
export const EASE_EXIT = [0.32, 0, 0.67, 0] as const;

export const DURATION_FAST = 0.14;
export const DURATION_UI = 0.22;
export const DURATION_PAGE = 0.2;
export const DURATION_EXIT = 0.15;

/**
 * Asymmetric overlay transitions: confident spring arrival, crisp fast exit.
 */
export const OVERLAY_BACKDROP_TRANSITION = {
  enter: { duration: 0.18, ease: EASE_OUT_EXPO },
  exit: { duration: 0.13, ease: EASE_EXIT },
} as const;

export const SHEET_EXIT_TRANSITION = {
  duration: DURATION_EXIT,
  ease: EASE_EXIT,
} as const;

export const OVERLAY_BACKDROP_VARIANTS = {
  hidden: () => ({
    opacity: 0,
    transition: { duration: prefersReducedMotion() ? 0.11 : 0.13, ease: EASE_EXIT },
  }),
  visible: () => ({
    opacity: 1,
    transition: { duration: prefersReducedMotion() ? 0.14 : 0.18, ease: EASE_OUT_EXPO },
  }),
};

export const SHEET_PANEL_VARIANTS = {
  hidden: () =>
    prefersReducedMotion()
      ? {
          opacity: 0,
          transition: { duration: 0.12, ease: EASE_EXIT },
        }
      : {
          opacity: 0,
          y: 22,
          scale: 0.985,
          transition: SHEET_EXIT_TRANSITION,
        },
  visible: () =>
    prefersReducedMotion()
      ? {
          opacity: 1,
          transition: { duration: 0.15, ease: EASE_OUT_EXPO },
        }
      : {
          opacity: 1,
          y: 0,
          scale: 1,
          transition: {
            y: SPRING_SHEET,
            scale: SPRING_SHEET,
            opacity: { duration: 0.16, ease: EASE_OUT_EXPO },
          },
        },
};

export const DIALOG_PANEL_VARIANTS = {
  hidden: () =>
    prefersReducedMotion()
      ? {
          opacity: 0,
          transition: { duration: 0.12, ease: EASE_EXIT },
        }
      : {
          opacity: 0,
          y: -10,
          scale: 0.975,
          transition: SHEET_EXIT_TRANSITION,
        },
  visible: () =>
    prefersReducedMotion()
      ? {
          opacity: 1,
          transition: { duration: 0.15, ease: EASE_OUT_EXPO },
        }
      : {
          opacity: 1,
          y: 0,
          scale: 1,
          transition: {
            y: SPRING_SHEET,
            scale: SPRING_SHEET,
            opacity: { duration: 0.16, ease: EASE_OUT_EXPO },
          },
        },
};

export const POPOVER_VARIANTS = {
  hidden: () =>
    prefersReducedMotion()
      ? {
          opacity: 0,
          transition: { duration: 0.1, ease: EASE_EXIT },
        }
      : {
          opacity: 0,
          y: -4,
          scale: 0.98,
          transition: { duration: 0.12, ease: EASE_EXIT },
        },
  visible: () =>
    prefersReducedMotion()
      ? {
          opacity: 1,
          transition: { duration: 0.12, ease: EASE_OUT_EXPO },
        }
      : {
          opacity: 1,
          y: 0,
          scale: 1,
          transition: { duration: 0.16, ease: EASE_OUT_EXPO },
        },
};

export const FLOATING_BAR_VARIANTS = {
  hidden: () =>
    prefersReducedMotion()
      ? {
          opacity: 0,
          transition: { duration: 0.12, ease: EASE_EXIT },
        }
      : {
          opacity: 0,
          y: 20,
          scale: 0.975,
          transition: SHEET_EXIT_TRANSITION,
        },
  visible: () =>
    prefersReducedMotion()
      ? {
          opacity: 1,
          transition: { duration: 0.15, ease: EASE_OUT_EXPO },
        }
      : {
          opacity: 1,
          y: 0,
          scale: 1,
          transition: {
            y: SPRING_SHEET,
            scale: SPRING_SHEET,
            opacity: { duration: 0.16, ease: EASE_OUT_EXPO },
          },
        },
};

export const TAB_PANEL_VARIANTS = {
  enter: () =>
    prefersReducedMotion() ? { opacity: 0 } : { opacity: 0, y: 6 },
  visible: () =>
    prefersReducedMotion()
      ? { opacity: 1, transition: { duration: 0.14, ease: EASE_OUT_EXPO } }
      : { opacity: 1, y: 0, transition: { duration: 0.18, ease: EASE_OUT_EXPO } },
  exit: () =>
    prefersReducedMotion()
      ? { opacity: 0, transition: { duration: 0.1, ease: EASE_EXIT } }
      : { opacity: 0, y: -4, transition: { duration: 0.1, ease: EASE_EXIT } },
};

export const STEP_PANEL_VARIANTS = {
  enter: () =>
    prefersReducedMotion() ? { opacity: 0 } : { opacity: 0, x: 14 },
  visible: () =>
    prefersReducedMotion()
      ? { opacity: 1, transition: { duration: 0.16, ease: EASE_OUT_EXPO } }
      : { opacity: 1, x: 0, transition: { duration: DURATION_UI, ease: EASE_OUT_EXPO } },
  exit: () =>
    prefersReducedMotion()
      ? { opacity: 0, transition: { duration: 0.11, ease: EASE_EXIT } }
      : { opacity: 0, x: -14, transition: { duration: 0.14, ease: EASE_EXIT } },
};

export const PR_BANNER_VARIANTS = {
  hidden: () =>
    prefersReducedMotion()
      ? { opacity: 0, transition: { duration: 0.12, ease: EASE_EXIT } }
      : {
          opacity: 0,
          y: -8,
          scale: 0.98,
          transition: { duration: 0.14, ease: EASE_EXIT },
        },
  visible: () =>
    prefersReducedMotion()
      ? { opacity: 1, transition: { duration: 0.16, ease: EASE_OUT_EXPO } }
      : {
          opacity: 1,
          y: 0,
          scale: 1,
          transition: {
            y: SPRING_SNAPPY,
            scale: SPRING_SNAPPY,
            opacity: { duration: 0.15, ease: EASE_OUT_EXPO },
          },
        },
};

export const ROUTE_ORDER = [
  '/',
  '/sessions',
  '/routines',
  '/workout',
  '/stats',
  '/exercises',
  '/settings',
] as const;

export function getRouteIndex(pathname: string): number {
  if (pathname === '/') return 0;
  for (let i = 1; i < ROUTE_ORDER.length; i++) {
    const route = ROUTE_ORDER[i];
    if (pathname === route || pathname.startsWith(`${route}/`)) return i;
  }
  return 0;
}

export function getRouteDirection(
  fromPathname: string | null,
  toPathname: string
): TransitionDirection {
  if (!fromPathname || fromPathname === toPathname) return null;
  const fromIdx = getRouteIndex(fromPathname);
  const toIdx = getRouteIndex(toPathname);
  if (toIdx > fromIdx) return 'forward';
  if (toIdx < fromIdx) return 'backward';
  return null;
}

export function isTestEnvironment(): boolean {
  if (typeof process !== 'undefined' && Boolean(process.env?.VITEST)) {
    return true;
  }
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) {
    return true;
  }
  return false;
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/**
 * Reactive hook for prefers-reduced-motion so imperative rAF/SVG loops
 * automatically adapt without layout thrashing.
 */
export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => prefersReducedMotion());

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(mq.matches);
    sync();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', sync);
      return () => mq.removeEventListener('change', sync);
    }
    mq.addListener(sync);
    return () => mq.removeListener(sync);
  }, []);

  return reduced;
}

/**
 * Returns a shared-element layoutId for gliding segmented/nav pills in normal
 * motion, and undefined under prefers-reduced-motion or tests so indicators
 * switch cleanly in place without spatial flight.
 */
export function usePillLayoutId(id: string): string | undefined {
  const reduced = usePrefersReducedMotion();
  return isTestEnvironment() || reduced ? undefined : id;
}

/**
 * Triggers a subtle tactile vibration on supported mobile devices while
 * respecting the user's reduced-motion preference.
 */
export function triggerHaptic(durationMs: number | number[] = 10): void {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
  try {
    if (prefersReducedMotion()) return;
    if (typeof navigator.vibrate === 'function') {
      navigator.vibrate(durationMs);
    }
  } catch {
    // Ignore vibration permission / sandbox failures
  }
}

type ViewTransitionDoc = Document & {
  startViewTransition?: (
    arg: (() => void) | { update: () => void; types?: string[] }
  ) => { finished: Promise<void> };
};

/**
 * Executes a DOM/state update inside document.startViewTransition when supported
 * (outside test environments), tagging native types and data-transition-direction.
 */
export function runViewTransition(
  updateCb: () => void,
  options?: { direction?: TransitionDirection }
): void {
  const doc =
    typeof document !== 'undefined' ? (document as ViewTransitionDoc) : null;

  if (!doc || isTestEnvironment() || prefersReducedMotion() || typeof doc.startViewTransition !== 'function') {
    updateCb();
    return;
  }

  const root = doc.documentElement;
  if (options?.direction) {
    root.dataset.transitionDirection = options.direction;
  } else {
    delete root.dataset.transitionDirection;
  }

  try {
    const transition = options?.direction
      ? doc.startViewTransition({
          update: () => updateCb(),
          types: [options.direction],
        })
      : doc.startViewTransition(() => {
          updateCb();
        });
    transition?.finished
      ?.catch(() => {})
      .finally(() => {
        delete root.dataset.transitionDirection;
      });
  } catch {
    try {
      const fallbackTransition = doc.startViewTransition(() => {
        updateCb();
      });
      fallbackTransition?.finished
        ?.catch(() => {})
        .finally(() => {
          delete root.dataset.transitionDirection;
        });
    } catch {
      delete root.dataset.transitionDirection;
      updateCb();
    }
  }
}
