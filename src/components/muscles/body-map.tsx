'use client';

import { useEffect, useState, type CSSProperties, type KeyboardEvent } from 'react';
import {
  INERT_BODY_PARTS,
  MUSCLES_21,
  MUSCLE_METADATA,
  peekSplitBodyPaths,
  splitBodyPaths,
  type BodySex,
  type BodySide,
  type MuscleSlug,
  type SplitBodyGeometry,
  type SplitBodyView,
} from '@/lib/muscles/muscles';

export type BodyMapMode = 'volume' | 'recovery' | 'untrained';
export type BodyMapView = 'both' | 'front' | 'back';

export interface BodyMapProps {
  /**
   * Shading semantic mode:
   * - `volume`: Cobalt intensity scale (`0` = unworked base, `1` = peak volume).
   * - `recovery`: Readiness/fatigue scale (`0` = fresh/ready Emerald, `0.5` = recovering Amber, `1` = fatigued Coral).
   *   Muscles omitted (`undefined`) from `values` stay neutral base fill.
   * - `untrained`: Overdue heat scale (`0` = recently trained base, `1` = most overdue Amber -> Violet).
   */
  mode: BodyMapMode;
  values: Partial<Record<MuscleSlug, number>>;
  sex?: BodySex;
  view?: BodyMapView;
  selected?: MuscleSlug[];
  onSelectMuscle?: (slug: MuscleSlug) => void;
  className?: string;
}

interface MuscleFillResult {
  readonly fill: string;
  readonly intensity: number;
}

const ROOT_TOKENS: CSSProperties = {
  '--bm-base': 'color-mix(in srgb, var(--muted-foreground) 22%, transparent)',
  '--bm-inert': 'color-mix(in srgb, var(--muted-foreground) 13%, transparent)',
  '--bm-stroke': 'color-mix(in srgb, var(--foreground) 18%, transparent)',
  '--bm-selected-stroke': 'var(--foreground)',
  '--bm-selected-glow': 'color-mix(in srgb, var(--accent-cobalt, #6c8eff) 55%, transparent)',
} as CSSProperties;

