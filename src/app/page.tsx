'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Activity,
  CalendarCheck,
  ChevronRight,
  Dumbbell,
  Flame,
  Play,
  Plus,
  Scale,
  Target,
} from 'lucide-react';
import { db, generateId } from '@/lib/db/openlyft-db';
import { loadExerciseCatalog } from '@/lib/exercises/catalog-client';
import { getNextScheduledRoutine, rescheduleDay } from '@/lib/routines/schedule';
import {
  reopenFinishedWorkout,
  startFreestyleWorkout,
  startMuscleWorkout,
  startWorkoutFromRoutine,
} from '@/lib/workout/session-engine';
import { computeWorkingVolumeKg, countWorkingSets, materializeTrainingDay } from '@/lib/workout/training-days';
import { computeWeeklyStreak } from '@/lib/analytics/streaks';
import { computeMuscleRecovery } from '@/lib/training/recovery';
import { createDefaultUserSettings } from '@/lib/settings/modules';
import { formatWeight, getTodayIsoDate } from '@/lib/units';
import { MUSCLE_METADATA } from '@/lib/muscles/muscles';
import {
  computeLast7DaysStrip,
  computeMuscleSetDistribution,
} from '@/lib/muscles/distribution';
import { BodyMap } from '@/components/muscles/body-map';
import { SevenDayStrip } from '@/components/muscles/seven-day-strip';
import { ActiveSessionConflictDialog } from '@/components/workout/active-session-conflict-dialog';
import { MuscleFocusDialog } from '@/components/workout/muscle-focus-dialog';
import { WorkoutDetailSheet } from '@/components/workout/workout-detail-sheet';
import { useUiStore } from '@/stores/ui-store';
import type { CatalogExercise, MuscleSlug } from '@/types/exercise';
import type { ActiveWorkoutDraft, Routine, WorkoutSession } from '@/types/workout';

function getStartOfWeekIso(now: Date = new Date()): string {
  const d = new Date(now);
  const day = (d.getDay() + 6) % 7; // Monday = 0
  d.setDate(d.getDate() - day);
  return getTodayIsoDate(d);
}

