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
  ScrollText,
  Target,
} from 'lucide-react';
import { db } from '@/lib/db/openlyft-db';
import { loadExerciseCatalog } from '@/lib/exercises/catalog-client';
import { getNextScheduledRoutine, rescheduleDay } from '@/lib/routines/schedule';
import {
  attachLatestBodyweightSnapshots,
  startFreestyleWorkout,
  startWorkoutFromRoutine,
} from '@/lib/workout/session-engine';
import { countWorkingSets } from '@/lib/workout/training-days';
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
import { useWorkoutLauncher } from '@/components/workout/workout-launcher-context';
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
  const { openMusclePicker } = useWorkoutLauncher();
  const [catalog, setCatalog] = useState<CatalogExercise[]>([]);
  const [homeSelectedMuscle, setHomeSelectedMuscle] = useState<MuscleSlug | null>(null);
  const [pendingStart, setPendingStart] = useState<{ label: string; run: () => Promise<void> } | null>(null);
  const [recoveryNowMs] = useState<number>(() => Date.now());

  const homeData = useLiveQuery(async () => {
    const [
      settingsRow,
      routinesRows,
      workoutsRows,
      restDaysRows,
      customExercisesRows,
      trainingDaysRows,
      newestWeight,
      activeDraftRow,
      exerciseConfigsRows,
    ] = await Promise.all([
      db.userSettings.get('active'),
      db.routines.orderBy('order').toArray(),
      db.workouts.orderBy('startedAt').reverse().toArray(),
      db.restDays.toArray(),
      db.customExercises.toArray(),
      db.trainingDays.toArray(),
      db.weightLogs.orderBy('date').reverse().first(),
      db.activeWorkout.get('current'),
      db.exerciseConfigs.toArray(),
    ]);

    let latestWeightRow = newestWeight;
    if (newestWeight) {
      const sameDay = await db.weightLogs.where('date').equals(newestWeight.date).toArray();
      if (sameDay.length > 1) {
        sameDay.sort((a, b) => {
          if (a.recordedAt !== b.recordedAt) {
            const ar = a.recordedAt ?? '';
            const br = b.recordedAt ?? '';
            return br < ar ? -1 : br > ar ? 1 : 0;
          }
          return (b.createdAt ?? 0) - (a.createdAt ?? 0);
        });
        latestWeightRow = sameDay[0];
      }
    }

    return {
      settings: settingsRow,
      routines: routinesRows,
      workouts: workoutsRows,
      restDays: restDaysRows,
      customExercises: customExercisesRows,
      trainingDays: trainingDaysRows,
      latestWeight: latestWeightRow,
      activeDraft: activeDraftRow,
      exerciseConfigs: exerciseConfigsRows,
    };
  }, []);

  const settings = homeData?.settings;
  const routines = homeData?.routines;
  const workouts = homeData?.workouts;
  const restDays = homeData?.restDays;
  const customExercises = homeData?.customExercises;
  const trainingDays = homeData?.trainingDays;
  const latestWeight = homeData?.latestWeight;
  const activeDraft = homeData?.activeDraft;
  const exerciseConfigs = homeData?.exerciseConfigs;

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
  const todayIso = useMemo(() => getTodayIsoDate(), []);
  const weekStartIso = useMemo(() => getStartOfWeekIso(), []);
  const todayRestEntry = useMemo(
    () => (restDays ?? []).find((r) => r.date === todayIso),
    [restDays, todayIso],
  );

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
      let resolvedCatalogMap = catalogById;
      let hasCatalog = catalog.length > 0;
      if (!hasCatalog) {
        try {
          const loaded = await loadExerciseCatalog();
          if (loaded.length > 0) {
            hasCatalog = true;
            resolvedCatalogMap = new Map<string, CatalogExercise>();
            for (const c of loaded) resolvedCatalogMap.set(c.id, c);
            for (const c of customExercises ?? []) resolvedCatalogMap.set(c.id, c);
          }
        } catch {
          // fall back to existing catalogById
        }
      }
      const cfgMap = new Map((exerciseConfigs ?? []).map((c) => [c.id, c]));
      const base = startWorkoutFromRoutine(routine, {
        gymId: effectiveSettings.activeGymId,
        prevHistory: workouts ?? [],
        exerciseConfigs: cfgMap,
        catalogMap: resolvedCatalogMap,
      });
      const draft = await attachLatestBodyweightSnapshots(base, {
        catalogMap: hasCatalog ? resolvedCatalogMap : undefined,
        configs: (exerciseConfigs ?? []).length > 0 ? cfgMap : undefined,
      });
      await db.activeWorkout.put(draft);
      router.push('/workout');
    });
  };

  const handleStartFreestyle = async () => {
    await startWithGuard('Freestyle Workout', async () => {
      const base = startFreestyleWorkout('Freestyle Workout', effectiveSettings.activeGymId);
      const draft = await attachLatestBodyweightSnapshots(base, {
        catalogMap: catalog.length > 0 ? catalogById : undefined,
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

  return (
    <div className="space-y-6 min-w-0">
      {/* Page Title */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Dashboard</h1>
          <p className="text-xs text-muted-foreground">
            Your scheduled session and 7-day volume snapshot.
          </p>
        </div>
        <Link
          href="/sessions"
          className="touch-target inline-flex items-center gap-1.5 px-3 py-2 rounded-lg liquid-pill-glass text-xs font-medium text-foreground shrink-0"
        >
          <ScrollText className="w-3.5 h-3.5 text-cobalt" aria-hidden="true" />
          <span>View Sessions</span>
          <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" aria-hidden="true" />
        </Link>
      </header>

      {/* 4-Card KPI Strip — equal-height aligned baselines */}
      <section
        aria-label="Training overview metrics"
        className="grid grid-cols-2 xl:grid-cols-4 gap-3.5 sm:gap-4 items-stretch"
      >
        <div className="surface-glass-card rounded-xl p-4 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-muted-foreground">Weekly Goal</span>
            <CalendarCheck className="w-4 h-4 text-cobalt shrink-0" aria-hidden="true" />
          </div>
          <div className="space-y-2">
            <div className="text-xl font-bold text-foreground tabular-nums leading-none">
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
        </div>

        <div className="surface-glass-card rounded-xl p-4 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-muted-foreground">Last 7 Days</span>
            <Activity className="w-4 h-4 text-emerald shrink-0" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <div className="text-xl font-bold text-foreground tabular-nums leading-none">
              {last7Distribution.totalWeightedSets}{' '}
              <span className="text-xs font-medium text-muted-foreground">sets</span>
            </div>
            <p className="text-xs text-muted-foreground tabular-nums">
              {last7Sessions.length} {last7Sessions.length === 1 ? 'session' : 'sessions'} logged
            </p>
          </div>
        </div>

        <Link
          href="/stats?tab=body"
          className="surface-glass-card lift-card-interactive rounded-xl p-4 flex flex-col justify-between gap-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-muted-foreground">Bodyweight</span>
            <Scale className="w-4 h-4 text-violet shrink-0" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <div className="text-xl font-bold text-foreground tabular-nums leading-none">
              {latestWeight
                ? formatWeight(latestWeight.weightKg, effectiveSettings.weightUnit)
                : '—'}
            </div>
            <p className="text-xs text-muted-foreground tabular-nums">
              {latestWeight ? latestWeight.date : 'Log weight in Stats'}
            </p>
          </div>
        </Link>

        <div className="surface-glass-card rounded-xl p-4 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-muted-foreground">Weekly Streak</span>
            <Flame className="w-4 h-4 text-amber shrink-0" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <div className="text-xl font-bold text-foreground tabular-nums leading-none">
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
        </div>
      </section>

      {/* Primary Session Card — full-width hero above balanced 7-day snapshot */}
      <section className="surface-glass-card rounded-xl p-5 sm:p-6 space-y-4">
        {activeDraft ? (
          <div className="space-y-1">
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
              {activeDraft.name}
            </h2>
            <p className="text-xs text-emerald font-medium tabular-nums">
              Session in progress · {activeDraft.exercises.length} exercises ·{' '}
              {countWorkingSets(activeDraft)} working sets logged
            </p>
          </div>
        ) : nextRoutine ? (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                {nextRoutine.name}
              </h2>
              <span className="text-xs text-muted-foreground tabular-nums">
                Scheduled today · {nextRoutine.slots.length} exercises
              </span>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed">
              {nextRoutine.slots.map((s) => s.nameSnapshot).join(' · ')}
            </p>
          </div>
        ) : (
          <div className="space-y-1.5">
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
              {(routines?.length ?? 0) === 0 ? 'Ready to lift.' : 'Scheduled Rest Day'}
            </h2>
            <p className="text-sm text-muted-foreground leading-relaxed">
              {(routines?.length ?? 0) === 0
                ? 'Pick a ready-made starter split in Routines, or jump straight into a freestyle session.'
                : 'Recovery builds strength. Start a freestyle or targeted session anytime.'}
            </p>
          </div>
        )}

        {/* Unified Action Row */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {activeDraft ? (
            <Link
              href="/workout"
              className="touch-target inline-flex items-center gap-2 px-4 py-2.5 rounded-lg liquid-pill-primary text-xs font-semibold"
            >
              <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              <span>Resume Workout</span>
            </Link>
          ) : nextRoutine ? (
            <>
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
            </>
          ) : (
            <>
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
            </>
          )}

          <div className="flex items-center gap-1 sm:ml-auto">
            {activeDraft || nextRoutine ? (
              <button
                type="button"
                onClick={() => void handleStartFreestyle()}
                className="touch-target inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-surface-elevated transition-colors"
              >
                <Plus className="w-3.5 h-3.5 text-cobalt" aria-hidden="true" />
                <span>Freestyle</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => openMusclePicker()}
              className="touch-target inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-surface-elevated transition-colors"
            >
              <Target className="w-3.5 h-3.5 text-cobalt" aria-hidden="true" />
              <span>Pick Muscles</span>
            </button>
          </div>
        </div>
      </section>

      {/* Last 7 Days Muscle Map + Top Muscles Breakdown */}
      <section className="min-w-0 surface-glass-card rounded-xl p-5 sm:p-6 flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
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

        <SevenDayStrip days={sevenDayStrip} className="w-full max-w-md mx-auto" />

        <div
          className={
            last7Distribution.rows.length > 0
              ? 'grid grid-cols-1 md:grid-cols-2 gap-6 items-center'
              : 'flex justify-center'
          }
        >
          <div className="flex justify-center">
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

          {last7Distribution.rows.length > 0 ? (
            <div className="border-t border-border pt-4 md:border-t-0 md:border-l md:pt-0 md:pl-6 space-y-2.5">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                <span>Top Muscles (7d)</span>
                <span>Sets</span>
              </div>
              <div className="space-y-2">
                {last7Distribution.rows.slice(0, 5).map((row) => {
                  const isSelected = homeSelectedMuscle === row.slug;
                  const setsText = Number.isInteger(row.sets)
                    ? String(row.sets)
                    : row.sets.toFixed(1);
                  return (
                    <button
                      key={row.slug}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() =>
                        setHomeSelectedMuscle((prev) => (prev === row.slug ? null : row.slug))
                      }
                      className={`w-full text-left rounded-lg px-2 py-1 -mx-2 space-y-1 transition-colors ${
                        isSelected
                          ? 'bg-cobalt/12 ring-1 ring-cobalt/40'
                          : 'hover:bg-surface-elevated/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-foreground truncate">{row.label}</span>
                        <span className="font-semibold text-foreground tabular-nums shrink-0">
                          {setsText}
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[var(--surface-track)] overflow-hidden">
                        <div
                          className="h-full w-full origin-left rounded-full bg-cobalt transition-transform duration-300"
                          style={{ transform: `scaleX(${Math.max(0.05, row.normalized).toFixed(3)})` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      </section>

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
