'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { Dumbbell, Plus, RotateCcw, ScrollText } from 'lucide-react';
import { db } from '@/lib/db/openlyft-db';
import { loadExerciseCatalog } from '@/lib/exercises/catalog-client';
import { computeMuscleSetDistribution, type MuscleSetDistribution } from '@/lib/muscles/distribution';
import {
  buildExercisePreviewRows,
  buildRoutineFromSession,
  buildSessionPrMaps,
  computeSessionVolumeDelta,
} from '@/lib/sessions/session-metrics';
import { buildWorkoutRecap } from '@/lib/analytics/workout-recap';
import { createDefaultUserSettings } from '@/lib/settings/modules';
import {
  attachLatestBodyweightSnapshots,
  copyWorkoutToDraft,
  reopenFinishedWorkout,
} from '@/lib/workout/session-engine';
import { materializeTrainingDay } from '@/lib/workout/training-days';
import { triggerHaptic } from '@/lib/motion';
import { SessionFiltersBar } from '@/components/sessions/session-filters-bar';
import { SessionFeedCard } from '@/components/sessions/session-feed-card';
import { WorkoutDetailSheet } from '@/components/workout/workout-detail-sheet';
import { WorkoutRecapSheet } from '@/components/workout/workout-recap-sheet';
import { ExerciseDetailSheet } from '@/components/stats/exercise-detail-sheet';
import { ActiveSessionConflictDialog } from '@/components/workout/active-session-conflict-dialog';
import { useWorkoutLauncher } from '@/components/workout/workout-launcher-context';
import { useUiStore } from '@/stores/ui-store';
import type { CatalogExercise, MuscleSlug } from '@/types/exercise';
import type { WorkoutSession } from '@/types/workout';

const PAGE_SIZE = 20;