export default function HomePage() {
  const router = useRouter();
  const [catalog, setCatalog] = useState<CatalogExercise[]>([]);
  const [musclePickerOpen, setMusclePickerOpen] = useState(false);
  const [selectedMuscles, setSelectedMuscles] = useState<MuscleSlug[]>([]);
  const [homeSelectedMuscle, setHomeSelectedMuscle] = useState<MuscleSlug | null>(null);
  const [selectedSession, setSelectedSession] = useState<WorkoutSession | null>(null);
  const [pendingStart, setPendingStart] = useState<{ label: string; run: () => Promise<void> } | null>(null);
  const [recoveryNowMs] = useState<number>(() => Date.now());

  const settings = useLiveQuery(() => db.userSettings.get('active'), []);
  const routines = useLiveQuery(() => db.routines.orderBy('order').toArray(), [], []);
  const workouts = useLiveQuery(
    () => db.workouts.orderBy('startedAt').reverse().limit(60).toArray(),
    [],
    [],
  );
  const restDays = useLiveQuery(() => db.restDays.toArray(), [], []);
  const customExercises = useLiveQuery(() => db.customExercises.toArray(), [], []);
  const trainingDays = useLiveQuery(() => db.trainingDays.toArray(), [], []);
  const latestWeight = useLiveQuery(
    () => db.weightLogs.orderBy('date').reverse().first(),
    [],
  );
  const activeDraft = useLiveQuery(() => db.activeWorkout.get('current'), []);
  const exerciseConfigs = useLiveQuery(() => db.exerciseConfigs.toArray(), [], []);

  useEffect(() => {
    let cancelled = false;
    void loadExerciseCatalog().then((items) => {
      if (!cancelled) setCatalog(items);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const effectiveSettings = useMemo(
    () => settings ?? createDefaultUserSettings(0),
    [settings],
  );
  const todayIso = useMemo(() => getTodayIsoDate(), []);
  const weekStartIso = useMemo(() => getStartOfWeekIso(), []);
  const todayRestEntry = useLiveQuery(() => db.restDays.get(todayIso), [todayIso]);

  const nextRoutine = useMemo(
    () => (todayRestEntry ? null : getNextScheduledRoutine(effectiveSettings, routines ?? [], todayIso)),
    [todayRestEntry, effectiveSettings, routines, todayIso],
  );

  const catalogById = useMemo(() => {
    const map = new Map<string, CatalogExercise>();
    for (const c of catalog) map.set(c.id, c);
    for (const c of customExercises ?? []) map.set(c.id, c);
    return map;
  }, [catalog, customExercises]);

  const sevenDayStrip = useMemo(
    () => computeLast7DaysStrip(workouts ?? [], todayIso, todayIso),
    [workouts, todayIso],
  );

  const sevenDayStartIso = sevenDayStrip[0]?.dateIso ?? todayIso;

  const last7Sessions = useMemo(
    () =>
      (workouts ?? []).filter(
        (w) => w.date >= sevenDayStartIso && w.date <= todayIso,
      ),
    [workouts, sevenDayStartIso, todayIso],
  );

  const last7Distribution = useMemo(
    () => computeMuscleSetDistribution(last7Sessions, catalogById),
    [last7Sessions, catalogById],
  );

  const last7ValueLabels = useMemo(() => {
    const out: Partial<Record<MuscleSlug, string>> = {};
    for (const row of last7Distribution.rows) {
      const n = Number.isInteger(row.sets) ? String(row.sets) : row.sets.toFixed(1);
      out[row.slug] = `${n} ${row.sets === 1 ? 'set' : 'sets'}`;
    }
    return out;
  }, [last7Distribution.rows]);

  const trainedThisWeek = useMemo(() => {
    return (trainingDays ?? []).filter(
      (d) => d.date >= weekStartIso && d.date <= todayIso && d.sessionCount > 0,
    ).length;
  }, [trainingDays, weekStartIso, todayIso]);

  const weeklyGoal = Math.max(1, effectiveSettings.weeklyWorkoutGoal ?? 4);
  const weeklyGoalRatio = Math.min(1, trainedThisWeek / weeklyGoal);

  const streak = useMemo(
    () => computeWeeklyStreak(workouts ?? [], restDays ?? [], todayIso),
    [workouts, restDays, todayIso],
  );

  const recoveryNudge = useMemo(() => {
    if (!effectiveSettings.modules.recovery || !workouts?.length) return null;
    const latestFinishedAt = workouts.reduce((m, w) => Math.max(m, w.finishedAt), 0);
    const rec = computeMuscleRecovery(
      workouts,
      catalogById,
      effectiveSettings.muscleWeeklyGoals,
      Math.max(recoveryNowMs, latestFinishedAt),
    );
    const fatigued = Object.values(rec)
      .filter((m) => m.status === 'fatigued')
      .sort((a, b) => b.fatigue - a.fatigue)[0];
    return fatigued ?? null;
  }, [effectiveSettings.modules.recovery, effectiveSettings.muscleWeeklyGoals, workouts, catalogById, recoveryNowMs]);

  const startWithGuard = async (label: string, run: () => Promise<void>) => {
    const existing = await db.activeWorkout.get('current');
    if (existing) {
      setPendingStart({ label, run });
      return;
    }
    await run();
  };

  const handleStartRoutine = async (routine: Routine) => {
    await startWithGuard(routine.name, async () => {
      const cfgMap = new Map((exerciseConfigs ?? []).map((c) => [c.id, c]));
      const draft = startWorkoutFromRoutine(routine, {
        gymId: effectiveSettings.activeGymId,
        prevHistory: workouts ?? [],
        exerciseConfigs: cfgMap,
      });
      await db.activeWorkout.put(draft);
      router.push('/workout');
    });
  };

  const handleStartFreestyle = async () => {
    await startWithGuard('Freestyle Workout', async () => {
      const draft = startFreestyleWorkout('Freestyle Workout', effectiveSettings.activeGymId);
      await db.activeWorkout.put(draft);
      router.push('/workout');
    });
  };

  const handleToggleMuscle = (slug: MuscleSlug) => {
    setSelectedMuscles((prev) =>
      prev.includes(slug) ? prev.filter((m) => m !== slug) : [...prev.slice(-2), slug],
    );
  };

  const handleStartMuscleFocus = async () => {
    if (selectedMuscles.length === 0) return;
    const musclesSnapshot = [...selectedMuscles];
    setMusclePickerOpen(false);
    setSelectedMuscles([]);
    await startWithGuard('Targeted Workout', async () => {
      const allExercises = Array.from(catalogById.values());
      const draft = startMuscleWorkout(musclesSnapshot, allExercises, workouts ?? [], {
        gymId: effectiveSettings.activeGymId,
      });
      await db.activeWorkout.put(draft);
      router.push('/workout');
    });
  };

  const handleRestToday = async () => {
    const [freshSettings, prevRest] = await Promise.all([
      db.userSettings.get('active'),
      db.restDays.get(todayIso),
    ]);
    const previous = freshSettings ?? effectiveSettings;
    const updated = rescheduleDay(previous, todayIso, 'rest');
    await db.userSettings.put(updated);
    await db.restDays.put({ date: todayIso, updatedAt: Date.now() });
    useUiStore.getState().showUndoToast('Marked today as a rest day', async () => {
      await db.userSettings.put({ ...previous, updatedAt: Date.now() });
      if (prevRest) {
        await db.restDays.put(prevRest);
      } else {
        await db.restDays.delete(todayIso);
      }
    });
  };

  const handleContinueWorkout = async (workoutId: string) => {
    setSelectedSession(null);
    await startWithGuard('Reopen Workout', async () => {
      await reopenFinishedWorkout(workoutId);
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
          note: null,
          swappedFrom: null,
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
      slots: session.exercises.map((ex) => {
        const workSets = ex.sets.filter((s) => s.phase !== 'warmup');
        const warmupSets = ex.sets.filter((s) => s.phase === 'warmup').length;
        const firstWork = workSets[0];
        return {
          id: generateId('slot'),
          exerciseId: ex.exerciseId,
          nameSnapshot: ex.nameSnapshot,
          sets: Math.max(1, workSets.length),
          warmupSets,
          repsMin: firstWork?.reps ?? 8,
          repsMax: firstWork?.reps ?? 12,
          restSec: effectiveSettings.defaultRestSec ?? 90,
          supersetGroupId: ex.supersetGroupId ?? null,
          supersetMode: ex.supersetMode ?? null,
        };
      }),
      createdAt: now,
      updatedAt: now,
    };
    await db.routines.put(routine);
    setSelectedSession(null);
    useUiStore.getState().showUndoToast(`Saved "${routine.name}" as a routine`, async () => {
      await db.routines.delete(routine.id);
    });
  };

  const handleDeleteSession = async (session: WorkoutSession) => {
    setSelectedSession(null);
    await db.workouts.delete(session.id);
    await materializeTrainingDay(session.date);
    useUiStore.getState().showUndoToast(`Deleted "${session.name}"`, async () => {
      await db.workouts.put({ ...session, updatedAt: Date.now() });
      await materializeTrainingDay(session.date);
    });
  };

  return (
    <div className="space-y-6 min-w-0">
      {/* Page Title */}
      <header className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Dashboard</h1>
        <p className="text-xs text-muted-foreground">
          Your scheduled session and 7-day volume snapshot.
        </p>
      </header>

      {/* 4-Card KPI Strip */}
      <section
        aria-label="Training overview metrics"
        className="grid grid-cols-2 xl:grid-cols-4 gap-4"
      >
        <div className="surface-glass-card rounded-xl p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-muted-foreground">Weekly Goal</span>
            <span className="w-7 h-7 rounded-lg bg-cobalt/12 text-cobalt inline-flex items-center justify-center shrink-0">
              <CalendarCheck className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
          </div>
          <div className="text-xl font-bold text-foreground tabular-nums">
            {trainedThisWeek} / {weeklyGoal}{' '}
            <span className="text-xs font-medium text-muted-foreground">days</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-[var(--surface-track)] overflow-hidden">
            <div
              className="h-full rounded-full bg-cobalt transition-transform duration-300 origin-left"
              style={{ transform: `scaleX(${Math.max(trainedThisWeek > 0 ? 0.06 : 0, weeklyGoalRatio)})` }}
            />
          </div>
        </div>

        <div className="surface-glass-card rounded-xl p-4 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-muted-foreground">Last 7 Days</span>
            <span className="w-7 h-7 rounded-lg bg-emerald/12 text-emerald inline-flex items-center justify-center shrink-0">
              <Activity className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
          </div>
          <div className="text-xl font-bold text-foreground tabular-nums">
            {last7Distribution.totalWeightedSets}{' '}
            <span className="text-xs font-medium text-muted-foreground">sets</span>
          </div>
          <p className="text-xs text-muted-foreground tabular-nums">
            {last7Sessions.length} {last7Sessions.length === 1 ? 'session' : 'sessions'} logged
          </p>
        </div>

        <Link
          href="/stats?tab=body"
          className="surface-glass-card lift-card-interactive rounded-xl p-4 space-y-1.5 block"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-muted-foreground">Bodyweight</span>
            <span className="w-7 h-7 rounded-lg bg-violet/12 text-violet inline-flex items-center justify-center shrink-0">
              <Scale className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
          </div>
          <div className="text-xl font-bold text-foreground tabular-nums">
            {latestWeight
              ? formatWeight(latestWeight.weightKg, effectiveSettings.weightUnit)
              : '—'}
          </div>
          <p className="text-xs text-muted-foreground">
            {latestWeight ? latestWeight.date : 'Log weight in Stats'}
          </p>
        </Link>

        <div className="surface-glass-card rounded-xl p-4 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-muted-foreground">Weekly Streak</span>
            <span className="w-7 h-7 rounded-lg bg-amber/12 text-amber inline-flex items-center justify-center shrink-0">
              <Flame className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
          </div>
          <div className="text-xl font-bold text-foreground tabular-nums">
            {streak.activeWeeklyStreak}{' '}
            <span className="text-xs font-medium text-muted-foreground">
              {streak.activeWeeklyStreak === 1 ? 'week' : 'weeks'}
            </span>
          </div>
          {recoveryNudge ? (
            <Link
              href="/stats?tab=muscles"
              className="text-xs font-medium text-amber hover:underline inline-block truncate max-w-full tabular-nums"
            >
              {MUSCLE_METADATA[recoveryNudge.slug].label} {recoveryNudge.readinessPct}% ready
            </Link>
          ) : (
            <p className="text-xs text-muted-foreground tabular-nums">
              Best {streak.longestWeeklyStreak}w
            </p>
          )}
        </div>
      </section>

      {/* Main 2-Column Bento (activates at xl so lg 1024px never squeezes) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left Column: Scheduled / Active Session + Recent Sessions */}
        <div className="xl:col-span-7 min-w-0 space-y-5">
          {/* Primary Session Card — Heading speaks directly, no eyebrow/kicker */}
          <section className="surface-glass-card rounded-xl p-5 sm:p-6 space-y-5">
            {activeDraft ? (
              <div className="space-y-3">
                <div className="space-y-1">
                  <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                    {activeDraft.name}
                  </h2>
                  <p className="text-xs text-emerald font-medium tabular-nums">
                    Session in progress · {activeDraft.exercises.length} exercises ·{' '}
                    {countWorkingSets(activeDraft)} working sets logged
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <Link
                    href="/workout"
                    className="touch-target inline-flex items-center gap-2 px-4 py-2.5 rounded-lg liquid-pill-primary text-xs font-semibold"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                    <span>Resume Workout</span>
                  </Link>
                </div>
              </div>
            ) : nextRoutine ? (
              <div className="space-y-3">
                <div className="space-y-1">
                  <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                    {nextRoutine.name}
                  </h2>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    Scheduled today · {nextRoutine.slots.length} exercises
                  </p>
                </div>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  {nextRoutine.slots.map((s) => s.nameSnapshot).join(' · ')}
                </p>
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleStartRoutine(nextRoutine)}
                    className="touch-target inline-flex items-center gap-2 px-4 py-2.5 rounded-lg liquid-pill-primary text-xs font-semibold"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                    <span>Start {nextRoutine.name}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRestToday()}
                    className="touch-target inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg liquid-pill-glass text-xs font-medium text-muted-foreground hover:text-foreground"
                  >
                    <span>Rest Today</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="space-y-1">
                  <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                    {(routines?.length ?? 0) === 0 ? 'Ready to lift.' : 'Scheduled Rest Day'}
                  </h2>
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    {(routines?.length ?? 0) === 0
                      ? 'Pick a ready-made starter split in Routines, or jump straight into a freestyle session.'
                      : 'Recovery builds strength. Start a freestyle or targeted session anytime.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleStartFreestyle()}
                    className="touch-target inline-flex items-center gap-2 px-4 py-2.5 rounded-lg liquid-pill-primary text-xs font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5 stroke-[2.25]" aria-hidden="true" />
                    <span>Freestyle Workout</span>
                  </button>
                  <Link
                    href="/routines"
                    className="touch-target inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg liquid-pill-glass text-xs font-medium text-foreground"
                  >
                    <Dumbbell className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Browse Routines</span>
                  </Link>
                </div>
              </div>
            )}

            {/* Quiet Quick-Start Footer */}
            <div className="border-t border-border pt-3.5 flex flex-wrap items-center gap-2">
              {activeDraft || nextRoutine ? (
                <button
                  type="button"
                  onClick={() => void handleStartFreestyle()}
                  className="touch-target inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-surface-elevated transition-colors"
                >
                  <Plus className="w-3.5 h-3.5 text-cobalt" aria-hidden="true" />
                  <span>Freestyle Workout</span>
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setMusclePickerOpen(true)}
                className="touch-target inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-surface-elevated transition-colors"
              >
                <Target className="w-3.5 h-3.5 text-cobalt" aria-hidden="true" />
                <span>Pick Muscles</span>
              </button>
            </div>
          </section>

          {/* Recent Sessions Card */}
          <section className="surface-glass-card rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-border flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-foreground">Recent Sessions</h2>
              <Link
                href="/stats?tab=calendar"
                className="text-xs font-medium text-muted-foreground hover:text-foreground inline-flex items-center gap-0.5 transition-colors"
              >
                <span>Calendar</span>
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            </div>

            {(workouts?.length ?? 0) === 0 ? (
              <div className="px-5 py-8 text-center space-y-1">
                <p className="text-sm font-medium text-foreground">No workouts logged yet</p>
                <p className="text-xs text-muted-foreground">
                  Completed sessions will appear here with volume and set summaries.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {(workouts ?? []).slice(0, 4).map((session) => (
                  <div
                    key={session.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-surface-elevated/50 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedSession(session)}
                      className="min-w-0 flex-1 text-left space-y-0.5 touch-target"
                    >
                      <p className="text-sm font-semibold text-foreground truncate">
                        {session.name}
                      </p>
                      <p className="text-xs text-muted-foreground tabular-nums truncate">
                        {session.date} · {countWorkingSets(session)} sets ·{' '}
                        {formatWeight(computeWorkingVolumeKg(session), effectiveSettings.weightUnit)} ·{' '}
                        {Math.max(1, Math.round(session.durationSec / 60))}m
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleContinueWorkout(session.id)}
                      className="touch-target px-3 py-1.5 rounded-lg liquid-pill-glass text-xs font-medium text-foreground shrink-0"
                    >
                      Continue
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Last 7 Days Muscle Map */}
        <section className="xl:col-span-5 min-w-0 surface-glass-card rounded-xl p-5 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-foreground">Last 7 Days</h2>
              <p className="text-xs text-muted-foreground tabular-nums">
                {last7Sessions.length > 0
                  ? `${last7Sessions.length} ${last7Sessions.length === 1 ? 'session' : 'sessions'} · ${last7Distribution.totalWeightedSets} weighted sets`
                  : 'Complete a workout to light up your muscle map'}
              </p>
            </div>
            <Link
              href="/stats?tab=muscles"
              className="touch-target inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg liquid-pill-glass text-xs font-medium text-foreground shrink-0"
            >
              <span>Muscle Stats</span>
              <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" aria-hidden="true" />
            </Link>
          </div>

          <SevenDayStrip days={sevenDayStrip} className="w-full max-w-sm mx-auto" />

          <div className="flex justify-center pb-1">
            <BodyMap
              mode="volume"
              size="default"
              sex={effectiveSettings.bodyMapSex}
              values={last7Distribution.mapValues}
              valueLabels={last7ValueLabels}
              selected={homeSelectedMuscle ? [homeSelectedMuscle] : undefined}
              onSelectMuscle={(slug) =>
                setHomeSelectedMuscle((prev) => (prev === slug ? null : slug))
              }
              className="w-full max-w-[300px]"
            />
          </div>
        </section>
      </div>

      <MuscleFocusDialog
        open={musclePickerOpen}
        bodyMapSex={effectiveSettings.bodyMapSex}
        selectedMuscles={selectedMuscles}
        onToggleMuscle={handleToggleMuscle}
        onStart={() => void handleStartMuscleFocus()}
        onClose={() => setMusclePickerOpen(false)}
      />

      <WorkoutDetailSheet
        session={selectedSession}
        allSessions={workouts ?? []}
        catalogById={catalogById}
        unit={effectiveSettings.weightUnit}
        effortScale={effectiveSettings.effortScale}
        onEdit={(s) => void handleContinueWorkout(s.id)}
        onRepeat={handleRepeatSession}
        onSaveAsRoutine={(s) => void handleSaveSessionAsRoutine(s)}
        onDelete={(s) => void handleDeleteSession(s)}
        onClose={() => setSelectedSession(null)}
      />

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