function clampUnit(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function resolveMuscleFill(mode: BodyMapMode, rawValue: number | undefined): MuscleFillResult {
  if (rawValue === undefined || !Number.isFinite(rawValue)) {
    return { fill: 'var(--bm-base)', intensity: 0 };
  }

  const intensity = clampUnit(rawValue);

  if (mode === 'volume') {
    if (intensity <= 0) return { fill: 'var(--bm-base)', intensity: 0 };
    const pct = Math.round(24 + intensity * 72);
    return {
      fill: `color-mix(in srgb, var(--accent-cobalt, #6c8eff) ${pct}%, transparent)`,
      intensity,
    };
  }

  if (mode === 'recovery') {
    if (intensity <= 0.35) {
      const pct = Math.round(78 - intensity * 55);
      return {
        fill: `color-mix(in srgb, var(--accent-emerald, #4caf79) ${pct}%, transparent)`,
        intensity,
      };
    }
    if (intensity < 0.7) {
      const pct = Math.round(58 + ((intensity - 0.35) / 0.35) * 28);
      return {
        fill: `color-mix(in srgb, var(--accent-amber, #e8c547) ${pct}%, transparent)`,
        intensity,
      };
    }
    const pct = Math.round(72 + ((intensity - 0.7) / 0.3) * 24);
    return {
      fill: `color-mix(in srgb, var(--accent-coral, #e56b4e) ${pct}%, transparent)`,
      intensity,
    };
  }

  // mode === 'untrained'
  if (intensity <= 0) return { fill: 'var(--bm-base)', intensity: 0 };
  if (intensity < 0.6) {
    const pct = Math.round(28 + (intensity / 0.6) * 52);
    return {
      fill: `color-mix(in srgb, var(--accent-amber, #e8c547) ${pct}%, transparent)`,
      intensity,
    };
  }
  const pct = Math.round(64 + ((intensity - 0.6) / 0.4) * 32);
  return {
    fill: `color-mix(in srgb, var(--accent-violet, #9f85ff) ${pct}%, transparent)`,
    intensity,
  };
}

interface BodyViewSvgProps {
  side: BodySide;
  viewData: SplitBodyView;
  mode: BodyMapMode;
  values: Partial<Record<MuscleSlug, number>>;
  selectedSet: ReadonlySet<MuscleSlug>;
  silentSlugs?: ReadonlySet<MuscleSlug>;
  onSelectMuscle?: (slug: MuscleSlug) => void;
}

function BodyViewSvg({
  side,
  viewData,
  mode,
  values,
  selectedSet,
  silentSlugs,
  onSelectMuscle,
}: BodyViewSvgProps) {
  const interactive = Boolean(onSelectMuscle);

  const handleKeyDown = (event: KeyboardEvent<SVGGElement>, slug: MuscleSlug) => {
    if (!onSelectMuscle) return;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    if (event.key === ' ') event.preventDefault();
    onSelectMuscle(slug);
  };

  return (
    <svg
      data-body-side={side}
      viewBox={viewData.vb}
      role={interactive ? 'group' : 'img'}
      aria-label={side === 'front' ? 'Front muscle map' : 'Back muscle map'}
      className="h-full w-full max-h-full select-none overflow-visible"
    >
      <g data-body-inert="true" aria-hidden="true">
        {INERT_BODY_PARTS.map((part) => {
          const paths = viewData.inert[part];
          if (!paths?.length) return null;
          return paths.map((d, index) => (
            <path
              key={`${part}-${index}`}
              d={d}
              fill="var(--bm-inert)"
              stroke="var(--bm-stroke)"
              strokeWidth={0.75}
              vectorEffect="non-scaling-stroke"
            />
          ));
        })}
      </g>

      {MUSCLES_21.map((slug) => {
        const paths = viewData.p[slug];
        if (!paths?.length) return null;

        const label = MUSCLE_METADATA[slug].label;
        const { fill, intensity } = resolveMuscleFill(mode, values[slug]);
        const isSelected = selectedSet.has(slug);
        const exposeButton = interactive && !silentSlugs?.has(slug);

        return (
          <g
            key={slug}
            data-muscle={slug}
            data-intensity={intensity.toFixed(2)}
            data-selected={isSelected ? 'true' : 'false'}
            style={
              {
                '--bm-fill': fill,
                filter: isSelected ? 'drop-shadow(0 0 6px var(--bm-selected-glow))' : undefined,
              } as CSSProperties
            }
            className={
              interactive
                ? 'cursor-pointer transition-opacity duration-200 hover:opacity-90 focus-visible:[&_path]:stroke-[var(--foreground)] focus-visible:[&_path]:stroke-2'
                : undefined
            }
            onClick={interactive ? () => onSelectMuscle?.(slug) : undefined}
            onKeyDown={exposeButton ? (event) => handleKeyDown(event, slug) : undefined}
            role={exposeButton ? 'button' : undefined}
            tabIndex={exposeButton ? 0 : undefined}
            aria-label={exposeButton ? label : undefined}
            aria-pressed={exposeButton ? isSelected : undefined}
            aria-hidden={interactive && !exposeButton ? 'true' : undefined}
          >
            <title>{label}</title>
            {paths.map((d, index) => (
              <path
                key={index}
                d={d}
                fill="var(--bm-fill)"
                stroke={isSelected ? 'var(--bm-selected-stroke)' : 'var(--bm-stroke)'}
                strokeWidth={isSelected ? 2 : 0.75}
                vectorEffect="non-scaling-stroke"
                className="transition-[fill,stroke] duration-200"
              />
            ))}
          </g>
        );
      })}
    </svg>
  );
}

export function BodyMap({
  mode,
  values,
  sex = 'male',
  view = 'both',
  selected,
  onSelectMuscle,
  className,
}: BodyMapProps) {
  const [geometry, setGeometry] = useState<SplitBodyGeometry | null>(() =>
    typeof window === 'undefined' ? null : peekSplitBodyPaths()
  );

  useEffect(() => {
    if (geometry) return;
    let cancelled = false;
    void splitBodyPaths()
      .then((loaded) => {
        if (!cancelled) setGeometry(loaded);
      })
      .catch(() => {
        // Keep skeleton state cleanly if dynamic chunk fails to load.
      });
    return () => {
      cancelled = true;
    };
  }, [geometry]);

  const showFront = view === 'both' || view === 'front';
  const showBack = view === 'both' || view === 'back';
  const gridCols = showFront && showBack ? 'grid-cols-2' : 'grid-cols-1';

  if (!geometry) {
    return (
      <div
        data-testid="body-map-loading"
        data-mode={mode}
        data-sex={sex}
        data-view={view}
        aria-busy="true"
        style={ROOT_TOKENS}
        className={`grid ${gridCols} items-center gap-3 ${className ?? ''}`.trim()}
      >
        {showFront ? (
          <div className="aspect-[727/1280] w-full animate-pulse rounded-2xl bg-surface-sub/60" />
        ) : null}
        {showBack ? (
          <div className="aspect-[727/1280] w-full animate-pulse rounded-2xl bg-surface-sub/60" />
        ) : null}
      </div>
    );
  }

  const sexViews = geometry[sex] ?? geometry.male;
  const selectedSet = new Set<MuscleSlug>(selected ?? []);
  const backSilentSlugs =
    showFront && showBack
      ? new Set<MuscleSlug>(Object.keys(sexViews.front.p) as MuscleSlug[])
      : undefined;

  return (
    <div
      data-testid="body-map"
      data-mode={mode}
      data-sex={sex}
      data-view={view}
      style={ROOT_TOKENS}
      className={`grid ${gridCols} items-center gap-3 ${className ?? ''}`.trim()}
    >
      {showFront ? (
        <BodyViewSvg
          side="front"
          viewData={sexViews.front}
          mode={mode}
          values={values}
          selectedSet={selectedSet}
          onSelectMuscle={onSelectMuscle}
        />
      ) : null}
      {showBack ? (
        <BodyViewSvg
          side="back"
          viewData={sexViews.back}
          mode={mode}
          values={values}
          selectedSet={selectedSet}
          silentSlugs={backSilentSlugs}
          onSelectMuscle={onSelectMuscle}
        />
      ) : null}
    </div>
  );
}

export default BodyMap;
