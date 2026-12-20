'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Crosshair,
  Play,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { db } from '@/lib/db/openlyft-db';
import { useDialogA11y } from '@/lib/a11y/use-dialog-a11y';
import { hasConfiguredGymEquipment, isExerciseAvailableInGym } from '@/lib/equipment/gym-filter';
import { loadExerciseCatalog } from '@/lib/exercises/catalog-client';
import { filterAndRankExercises } from '@/lib/exercises/catalog-search';
import { formatEquipment } from '@/lib/exercises/format';
import {
  OVERLAY_BACKDROP_VARIANTS,
  SHEET_PANEL_VARIANTS,
  isTestEnvironment,
  triggerHaptic,
} from '@/lib/motion';
import { MUSCLE_METADATA } from '@/lib/muscles/muscles';
import {
  attachLatestBodyweightSnapshots,
  copyWorkoutToDraft,
  startFreestyleWorkout,
  startSelectedExercisesWorkout,
  startWorkoutFromRoutine,
  suggestExercisesForMuscles,
} from '@/lib/workout/session-starters';
import { computeActiveDurationSec } from '@/lib/workout/session-lifecycle';
import { countWorkingSets } from '@/lib/workout/training-days';
import { BodyMap } from '@/components/muscles/body-map';
import { ExerciseArt } from '@/components/exercises/exercise-art';
import { ActiveSessionConflictDialog } from '@/components/workout/active-session-conflict-dialog';
import { useWorkoutLauncher } from '@/components/workout/workout-launcher-context';
import type { CatalogExercise, MuscleSlug } from '@/types/exercise';
import type { ActiveWorkoutDraft, Routine, WorkoutSession } from '@/types/workout';

type LauncherView = 'launcher' | 'muscle-select' | 'muscle-exercises';

export interface WorkoutLauncherContentProps {
  onOpenMusclePicker?: () => void;
  onLaunched?: () => void;
  onRequestConflict?: (conflict: { label: string; action: () => Promise<void> }) => void;
  embedded?: boolean;
}

