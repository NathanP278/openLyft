'use client';

import React, { useMemo, useState } from 'react';
import { CALISTHENICS_LADDERS } from '@/lib/routines/calisthenics-ladders';
import type { CatalogExercise } from '@/types/exercise';

export interface CalisthenicsLadderStripProps {
  catalogById: Map<string, CatalogExercise>;
  onSelectExercise: (exercise: CatalogExercise) => void;
}

export function CalisthenicsLadderStrip({
  catalogById,
  onSelectExercise,
}: CalisthenicsLadderStripProps) {
  const [activeLadderId, setActiveLadderId] = useState<string | null>(null);

  const activeLadder = useMemo(
    () => CALISTHENICS_LADDERS.find((l) => l.id === activeLadderId) ?? null,
    [activeLadderId],
  );

  return (
    <section className="space-y-2">
      <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        Calisthenics Progression Ladders
      </h2>
      <div className="relative">
        <div className="flex gap-2 overflow-x-auto pb-1 pr-10">
          {CALISTHENICS_LADDERS.map((ladder) => (
            <button
              key={ladder.id}
              type="button"
              aria-pressed={activeLadderId === ladder.id}
              onClick={() =>
                setActiveLadderId((cur) => (cur === ladder.id ? null : ladder.id))
              }
              className={`touch-target rounded-2xl px-3.5 py-2.5 text-left shrink-0 space-y-0.5 transition-colors ${
                activeLadderId === ladder.id ? 'liquid-pill-primary' : 'surface-glass-card hover:border-border-focus/80'
              }`}
            >
              <p className="text-xs font-semibold">{ladder.name}</p>
              <p className="text-[11px] opacity-80 tabular-nums">
                {ladder.steps.length} rungs
              </p>
            </button>
          ))}
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-background to-transparent"
        />
      </div>

      {activeLadder ? (
        <div className="surface-glass-card rounded-2xl p-3 space-y-1.5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-foreground">{activeLadder.name}</p>
            <button
              type="button"
              onClick={() => setActiveLadderId(null)}
              className="text-[11px] text-muted-foreground hover:text-foreground"
            >
              Close
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {activeLadder.steps.map((rung) => {
              const match = catalogById.get(rung.exerciseId);
              return (
                <button
                  key={rung.exerciseId}
                  type="button"
                  onClick={() => match && onSelectExercise(match)}
                  className="touch-target px-3 py-2 rounded-xl liquid-pill-glass text-left flex items-center justify-between gap-2 text-xs"
                >
                  <span className="truncate font-medium text-foreground">
                    {rung.step}. {rung.name}
                  </span>
                  <span className="text-[11px] text-cobalt tabular-nums shrink-0">
                    {rung.targetHoldSec
                      ? `${rung.targetHoldSec}s`
                      : `${rung.targetReps ?? 10} reps`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </section>
  );
}
