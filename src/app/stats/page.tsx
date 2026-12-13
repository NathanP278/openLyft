'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'motion/react';
import { Activity, BarChart3, Dumbbell, Scale } from 'lucide-react';
import {
  DURATION_EXIT,
  EASE_EXPRESSIVE,
  SPRING_PILL,
  isTestEnvironment,
  triggerHaptic,
} from '@/lib/motion';
import { db, generateId } from '@/lib/db/openlyft-db';
import { loadExerciseCatalog } from '@/lib/exercises/catalog-client';
import { createDefaultUserSettings } from '@/lib/settings/modules';
import {
  reopenFinishedWorkout,
  startFreestyleWorkout,
} from '@/lib/workout/session-engine';
import { getTodayIsoDate } from '@/lib/units';
import { useUiStore } from '@/stores/ui-store';
import { MonthlyReportView } from '@/components/stats/monthly-report-view';
import { GymCalendarPanel } from '@/components/stats/gym-calendar-panel';
import { MainExercisesPanel } from '@/components/stats/main-exercises-panel';
import { MuscleRecoveryPanel } from '@/components/stats/muscle-recovery-panel';
import { BodyMetricsPanel } from '@/components/stats/body-metrics-panel';
import { ExerciseDetailSheet } from '@/components/stats/exercise-detail-sheet';
import { WorkoutDetailSheet } from '@/components/workout/workout-detail-sheet';
import { ActiveSessionConflictDialog } from '@/components/workout/active-session-conflict-dialog';
import { GymProfileSheet } from '@/components/settings/gym-profile-sheet';
import type { BodyMapMode } from '@/components/muscles/body-map';
import type { CatalogExercise } from '@/types/exercise';
import type { ActiveWorkoutDraft, Routine, WorkoutSession } from '@/types/workout';

type StatsTab = 'reports' | 'recovery' | 'body';

function StatsPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedTab = searchParams.get('tab');
  const [tabOverride, setTabOverride] = useState<{
    forParam: string | null;
    tab: StatsTab;
  } | null>(null);
  const isOverridden = tabOverride !== null && tabOverride.forParam === requestedTab;
  const tab: StatsTab = isOverridden
    ? tabOverride.tab
    : requestedTab === 'muscles' || requestedTab === 'recovery'
      ? 'recovery'
      : requestedTab === 'body'
        ? 'body'
        : 'reports';
  const muscleInitialMode: BodyMapMode | undefined =
    !isOverridden && requestedTab === 'muscles' ? 'volume' : undefined;
  const setTab = (next: StatsTab) => setTabOverride({ forParam: requestedTab, tab: next });
  const [catalog, setCatalog] = useState<CatalogExercise[]>([]);
  const [inspectExerciseId, setInspectExerciseId] = useState<string | null>(null);
  const [selectedSession, setSelectedSession] = useState<WorkoutSession | null>(null);
  const [pendingAction, setPendingAction] = useState<{ label: string; run: () => Promise<void> } | null>(null);
  const [gymSheetOpen, setGymSheetOpen] = useState(false);
  const [referenceNowMs] = useState<number>(() => Date.now());

  const settings = useLiveQuery(() => db.userSettings.get('active'), []);
  const sessions = useLiveQuery(
    () => db.workouts.orderBy('startedAt').reverse().toArray(),
    [],
    [],
  );
  const restDays = useLiveQuery(() => db.restDays.toArray(), [], []);
  const customExercises = useLiveQuery(() => db.customExercises.toArray(), [], []);

  useEffect(() => {
    let cancelled = false;
    void loadExerciseCatalog().then((items) => {
      if (!cancelled) setCatalog(items);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const effectiveSettings = settings ?? createDefaultUserSettings(0);

  const catalogById = useMemo(() => {
    const map = new Map<string, CatalogExercise>();
    for (const c of catalog) map.set(c.id, c);
    for (const c of customExercises ?? []) map.set(c.id, c);
    return map;
  }, [catalog, customExercises]);

  const effectiveNowMs = useMemo(() => {
    const latest = (sessions ?? []).reduce((m, s) => Math.max(m, s.finishedAt), 0);
    return Math.max(referenceNowMs, latest);
  }, [referenceNowMs, sessions]);

  const todayIso = useMemo(() => getTodayIsoDate(new Date(effectiveNowMs)), [effectiveNowMs]);

  const scheduledRestDates = useMemo(() => {
    const out: string[] = [];
    const overrides = effectiveSettings.dayOverrides ?? {};
    for (const [dateIso, target] of Object.entries(overrides)) {
      if (target === 'rest') out.push(dateIso);
    }
    return out;
  }, [effectiveSettings.dayOverrides]);

  const startWithGuard = async (label: string, run: () => Promise<void>) => {
    const existing = await db.activeWorkout.get('current');
    if (existing) {
      setPendingAction({ label, run });
      return;
    }
    await run();
  };

  const handleEditSession = (session: WorkoutSession) => {
    setSelectedSession(null);
    void startWithGuard(`Edit ${session.name}`, async () => {
      await reopenFinishedWorkout(session.id);
      router.push('/workout');
    });
  };

  const handleRepeatSession = (session: WorkoutSession) => {
    setSelectedSession(null);
    void startWithGuard(`Repeat ${session.name}`, async () => {
      const now = Date.now();
      const draft: ActiveWorkoutDraft = {
        id: 'current',
        date: getTodayIsoDate(new Date(now)),
        startedAt: now,
        pausedSec: 0,
        name: session.name,
        routineId: session.routineId ?? null,
        gymId: effectiveSettings.activeGymId,
        exercises: session.exercises.map((ex) => ({
          ...ex,
          id: generateId('wex'),
          sets: ex.sets.map((s) => ({
            ...s,
            id: generateId('set'),
            done: false,
            halfDone: false,
            completedAt: null,
            sides: s.sides
              ? {
                  L: { ...s.sides.L, done: false },
                  R: { ...s.sides.R, done: false },
                }
              : null,
          })),
        })),
        updatedAt: now,
      };
      await db.activeWorkout.put(draft);
      router.push('/workout');
    });
  };

  const handleSaveSessionAsRoutine = async (session: WorkoutSession) => {
    const now = Date.now();
    const existingCount = await db.routines.count();
    const routine: Routine = {
      id: generateId('rtn'),
      name: session.name || 'Saved Routine',
      folderId: null,
      order: existingCount,
      note: session.note ?? null,
      slots: session.exercises.map((ex) => ({
        id: generateId('slot'),
        exerciseId: ex.exerciseId,
        nameSnapshot: ex.nameSnapshot,
        sets: Math.max(1, ex.sets.filter((s) => s.phase !== 'warmup').length),
        warmupSets: ex.sets.filter((s) => s.phase === 'warmup').length,
        repsMin: ex.sets.find((s) => s.phase !== 'warmup')?.reps ?? 8,
        repsMax: ex.sets.find((s) => s.phase !== 'warmup')?.reps ?? 12,
        restSec: effectiveSettings.defaultRestSec ?? 90,
        supersetGroupId: ex.supersetGroupId ?? null,
        supersetMode: ex.supersetMode ?? null,
      })),
      createdAt: now,
      updatedAt: now,
    };
    await db.routines.put(routine);
    setSelectedSession(null);
    useUiStore.getState().showUndoToast(`Saved "${routine.name}" as a routine`, async () => {
      await db.routines.delete(routine.id);
    });
  };

  const handleStartBacklogWorkout = (dateIso: string) => {
    void startWithGuard(`Log workout (${dateIso})`, async () => {
      const now = Date.now();
      const draft = startFreestyleWorkout(`Workout (${dateIso})`, effectiveSettings.activeGymId, now);
      await db.activeWorkout.put({
        ...draft,
        date: dateIso,
        startedAt: now,
        updatedAt: now,
      });
      router.push('/workout');
    });
  };

  const handleToggleRestDay = async (dateIso: string) => {
    const existing = await db.restDays.get(dateIso);
    const hasOverrideRest = effectiveSettings.dayOverrides?.[dateIso] === 'rest';
    if (existing || hasOverrideRest) {
      if (existing) await db.restDays.delete(dateIso);
      if (hasOverrideRest) {
        const nextOverrides = { ...(effectiveSettings.dayOverrides ?? {}) };
        delete nextOverrides[dateIso];
        await db.userSettings.put({
          ...effectiveSettings,
          dayOverrides: nextOverrides,
          updatedAt: Date.now(),
        });
      }
    } else {
      await db.restDays.put({ date: dateIso, updatedAt: Date.now() });
    }
  };

  return (
    <div className="px-4 sm:px-6 lg:px-8 py-5 sm:py-7 space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Stats &amp; Reports</h1>
          <p className="text-xs text-muted-foreground">
            Unlimited monthly archives, 21-muscle recovery readiness, and Rep-Max ladders.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setGymSheetOpen(true)}
          className="touch-target px-3.5 py-2 rounded-full liquid-pill-glass text-xs font-semibold inline-flex items-center gap-1.5 text-foreground"
        >
          <Dumbbell className="w-3.5 h-3.5 text-cobalt" aria-hidden="true" />
          <span>Gym Profiles</span>
        </button>
      </header>

      <div
        role="tablist"
        aria-label="Stats sections"
        className="inline-flex rounded-full p-1 surface-glass-pill gap-1"
      >
        {(
          [
            ['reports', 'Monthly Reports', BarChart3],
            ['recovery', 'Recovery', Activity],
            ['body', 'Body', Scale],
          ] as const
        ).map(([id, label, Icon]) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                triggerHaptic(6);
                setTab(id);
              }}
              className={`relative touch-target px-3.5 py-2 rounded-full text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                active ? 'text-primary-foreground font-semibold' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {active ? (
                <motion.span
                  layoutId="stats-tab-active-pill"
                  transition={SPRING_PILL}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full liquid-pill-primary"
                />
              ) : null}
              <Icon className="relative z-10 w-3.5 h-3.5" aria-hidden="true" />
              <span className="relative z-10">{label}</span>
            </button>
          );
        })}
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={tab}
          role="tabpanel"
          initial={isTestEnvironment() ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={isTestEnvironment() ? undefined : { opacity: 0, y: -4 }}
          transition={{ duration: DURATION_EXIT, ease: EASE_EXPRESSIVE }}
        >
          {tab === 'reports' ? (
            <div className="space-y-6">
              <MonthlyReportView
                sessions={sessions ?? []}
                catalogById={catalogById}
                unit={effectiveSettings.weightUnit}
                bodyMapSex={effectiveSettings.bodyMapSex}
                onInspectExercise={setInspectExerciseId}
              />
              <GymCalendarPanel
                sessions={sessions ?? []}
                restDays={restDays ?? []}
                scheduledRestDates={scheduledRestDates}
                referenceDateIso={todayIso}
                onSelectSession={setSelectedSession}
                onStartBacklogWorkout={handleStartBacklogWorkout}
                onToggleRestDay={(dateIso) => void handleToggleRestDay(dateIso)}
              />
              <MainExercisesPanel
                sessions={sessions ?? []}
                catalogById={catalogById}
                onInspectExercise={setInspectExerciseId}
                referenceNowMs={effectiveNowMs}
              />
            </div>
          ) : tab === 'recovery' ? (
            <MuscleRecoveryPanel
              sessions={sessions ?? []}
              catalogById={catalogById}
              weeklyGoals={effectiveSettings.muscleWeeklyGoals}
              bodyMapSex={effectiveSettings.bodyMapSex}
              referenceNowMs={effectiveNowMs}
              initialMode={muscleInitialMode}
            />
          ) : (
            <BodyMetricsPanel unit={effectiveSettings.weightUnit} />
          )}
        </motion.div>
      </AnimatePresence>

      <ExerciseDetailSheet
        exerciseId={inspectExerciseId}
        catalogById={catalogById}
        sessions={sessions ?? []}
        unit={effectiveSettings.weightUnit}
        effortScale={effectiveSettings.effortScale ?? 'rir'}
        bodyMapSex={effectiveSettings.bodyMapSex}
        onClose={() => setInspectExerciseId(null)}
      />

      <WorkoutDetailSheet
        session={selectedSession}
        allSessions={sessions ?? []}
        catalogById={catalogById}
        unit={effectiveSettings.weightUnit}
        effortScale={effectiveSettings.effortScale ?? 'rir'}
        onEdit={handleEditSession}
        onRepeat={handleRepeatSession}
        onSaveAsRoutine={(s) => void handleSaveSessionAsRoutine(s)}
        onInspectExercise={(id) => {
          setSelectedSession(null);
          setInspectExerciseId(id);
        }}
        onClose={() => setSelectedSession(null)}
      />

      <ActiveSessionConflictDialog
        open={Boolean(pendingAction)}
        targetLabel={pendingAction?.label ?? ''}
        onResume={() => {
          setPendingAction(null);
          router.push('/workout');
        }}
        onReplace={async () => {
          if (!pendingAction) return;
          const act = pendingAction;
          setPendingAction(null);
          await act.run();
        }}
        onClose={() => setPendingAction(null)}
      />

      <GymProfileSheet open={gymSheetOpen} onClose={() => setGymSheetOpen(false)} />
    </div>
  );
}

function StatsPageFallback() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading stats"
      className="px-4 sm:px-6 lg:px-8 py-5 sm:py-7 space-y-6 animate-pulse"
    >
      <div className="space-y-2">
        <div className="h-7 w-44 rounded-xl bg-surface-sub/70" />
        <div className="h-3.5 w-72 rounded-lg bg-surface-sub/50" />
      </div>
      <div className="h-10 w-80 max-w-full rounded-full bg-surface-sub/60" />
      <div className="h-72 w-full rounded-3xl bg-surface-sub/50" />
    </div>
  );
}

export default function StatsPage() {
  return (
    <Suspense fallback={<StatsPageFallback />}>
      <StatsPageContent />
    </Suspense>
  );
}