export function WorkoutLauncherContent({
  onOpenMusclePicker,
  onLaunched,
  onRequestConflict,
  embedded = false,
}: WorkoutLauncherContentProps) {
  const router = useRouter();
  const { openMusclePicker } = useWorkoutLauncher();

  const activeDraft = useLiveQuery(() => db.activeWorkout.get('current'), []);
  const routines = useLiveQuery(
    async () => (await db.routines.toArray()).sort((a, b) => b.updatedAt - a.updatedAt),
    [],
    [],
  );
  const workouts = useLiveQuery(
    async () => (await db.workouts.toArray()).sort((a, b) => b.finishedAt - a.finishedAt),
    [],
    [],
  );
  const settings = useLiveQuery(() => db.userSettings.get('active'), []);
  const configs = useLiveQuery(() => db.exerciseConfigs.toArray(), [], []);

  const [showAllRecent, setShowAllRecent] = useState(false);
  const [conflict, setConflict] = useState<{ label: string; action: () => Promise<void> } | null>(null);
  const [resumeNowMs, setResumeNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!activeDraft || isTestEnvironment()) return;
    const id = window.setInterval(() => setResumeNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [activeDraft]);

  const resumeElapsedLabel = useMemo(() => {
    if (!activeDraft) return null;
    const { durationSec } = computeActiveDurationSec(activeDraft, resumeNowMs);
    const h = Math.floor(durationSec / 3600);
    const m = Math.floor((durationSec % 3600) / 60);
    const s = durationSec % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    return `${m}:${String(s).padStart(2, '0')}`;
  }, [activeDraft, resumeNowMs]);

  const recentWorkouts = useMemo(
    () => (workouts ?? []).slice(0, showAllRecent ? 20 : 8),
    [workouts, showAllRecent],
  );

  const launchOrConfirm = async (label: string, builder: () => Promise<ActiveWorkoutDraft>) => {
    const existing = await db.activeWorkout.get('current');
    const commitDraft = async () => {
      const draft = await builder();
      await db.activeWorkout.put(draft);
      triggerHaptic(10);
      onLaunched?.();
      router.push('/workout');
    };
    if (existing) {
      if (onRequestConflict) {
        onRequestConflict({ label, action: commitDraft });
      } else {
        setConflict({ label, action: commitDraft });
      }
      return;
    }
    await commitDraft();
  };

  const handleStartRoutine = async (routine: Routine) => {
    await launchOrConfirm(routine.name, async () => {
      const configMap = new Map((configs ?? []).map((c) => [c.id, c]));
      const [catalogItems, customItems] = await Promise.all([
        loadExerciseCatalog().catch(() => []),
        db.customExercises.toArray(),
      ]);
      const catalogMap = new Map<string, CatalogExercise>();
      for (const c of catalogItems) catalogMap.set(c.id, c);
      for (const c of customItems) catalogMap.set(c.id, c);
      const base = startWorkoutFromRoutine(routine, {
        gymId: settings?.activeGymId ?? null,
        prevHistory: workouts ?? [],
        exerciseConfigs: configMap,
        catalogMap,
      });
      return attachLatestBodyweightSnapshots(base, {
        catalogMap: catalogMap.size > 0 ? catalogMap : undefined,
        configs: (configs ?? []).length > 0 ? configMap : undefined,
      });
    });
  };

  const handleCopyWorkout = async (session: WorkoutSession) => {
    await launchOrConfirm(session.name, async () => {
      const configMap = new Map((configs ?? []).map((c) => [c.id, c]));
      const base = copyWorkoutToDraft(session, { gymId: settings?.activeGymId ?? null });
      return attachLatestBodyweightSnapshots(base, {
        configs: (configs ?? []).length > 0 ? configMap : undefined,
      });
    });
  };

  const handleStartEmpty = async () => {
    await launchOrConfirm('Empty Workout', async () => {
      const base = startFreestyleWorkout('Freestyle Workout', settings?.activeGymId ?? null);
      return attachLatestBodyweightSnapshots(base);
    });
  };

  const handleTapMuscles = () => {
    triggerHaptic(8);
    if (onOpenMusclePicker) {
      onOpenMusclePicker();
    } else {
      openMusclePicker();
    }
  };

  const handleResume = () => {
    triggerHaptic(8);
    onLaunched?.();
    router.push('/workout');
  };

  return (
    <div className={embedded ? 'space-y-5 max-w-2xl mx-auto w-full' : 'space-y-4'}>
      {activeDraft ? (
        <button
          type="button"
          onClick={handleResume}
          className="touch-target w-full rounded-xl p-3.5 bg-emerald/12 border border-emerald/35 hover:bg-emerald/18 flex items-center justify-between gap-3 text-left transition-colors"
        >
          <div className="min-w-0">
            <p className="text-xs font-semibold text-emerald uppercase tracking-wider">
              Resume Active Workout
            </p>
            <p className="text-sm font-semibold text-foreground truncate tabular-nums">
              {activeDraft.name}
              {resumeElapsedLabel ? ` · ${resumeElapsedLabel}` : ''} · {countWorkingSets(activeDraft)}{' '}
              {countWorkingSets(activeDraft) === 1 ? 'set' : 'sets'}
            </p>
          </div>
          <ArrowRight className="w-4 h-4 text-emerald shrink-0" aria-hidden="true" />
        </button>
      ) : null}

      {/* Quick Start Actions */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => void handleStartEmpty()}
          className="touch-target rounded-xl p-2.5 sm:p-3 surface-glass-card hover:border-border-focus text-left flex items-center gap-2 sm:gap-2.5 transition-colors"
        >
          <span className="w-8 h-8 rounded-lg bg-cobalt/15 text-cobalt inline-flex items-center justify-center shrink-0">
            <Plus className="w-4 h-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-foreground leading-tight">Empty Workout</p>
            <p className="text-[11px] text-muted-foreground truncate">Start blank</p>
          </div>
        </button>

        <button
          type="button"
          onClick={handleTapMuscles}
          className="touch-target rounded-xl p-2.5 sm:p-3 surface-glass-card hover:border-border-focus text-left flex items-center gap-2 sm:gap-2.5 transition-colors"
        >
          <span className="w-8 h-8 rounded-lg bg-cobalt/15 text-cobalt inline-flex items-center justify-center shrink-0">
            <Crosshair className="w-4 h-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-foreground leading-tight">Tap Muscles</p>
            <p className="text-[11px] text-muted-foreground truncate">Pick targets</p>
          </div>
        </button>
      </div>

      {/* My Routines First */}
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            My Routines {(routines?.length ?? 0) > 0 ? `(${routines?.length})` : ''}
          </h3>
        </div>

        {(routines?.length ?? 0) === 0 ? (
          <div className="rounded-xl border border-border bg-surface-sub p-3.5 text-xs text-muted-foreground">
            No routines saved yet. Start an empty workout or pick target muscles above.
          </div>
        ) : (
          <div className="space-y-1.5">
            {(routines ?? []).map((routine) => (
              <div
                key={routine.id}
                className="surface-glass-card rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-foreground truncate">{routine.name}</p>
                  <p className="text-[11px] text-muted-foreground truncate tabular-nums">
                    {routine.slots.length} {routine.slots.length === 1 ? 'exercise' : 'exercises'}
                    {routine.slots.length > 0
                      ? ` · ${routine.slots.slice(0, 3).map((s) => s.nameSnapshot).join(', ')}`
                      : ''}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={`Start ${routine.name}`}
                  onClick={() => void handleStartRoutine(routine)}
                  className="touch-target h-9 px-3 rounded-lg liquid-pill-primary text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                >
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Start</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Recent Workouts with Copy */}
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Recent Workouts
          </h3>
          {(workouts?.length ?? 0) > 8 && !showAllRecent ? (
            <button
              type="button"
              onClick={() => setShowAllRecent(true)}
              className="touch-target px-2 py-1 text-[11px] font-medium text-cobalt hover:underline"
            >
              Show more
            </button>
          ) : null}
        </div>

        {recentWorkouts.length === 0 ? (
          <div className="rounded-xl border border-border bg-surface-sub p-3.5 text-xs text-muted-foreground">
            Completed workouts will appear here so you can copy them in one tap.
          </div>
        ) : (
          <div className="space-y-1.5">
            {recentWorkouts.map((session) => {
              const sets = countWorkingSets(session);
              return (
                <div
                  key={session.id}
                  className="surface-glass-card rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-foreground truncate">{session.name}</p>
                    <p className="text-[11px] text-muted-foreground tabular-nums truncate">
                      {session.date} · {sets} {sets === 1 ? 'set' : 'sets'} ·{' '}
                      {session.exercises.length} ex
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label={`Copy ${session.name}`}
                    onClick={() => void handleCopyWorkout(session)}
                    className="touch-target h-9 px-3 rounded-lg liquid-pill-glass text-xs font-medium text-foreground inline-flex items-center gap-1.5 shrink-0"
                  >
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Copy</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {!onRequestConflict ? (
        <ActiveSessionConflictDialog
          open={Boolean(conflict)}
          targetLabel={conflict?.label ?? ''}
          onResume={() => {
            setConflict(null);
            handleResume();
          }}
          onReplace={() => {
            const action = conflict?.action;
            setConflict(null);
            if (action) void action();
          }}
          onClose={() => setConflict(null)}
        />
      ) : null}
    </div>
  );
}

export function StartWorkoutSheet() {
  const { open, initialView, initialMuscles, openSeq, closeLauncher } = useWorkoutLauncher();

  return (
    <AnimatePresence>
      {open ? (
        <StartWorkoutSheetInner
          key={openSeq}
          initialView={initialView}
          initialMuscles={initialMuscles}
          onClose={closeLauncher}
        />
      ) : null}
    </AnimatePresence>
  );
}

function StartWorkoutSheetInner({
  initialView,
  initialMuscles,
  onClose,
}: {
  initialView: 'launcher' | 'muscle-select';
  initialMuscles: MuscleSlug[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [conflict, setConflict] = useState<{ label: string; action: () => Promise<void> } | null>(null);
  const dialogRef = useDialogA11y(true, onClose, { suspended: Boolean(conflict) });

  const settings = useLiveQuery(() => db.userSettings.get('active'), []);
  const gymProfiles = useLiveQuery(() => db.gymProfiles.toArray(), [], []);
  const workouts = useLiveQuery(
    async () => (await db.workouts.toArray()).sort((a, b) => b.finishedAt - a.finishedAt),
    [],
    [],
  );
  const customExercises = useLiveQuery(() => db.customExercises.toArray(), [], []);
  const configs = useLiveQuery(() => db.exerciseConfigs.toArray(), [], []);

  const [view, setView] = useState<LauncherView>(initialView);
  const [selectedMuscles, setSelectedMuscles] = useState<MuscleSlug[]>(initialMuscles);
  const [activeMuscleIdx, setActiveMuscleIdx] = useState(0);
  const [selectedExercises, setSelectedExercises] = useState<CatalogExercise[]>([]);
  const [query, setQuery] = useState('');
  const [includeSecondary, setIncludeSecondary] = useState(false);
  const [showAllOutsideGym, setShowAllOutsideGym] = useState(false);
  const [catalog, setCatalog] = useState<CatalogExercise[]>([]);

  useEffect(() => {
    if (view === 'launcher') return;
    let cancelled = false;
    void loadExerciseCatalog().then((items) => {
      if (!cancelled) setCatalog(items);
    });
    return () => {
      cancelled = true;
    };
  }, [view]);

  const combinedCatalog = useMemo(() => {
    const map = new Map<string, CatalogExercise>();
    for (const ex of catalog) map.set(ex.id, ex);
    for (const c of customExercises ?? []) map.set(c.id, c);
    return Array.from(map.values());
  }, [catalog, customExercises]);

  const favIds = useMemo(() => {
    const set = new Set<string>();
    for (const c of configs ?? []) if (c.favourite) set.add(c.id);
    return set;
  }, [configs]);

  const usedIds = useMemo(() => {
    const set = new Set<string>();
    for (const w of workouts ?? []) {
      for (const ex of w.exercises) set.add(ex.exerciseId);
    }
    return set;
  }, [workouts]);

  const safeMuscleIdx = Math.min(activeMuscleIdx, Math.max(0, selectedMuscles.length - 1));
  const activeMuscle: MuscleSlug | null = selectedMuscles[safeMuscleIdx] ?? null;

  const selectedIds = useMemo(
    () => new Set(selectedExercises.map((e) => e.id)),
    [selectedExercises],
  );

  const countForMuscle = (slug: MuscleSlug) =>
    selectedExercises.filter(
      (ex) => ex.primaryMuscle === slug || ex.secondaryMuscles.includes(slug),
    ).length;

  const activeGym = useMemo(
    () => (gymProfiles ?? []).find((g) => g.id === settings?.activeGymId) ?? null,
    [gymProfiles, settings?.activeGymId],
  );
  const gymFilterEligible = hasConfiguredGymEquipment(activeGym);
  const applyGymFilter = gymFilterEligible && !showAllOutsideGym;

  const muscleExercises = useMemo(() => {
    if (!activeMuscle) return [];
    const pool = combinedCatalog.filter((ex) => {
      const muscleMatch = includeSecondary
        ? ex.primaryMuscle === activeMuscle || ex.secondaryMuscles.includes(activeMuscle)
        : ex.primaryMuscle === activeMuscle;
      if (!muscleMatch) return false;
      return applyGymFilter ? isExerciseAvailableInGym(ex, activeGym) : true;
    });
    return filterAndRankExercises(pool, query, { favIds, usedIds }).slice(0, 120);
  }, [combinedCatalog, activeMuscle, includeSecondary, applyGymFilter, activeGym, query, favIds, usedIds]);

  const customById = useMemo(
    () => new Map((customExercises ?? []).map((c) => [c.id, c])),
    [customExercises],
  );

  const pruneExercisesForMuscles = (nextMuscles: MuscleSlug[]) => {
    if (nextMuscles.length === 0) {
      setSelectedExercises([]);
      return;
    }
    const allowed = new Set(nextMuscles);
    setSelectedExercises((prev) =>
      prev.filter(
        (ex) =>
          allowed.has(ex.primaryMuscle) ||
          ex.secondaryMuscles.some((sec) => allowed.has(sec)),
      ),
    );
  };

  const toggleMuscle = (slug: MuscleSlug) => {
    triggerHaptic(6);
    setSelectedMuscles((prev) => {
      const next = prev.includes(slug) ? prev.filter((m) => m !== slug) : [...prev, slug];
      if (next.length < prev.length) {
        pruneExercisesForMuscles(next);
      }
      return next;
    });
  };

  const toggleExercise = (ex: CatalogExercise) => {
    triggerHaptic(6);
    setSelectedExercises((prev) =>
      prev.some((item) => item.id === ex.id)
        ? prev.filter((item) => item.id !== ex.id)
        : [...prev, ex],
    );
  };

  const handleAutoPick = () => {
    triggerHaptic(8);
    const pool = applyGymFilter
      ? combinedCatalog.filter((ex) => isExerciseAvailableInGym(ex, activeGym))
      : combinedCatalog;
    const suggested = suggestExercisesForMuscles(
      selectedMuscles,
      pool,
      workouts ?? [],
    );
    setSelectedExercises((prev) => {
      const map = new Map(prev.map((e) => [e.id, e]));
      for (const ex of suggested) map.set(ex.id, ex);
      return Array.from(map.values());
    });
  };

  const handleStartTargeted = async () => {
    if (selectedExercises.length === 0) return;
    const configMap = new Map((configs ?? []).map((c) => [c.id, c]));
    const base = startSelectedExercisesWorkout(
      selectedExercises,
      selectedMuscles,
      workouts ?? [],
      { gymId: settings?.activeGymId ?? null, exerciseConfigs: configMap },
    );
    const catalogMap = new Map(combinedCatalog.map((e) => [e.id, e]));
    const draft = await attachLatestBodyweightSnapshots(base, {
      catalogMap,
      configs: (configs ?? []).length > 0 ? configMap : undefined,
    });
    const existing = await db.activeWorkout.get('current');
    const commitDraft = async () => {
      await db.activeWorkout.put(draft);
      triggerHaptic(10);
      onClose();
      router.push('/workout');
    };
    if (existing) {
      setConflict({ label: draft.name, action: commitDraft });
      return;
    }
    await commitDraft();
  };

  const dialogLabel =
    view === 'launcher'
      ? 'Start Workout'
      : view === 'muscle-select'
        ? 'Tap Muscles to Train'
        : 'Pick Exercises by Muscle';

  const bodyMapSex = settings?.bodyMapSex ?? 'male';
  const nextMuscle =
    safeMuscleIdx < selectedMuscles.length - 1 ? selectedMuscles[safeMuscleIdx + 1] : null;

  return (
    <>
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label={dialogLabel}
        variants={OVERLAY_BACKDROP_VARIANTS}
        initial={isTestEnvironment() ? false : 'hidden'}
        animate="visible"
        exit={isTestEnvironment() ? undefined : 'hidden'}
        className="modal-viewport-overlay fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[var(--surface-scrim)]"
        onClick={onClose}
      >
      <motion.div
        ref={dialogRef}
        tabIndex={-1}
        variants={SHEET_PANEL_VARIANTS}
        initial={isTestEnvironment() ? false : 'hidden'}
        animate="visible"
        exit={isTestEnvironment() ? undefined : 'hidden'}
        className="surface-elevated-sheet modal-viewport-sheet w-full sm:max-w-xl max-h-[88dvh] rounded-t-2xl sm:rounded-xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 pt-4 pb-3 border-b border-border flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            {view !== 'launcher' ? (
              <button
                type="button"
                aria-label={view === 'muscle-exercises' ? 'Back to muscles' : 'Back to launcher'}
                onClick={() => {
                  setQuery('');
                  setView(view === 'muscle-exercises' ? 'muscle-select' : 'launcher');
                }}
                className="touch-target w-8 h-8 rounded-lg liquid-pill-glass inline-flex items-center justify-center shrink-0"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              </button>
            ) : null}
            <div className="min-w-0">
              <h2 className="text-base font-bold text-foreground truncate">{dialogLabel}</h2>
              <p className="text-xs text-muted-foreground leading-snug line-clamp-2">
                {view === 'launcher'
                  ? 'Start a routine, copy a recent workout, or build one on the fly.'
                  : view === 'muscle-select'
                    ? 'Tap any muscles you want to train — no limit.'
                    : `${selectedExercises.length} ${selectedExercises.length === 1 ? 'exercise' : 'exercises'} selected across ${selectedMuscles.length} ${selectedMuscles.length === 1 ? 'muscle' : 'muscles'}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close start workout sheet"
            onClick={onClose}
            className="touch-target w-9 h-9 rounded-lg liquid-pill-glass inline-flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        {view === 'launcher' ? (
          <div className="flex-1 overflow-y-auto p-5">
            <WorkoutLauncherContent
              onOpenMusclePicker={() => setView('muscle-select')}
              onRequestConflict={setConflict}
              onLaunched={onClose}
            />
          </div>
        ) : view === 'muscle-select' ? (
          <>
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="w-full max-w-[300px] mx-auto">
                <BodyMap
                  mode="volume"
                  size="default"
                  showViewToggle
                  selectionMode
                  sex={bodyMapSex}
                  values={Object.fromEntries(selectedMuscles.map((m) => [m, 1]))}
                  selected={selectedMuscles}
                  onSelectMuscle={toggleMuscle}
                />
              </div>

              {selectedMuscles.length > 0 ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground tabular-nums">
                      Selected ({selectedMuscles.length})
                    </span>
                    {selectedMuscles.length >= 2 ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedMuscles([]);
                          setSelectedExercises([]);
                        }}
                        className="touch-target px-2 py-1 text-xs font-medium text-muted-foreground hover:text-foreground"
                      >
                        Clear all
                      </button>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedMuscles.map((slug) => (
                      <button
                        key={slug}
                        type="button"
                        aria-label={`Remove ${MUSCLE_METADATA[slug].label}`}
                        onClick={() => toggleMuscle(slug)}
                        className="inline-flex items-center gap-1 bg-cobalt/15 border border-cobalt/30 px-2.5 py-1 rounded-md text-xs font-medium text-cobalt hover:bg-cobalt/20 transition-colors"
                      >
                        <span>{MUSCLE_METADATA[slug].label}</span>
                        <X className="w-3 h-3" aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-center text-xs text-muted-foreground">
                  Tap any region on the body map to select your target muscles.
                </p>
              )}
            </div>

            <div className="p-4 border-t border-border bg-background/60 shrink-0">
              <button
                type="button"
                disabled={selectedMuscles.length === 0}
                onClick={() => {
                  setActiveMuscleIdx(0);
                  setQuery('');
                  setView('muscle-exercises');
                }}
                className="touch-target w-full py-2.5 rounded-lg liquid-pill-primary text-sm font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-40"
              >
                <span>Choose Exercises ({selectedMuscles.length})</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </>
        ) : (
          <>
            {/* Muscle Progress Tabs + Search */}
            <div className="px-5 pt-3 pb-3 border-b border-border space-y-2.5 shrink-0">
              <div
                role="tablist"
                aria-label="Selected muscles"
                className="flex items-center gap-1.5 overflow-x-auto pb-0.5"
              >
                {selectedMuscles.map((slug, idx) => {
                  const active = idx === safeMuscleIdx;
                  const count = countForMuscle(slug);
                  return (
                    <button
                      key={slug}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setActiveMuscleIdx(idx);
                        setQuery('');
                      }}
                      className={`touch-target h-8 px-3 rounded-lg text-xs font-medium whitespace-nowrap inline-flex items-center gap-1.5 border transition-colors shrink-0 ${
                        active
                          ? 'bg-cobalt/15 border-cobalt/40 text-cobalt font-semibold'
                          : 'bg-surface-sub border-border text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      <span>{MUSCLE_METADATA[slug].label}</span>
                      <span className="tabular-nums opacity-80">({count})</span>
                    </button>
                  );
                })}
              </div>

              <div className="relative">
                <Search
                  className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label={
                    activeMuscle
                      ? `Search ${MUSCLE_METADATA[activeMuscle].label} exercises`
                      : 'Search exercises'
                  }
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={
                    activeMuscle
                      ? `Search ${MUSCLE_METADATA[activeMuscle].label} exercises...`
                      : 'Search exercises...'
                  }
                  className="liquid-input-well w-full pl-9 pr-3 py-2 rounded-lg text-xs text-foreground"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-pressed={includeSecondary}
                    onClick={() => setIncludeSecondary((v) => !v)}
                    className={`touch-target h-9 px-3 rounded-lg text-xs font-medium border transition-colors ${
                      includeSecondary
                        ? 'bg-cobalt/15 border-cobalt/40 text-cobalt font-semibold'
                        : 'bg-surface-sub border-border text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    Include secondary
                  </button>
                  {gymFilterEligible && activeGym ? (
                    <button
                      type="button"
                      onClick={() => setShowAllOutsideGym((v) => !v)}
                      className="touch-target h-9 px-2.5 rounded-lg text-[11px] font-medium bg-surface-sub border border-border text-cobalt hover:border-border-focus"
                    >
                      {applyGymFilter ? `${activeGym.name} · Show all` : `Filter: ${activeGym.name}`}
                    </button>
                  ) : null}
                </div>

                <button
                  type="button"
                  onClick={handleAutoPick}
                  className="touch-target h-9 px-3 rounded-lg text-xs font-medium text-muted-foreground hover:text-foreground inline-flex items-center gap-1 transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5 text-cobalt" aria-hidden="true" />
                  <span>Auto-pick</span>
                </button>
              </div>
            </div>

            {/* Exercise Multi-Select List */}
            <div className="flex-1 overflow-y-auto px-5 py-3 space-y-1.5">
              {muscleExercises.length === 0 ? (
                <p className="text-center text-xs text-muted-foreground py-8">
                  No matching exercises for this filter. Try clearing search or enabling secondary muscles.
                </p>
              ) : (
                muscleExercises.map((ex) => {
                  const checked = selectedIds.has(ex.id);
                  return (
                    <button
                      key={ex.id}
                      type="button"
                      role="checkbox"
                      aria-checked={checked}
                      aria-label={ex.name}
                      onClick={() => toggleExercise(ex)}
                      className={`touch-target w-full rounded-xl px-3 py-2 flex items-center gap-3 text-left border transition-colors ${
                        checked
                          ? 'bg-cobalt/10 border-cobalt/40'
                          : 'surface-glass-card hover:border-border-focus'
                      }`}
                    >
                      <span
                        className={`w-5 h-5 rounded-md border inline-flex items-center justify-center shrink-0 transition-colors ${
                          checked
                            ? 'bg-cobalt border-cobalt text-primary-foreground'
                            : 'border-border bg-surface-sub'
                        }`}
                      >
                        {checked ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : null}
                      </span>
                      <ExerciseArt
                        slug={ex.artSlug}
                        photoDataUrl={customById.get(ex.id)?.photoDataUrl}
                        size={36}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-foreground truncate">{ex.name}</p>
                        <p className="text-[11px] text-muted-foreground truncate">
                          {MUSCLE_METADATA[ex.primaryMuscle].label} · {formatEquipment(ex.equipment)}
                        </p>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Footer CTAs */}
            <div className="p-4 border-t border-border bg-background/60 flex items-center gap-2 shrink-0">
              {nextMuscle ? (
                <button
                  type="button"
                  onClick={() => {
                    setActiveMuscleIdx((i) => Math.min(i + 1, selectedMuscles.length - 1));
                    setQuery('');
                  }}
                  className="touch-target flex-1 py-2.5 px-3 rounded-lg liquid-pill-glass text-xs font-semibold text-foreground inline-flex items-center justify-center gap-1"
                >
                  <span className="truncate">Next: {MUSCLE_METADATA[nextMuscle].label}</span>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                </button>
              ) : null}
              <button
                type="button"
                disabled={selectedExercises.length === 0}
                onClick={() => void handleStartTargeted()}
                className={`touch-target py-2.5 px-4 rounded-lg liquid-pill-primary text-xs sm:text-sm font-semibold disabled:opacity-40 ${
                  nextMuscle ? 'shrink-0' : 'w-full'
                }`}
              >
                Start Workout ({selectedExercises.length})
              </button>
            </div>
          </>
        )}

      </motion.div>
    </motion.div>

      <ActiveSessionConflictDialog
        open={Boolean(conflict)}
        targetLabel={conflict?.label ?? ''}
        onResume={() => {
          setConflict(null);
          onClose();
          router.push('/workout');
        }}
        onReplace={() => {
          const action = conflict?.action;
          setConflict(null);
          if (action) void action();
        }}
        onClose={() => setConflict(null)}
      />
    </>
  );
}
