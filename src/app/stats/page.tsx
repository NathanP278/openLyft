'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'motion/react';
import { Activity, BarChart3, Calendar, Scale } from 'lucide-react';
import {
  SPRING_PILL,
  TAB_PANEL_VARIANTS,
  isTestEnvironment,
  triggerHaptic,
  usePillLayoutId,
} from '@/lib/motion';
import { db } from '@/lib/db/openlyft-db';
import { buildWorkoutRecap } from '@/lib/analytics/workout-recap';
import { buildRoutineFromSession } from '@/lib/sessions/session-metrics';
import { loadExerciseCatalog } from '@/lib/exercises/catalog-client';
import { createDefaultUserSettings } from '@/lib/settings/modules';
import {
  attachLatestBodyweightSnapshots,
  copyWorkoutToDraft,
  reopenFinishedWorkout,
  startFreestyleWorkout,
} from '@/lib/workout/session-engine';
import { materializeTrainingDay } from '@/lib/workout/training-days';
import { getTodayIsoDate } from '@/lib/units';
import { useUiStore } from '@/stores/ui-store';
import { MonthlyReportView } from '@/components/stats/monthly-report-view';
import { GymCalendarPanel } from '@/components/stats/gym-calendar-panel';
import { MainExercisesPanel } from '@/components/stats/main-exercises-panel';
import { MuscleRecoveryPanel } from '@/components/stats/muscle-recovery-panel';
import { BodyMetricsPanel } from '@/components/stats/body-metrics-panel';
import { ExerciseDetailSheet } from '@/components/stats/exercise-detail-sheet';
import { WorkoutDetailSheet } from '@/components/workout/workout-detail-sheet';
import { WorkoutRecapSheet } from '@/components/workout/workout-recap-sheet';
import { ActiveSessionConflictDialog } from '@/components/workout/active-session-conflict-dialog';
import type { BodyMapMode } from '@/components/muscles/body-map';
import type { CatalogExercise } from '@/types/exercise';
import type { WorkoutSession } from '@/types/workout';

type StatsTab = 'overview' | 'calendar' | 'muscles' | 'body';

