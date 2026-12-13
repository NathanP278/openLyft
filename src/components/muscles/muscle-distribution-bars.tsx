'use client';

import React from 'react';
import type { MuscleDistributionRow } from '@/lib/muscles/distribution';
import type { MuscleSlug } from '@/types/exercise';

export interface MuscleDistributionBarsProps {
  rows: MuscleDistributionRow[];
  selected?: MuscleSlug | null;
  onSelectMuscle?: (slug: MuscleSlug) => void;
  emptyMessage?: string;
}

function formatSetCount(n: number): string {
  const safe = Number.isFinite(n) ? n : 0;
  const rounded = Math.round(safe * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export function MuscleDistributionBars({
  rows,
  selected = null,
  onSelectMuscle,
  emptyMessage = 'No completed working sets yet.',
}: MuscleDistributionBarsProps): React.ReactElement {
  if (rows.length === 0) {
    return (
      <p className="py-4 text-center text-xs text-muted-foreground">
        {emptyMessage}
      </p>
    );
  }

  const maxSets = rows.reduce((m, r) => Math.max(m, r.sets), 0);

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-muted-foreground px-1">
        <span>Muscle</span>
        <span>Completed Sets</span>
      </div>

      <div className="space-y-1.5">
        {rows.map((row) => {
          const isSelected = selected === row.slug;
          const hasTarget = typeof row.target === 'number' && Number.isFinite(row.target) && row.target > 0;
          const scaleMax = hasTarget
            ? Math.max(row.target as number, row.sets, 1)
            : Math.max(maxSets, 1);
          const fillRatio =
            row.sets <= 0 ? 0 : Math.min(1, Math.max(0.04, row.sets / scaleMax));
          const targetMarkerPct =
            hasTarget && row.sets > (row.target as number)
              ? ((row.target as number) / scaleMax) * 100
              : null;
          const countLabel = hasTarget
            ? `${formatSetCount(row.sets)} / ${formatSetCount(row.target as number)} sets`
            : formatSetCount(row.sets);

          const content = (
            <>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-foreground truncate">{row.label}</span>
                <span className="shrink-0 font-semibold text-foreground tabular-nums">
                  {countLabel}
                </span>
              </div>
              <div className="relative h-1.5 w-full rounded-full bg-[var(--surface-track)] overflow-hidden">
                <div
                  className="h-full w-full origin-left rounded-full bg-cobalt transition-transform duration-300 motion-reduce:transition-none"
                  style={{ transform: `scaleX(${fillRatio.toFixed(3)})` }}
                />
                {targetMarkerPct !== null ? (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 bottom-0 w-0.5 bg-foreground/70"
                    style={{ left: `${targetMarkerPct.toFixed(1)}%` }}
                  />
                ) : null}
              </div>
            </>
          );

          if (onSelectMuscle) {
            return (
              <button
                key={row.slug}
                type="button"
                aria-pressed={isSelected}
                onClick={() => onSelectMuscle(row.slug)}
                className={`touch-target w-full rounded-lg px-2.5 py-1.5 text-left space-y-1.5 transition-colors ${
                  isSelected
                    ? 'bg-cobalt/12 ring-1 ring-cobalt/45'
                    : 'hover:bg-surface-elevated/70'
                }`}
              >
                {content}
              </button>
            );
          }

          return (
            <div
              key={row.slug}
              className={`rounded-lg px-2.5 py-1.5 space-y-1.5 ${
                isSelected ? 'bg-cobalt/12 ring-1 ring-cobalt/45' : ''
              }`}
            >
              {content}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default MuscleDistributionBars;
