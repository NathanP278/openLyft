'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { FileUp, Plus } from 'lucide-react';
import { db } from '@/lib/db/openlyft-db';
import { loadExerciseCatalog } from '@/lib/exercises/catalog-client';
import { createDefaultUserSettings } from '@/lib/settings/modules';
import {
  attachLatestBodyweightSnapshots,
  startWorkoutFromRoutine,
} from '@/lib/workout/session-engine';
import { RoutineList } from '@/components/routines/routine-list';
import { RoutineEditorSheet } from '@/components/routines/routine-editor-sheet';
import { ScheduleSwitcher } from '@/components/routines/schedule-switcher';
import { ImportWizardSheet } from '@/components/settings/import-wizard-sheet';
import { ActiveSessionConflictDialog } from '@/components/workout/active-session-conflict-dialog';
import type { CatalogExercise } from '@/types/exercise';
import type { Routine } from '@/types/workout';

export default function RoutinesPage() {
  const router = useRouter();
  const [editorOpen, setEditorOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editingRoutine, setEditingRoutine] = useState<Routine | null>(null);
  const [pendingRoutine, setPendingRoutine] = useState<Routine | null>(null);
  const [catalog, setCatalog] = useState<CatalogExercise[]>([]);

  useEffect(() => {
    let cancelled = false;
    void loadExerciseCatalog()
      .then((items) => {
        if (!cancelled) setCatalog(items);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const settings = useLiveQuery(() => db.userSettings.get('active'), []);
  const routines = useLiveQuery(() => db.routines.orderBy('order').toArray(), [], []);
  const folders = useLiveQuery(() => db.routineFolders.orderBy('order').toArray(), [], []);
  const customExercises = useLiveQuery(() => db.customExercises.toArray(), [], []);
  const workouts = useLiveQuery(
    () => db.workouts.orderBy('startedAt').reverse().toArray(),
    [],
    [],
  );
  const exerciseConfigs = useLiveQuery(() => db.exerciseConfigs.toArray(), [], []);
  const activeGym = useLiveQuery(
    () => (settings?.activeGymId ? db.gymProfiles.get(settings.activeGymId) : undefined),
    [settings?.activeGymId],
  );

  const catalogById = useMemo(() => {
    const map = new Map<string, CatalogExercise>();
    for (const c of catalog) map.set(c.id, c);
    for (const c of customExercises ?? []) map.set(c.id, c);
    return map;
  }, [catalog, customExercises]);

  const configsById = useMemo(
    () => new Map((exerciseConfigs ?? []).map((c) => [c.id, c])),
    [exerciseConfigs],
  );

  const effectiveSettings = settings ?? createDefaultUserSettings(0);

  const handleNewRoutine = () => {
    setEditingRoutine(null);
    setEditorOpen(true);
  };

  const handleEditRoutine = (routine: Routine) => {
    setEditingRoutine(routine);
    setEditorOpen(true);
  };

  const launchRoutine = async (routine: Routine) => {
    let resolvedCatalog = catalog;
    if (resolvedCatalog.length === 0) {
      try {
        resolvedCatalog = await loadExerciseCatalog();
        setCatalog(resolvedCatalog);
      } catch {
        resolvedCatalog = [];
      }
    }
    const resolvedCatalogById = new Map<string, CatalogExercise>();
    for (const c of resolvedCatalog) resolvedCatalogById.set(c.id, c);
    for (const c of customExercises ?? []) resolvedCatalogById.set(c.id, c);

    const cfgMap = new Map((exerciseConfigs ?? []).map((c) => [c.id, c]));
    const base = startWorkoutFromRoutine(routine, {
      gymId: effectiveSettings.activeGymId,
      prevHistory: workouts ?? [],
      exerciseConfigs: cfgMap,
      catalogMap: resolvedCatalogById,
    });
    const draft = await attachLatestBodyweightSnapshots(base, {
      catalogMap: resolvedCatalogById.size > 0 ? resolvedCatalogById : undefined,
      configs: (exerciseConfigs ?? []).length > 0 ? cfgMap : undefined,
    });
    await db.activeWorkout.put(draft);
    router.push('/workout');
  };

  const handleStartRoutine = async (routine: Routine) => {
    const existing = await db.activeWorkout.get('current');
    if (existing) {
      setPendingRoutine(routine);
      return;
    }
    await launchRoutine(routine);
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Routines</h1>
          <p className="text-xs text-muted-foreground">
            Organize your training split and workout templates.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="touch-target h-9 px-3.5 rounded-lg liquid-pill-glass text-xs font-medium text-foreground inline-flex items-center gap-1.5"
          >
            <FileUp className="w-3.5 h-3.5 text-cobalt" aria-hidden="true" />
            <span>Import</span>
          </button>
          <button
            type="button"
            onClick={handleNewRoutine}
            className="touch-target h-9 px-3.5 rounded-lg liquid-pill-primary text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4 stroke-[2.25]" aria-hidden="true" />
            <span>New Routine</span>
          </button>
        </div>
      </header>

      <ScheduleSwitcher settings={effectiveSettings} routines={routines ?? []} />

      <RoutineList
        routines={routines ?? []}
        folders={folders ?? []}
        weightUnit={effectiveSettings.weightUnit}
        catalogById={catalogById}
        sessions={workouts ?? []}
        configsById={configsById}
        weeklyGoals={effectiveSettings.muscleWeeklyGoals}
        activeGym={activeGym ?? null}
        onStartRoutine={(r) => void handleStartRoutine(r)}
        onEditRoutine={handleEditRoutine}
      />

      <RoutineEditorSheet
        open={editorOpen}
        initialRoutine={editingRoutine}
        catalog={catalog.length > 0 ? catalog : undefined}
        bodyMapSex={effectiveSettings.bodyMapSex}
        onClose={() => setEditorOpen(false)}
      />

      <ImportWizardSheet open={importOpen} onClose={() => setImportOpen(false)} />

      <ActiveSessionConflictDialog
        open={Boolean(pendingRoutine)}
        targetLabel={pendingRoutine?.name ?? ''}
        onResume={() => {
          setPendingRoutine(null);
          router.push('/workout');
        }}
        onReplace={async () => {
          if (!pendingRoutine) return;
          const target = pendingRoutine;
          setPendingRoutine(null);
          await launchRoutine(target);
        }}
        onClose={() => setPendingRoutine(null)}
      />
    </div>
  );
}
