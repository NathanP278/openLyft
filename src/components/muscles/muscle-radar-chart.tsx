'use client';

import React from 'react';
import { RADAR_AXES, type RadarAxis } from '@/lib/muscles/distribution';

export interface MuscleRadarChartProps {
  current: Record<RadarAxis, number>;
  previous?: Record<RadarAxis, number> | null;
  currentLabel?: string;
  previousLabel?: string;
}

const CX = 130;
const CY = 115;
const RADIUS = 74;
const LABEL_RADIUS = 96;
const RING_LEVELS = [0.25, 0.5, 0.75, 1] as const;

function polarPoint(axisIndex: number, ratio: number, radius = RADIUS): { x: number; y: number } {
  const safeRatio = Number.isFinite(ratio) ? Math.max(0, Math.min(1, ratio)) : 0;
  const angle = -Math.PI / 2 + (axisIndex * 2 * Math.PI) / RADAR_AXES.length;
  return {
    x: CX + Math.cos(angle) * radius * safeRatio,
    y: CY + Math.sin(angle) * radius * safeRatio,
  };
}

function safeValue(raw: number | undefined): number {
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? raw : 0;
}

function buildPolygonPoints(values: Record<RadarAxis, number>, maxVal: number): string {
  const denom = Number.isFinite(maxVal) && maxVal > 0 ? maxVal : 1;
  return RADAR_AXES.map((axis, idx) => {
    const raw = safeValue(values[axis.key]);
    const ratio = raw > 0 ? raw / denom : 0;
    const pt = polarPoint(idx, ratio);
    return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
  }).join(' ');
}

function hasAnyPositive(values: Record<RadarAxis, number> | null | undefined): boolean {
  if (!values) return false;
  return RADAR_AXES.some((axis) => safeValue(values[axis.key]) > 0);
}

export function MuscleRadarChart({
  current,
  previous = null,
  currentLabel = 'Current',
  previousLabel = 'Previous',
}: MuscleRadarChartProps): React.ReactElement {
  const hasCurrent = hasAnyPositive(current);
  const hasPrevious = hasAnyPositive(previous);

  const maxVal = RADAR_AXES.reduce((m, axis) => {
    const c = safeValue(current[axis.key]);
    const p = previous ? safeValue(previous[axis.key]) : 0;
    return Math.max(m, c, p);
  }, 0);

  const summaryText = RADAR_AXES.map(
    (axis) => `${axis.label}: ${Math.round(safeValue(current[axis.key]) * 10) / 10} sets`,
  ).join(', ');

  return (
    <div className="flex flex-col items-center gap-2">
      <svg
        viewBox="0 0 260 230"
        role="img"
        aria-label={`Muscle distribution radar: ${summaryText}`}
        className="w-full max-w-[260px] h-auto select-none overflow-visible"
      >
        {/* Concentric hexagonal rings */}
        {RING_LEVELS.map((level) => {
          const ringPoints = RADAR_AXES.map((_, idx) => {
            const pt = polarPoint(idx, level);
            return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
          }).join(' ');
          return (
            <polygon
              key={level}
              points={ringPoints}
              fill="none"
              stroke="var(--border)"
              strokeWidth={level === 1 ? 1.2 : 0.85}
            />
          );
        })}

        {/* Axis spokes */}
        {RADAR_AXES.map((axis, idx) => {
          const outer = polarPoint(idx, 1);
          return (
            <line
              key={axis.key}
              x1={CX}
              y1={CY}
              x2={outer.x.toFixed(1)}
              y2={outer.y.toFixed(1)}
              stroke="var(--border)"
              strokeWidth={0.85}
            />
          );
        })}

        {/* Previous period comparison polygon */}
        {hasPrevious && previous && maxVal > 0 ? (
          <polygon
            data-testid="radar-polygon-previous"
            points={buildPolygonPoints(previous, maxVal)}
            fill="color-mix(in srgb, var(--muted-foreground) 16%, transparent)"
            stroke="var(--muted-foreground)"
            strokeWidth={1.5}
            strokeDasharray="4 3"
            strokeLinejoin="round"
          />
        ) : null}

        {/* Current period polygon */}
        {hasCurrent && maxVal > 0 ? (
          <>
            <polygon
              data-testid="radar-polygon-current"
              points={buildPolygonPoints(current, maxVal)}
              fill="color-mix(in srgb, var(--accent-cobalt, #6c8eff) 28%, transparent)"
              stroke="var(--accent-cobalt, #6c8eff)"
              strokeWidth={2}
              strokeLinejoin="round"
            />
            {RADAR_AXES.map((axis, idx) => {
              const raw = safeValue(current[axis.key]);
              if (raw <= 0) return null;
              const pt = polarPoint(idx, raw / maxVal);
              return (
                <circle
                  key={`dot-${axis.key}`}
                  cx={pt.x.toFixed(1)}
                  cy={pt.y.toFixed(1)}
                  r={3}
                  fill="var(--accent-cobalt, #6c8eff)"
                />
              );
            })}
          </>
        ) : null}

        {/* Axis labels */}
        {RADAR_AXES.map((axis, idx) => {
          const pos = polarPoint(idx, 1, LABEL_RADIUS);
          const textAnchor =
            Math.abs(pos.x - CX) < 6 ? 'middle' : pos.x > CX ? 'start' : 'end';
          const dominantBaseline =
            pos.y < CY - 40 ? 'auto' : pos.y > CY + 40 ? 'hanging' : 'central';
          return (
            <text
              key={`label-${axis.key}`}
              x={pos.x.toFixed(1)}
              y={pos.y.toFixed(1)}
              textAnchor={textAnchor}
              dominantBaseline={dominantBaseline}
              className="fill-muted-foreground text-[11px] font-medium"
            >
              {axis.label}
            </text>
          );
        })}
      </svg>

      {/* Legend */}
      <div className="flex items-center justify-center gap-4 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="w-2.5 h-2.5 rounded-full bg-cobalt" />
          <span className="font-medium text-foreground">{currentLabel}</span>
        </span>
        {hasPrevious ? (
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="w-2.5 h-2.5 rounded-full border border-dashed border-muted-foreground bg-muted-foreground/20"
            />
            <span>{previousLabel}</span>
          </span>
        ) : null}
      </div>
    </div>
  );
}

export default MuscleRadarChart;
