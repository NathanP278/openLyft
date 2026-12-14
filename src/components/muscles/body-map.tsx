'use client';

import { useEffect, useId, useState, type CSSProperties, type KeyboardEvent } from 'react';
import {
  getBodyBaseArtUrl,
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
export type BodyMapSize = 'mini' | 'compact' | 'default' | 'hero';
export type BodyMapSurfaceTheme = 'dark' | 'light' | 'transparent';

export interface BodyMapProps {
  /**
   * Shading semantic mode:
   * - `volume`: Electric-blue intensity scale (`0` = unworked, `1` = peak volume).
   * - `recovery`: Readiness/fatigue scale (`0` = fresh Emerald, `0.5` = recovering Amber, `1` = fatigued Coral).
   * - `untrained`: Overdue heat scale (`0` = recently trained, `1` = most overdue Amber -> Violet).
   */
  mode: BodyMapMode;
  values: Partial<Record<MuscleSlug, number>>;
  sex?: BodySex;
  view?: BodyMapView;
  size?: BodyMapSize;
  surfaceTheme?: BodyMapSurfaceTheme;
  showViewToggle?: boolean;
  selectionMode?: boolean;
  valueLabels?: Partial<Record<MuscleSlug, string>>;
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
  '--bm-inert': 'color-mix(in srgb, var(--muted-foreground) 15%, transparent)',
  '--bm-stroke': 'color-mix(in srgb, var(--foreground) 16%, transparent)',
  '--bm-selected-stroke': 'var(--foreground)',
  '--bm-selected-glow': 'color-mix(in srgb, var(--accent-cobalt, #0080ff) 55%, transparent)',
} as CSSProperties;

const SURFACE_THEME_TOKENS: Record<BodyMapSurfaceTheme, CSSProperties> = {
  dark: {
    ...ROOT_TOKENS,
    '--bm-base-filter': 'brightness(0.56) contrast(1.18) saturate(0.85)',
    '--accent-cobalt': '#6c8eff',
    '--bm-base': 'rgba(139, 144, 154, 0.22)',
    '--bm-inert': 'rgba(139, 144, 154, 0.15)',
    '--bm-stroke': 'rgba(250, 250, 250, 0.16)',
  } as CSSProperties,
  light: {
    ...ROOT_TOKENS,
    '--bm-base-filter': 'brightness(0.90) contrast(1.10)',
    '--accent-cobalt': '#3b63e6',
    '--bm-base': 'rgba(82, 92, 107, 0.22)',
    '--bm-inert': 'rgba(82, 92, 107, 0.14)',
    '--bm-stroke': 'rgba(15, 23, 42, 0.16)',
  } as CSSProperties,
  transparent: {
    ...ROOT_TOKENS,
    '--accent-cobalt': '#6c8eff',
    '--bm-base': 'rgba(255, 255, 255, 0.20)',
    '--bm-inert': 'rgba(255, 255, 255, 0.12)',
    '--bm-stroke': 'rgba(255, 255, 255, 0.42)',
  } as CSSProperties,
};

const SIZE_HEIGHT_CLASS: Record<BodyMapSize, string> = {
  mini: 'h-9',
  compact: 'h-48',
  default: 'h-60',
  hero: 'h-64 sm:h-72',
};

const VIEW_OPTIONS: readonly { value: BodyMapView; label: string }[] = [
  { value: 'both', label: 'Both' },
  { value: 'front', label: 'Front' },
  { value: 'back', label: 'Back' },
];

function clampUnit(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function resolveMuscleFill(
  mode: BodyMapMode,
  rawValue: number | undefined,
  fallbackFill: string,
): MuscleFillResult {
  if (rawValue === undefined || !Number.isFinite(rawValue)) {
    return { fill: fallbackFill, intensity: 0 };
  }

  const intensity = clampUnit(rawValue);

  if (mode === 'volume') {
    if (intensity <= 0) return { fill: fallbackFill, intensity: 0 };
    const pct = Math.round(35 + intensity * 57);
    return {
      fill: `color-mix(in srgb, var(--accent-cobalt, #0080ff) ${pct}%, transparent)`,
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
  if (intensity <= 0) return { fill: fallbackFill, intensity: 0 };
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
  sex: BodySex;
  side: BodySide;
  viewData: SplitBodyView;
  mode: BodyMapMode;
  size: BodyMapSize;
  surfaceTheme?: BodyMapSurfaceTheme;
  values: Partial<Record<MuscleSlug, number>>;
  selectedSet: ReadonlySet<MuscleSlug>;
  hoveredSlug?: MuscleSlug | null;
  selectionMode?: boolean;
  silentSlugs?: ReadonlySet<MuscleSlug>;
  canInspect: boolean;
  onSelectMuscle?: (slug: MuscleSlug) => void;
  onInspectMuscle?: (slug: MuscleSlug) => void;
  onHoverMuscle?: (slug: MuscleSlug | null) => void;
  onFocusMuscle?: (slug: MuscleSlug | null) => void;
}

function BodyViewSvg({
  sex,
  side,
  viewData,
  mode,
  size,
  surfaceTheme,
  values,
  selectedSet,
  hoveredSlug,
  selectionMode = false,
  silentSlugs,
  canInspect,
  onSelectMuscle,
  onInspectMuscle,
  onHoverMuscle,
  onFocusMuscle,
}: BodyViewSvgProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);
  const rawId = useId();
  const clipId = `bm-clip-${sex}-${side}-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const isMini = size === 'mini';
  const isTransparent = surfaceTheme === 'transparent';
  const interactive = !isMini && (Boolean(onSelectMuscle) || canInspect);
  // Fallback silhouette <g data-body-inert> already fills unworked muscles with var(--bm-base),
  // so keeping unworkedFill transparent avoids double-stacking alpha on transparent/fallback modes.
  const unworkedFill = 'transparent';

  const handleActivate = (slug: MuscleSlug) => {
    onHoverMuscle?.(null);
    onFocusMuscle?.(null);
    if (onSelectMuscle) {
      onSelectMuscle(slug);
    } else {
      onInspectMuscle?.(slug);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<SVGGElement>, slug: MuscleSlug) => {
    if (!interactive) return;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    if (event.key === ' ') event.preventDefault();
    handleActivate(slug);
  };

  return (
    <svg
      data-body-side={side}
      viewBox={viewData.vb}
      role={interactive ? 'group' : 'img'}
      aria-label={side === 'front' ? 'Front muscle map' : 'Back muscle map'}
      className="bm-svg h-full w-auto max-h-full max-w-full min-h-0 shrink-0 select-none"
    >
      <defs>
        <clipPath id={clipId}>
          {INERT_BODY_PARTS.map((part) =>
            (viewData.inert[part] ?? []).map((d, index) => (
              <path key={`clip-inert-${part}-${index}`} d={d} />
            )),
          )}
          {MUSCLES_21.map((slug) =>
            (viewData.p[slug] ?? []).map((d, index) => (
              <path key={`clip-m-${slug}-${index}`} d={d} />
            )),
          )}
        </clipPath>
      </defs>

      {/* Silhouette fallback rendered immediately while WebP loads, in headless/jsdom, or on transparent sticker mode */}
      <g
        data-body-inert="true"
        aria-hidden="true"
        className={!isTransparent && imgLoaded && !imgFailed ? 'opacity-0 transition-opacity duration-150' : undefined}
      >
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
        {MUSCLES_21.map((slug) =>
          (viewData.p[slug] ?? []).map((d, index) => (
            <path
              key={`fallback-${slug}-${index}`}
              d={d}
              fill="var(--bm-base)"
              stroke="none"
            />
          )),
        )}
      </g>

      {!isTransparent && !imgFailed ? (
        <image
          href={getBodyBaseArtUrl(sex, side)}
          x="0"
          y="0"
          width="600"
          height="1200"
          preserveAspectRatio="xMidYMid meet"
          style={{ filter: 'var(--bm-base-filter)', pointerEvents: 'none' }}
          onLoad={() => setImgLoaded(true)}
          onError={() => setImgFailed(true)}
        />
      ) : null}

      {/* Blended heatmap tint layer clipped cleanly to body contours */}
      <g
        clipPath={`url(#${clipId})`}
        className="bm-muscle-layer"
        style={{ pointerEvents: 'none' }}
        aria-hidden="true"
      >
        {MUSCLES_21.map((slug) => {
          const paths = viewData.p[slug];
          if (!paths?.length) return null;
          const isSelected = selectedSet.has(slug);
          const isHovered = selectionMode && hoveredSlug === slug;
          const { fill: baseFill } = resolveMuscleFill(mode, values[slug], unworkedFill);
          const fill =
            selectionMode && isSelected
              ? 'color-mix(in srgb, var(--accent-cobalt, #0080ff) 95%, transparent)'
              : isHovered
                ? 'color-mix(in srgb, var(--accent-cobalt, #0080ff) 32%, transparent)'
                : baseFill;
          return (
            <g key={`tint-${slug}`}>
              {paths.map((d, index) => (
                <path
                  key={index}
                  d={d}
                  fill={fill}
                  stroke="none"
                  className="transition-[fill] duration-150"
                />
              ))}
            </g>
          );
        })}
      </g>

      {/* Unclipped interactive stroke, glow, and hit-target layer */}
      <g data-body-muscles="true">
        {MUSCLES_21.map((slug) => {
          const paths = viewData.p[slug];
          if (!paths?.length) return null;

          const label = MUSCLE_METADATA[slug].label;
          const { fill, intensity } = resolveMuscleFill(mode, values[slug], unworkedFill);
          const isSelected = selectedSet.has(slug);
          const isHovered = selectionMode && hoveredSlug === slug;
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
                  filter: isSelected
                    ? selectionMode
                      ? 'drop-shadow(0 0 8px var(--bm-selected-glow))'
                      : 'drop-shadow(0 0 6px var(--bm-selected-glow))'
                    : undefined,
                } as CSSProperties
              }
              className={
                interactive
                  ? 'cursor-pointer transition-opacity duration-200 hover:opacity-95 focus-visible:outline-none focus-visible:[&_path]:stroke-[var(--foreground)] focus-visible:[&_path]:stroke-2'
                  : undefined
              }
              onClick={interactive ? () => handleActivate(slug) : undefined}
              onFocus={exposeButton && onFocusMuscle ? () => onFocusMuscle(slug) : undefined}
              onBlur={exposeButton && onFocusMuscle ? () => onFocusMuscle(null) : undefined}
              onMouseEnter={canInspect && onHoverMuscle ? () => onHoverMuscle(slug) : undefined}
              onMouseLeave={canInspect && onHoverMuscle ? () => onHoverMuscle(null) : undefined}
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
                  fill="transparent"
                  pointerEvents="all"
                  stroke={
                    isSelected
                      ? 'var(--bm-selected-stroke)'
                      : isHovered
                        ? 'var(--accent-cobalt, #0080ff)'
                        : intensity > 0
                          ? 'var(--bm-stroke)'
                          : 'transparent'
                  }
                  strokeWidth={isSelected ? (selectionMode ? 2.25 : 2) : isHovered ? 1.25 : 0.75}
                  vectorEffect="non-scaling-stroke"
                  className="transition-[stroke] duration-150"
                />
              ))}
            </g>
          );
        })}
      </g>
    </svg>
  );
}

