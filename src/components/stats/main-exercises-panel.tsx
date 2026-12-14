'use client';

import React, { useMemo, useState } from 'react';
import { ChevronRight, TrendingUp } from 'lucide-react';
import { ExerciseArt } from '@/components/exercises/exercise-art';
import {
  computeMainExercises,
  type MainExercisesRange,
} from '@/lib/analytics/main-exercises';
import type { CatalogExercise } from '@/types/exercise';
import type { WorkoutSession } from '@/types/workout';

const RANGES: ReadonlyArray<{ id: MainExercisesRange; label: string }> = [
  { id: '30d', label: '30d' },
  { id: '3m', label: '3m' },
  { id: 'year', label: 'Year' },
  { id: 'all', label: 'All' },
];

export interface MainExercisesPanelProps {
  sessions: WorkoutSession[];
  catalogById: Map<string, CatalogExercise>;
  onInspectExercise: (exerciseId: string) => void;
  referenceNowMs?: number;
}

function MiniSparkline({
  values,
  progressing,
}: {
  values: number[];
  progressing: boolean;
}) {
  if (values.length === 0) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const isFlat = max === min;
  const span = Math.max(1, max - min);
  const coords = values.map((v, idx) => {
    const x = values.length === 1 ? 32 : 4 + (idx / (values.length - 1)) * 56;
    const y = values.length === 1 || isFlat ? 12 : 20 - ((v - min) / span) * 16;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  return (
    <svg
      data-sparkline="true"
      viewBox="0 0 64 24"
      aria-hidden="true"
      className="w-16 h-6 shrink-0"
    >
      {values.length > 1 ? (
        <polyline
          fill="none"
          stroke={progressing ? 'var(--accent-emerald, #4caf79)' : 'var(--muted-foreground)'}
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={coords.join(' ')}
        />
      ) : (
        <circle
          cx="32"
          cy="12"
          r="3"
          fill="var(--muted-foreground)"
        />
      )}
    </svg>
  );
}

export function MainExercisesPanel({
  sessions,
  catalogById,
  onInspectExercise,
  referenceNowMs,
}: MainExercisesPanelProps): React.ReactElement {
  const [range, setRange] = useState<MainExercisesRange>('30d');
  const [fallbackNow] = useState<number>(() => Date.now());
  const effectiveNow = referenceNowMs ?? fallbackNow;

  const rows = useMemo(
    () => computeMainExercises(sessions, catalogById, range, effectiveNow),
    [sessions, catalogById, range, effectiveNow],
  );

  return (
    <section className="surface-glass-card rounded-xl overflow-hidden h-full flex flex-col">
      <div className="px-5 py-4 border-b border-border flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <h2 className="text-sm font-semibold text-foreground inline-flex items-center gap-1.5">
            <TrendingUp className="w-4 h-4 text-cobalt" aria-hidden="true" />
            <span>Main Exercises</span>
          </h2>
          <p className="text-xs text-muted-foreground">
            Most frequent lifts &amp; e1RM trend
          </p>
        </div>

        <div
          role="group"
          aria-label="Main exercises timeframe"
          className="inline-flex rounded-lg p-0.5 bg-surface-sub border border-border gap-0.5"
        >
          {RANGES.map((r) => (
            <button
              key={r.id}
              type="button"
              aria-pressed={range === r.id}
              onClick={() => setRange(r.id)}
              className={`touch-target h-7 px-2.5 rounded-md text-xs font-medium inline-flex items-center transition-colors ${
                range === r.id
                  ? 'bg-surface-elevated text-foreground font-semibold'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="flex-1 flex items-center justify-center px-5 py-8 text-center">
          <p className="text-xs text-muted-foreground max-w-[260px]">
            Complete working sets in this timeframe to see your most frequent exercises and trends.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-border flex-1">
          {rows.slice(0, 10).map((row) => (
            <button
              key={row.exerciseId}
              type="button"
              onClick={() => onInspectExercise(row.exerciseId)}
              className="touch-target w-full hover:bg-surface-elevated/60 px-5 py-3 flex items-center justify-between gap-3 text-left transition-colors"
            >
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <ExerciseArt slug={row.artSlug} size={36} animate={false} />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground truncate">{row.name}</p>
                  <p className="text-[11px] text-muted-foreground tabular-nums inline-flex items-center gap-1.5 flex-wrap">
                    <span>
                      {row.sessionCount} {row.sessionCount === 1 ? 'session' : 'sessions'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        row.trend === 'progressing'
                          ? 'text-emerald font-medium'
                          : 'text-muted-foreground'
                      }
                    >
                      {row.trend === 'progressing' ? 'Progressing' : 'Maintaining'}
                    </span>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <MiniSparkline
                  values={row.sparkline}
                  progressing={row.trend === 'progressing'}
                />
                <ChevronRight className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
              </div>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
