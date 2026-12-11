'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  CalendarCheck,
  Dumbbell,
  Play,
  Plus,
  Scale,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import { db } from '@/lib/db/openlift-db';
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
import { createDefaultUserSettings } from '@/lib/settings/modules';
import { formatWeight, getTodayIsoDate } from '@/lib/units';
import { MUSCLE_METADATA } from '@/lib/muscles/muscles';
import { BodyMap } from '@/components/muscles/body-map';
import { ActiveSessionConflictDialog } from '@/components/workout/active-session-conflict-dialog';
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
  const [pendingStart, setPendingStart] = useState<{ label: string; run: () => Promise<void> } | null>(null);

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

  const nextRoutine = useMemo(
    () => getNextScheduledRoutine(effectiveSettings, routines ?? [], todayIso),
    [effectiveSettings, routines, todayIso],
  );

  const catalogById = useMemo(() => {
    const map = new Map<string, CatalogExercise>();
    for (const c of catalog) map.set(c.id, c);
    for (const c of customExercises ?? []) map.set(c.id, c);
    return map;
  }, [catalog, customExercises]);

  const heroMapValues = useMemo(() => {
    const source = activeDraft ?? nextRoutine;
    if (!source) return {};
    const load = computeRoutineMuscleLoad(source, catalogById);
    const entries = Object.entries(load) as Array<[MuscleSlug, number]>;
    const maxVal = entries.reduce((m, [, v]) => Math.max(m, v), 0);
    if (maxVal <= 0) return {};
    const out: Partial<Record<MuscleSlug, number>> = {};
    for (const [slug, val] of entries) {
      out[slug] = Math.min(1, val / Math.max(6, maxVal));
    }
    return out;
  }, [activeDraft, nextRoutine, catalogById]);

  const trainedThisWeek = useMemo(() => {
    return (trainingDays ?? []).filter(
      (d) => d.date >= weekStartIso && d.date <= todayIso && d.sessionCount > 0,
    ).length;
  }, [trainingDays, weekStartIso, todayIso]);

  const weeklyGoal = effectiveSettings.weeklyWorkoutGoal ?? 4;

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
    const updated = rescheduleDay(effectiveSettings, todayIso, 'rest');
    await db.userSettings.put(updated);
  };

  const handleContinueWorkout = async (workoutId: string) => {
    await startWithGuard('Reopen Workout', async () => {
      await reopenFinishedWorkout(workoutId);
      router.push('/workout');
    });
  };

  return (
    <div className="px-4 sm:px-6 lg:px-8 py-5 sm:py-7 space-y-6">
      {/* Status pills: Weekly Consistency + Latest Bodyweight */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full surface-glass-pill text-xs font-medium tabular-nums">
          <CalendarCheck className="w-3.5 h-3.5 text-emerald" aria-hidden="true" />
          <span className="text-foreground">
            {trainedThisWeek} / {weeklyGoal} days this week
          </span>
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

      {/* Next Up Hero Card */}
      <section className="surface-glass-card rounded-3xl p-5 sm:p-7 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="space-y-3 max-w-xl flex-1">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full surface-glass-pill text-[11px] font-medium text-cobalt">
            <Sparkles className="w-3 h-3" aria-hidden="true" />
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

        <div className="w-full md:w-44 shrink-0 flex items-center justify-center">
          <BodyMap
            mode="volume"
            sex={effectiveSettings.bodyMapSex}
            values={heroMapValues}
            className="w-full max-w-[180px]"
          />
        </div>
      </section>

      {/* Quick Starts Row */}
      <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => void handleStartFreestyle()}
          className="surface-glass-card rounded-2xl p-4 text-left flex items-center justify-between gap-3 hover:border-cobalt/40 transition-colors"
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

        <button
          type="button"
          onClick={() => setMusclePickerOpen(true)}
          className="surface-glass-card rounded-2xl p-4 text-left flex items-center justify-between gap-3 hover:border-cobalt/40 transition-colors"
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

      {/* Tap-a-Muscle Sheet */}
      {musclePickerOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Tap muscles to train"
          className="modal-viewport-overlay fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/55"
          onClick={() => setMusclePickerOpen(false)}
        >
          <div
            className="surface-elevated-sheet w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl p-5 space-y-4 max-h-[88dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-foreground">Tap Muscles to Train</h2>
                <p className="text-xs text-muted-foreground">
                  Select up to 3 target muscles to generate a session.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close muscle picker"
                onClick={() => setMusclePickerOpen(false)}
                className="touch-target w-9 h-9 rounded-full liquid-pill-glass inline-flex items-center justify-center"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="max-w-xs mx-auto">
              <BodyMap
                mode="volume"
                sex={effectiveSettings.bodyMapSex}
                values={Object.fromEntries(selectedMuscles.map((m) => [m, 1]))}
                selected={selectedMuscles}
                onSelectMuscle={handleToggleMuscle}
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {selectedMuscles.map((slug) => (
                <span
                  key={slug}
                  className="surface-glass-pill px-3 py-1 rounded-full text-xs font-medium text-cobalt"
                >
                  {MUSCLE_METADATA[slug].label}
                </span>
              ))}
            </div>

            <button
              type="button"
              disabled={selectedMuscles.length === 0}
              onClick={() => void handleStartMuscleFocus()}
              className="touch-target w-full py-3 rounded-full liquid-pill-primary text-sm font-semibold disabled:opacity-40"
            >
              Start Targeted Workout ({selectedMuscles.length})
            </button>
          </div>
        </div>
      ) : null}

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