export function BodyMap({
  mode,
  values,
  sex = 'male',
  view = 'both',
  size = 'default',
  surfaceTheme,
  showViewToggle = false,
  selectionMode = false,
  valueLabels,
  selected,
  onSelectMuscle,
  className,
}: BodyMapProps) {
  const [geometry, setGeometry] = useState<SplitBodyGeometry | null>(() =>
    typeof window === 'undefined' ? null : peekSplitBodyPaths(),
  );
  const [viewOverride, setViewOverride] = useState<{
    propView: BodyMapView;
    chosen: BodyMapView;
  } | null>(null);
  const [hoveredMuscle, setHoveredMuscle] = useState<MuscleSlug | null>(null);
  const [focusedMuscle, setFocusedMuscle] = useState<MuscleSlug | null>(null);
  const [inspectedMuscle, setInspectedMuscle] = useState<MuscleSlug | null>(null);
  const [lastTappedMuscle, setLastTappedMuscle] = useState<MuscleSlug | null>(null);

  const activeView =
    viewOverride && viewOverride.propView === view ? viewOverride.chosen : view;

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

  const isMini = size === 'mini';
  const effectiveView = showViewToggle && !isMini ? activeView : view;
  const showFront = effectiveView === 'both' || effectiveView === 'front';
  const showBack = effectiveView === 'both' || effectiveView === 'back';
  const heightClass = SIZE_HEIGHT_CLASS[size];
  const rootStyle = surfaceTheme ? SURFACE_THEME_TOKENS[surfaceTheme] : ROOT_TOKENS;

  if (!geometry) {
    return (
      <div
        data-testid="body-map-loading"
        data-mode={mode}
        data-sex={sex}
        data-view={effectiveView}
        data-size={size}
        data-surface-theme={surfaceTheme}
        aria-busy="true"
        style={rootStyle}
        className={`flex items-center justify-center w-full overflow-hidden py-0.5 ${isMini ? 'gap-0.5' : 'gap-4'} ${heightClass} ${className ?? ''}`.trim()}
      >
        {showFront ? (
          <div className="aspect-[1/2] h-full max-h-full min-h-0 animate-pulse rounded-xl bg-surface-elevated/60" />
        ) : null}
        {showBack ? (
          <div className="aspect-[1/2] h-full max-h-full min-h-0 animate-pulse rounded-xl bg-surface-elevated/60" />
        ) : null}
      </div>
    );
  }

  const sexViews = geometry[sex] ?? geometry.male;
  const canInspect = !isMini && (Boolean(valueLabels) || Boolean(selectionMode));
  const selectedSet = new Set<MuscleSlug>(
    selected ?? (!onSelectMuscle && inspectedMuscle ? [inspectedMuscle] : []),
  );
  const backSilentSlugs =
    showFront && showBack
      ? new Set<MuscleSlug>(Object.keys(sexViews.front.p) as MuscleSlug[])
      : undefined;

  const toggleInspectedMuscle = (slug: MuscleSlug) =>
    setInspectedMuscle((prev) => (prev === slug ? null : slug));

  const handleSelectWithFeedback = onSelectMuscle
    ? (slug: MuscleSlug) => {
        if (selectionMode) {
          setLastTappedMuscle(slug);
        }
        onSelectMuscle(slug);
      }
    : undefined;

  const effectiveLastTapped =
    lastTappedMuscle && selectedSet.has(lastTappedMuscle) ? lastTappedMuscle : null;

  const calloutSlug =
    hoveredMuscle ??
    focusedMuscle ??
    (selectionMode
      ? (effectiveLastTapped ?? selected?.[selected.length - 1] ?? null)
      : onSelectMuscle
        ? (selected?.[0] ?? null)
        : (inspectedMuscle ?? selected?.[0] ?? null));
  const calloutMetric =
    calloutSlug && valueLabels
      ? valueLabels[calloutSlug]
      : calloutSlug && selectionMode
        ? selectedSet.has(calloutSlug)
          ? 'Selected'
          : 'Tap to select'
        : undefined;
  const showCallout = canInspect && Boolean(calloutSlug);

  return (
    <div
      data-testid="body-map"
      data-mode={mode}
      data-sex={sex}
      data-view={effectiveView}
      data-size={size}
      data-surface-theme={surfaceTheme}
      style={rootStyle}
      className={`flex flex-col items-center ${isMini ? '' : 'gap-2.5'} ${className ?? ''}`.trim()}
    >
      {showViewToggle && !isMini ? (
        <div
          role="group"
          aria-label="Body view"
          className="inline-flex items-center gap-0.5 rounded-lg bg-surface-sub border border-border p-0.5"
        >
          {VIEW_OPTIONS.map((opt) => {
            const active = effectiveView === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setHoveredMuscle(null);
                  setFocusedMuscle(null);
                  setViewOverride({ propView: view, chosen: opt.value });
                }}
                className={`touch-target rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                  active
                    ? 'segmented-pill-active'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      ) : null}

      <div
        className={`flex items-center justify-center w-full overflow-hidden py-0.5 ${isMini ? 'gap-0.5' : 'gap-4'} ${heightClass}`}
      >
        {showFront ? (
          <div className={`h-full min-h-0 flex items-center justify-center ${showBack ? 'max-w-[48%]' : 'max-w-full'}`}>
            <BodyViewSvg
              key={`${sex}-front-${surfaceTheme === 'transparent' ? 'vec' : 'img'}`}
              sex={sex}
              side="front"
              viewData={sexViews.front}
              mode={mode}
              size={size}
              surfaceTheme={surfaceTheme}
              values={values}
              selectedSet={selectedSet}
              hoveredSlug={hoveredMuscle ?? focusedMuscle}
              selectionMode={selectionMode}
              canInspect={canInspect}
              onSelectMuscle={handleSelectWithFeedback}
              onInspectMuscle={canInspect && !onSelectMuscle ? toggleInspectedMuscle : undefined}
              onHoverMuscle={canInspect ? setHoveredMuscle : undefined}
              onFocusMuscle={canInspect ? setFocusedMuscle : undefined}
            />
          </div>
        ) : null}
        {showBack ? (
          <div className={`h-full min-h-0 flex items-center justify-center ${showFront ? 'max-w-[48%]' : 'max-w-full'}`}>
            <BodyViewSvg
              key={`${sex}-back-${surfaceTheme === 'transparent' ? 'vec' : 'img'}`}
              sex={sex}
              side="back"
              viewData={sexViews.back}
              mode={mode}
              size={size}
              surfaceTheme={surfaceTheme}
              values={values}
              selectedSet={selectedSet}
              hoveredSlug={hoveredMuscle ?? focusedMuscle}
              selectionMode={selectionMode}
              silentSlugs={backSilentSlugs}
              canInspect={canInspect}
              onSelectMuscle={handleSelectWithFeedback}
              onInspectMuscle={canInspect && !onSelectMuscle ? toggleInspectedMuscle : undefined}
              onHoverMuscle={canInspect ? setHoveredMuscle : undefined}
              onFocusMuscle={canInspect ? setFocusedMuscle : undefined}
            />
          </div>
        ) : null}
      </div>

      {showCallout && calloutSlug ? (
        <div
          data-testid="body-map-callout"
          aria-live="polite"
          className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium tabular-nums border ${
            selectionMode && selectedSet.has(calloutSlug)
              ? 'bg-cobalt/15 border-cobalt/40 text-foreground'
              : 'bg-surface-sub border-border text-foreground'
          }`}
        >
          <span>{MUSCLE_METADATA[calloutSlug].label}</span>
          {calloutMetric ? (
            <>
              <span aria-hidden="true" className="text-muted-foreground">{' · '}</span>
              <span
                className={
                  selectionMode && selectedSet.has(calloutSlug)
                    ? 'text-cobalt font-semibold'
                    : 'text-muted-foreground'
                }
              >
                {calloutMetric}
              </span>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export default BodyMap;
