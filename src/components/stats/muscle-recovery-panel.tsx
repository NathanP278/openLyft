'use client';

import React, { useMemo, useState } from 'react';
import { MUSCLES_21, MUSCLE_METADATA } from '@/lib/muscles/muscles';
import { computeMuscleRecovery } from '@/lib/training/recovery';
import { BodyMap, type BodyMapMode } from '@/components/muscles/body-map';
import type { CatalogExercise, MuscleSlug } from '@/types/exercise';
import type { WorkoutSession } from '@/types/workout';

export interface MuscleRecoveryPanelProps {
  sessions: WorkoutSession[];
  catalogById: Map<string, CatalogExercise>;
  weeklyGoals: Partial<Record<MuscleSlug, number>>;
  bodyMapSex: 'male' | 'female';
  referenceNowMs: number;
}

export function MuscleRecoveryPanel({
  sessions,
  catalogById,
  weeklyGoals,
  bodyMapSex,
  referenceNowMs,
}: MuscleRecoveryPanelProps) {
  const [mode, setMode] = useState<BodyMapMode>('recovery');
  const [showAll, setShowAll] = useState(false);

  const recoveryMap = useMemo(
    () => computeMuscleRecovery(sessions, catalogById, weeklyGoals, referenceNowMs),
    [sessions, catalogById, weeklyGoals, referenceNowMs],
  );

  const bodyValues = useMemo(() => {
    const values: Partial<Record<MuscleSlug, number>> = {};
    for (const slug of MUSCLES_21) {
      const state = recoveryMap[slug];
      if (mode === 'recovery') {
        values[slug] = state.fatigue;
      } else if (mode === 'volume') {
        values[slug] = Math.min(1, state.weeklyHardSets / Math.max(1, state.weeklyTarget));
      } else {
        values[slug] =
          state.daysSinceTrained === null
            ? 1
            : Math.min(1, state.daysSinceTrained / 10);
      }
    }
    return values;
  }, [recoveryMap, mode]);

  const ranked = useMemo(() => {
    return MUSCLES_21.map((slug) => recoveryMap[slug])
      .filter((m) => showAll || !MUSCLE_METADATA[m.slug].isMinor || m.weeklyHardSets > 0)
      .sort((a, b) =>
        mode === 'recovery'
          ? b.fatigue - a.fatigue
          : mode === 'volume'
            ? b.weeklyHardSets - a.weeklyHardSets
            : (b.daysSinceTrained ?? 99) - (a.daysSinceTrained ?? 99),
      );
  }, [recoveryMap, mode, showAll]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-foreground">21-Muscle Recovery &amp; Landmarks</h2>
          <p className="text-xs text-muted-foreground">
            ACWR-modulated half-life recovery paired with weekly hard-set targets.
          </p>
        </div>

        <div role="group" aria-label="Muscle map view" className="inline-flex rounded-full p-1 surface-glass-pill gap-1">
          {(
            [
              ['recovery', 'Recovery'],
              ['volume', 'Weekly Sets'],
              ['untrained', 'Untrained'],
            ] as const
          ).map(([m, label]) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => setMode(m)}
              className={`touch-target h-8 px-3 rounded-full text-xs font-medium inline-flex items-center ${
                mode === m ? 'liquid-pill-primary' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <section className="surface-glass-card rounded-3xl p-5 flex flex-col md:flex-row items-center gap-6">
        <div className="w-52 shrink-0">
          <BodyMap mode={mode} sex={bodyMapSex} values={bodyValues} />
        </div>

        <div className="flex-1 w-full space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {(showAll ? ranked : ranked.slice(0, 12)).map((item) => {
            const weeklyPct = Math.min(100, Math.round((item.weeklyHardSets / Math.max(1, item.weeklyTarget)) * 100));
            const statusColor =
              item.status === 'ready'
                ? 'text-emerald'
                : item.status === 'recovering'
                  ? 'text-amber'
                  : 'text-coral';
            const barFillPct = mode === 'volume' ? weeklyPct : item.readinessPct;
            const barColor =
              mode === 'volume'
                ? 'bg-cobalt'
                : item.status === 'ready'
                  ? 'bg-emerald'
                  : item.status === 'recovering'
                    ? 'bg-amber'
                    : 'bg-coral';
            return (
              <div key={item.slug} className="rounded-2xl bg-surface-sub/60 border border-border/50 p-3 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-foreground">
                    {MUSCLE_METADATA[item.slug].label}
                  </span>
                  <span className={`font-semibold tabular-nums ${statusColor}`}>
                    {mode === 'volume'
                      ? `${weeklyPct}% target`
                      : `${item.readinessPct}% ready${item.hoursToReady > 0 ? ` · ${item.hoursToReady}h` : ''}`}
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-surface-sub overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-transform duration-300 origin-left ${barColor}`}
                    style={{ transform: `scaleX(${Math.max(0, Math.min(1, barFillPct / 100))})` }}
                  />
                </div>
                <p className="text-[11px] text-muted-foreground tabular-nums">
                  {item.weeklyHardSets} / {item.weeklyTarget} hard sets (7d)
                </p>
              </div>
            );
          })}
          </div>
          <button
            type="button"
            onClick={() => setShowAll((v) => !v)}
            className="touch-target px-3.5 py-2 rounded-full liquid-pill-glass text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            {showAll ? 'Show top muscles' : `Show all 21 muscles`}
          </button>
        </div>
      </section>
    </div>
  );
}