export default function SessionsPage() {
  const router = useRouter();
  const { openLauncher } = useWorkoutLauncher();

  const [catalog, setCatalog] = useState<CatalogExercise[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [prsOnly, setPrsOnly] = useState(false);
  const [selectedMuscle, setSelectedMuscle] = useState<MuscleSlug | 'all'>('all');
  const [selectedRoutineId, setSelectedRoutineId] = useState<string | 'all'>('all');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [recapSession, setRecapSession] = useState<WorkoutSession | null>(null);
  const [inspectedExerciseId, setInspectedExerciseId] = useState<string | null>(null);
  const [pendingStart, setPendingStart] = useState<{ label: string; run: () => Promise<void> } | null>(null);

  const workouts = useLiveQuery(
    () => db.workouts.orderBy('startedAt').reverse().toArray(),
    [],
    [],
  );
  const routines = useLiveQuery(() => db.routines.orderBy('order').toArray(), [], []);
  const restDays = useLiveQuery(() => db.restDays.toArray(), [], []);
  const customExercises = useLiveQuery(() => db.customExercises.toArray(), [], []);
  const exerciseConfigs = useLiveQuery(() => db.exerciseConfigs.toArray(), [], []);
  const gymProfiles = useLiveQuery(() => db.gymProfiles.toArray(), [], []);
  const settings = useLiveQuery(() => db.userSettings.get('active'), []);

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

  const effectiveSettings = useMemo(
    () => settings ?? createDefaultUserSettings(0),
    [settings],
  );
  const allWorkouts = useMemo(() => workouts ?? [], [workouts]);
  const allRoutines = useMemo(() => routines ?? [], [routines]);
  const allRestDays = useMemo(() => restDays ?? [], [restDays]);

  const catalogById = useMemo(() => {
    const map = new Map<string, CatalogExercise>();
    for (const c of catalog) map.set(c.id, c);
    for (const c of customExercises ?? []) map.set(c.id, c);
    return map;
  }, [catalog, customExercises]);

  const photoUrlByExerciseId = useMemo(() => {
    const map = new Map<string, string | null | undefined>();
    for (const c of customExercises ?? []) {
      if (c.photoDataUrl) map.set(c.id, c.photoDataUrl);
    }
    return map;
  }, [customExercises]);

  const gymNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of gymProfiles ?? []) map.set(g.id, g.name);
    return map;
  }, [gymProfiles]);

  const prMaps = useMemo(() => buildSessionPrMaps(allWorkouts), [allWorkouts]);

  const distributionBySessionId = useMemo(() => {
    const map = new Map<string, MuscleSetDistribution>();
    for (let i = 0; i < allWorkouts.length; i++) {
      const s = allWorkouts[i];
      map.set(s.id, computeMuscleSetDistribution([s], catalogById));
    }
    return map;
  }, [allWorkouts, catalogById]);

  const effectiveRoutineId =
    selectedRoutineId === 'all' || allRoutines.some((r) => r.id === selectedRoutineId)
      ? selectedRoutineId
      : 'all';

  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allWorkouts.filter((s) => {
      if (prsOnly && (prMaps.get(s.id)?.count ?? 0) <= 0) {
        return false;
      }
      if (effectiveRoutineId !== 'all' && s.routineId !== effectiveRoutineId) {
        return false;
      }
      if (selectedMuscle !== 'all') {
        const dist = distributionBySessionId.get(s.id);
        if (!dist || !dist.rows.some((r) => r.slug === selectedMuscle && r.sets > 0)) {
          return false;
        }
      }
      if (q.length > 0) {
        const matchesTitle = s.name.toLowerCase().includes(q);
        const matchesSessionNote = Boolean(s.note && s.note.toLowerCase().includes(q));
        const matchesExercise = s.exercises.some(
          (ex) =>
            ex.nameSnapshot.toLowerCase().includes(q) ||
            Boolean(ex.note && ex.note.toLowerCase().includes(q)),
        );
        if (!matchesTitle && !matchesSessionNote && !matchesExercise) {
          return false;
        }
      }
      return true;
    });
  }, [
    allWorkouts,
    searchQuery,
    prsOnly,
    selectedMuscle,
    effectiveRoutineId,
    prMaps,
    distributionBySessionId,
  ]);

  const visibleSessions = useMemo(
    () => filteredSessions.slice(0, visibleCount),
    [filteredSessions, visibleCount],
  );

  const volumeDeltaBySessionId = useMemo(() => {
    const map = new Map<string, { pct: number; previousDate: string } | null>();
    for (let i = 0; i < visibleSessions.length; i++) {
      const s = visibleSessions[i];
      map.set(s.id, computeSessionVolumeDelta(s, allWorkouts));
    }
    return map;
  }, [visibleSessions, allWorkouts]);

  const previewRowsBySessionId = useMemo(() => {
    const map = new Map<string, ReturnType<typeof buildExercisePreviewRows>>();
    for (let i = 0; i < visibleSessions.length; i++) {
      const s = visibleSessions[i];
      map.set(
        s.id,
        buildExercisePreviewRows(s, catalogById, effectiveSettings.weightUnit, prMaps.get(s.id)),
      );
    }
    return map;
  }, [visibleSessions, catalogById, effectiveSettings.weightUnit, prMaps]);

  const selectedSession = useMemo(
    () => (selectedSessionId ? (allWorkouts.find((w) => w.id === selectedSessionId) ?? null) : null),
    [selectedSessionId, allWorkouts],
  );

  const historicalRecap = useMemo(() => {
    if (!recapSession) return null;
    return buildWorkoutRecap(
      recapSession,
      allWorkouts,
      allRestDays,
      catalogById,
      effectiveSettings.weeklyWorkoutGoal ?? 4,
      effectiveSettings.weightUnit,
      { historical: true },
    );
  }, [
    recapSession,
    allWorkouts,
    allRestDays,
    catalogById,
    effectiveSettings.weeklyWorkoutGoal,
    effectiveSettings.weightUnit,
  ]);

  const startWithGuard = async (label: string, run: () => Promise<void>) => {
    const existing = await db.activeWorkout.get('current');
    if (existing) {
      setPendingStart({ label, run });
      return;
    }
    await run();
  };

  const handleRepeatSession = (session: WorkoutSession) => {
    setSelectedSessionId(null);
    void startWithGuard(`Repeat ${session.name}`, async () => {
      const cfgMap = new Map((exerciseConfigs ?? []).map((c) => [c.id, c]));
      const base = copyWorkoutToDraft(session, {
        gymId: effectiveSettings.activeGymId,
      });
      const draft = await attachLatestBodyweightSnapshots(base, {
        catalogMap: catalog.length > 0 ? catalogById : undefined,
        configs: (exerciseConfigs ?? []).length > 0 ? cfgMap : undefined,
      });
      await db.activeWorkout.put(draft);
      router.push('/workout');
    });
  };

  const handleEditSession = (session: WorkoutSession) => {
    setSelectedSessionId(null);
    void startWithGuard(`Edit ${session.name}`, async () => {
      await reopenFinishedWorkout(session.id);
      router.push('/workout');
    });
  };

  const handleSaveAsRoutine = async (session: WorkoutSession) => {
    const existingCount = await db.routines.count();
    const routine = buildRoutineFromSession(session, {
      order: existingCount,
      defaultRestSec: effectiveSettings.defaultRestSec ?? 90,
    });
    await db.routines.put(routine);
    setSelectedSessionId(null);
    useUiStore.getState().showUndoToast(`Saved "${routine.name}" as a routine`, async () => {
      await db.routines.delete(routine.id);
    });
  };

  const handleDeleteSession = async (session: WorkoutSession) => {
    setSelectedSessionId((prev) => (prev === session.id ? null : prev));
    if (recapSession?.id === session.id) setRecapSession(null);
    await db.workouts.delete(session.id);
    await materializeTrainingDay(session.date);
    useUiStore.getState().showUndoToast(`Deleted "${session.name}"`, async () => {
      await db.workouts.put({ ...session, updatedAt: Date.now() });
      await materializeTrainingDay(session.date);
    });
  };

  const handleShareRecap = (session: WorkoutSession) => {
    setSelectedSessionId(null);
    setRecapSession(session);
  };

  const routineFilterOptions = useMemo(
    () => allRoutines.map((r) => ({ id: r.id, name: r.name })),
    [allRoutines],
  );

  const clearFilters = () => {
    setSearchQuery('');
    setPrsOnly(false);
    setSelectedMuscle('all');
    setSelectedRoutineId('all');
  };

  return (
    <div className="space-y-5 min-w-0 max-w-3xl mx-auto w-full">
      {/* Page Header */}
      <header className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Sessions</h1>
        <p className="text-xs text-muted-foreground">
          Your training log with muscle splits, PR highlights, and quick actions.
        </p>
      </header>

      {/* Filter Bar */}
      {allWorkouts.length > 0 ? (
        <SessionFiltersBar
          searchQuery={searchQuery}
          onSearchChange={(q) => {
            setSearchQuery(q);
            setVisibleCount(PAGE_SIZE);
          }}
          prsOnly={prsOnly}
          onPrsOnlyChange={(next) => {
            setPrsOnly(next);
            setVisibleCount(PAGE_SIZE);
          }}
          selectedMuscle={selectedMuscle}
          onMuscleChange={(muscle) => {
            setSelectedMuscle(muscle);
            setVisibleCount(PAGE_SIZE);
          }}
          selectedRoutineId={effectiveRoutineId}
          onRoutineChange={(routineId) => {
            setSelectedRoutineId(routineId);
            setVisibleCount(PAGE_SIZE);
          }}
          routines={routineFilterOptions}
          totalCount={allWorkouts.length}
          filteredCount={filteredSessions.length}
        />
      ) : null}

      {/* Feed List or Empty States */}
      {allWorkouts.length === 0 ? (
        <section className="surface-glass-card rounded-xl px-6 py-12 text-center space-y-3 flex flex-col items-center">
          <span className="w-11 h-11 rounded-xl bg-surface-elevated border border-border flex items-center justify-center text-cobalt">
            <ScrollText className="w-5 h-5" aria-hidden="true" />
          </span>
          <div className="space-y-1 max-w-sm">
            <h2 className="text-base font-semibold text-foreground">No workouts logged yet</h2>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Finish a workout to see your session feed with 22-muscle splits, volume deltas, and
              shareable recaps.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              triggerHaptic(8);
              openLauncher();
            }}
            className="touch-target inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg liquid-pill-primary text-xs font-semibold"
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.25]" aria-hidden="true" />
            <span>Start Workout</span>
          </button>
        </section>
      ) : filteredSessions.length === 0 ? (
        <section className="surface-glass-card rounded-xl px-6 py-10 text-center space-y-3 flex flex-col items-center">
          <span className="w-10 h-10 rounded-xl bg-surface-elevated border border-border flex items-center justify-center text-muted-foreground">
            <Dumbbell className="w-5 h-5" aria-hidden="true" />
          </span>
          <div className="space-y-1 max-w-sm">
            <h2 className="text-sm font-semibold text-foreground">No matching sessions</h2>
            <p className="text-xs text-muted-foreground">
              Try adjusting your search, PR filter, or muscle selection.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              triggerHaptic(6);
              clearFilters();
            }}
            className="touch-target inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg liquid-pill-glass text-xs font-medium text-foreground"
          >
            <RotateCcw className="w-3.5 h-3.5 text-muted-foreground" aria-hidden="true" />
            <span>Clear filters</span>
          </button>
        </section>
      ) : (
        <div className="space-y-4">
          {visibleSessions.map((session) => {
            const dist =
              distributionBySessionId.get(session.id) ??
              computeMuscleSetDistribution([session], catalogById);
            const previewRows = previewRowsBySessionId.get(session.id) ?? [];
            const gymName = session.gymId ? (gymNameById.get(session.gymId) ?? null) : null;

            return (
              <SessionFeedCard
                key={session.id}
                session={session}
                distribution={dist}
                prSummary={prMaps.get(session.id)}
                volumeDelta={volumeDeltaBySessionId.get(session.id) ?? null}
                previewRows={previewRows}
                photoUrlByExerciseId={photoUrlByExerciseId}
                gymName={gymName}
                unit={effectiveSettings.weightUnit}
                bodyMapSex={effectiveSettings.bodyMapSex}
                onSelect={(s) => setSelectedSessionId(s.id)}
                onRepeat={handleRepeatSession}
                onShareRecap={handleShareRecap}
                onEdit={handleEditSession}
                onDelete={(s) => void handleDeleteSession(s)}
              />
            );
          })}

          {filteredSessions.length > visibleCount ? (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(6);
                  setVisibleCount((prev) => prev + PAGE_SIZE);
                }}
                className="touch-target px-5 py-2.5 rounded-xl liquid-pill-glass text-xs font-semibold text-foreground tabular-nums"
              >
                Load More ({filteredSessions.length - visibleCount} remaining)
              </button>
            </div>
          ) : null}
        </div>
      )}

      {/* In-Place Session Detail Sheet (preserves feed scroll position on close) */}
      <WorkoutDetailSheet
        session={selectedSession}
        allSessions={allWorkouts}
        catalogById={catalogById}
        unit={effectiveSettings.weightUnit}
        effortScale={effectiveSettings.effortScale}
        prSummary={selectedSession ? prMaps.get(selectedSession.id) : undefined}
        onEdit={handleEditSession}
        onRepeat={handleRepeatSession}
        onSaveAsRoutine={(s) => void handleSaveAsRoutine(s)}
        onShareRecap={handleShareRecap}
        onDelete={(s) => void handleDeleteSession(s)}
        onInspectExercise={(exerciseId) => setInspectedExerciseId(exerciseId)}
        suspended={Boolean(inspectedExerciseId)}
        onClose={() => {
          if (!inspectedExerciseId) setSelectedSessionId(null);
        }}
      />

      {/* Historical Workout Recap Sheet */}
      <WorkoutRecapSheet
        open={Boolean(recapSession && historicalRecap)}
        session={recapSession}
        recap={historicalRecap}
        unit={effectiveSettings.weightUnit}
        bodyMapSex={effectiveSettings.bodyMapSex}
        isHistorical
        onDone={() => setRecapSession(null)}
      />

      {/* Exercise Detail Sheet layered cleanly above WorkoutDetailSheet */}
      <ExerciseDetailSheet
        exerciseId={inspectedExerciseId}
        catalogById={catalogById}
        sessions={allWorkouts}
        unit={effectiveSettings.weightUnit}
        effortScale={effectiveSettings.effortScale}
        bodyMapSex={effectiveSettings.bodyMapSex}
        zIndexClass="z-[60]"
        onClose={() => setInspectedExerciseId(null)}
      />

      {/* Active Session Conflict Guard */}
      <ActiveSessionConflictDialog
        open={Boolean(pendingStart)}
        targetLabel={pendingStart?.label ?? ''}
        onResume={() => {
          setPendingStart(null);
          router.push('/workout');
        }}
        onReplace={async () => {
          if (!pendingStart) return;
          const action = pendingStart;
          setPendingStart(null);
          await action.run();
        }}
        onClose={() => setPendingStart(null)}
      />
    </div>
  );
}
