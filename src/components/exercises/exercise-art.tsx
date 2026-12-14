'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { Dumbbell } from 'lucide-react';
import { loadExerciseArt, peekExerciseArt } from '@/lib/exercises/catalog-client';

export interface ExerciseArtProps {
  slug?: string;
  photoDataUrl?: string | null;
  size?: number;
  animate?: boolean;
  className?: string;
}

const FRAME_CYCLE_MS = 1500;

function subscribeReducedMotion(onStoreChange: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {};
  }
  const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (typeof mediaQuery.addEventListener === 'function') {
    mediaQuery.addEventListener('change', onStoreChange);
    return () => mediaQuery.removeEventListener('change', onStoreChange);
  }
  return () => {};
}

function getReducedMotionSnapshot(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function getReducedMotionServerSnapshot(): boolean {
  return false;
}

function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot
  );
}

interface LoadedArtState {
  slug: string;
  frames: string[] | null;
}

export function ExerciseArt({
  slug,
  photoDataUrl,
  size = 48,
  animate = true,
  className,
}: ExerciseArtProps) {
  const cleanSlug = photoDataUrl ? '' : (slug?.trim() ?? '');
  const prefersReducedMotion = usePrefersReducedMotion();

  const [loaded, setLoaded] = useState<LoadedArtState>(() => ({
    slug: cleanSlug,
    frames: cleanSlug ? peekExerciseArt(cleanSlug) : null,
  }));

  const [tick, setTick] = useState<{ slug: string; count: number }>(() => ({
    slug: cleanSlug,
    count: 0,
  }));

  useEffect(() => {
    if (!cleanSlug) return;

    let cancelled = false;
    void loadExerciseArt(cleanSlug).then((frames) => {
      if (cancelled) return;
      setLoaded((prev) =>
        prev.slug === cleanSlug && prev.frames === frames ? prev : { slug: cleanSlug, frames }
      );
    });

    return () => {
      cancelled = true;
    };
  }, [cleanSlug]);

  const frames =
    cleanSlug.length === 0
      ? null
      : loaded.slug === cleanSlug
        ? loaded.frames
        : peekExerciseArt(cleanSlug);

  const shouldAnimate =
    animate !== false && !prefersReducedMotion && Boolean(frames && frames.length > 1);

  useEffect(() => {
    if (!shouldAnimate) return;
    const intervalId = window.setInterval(() => {
      setTick((prev) =>
        prev.slug === cleanSlug
          ? { slug: cleanSlug, count: prev.count + 1 }
          : { slug: cleanSlug, count: 1 }
      );
    }, FRAME_CYCLE_MS);
    return () => {
      window.clearInterval(intervalId);
    };
  }, [shouldAnimate, cleanSlug]);

  if (photoDataUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={photoDataUrl}
        alt=""
        aria-hidden="true"
        width={size}
        height={size}
        style={{ width: size, height: size }}
        className={`inline-block shrink-0 rounded-xl object-cover border border-border ${className ?? ''}`.trim()}
      />
    );
  }

  if (!frames || frames.length === 0) {
    const iconSize = Math.max(16, Math.round(size * 0.5));
    return (
      <div
        data-testid="exercise-art-fallback"
        aria-hidden="true"
        style={{ width: size, height: size }}
        className={`inline-flex shrink-0 items-center justify-center rounded-xl text-muted-foreground ${className ?? ''}`.trim()}
      >
        <Dumbbell size={iconSize} strokeWidth={1.75} aria-hidden="true" />
      </div>
    );
  }

  const currentTick = tick.slug === cleanSlug ? tick.count : 0;
  const activeIndex = shouldAnimate ? currentTick % frames.length : 0;

  return (
    <svg
      data-testid="exercise-art-svg"
      data-exercise-art-slug={cleanSlug}
      viewBox="0 0 512 512"
      width={size}
      height={size}
      fill="currentColor"
      aria-hidden="true"
      className={`inline-block shrink-0 ${className ?? ''}`.trim()}
    >
      {frames.map((d, index) => {
        const isActive = index === activeIndex;
        return (
          <path
            key={index}
            d={d}
            fillRule="evenodd"
            data-active={isActive ? 'true' : 'false'}
            style={{
              opacity: isActive ? 1 : 0,
              transition: shouldAnimate ? 'opacity 320ms ease-in-out' : 'none',
            }}
          />
        );
      })}
    </svg>
  );
}
