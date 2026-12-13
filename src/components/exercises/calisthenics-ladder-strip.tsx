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
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-foreground">
            Skill &amp; Bodyweight Progressions
          </h2>
          <p className="text-xs text-muted-foreground">
            Pick a movement path to inspect each progression step and target milestone.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {CALISTHENICS_LADDERS.map((ladder) => {
          const isActive = activeLadderId === ladder.id;
          return (
            <button
              key={ladder.id}
              type="button"
              aria-pressed={isActive}
              onClick={() =>
                setActiveLadderId((cur) => (cur === ladder.id ? null : ladder.id))
              }
              className={`touch-target rounded-xl px-4 py-3 text-left space-y-1 transition-colors surface-glass-card ${
                isActive
                  ? 'ring-1 ring-cobalt/70 border-cobalt/60 bg-surface-elevated/60'
                  : 'hover:border-border-focus'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-foreground truncate">{ladder.name}</p>
                <span className="text-[11px] font-medium text-muted-foreground tabular-nums shrink-0">
                  {ladder.steps.length} steps
                </span>
              </div>
              <p className="text-xs text-muted-foreground truncate">
                {ladder.steps[0]?.name} → {ladder.steps[ladder.steps.length - 1]?.name}
              </p>
            </button>
          );
        })}
      </div>

      {activeLadder ? (
        <div className="surface-glass-card rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold text-foreground">{activeLadder.name}</p>
            <button
              type="button"
              onClick={() => setActiveLadderId(null)}
              className="touch-target px-2.5 py-1 rounded-md text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              Close
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {activeLadder.steps.map((rung) => {
              const match = catalogById.get(rung.exerciseId);
              return (
                <button
                  key={rung.exerciseId}
                  type="button"
                  onClick={() => match && onSelectExercise(match)}
                  className="touch-target px-3 py-2.5 rounded-lg liquid-pill-glass text-left flex items-center justify-between gap-2 text-xs hover:bg-surface-elevated/70 transition-colors"
                >
                  <span className="truncate font-medium text-foreground">
                    {rung.step}. {rung.name}
                  </span>
                  <span className="text-[11px] text-cobalt font-medium tabular-nums shrink-0">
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
