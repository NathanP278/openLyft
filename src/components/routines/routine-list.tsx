'use client';

import React, { useState } from 'react';
import { Check, Copy, Edit3, Play, Sparkles, Trash2 } from 'lucide-react';
import { db, generateId } from '@/lib/db/openlyft-db';
import { STARTER_PROGRAMS, installStarterProgram } from '@/lib/routines/starters';
import { useUiStore } from '@/stores/ui-store';
import type { Routine, RoutineFolder } from '@/types/workout';

export interface RoutineListProps {
  routines: Routine[];
  folders: RoutineFolder[];
  onStartRoutine: (routine: Routine) => void;
  onEditRoutine: (routine: Routine) => void;
}

export function RoutineList({
  routines,
  folders,
  onStartRoutine,
  onEditRoutine,
}: RoutineListProps) {
  const [installingId, setInstallingId] = useState<string | null>(null);

  const handleDuplicate = async (routine: Routine) => {
    const now = Date.now();
    await db.routines.put({
      ...routine,
      id: generateId('rtn'),
      name: `${routine.name} (Copy)`,
      order: routines.length,
      slots: routine.slots.map((s) => ({ ...s, id: generateId('slot') })),
      createdAt: now,
      updatedAt: now,
    });
  };

  const handleDelete = async (routine: Routine) => {
    const prevSettings = await db.userSettings.get('active');
    await db.transaction('rw', [db.routines, db.userSettings], async () => {
      await db.routines.delete(routine.id);
      const settings = await db.userSettings.get('active');
      if (!settings) return;
      const nextRotation = settings.rotationIds.filter((id) => id !== routine.id);
      const nextWeekly = { ...settings.weeklyPlan };
      let weeklyChanged = false;
      for (const [day, val] of Object.entries(nextWeekly)) {
        if (val === routine.id) {
          delete nextWeekly[day as keyof typeof nextWeekly];
          weeklyChanged = true;
        }
      }
      if (nextRotation.length !== settings.rotationIds.length || weeklyChanged) {
        await db.userSettings.put({
          ...settings,
          rotationIds: nextRotation,
          rotationIndex:
            nextRotation.length === 0
              ? 0
              : Math.min(settings.rotationIndex, nextRotation.length - 1),
          weeklyPlan: nextWeekly,
          updatedAt: Date.now(),
        });
      }
    });
    useUiStore.getState().showUndoToast(`Deleted "${routine.name}"`, async () => {
      await db.transaction('rw', [db.routines, db.userSettings], async () => {
        await db.routines.put({ ...routine, updatedAt: Date.now() });
        if (prevSettings) {
          await db.userSettings.put({ ...prevSettings, updatedAt: Date.now() });
        }
      });
    });
  };

  const handleInstallProgram = async (programId: string) => {
    setInstallingId(programId);
    try {
      await installStarterProgram(programId);
    } finally {
      setInstallingId(null);
    }
  };

  const folderNameById = new Map(folders.map((f) => [f.id, f.name]));
  const installedFolderNames = new Set(folders.map((f) => f.name));

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-foreground">
          My Routines ({routines.length})
        </h2>

        {routines.length === 0 ? (
          <div className="surface-glass-card rounded-3xl p-6 text-center space-y-2">
            <p className="text-sm font-medium text-foreground">No routines saved yet</p>
            <p className="text-xs text-muted-foreground">
              Build a custom split above or install one of the ready-to-lift starter programs below.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {routines.map((routine) => {
              const workingSets = routine.slots.reduce((sum, s) => sum + Math.max(0, s.sets), 0);
              const folderLabel = routine.folderId ? folderNameById.get(routine.folderId) : null;
              return (
                <article
                  key={routine.id}
                  className="surface-glass-card rounded-2xl p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        {folderLabel ? (
                          <span className="text-xs font-medium text-muted-foreground">
                            {folderLabel}
                          </span>
                        ) : null}
                        <h3 className="text-base font-semibold text-foreground">
                          {routine.name}
                        </h3>
                      </div>
                      <span className="surface-glass-pill px-2.5 py-0.5 rounded-full text-[11px] text-muted-foreground tabular-nums shrink-0">
                        {routine.slots.length} ex · {workingSets} sets
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground line-clamp-2">
                      {routine.slots.map((s) => s.nameSnapshot).join(' · ') || 'Empty routine'}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onStartRoutine(routine)}
                      className="touch-target px-4 py-2 rounded-full liquid-pill-primary text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                      <span>Start</span>
                    </button>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onEditRoutine(routine)}
                        aria-label={`Edit ${routine.name}`}
                        className="touch-target w-9 h-9 rounded-full liquid-pill-glass inline-flex items-center justify-center text-muted-foreground hover:text-foreground"
                      >
                        <Edit3 className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDuplicate(routine)}
                        aria-label={`Duplicate ${routine.name}`}
                        className="touch-target w-9 h-9 rounded-full liquid-pill-glass inline-flex items-center justify-center text-muted-foreground hover:text-foreground"
                      >
                        <Copy className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(routine)}
                        aria-label={`Delete ${routine.name}`}
                        className="touch-target w-9 h-9 rounded-full liquid-pill-glass inline-flex items-center justify-center text-coral/85 hover:text-coral"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-cobalt" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-foreground">Starter Programs</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {STARTER_PROGRAMS.map((program) => {
            const isInstalled = installedFolderNames.has(program.name);
            return (
              <article
                key={program.id}
                className="surface-glass-card rounded-2xl p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-muted-foreground">
                      {program.tagline}
                    </span>
                    {isInstalled ? (
                      <span className="inline-flex items-center gap-1 rounded-full surface-glass-pill px-2 py-0.5 text-[11px] font-semibold text-emerald shrink-0">
                        <Check className="w-3 h-3" aria-hidden="true" />
                        <span>Installed</span>
                      </span>
                    ) : null}
                  </div>
                  <h3 className="text-sm font-semibold text-foreground">{program.name}</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {program.description}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={installingId === program.id}
                  onClick={() => void handleInstallProgram(program.id)}
                  className="touch-target w-full py-2 rounded-full liquid-pill-glass text-xs font-semibold text-foreground disabled:opacity-50"
                >
                  {installingId === program.id
                    ? 'Installing...'
                    : isInstalled
                      ? `Install Again (${program.routines.length} routines)`
                      : `Install (${program.routines.length} routines)`}
                </button>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