function StatsPageContent() {
  const statsTabPillId = usePillLayoutId('stats-tab-active-pill');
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
      ? 'muscles'
      : requestedTab === 'calendar'
        ? 'calendar'
        : requestedTab === 'body'
          ? 'body'
          : 'overview';
  const muscleInitialMode: BodyMapMode | undefined =
    !isOverridden && requestedTab === 'muscles' ? 'volume' : undefined;
  const setTab = (next: StatsTab) => setTabOverride({ forParam: requestedTab, tab: next });
  const [catalog, setCatalog] = useState<CatalogExercise[]>([]);
  const [inspectExerciseId, setInspectExerciseId] = useState<string | null>(null);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [recapSession, setRecapSession] = useState<WorkoutSession | null>(null);
  const [pendingAction, setPendingAction] = useState<{ label: string; run: () => Promise<void> } | null>(null);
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
    void loadExerciseCatalog()
      .then((items) => {
        if (!cancelled) setCatalog(items);
      })
      .catch(() => {});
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

  const todayIso = useMemo(() => getTodayIsoDate(new Date(referenceNowMs)), [referenceNowMs]);

  const scheduledRestDates = useMemo(() => {
    const out: string[] = [];
    const overrides = effectiveSettings.dayOverrides ?? {};
    for (const [dateIso, target] of Object.entries(overrides)) {
      if (target === 'rest') out.push(dateIso);
    }
    return out;
  }, [effectiveSettings.dayOverrides]);

  const selectedSession = useMemo(
    () =>
      selectedSessionId
        ? ((sessions ?? []).find((s) => s.id === selectedSessionId) ?? null)
        : null,
    [selectedSessionId, sessions],
  );

  const startWithGuard = async (label: string, run: () => Promise<void>) => {
    const existing = await db.activeWorkout.get('current');
    if (existing) {
      setPendingAction({ label, run });
      return;
    }
    await run();
  };

  const handleEditSession = (session: WorkoutSession) => {
    setSelectedSessionId(null);
    void startWithGuard(`Edit ${session.name}`, async () => {
      await reopenFinishedWorkout(session.id);
      router.push('/workout');
    });
  };

  const handleRepeatSession = (session: WorkoutSession) => {
    setSelectedSessionId(null);
    void startWithGuard(`Repeat ${session.name}`, async () => {
      const base = copyWorkoutToDraft(session, {
        gymId: effectiveSettings.activeGymId,
      });
      const draft = await attachLatestBodyweightSnapshots(base, {
        catalogMap: catalog.length > 0 ? catalogById : undefined,
      });
      await db.activeWorkout.put(draft);
      router.push('/workout');
    });
  };

  const handleSaveSessionAsRoutine = async (session: WorkoutSession) => {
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

  const historicalRecap = useMemo(() => {
    if (!recapSession) return null;
    return buildWorkoutRecap(
      recapSession,
      sessions ?? [],
      restDays ?? [],
      catalogById,
      effectiveSettings.weeklyWorkoutGoal ?? 4,
      effectiveSettings.weightUnit,
      { historical: true },
    );
  }, [
    recapSession,
    sessions,
    restDays,
    catalogById,
    effectiveSettings.weeklyWorkoutGoal,
    effectiveSettings.weightUnit,
  ]);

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

  const handleStartBacklogWorkout = (dateIso: string) => {
    if (dateIso > todayIso) return;
    void startWithGuard(`Log workout (${dateIso})`, async () => {
      const now = Date.now();
      const base = startFreestyleWorkout(`Workout (${dateIso})`, effectiveSettings.activeGymId, now);
      const draft = await attachLatestBodyweightSnapshots(base, {
        catalogMap: catalog.length > 0 ? catalogById : undefined,
      });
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
    const [existing, freshSettings] = await Promise.all([
      db.restDays.get(dateIso),
      db.userSettings.get('active'),
    ]);
    const currentSettings = freshSettings ?? effectiveSettings;
    const hasOverrideRest = currentSettings.dayOverrides?.[dateIso] === 'rest';
    if (existing || hasOverrideRest) {
      if (existing) await db.restDays.delete(dateIso);
      if (hasOverrideRest) {
        const nextOverrides = { ...(currentSettings.dayOverrides ?? {}) };
        delete nextOverrides[dateIso];
        await db.userSettings.put({
          ...currentSettings,
          dayOverrides: nextOverrides,
          updatedAt: Date.now(),
        });
      }
    } else {
      await db.restDays.put({ date: dateIso, updatedAt: Date.now() });
    }
  };

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Stats</h1>
        <p className="text-xs text-muted-foreground">
          Volume trends, training consistency, muscle balance, and body metrics.
        </p>
      </header>

      <div
        role="tablist"
        aria-label="Stats sections"
        className="grid grid-cols-4 sm:inline-flex w-full sm:w-auto rounded-lg p-1 bg-surface-sub border border-border gap-1"
      >
        {(
          [
            ['overview', 'Overview', BarChart3],
            ['calendar', 'Calendar', Calendar],
            ['muscles', 'Muscles', Activity],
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
              className={`relative touch-target px-2 sm:px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
                active ? 'text-foreground font-semibold' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {active ? (
                <motion.span
                  layoutId={statsTabPillId}
                  transition={SPRING_PILL}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-md bg-surface-elevated border border-border-focus/60"
                />
              ) : null}
              <Icon className={`relative z-10 w-3.5 h-3.5 ${active ? 'text-cobalt' : ''}`} aria-hidden="true" />
              <span className="relative z-10">{label}</span>
            </button>
          );
        })}
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={tab}
          role="tabpanel"
          variants={TAB_PANEL_VARIANTS}
          initial={isTestEnvironment() ? false : 'enter'}
          animate="visible"
          exit={isTestEnvironment() ? undefined : 'exit'}
        >
          {tab === 'overview' ? (
            <MonthlyReportView
              sessions={sessions ?? []}
              catalogById={catalogById}
              unit={effectiveSettings.weightUnit}
              bodyMapSex={effectiveSettings.bodyMapSex}
              onInspectExercise={setInspectExerciseId}
              sidePanel={
                <MainExercisesPanel
                  sessions={sessions ?? []}
                  catalogById={catalogById}
                  onInspectExercise={setInspectExerciseId}
                  referenceNowMs={effectiveNowMs}
                />
              }
            />
          ) : tab === 'calendar' ? (
            <GymCalendarPanel
              sessions={sessions ?? []}
              restDays={restDays ?? []}
              scheduledRestDates={scheduledRestDates}
              referenceDateIso={todayIso}
              onSelectSession={(s) => setSelectedSessionId(s.id)}
              onStartBacklogWorkout={handleStartBacklogWorkout}
              onToggleRestDay={(dateIso) => void handleToggleRestDay(dateIso)}
            />
          ) : tab === 'muscles' ? (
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

      <WorkoutDetailSheet
        session={selectedSession}
        allSessions={sessions ?? []}
        catalogById={catalogById}
        unit={effectiveSettings.weightUnit}
        effortScale={effectiveSettings.effortScale ?? 'rir'}
        onEdit={handleEditSession}
        onRepeat={handleRepeatSession}
        onSaveAsRoutine={(s) => void handleSaveSessionAsRoutine(s)}
        onShareRecap={(s) => {
          setSelectedSessionId(null);
          setRecapSession(s);
        }}
        onDelete={(s) => void handleDeleteSession(s)}
        onInspectExercise={(id) => setInspectExerciseId(id)}
        suspended={Boolean(inspectExerciseId)}
        onClose={() => {
          if (!inspectExerciseId) setSelectedSessionId(null);
        }}
      />

      <ExerciseDetailSheet
        exerciseId={inspectExerciseId}
        catalogById={catalogById}
        sessions={sessions ?? []}
        unit={effectiveSettings.weightUnit}
        effortScale={effectiveSettings.effortScale ?? 'rir'}
        bodyMapSex={effectiveSettings.bodyMapSex}
        zIndexClass="z-[60]"
        onClose={() => setInspectExerciseId(null)}
      />

      <WorkoutRecapSheet
        open={Boolean(recapSession)}
        session={recapSession}
        recap={historicalRecap}
        unit={effectiveSettings.weightUnit}
        bodyMapSex={effectiveSettings.bodyMapSex}
        isHistorical
        onDone={() => setRecapSession(null)}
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
    </div>
  );
}

function StatsPageFallback() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading stats"
      className="space-y-6 animate-pulse"
    >
      <div className="space-y-2">
        <div className="h-7 w-40 rounded-lg bg-surface-elevated/70" />
        <div className="h-3.5 w-72 rounded-md bg-surface-elevated/50" />
      </div>
      <div className="h-10 w-80 max-w-full rounded-lg bg-surface-elevated/60" />
      <div className="h-72 w-full rounded-xl bg-surface-elevated/50" />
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
