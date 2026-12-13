'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  CalendarCheck,
  ChevronRight,
  Dumbbell,
  Play,
  Plus,
  Scale,
  Sparkles,
  Target,
} from 'lucide-react';
import { db } from '@/lib/db/openlyft-db';
import { loadExerciseCatalog } from '@/lib/exercises/catalog-client';
import { getNextScheduledRoutine, rescheduleDay } from '@/lib/routines/schedule';
import { computeRoutineMuscleLoad } from '@/lib/routines/routine-muscle-map';
import {
  reopenFinishedWorkout,
  startFreestyleWorkout,
  startMuscleWorkout,
  startWorkoutFromRoutine,
} from '@/lib/workout/session-engine';
import { computeWorkingVolumeKg, countWorkingSets } from '@/lib/workout/training-days';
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
import { useUiStore } from '@/stores/ui-store';
import type { CatalogExercise, MuscleSlug } from '@/types/exercise';
import type { Routine } from '@/types/workout';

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
  const [pendingStart, setPendingStart] = useState<{ label: string; run: () => Promise<void> } | null>(null);
  const [recoveryNowMs] = useState<number>(() => Date.now());

  const settings = useLiveQuery(() => db.userSettings.get('active'), []);
  const routines = useLiveQuery(() => db.routines.orderBy('order').toArray(), [], []);
  const workouts = useLiveQuery(
    () => db.workouts.orderBy('startedAt').reverse().limit(60).toArray(),
    [],
    [],
  );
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

  const heroMusclePills = useMemo(() => {
    const source = activeDraft ?? nextRoutine;
    if (!source) return [];
    const load = computeRoutineMuscleLoad(source, catalogById);
    return (Object.entries(load) as Array<[MuscleSlug, number]>)
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([slug]) => slug);
  }, [activeDraft, nextRoutine, catalogById]);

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

  const weeklyGoal = effectiveSettings.weeklyWorkoutGoal ?? 4;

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
    await startWithGuard('Reopen Workout', async () => {
      await reopenFinishedWorkout(workoutId);
      router.push('/workout');
    });
  };

  return (
    <div className="px-4 sm:px-6 lg:px-8 py-5 sm:py-7 space-y-6">
      {/* Status pills: Weekly Consistency + Latest Bodyweight + Recovery Nudge */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full surface-glass-pill text-xs font-medium tabular-nums">
            <CalendarCheck className="w-3.5 h-3.5 text-emerald" aria-hidden="true" />
            <span className="text-foreground">
              {trainedThisWeek} / {weeklyGoal} days this week
            </span>
          </div>
          {recoveryNudge ? (
            <Link
              href="/stats"
              className="touch-target inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full surface-glass-pill text-xs font-medium text-amber tabular-nums"
            >
              <span>
                {MUSCLE_METADATA[recoveryNudge.slug].label} {recoveryNudge.readinessPct}% ready
              </span>
            </Link>
          ) : null}
        </div>

        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full surface-glass-pill text-xs font-medium tabular-nums">
          <Scale className="w-3.5 h-3.5 text-cobalt" aria-hidden="true" />
          <span className="text-foreground">
            {latestWeight
              ? formatWeight(latestWeight.weightKg, effectiveSettings.weightUnit)
              : 'No weigh-in yet'}
          </span>
        </div>
      </div>

      {/* Next Up Hero Card (Single-Column) */}
      <section className="surface-glass-card rounded-3xl p-5 sm:p-7 space-y-3.5">
        <div className="space-y-3 max-w-2xl">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full surface-glass-pill text-[11px] font-medium text-foreground">
            <Sparkles className="w-3 h-3 text-cobalt" aria-hidden="true" />
            <span>{activeDraft ? 'Session In Progress' : 'Next Up'}</span>
          </span>

          {activeDraft ? (
            <>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
                {activeDraft.name}
              </h1>
              <p className="text-sm text-muted-foreground tabular-nums">
                {activeDraft.exercises.length} exercises · {countWorkingSets(activeDraft)} working sets logged
              </p>
              {heroMusclePills.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  {heroMusclePills.map((slug) => (
                    <span
                      key={slug}
                      className="surface-glass-pill px-2.5 py-0.5 rounded-full text-[11px] font-medium text-foreground"
                    >
                      {MUSCLE_METADATA[slug].label}
                    </span>
                  ))}
                </div>
              ) : null}
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <Link
                  href="/workout"
                  className="touch-target inline-flex items-center gap-2 px-5 py-2.5 rounded-full liquid-pill-primary text-sm font-semibold"
                >
                  <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                  <span>Resume Workout</span>
                </Link>
              </div>
            </>
          ) : nextRoutine ? (
            <>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
                {nextRoutine.name}
              </h1>
              <p className="text-sm text-muted-foreground leading-relaxed">
                {nextRoutine.slots.map((s) => s.nameSnapshot).join(' · ')}
              </p>
              {heroMusclePills.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  {heroMusclePills.map((slug) => (
                    <span
                      key={slug}
                      className="surface-glass-pill px-2.5 py-0.5 rounded-full text-[11px] font-medium text-foreground"
                    >
                      {MUSCLE_METADATA[slug].label}
                    </span>
                  ))}
                </div>
              ) : null}
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => void handleStartRoutine(nextRoutine)}
                  className="touch-target inline-flex items-center gap-2 px-5 py-2.5 rounded-full liquid-pill-primary text-sm font-semibold"
                >
                  <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                  <span>Start {nextRoutine.name}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleRestToday()}
                  className="touch-target inline-flex items-center gap-2 px-4 py-2.5 rounded-full liquid-pill-glass text-xs font-medium text-muted-foreground hover:text-foreground"
                >
                  <span>Rest Today</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
                {(routines?.length ?? 0) === 0 ? 'Ready to lift.' : 'Scheduled Rest Day'}
              </h1>
              <p className="text-sm text-muted-foreground leading-relaxed">
                {(routines?.length ?? 0) === 0
                  ? 'Pick a ready-made starter split in Routines, or jump straight into a freestyle session.'
                  : 'Recovery builds strength. Or start a freestyle or muscle-targeted session anytime.'}
              </p>
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => void handleStartFreestyle()}
                  className="touch-target inline-flex items-center gap-2 px-5 py-2.5 rounded-full liquid-pill-primary text-sm font-semibold"
                >
                  <Plus className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
                  <span>Freestyle Workout</span>
                </button>
                <Link
                  href="/routines"
                  className="touch-target inline-flex items-center gap-2 px-4 py-2.5 rounded-full liquid-pill-glass text-sm font-medium text-foreground"
                >
                  <Dumbbell className="w-4 h-4" aria-hidden="true" />
                  <span>Browse Routines</span>
                </Link>
              </div>
            </>
          )}
        </div>
      </section>

      {/* Last 7 Days Body Graph Card */}
      <section className="surface-glass-card rounded-3xl p-5 sm:p-6 space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-foreground">Last 7 Days</h2>
            <p className="text-xs text-muted-foreground tabular-nums">
              {last7Sessions.length > 0
                ? `${last7Sessions.length} ${last7Sessions.length === 1 ? 'session' : 'sessions'} · ${last7Distribution.totalWeightedSets} weighted ${last7Distribution.totalWeightedSets === 1 ? 'set' : 'sets'}`
                : 'Log a workout to light up your 7-day muscle graph'}
            </p>
          </div>
          <Link
            href="/stats?tab=muscles"
            className="touch-target inline-flex items-center gap-1 px-3 py-1.5 rounded-full liquid-pill-glass text-xs font-medium text-foreground shrink-0"
          >
            <span>Muscle Stats</span>
            <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" aria-hidden="true" />
          </Link>
        </div>

        <SevenDayStrip days={sevenDayStrip} className="max-w-md mx-auto" />

        <div className="flex justify-center">
          <BodyMap
            mode="volume"
            size="hero"
            sex={effectiveSettings.bodyMapSex}
            values={last7Distribution.mapValues}
            valueLabels={last7ValueLabels}
            selected={homeSelectedMuscle ? [homeSelectedMuscle] : undefined}
            onSelectMuscle={(slug) =>
              setHomeSelectedMuscle((prev) => (prev === slug ? null : slug))
            }
            className="w-full max-w-[340px]"
          />
        </div>
      </section>

      {/* Quick Starts Row */}
      <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {!activeDraft && !nextRoutine ? (
          <Link
            href="/routines"
            className="surface-glass-card rounded-2xl p-4 text-left flex items-center justify-between gap-3 hover:border-border-focus/80 transition-colors"
          >
            <div className="space-y-0.5">
              <h2 className="text-sm font-semibold text-foreground">Starter Splits &amp; Routines</h2>
              <p className="text-xs text-muted-foreground">
                Install Full Body, Upper/Lower, or PPL in one tap
              </p>
            </div>
            <span className="w-10 h-10 rounded-full liquid-pill-glass flex items-center justify-center text-cobalt shrink-0">
              <Dumbbell className="w-5 h-5" aria-hidden="true" />
            </span>
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => void handleStartFreestyle()}
            className="surface-glass-card rounded-2xl p-4 text-left flex items-center justify-between gap-3 hover:border-border-focus/80 transition-colors"
          >
            <div className="space-y-0.5">
              <h2 className="text-sm font-semibold text-foreground">Freestyle Workout</h2>
              <p className="text-xs text-muted-foreground">
                Blank canvas — add exercises on the fly
              </p>
            </div>
            <span className="w-10 h-10 rounded-full liquid-pill-glass flex items-center justify-center text-cobalt shrink-0">
              <Plus className="w-5 h-5" aria-hidden="true" />
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setMusclePickerOpen(true)}
          className="surface-glass-card rounded-2xl p-4 text-left flex items-center justify-between gap-3 hover:border-border-focus/80 transition-colors"
        >
          <div className="space-y-0.5">
            <h2 className="text-sm font-semibold text-foreground">Tap-a-Muscle Workout</h2>
            <p className="text-xs text-muted-foreground">
              Pick 1–3 muscles on the map for an instant session
            </p>
          </div>
          <span className="w-10 h-10 rounded-full liquid-pill-glass flex items-center justify-center text-cobalt shrink-0">
            <Target className="w-5 h-5" aria-hidden="true" />
          </span>
        </button>
      </section>

      {/* Recent Sessions */}
      {(workouts?.length ?? 0) > 0 ? (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-foreground">Recent Sessions</h2>
          <div className="space-y-2">
            {(workouts ?? []).slice(0, 3).map((session) => (
              <div
                key={session.id}
                className="surface-glass-card rounded-2xl p-4 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground truncate">{session.name}</p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {session.date} · {countWorkingSets(session)} sets ·{' '}
                    {formatWeight(computeWorkingVolumeKg(session), effectiveSettings.weightUnit)} vol ·{' '}
                    {Math.max(1, Math.round(session.durationSec / 60))}m
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleContinueWorkout(session.id)}
                  className="touch-target px-3 py-1.5 rounded-full liquid-pill-glass text-xs font-medium text-foreground shrink-0"
                >
                  Continue
                </button>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <MuscleFocusDialog
        open={musclePickerOpen}
        bodyMapSex={effectiveSettings.bodyMapSex}
        selectedMuscles={selectedMuscles}
        onToggleMuscle={handleToggleMuscle}
        onStart={() => void handleStartMuscleFocus()}
        onClose={() => setMusclePickerOpen(false)}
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
