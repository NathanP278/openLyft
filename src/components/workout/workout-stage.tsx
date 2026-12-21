'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowUpDown, Trophy, X } from 'lucide-react';
import {
  PR_BANNER_VARIANTS,
  isTestEnvironment,
} from '@/lib/motion';
import { db, generateId } from '@/lib/db/openlyft-db';
import { loadExerciseCatalog } from '@/lib/exercises/catalog-client';
import { detectLiveSetPrs, type LivePrHit } from '@/lib/analytics/live-prs';
import { buildWorkoutRecap } from '@/lib/analytics/workout-recap';
import { generateWarmupRamp } from '@/lib/training/warmups';
import { resolveExerciseBodyweightMeta } from '@/lib/training/bodyweight-load';
import { convertExerciseUnilateral, resolveIsUnilateral } from '@/lib/training/unilateral';
import {
  attachLatestBodyweightSnapshots,
  reorderExercises,
  reorderSets,
  startFreestyleWorkout,
  swapActiveExercise,
  toggleSetDone,
  updateSetValue,
} from '@/lib/workout/session-engine';
import { computeWorkingVolumeKg, countWorkingSets } from '@/lib/workout/training-days';
import { useTimerStore } from '@/lib/pwa/timer-store';
import { unlockAudio } from '@/lib/pwa/sound';
import { acquireWakeLock, releaseWakeLock } from '@/lib/pwa/wakelock';
import { createDefaultUserSettings } from '@/lib/settings/modules';
import { maybeAutoSyncSuite } from '@/lib/suite/auto-sync';
import { formatWeight, getTodayIsoDate, type WeightUnit } from '@/lib/units';
import { useUiStore } from '@/stores/ui-store';
import { ExerciseCard } from '@/components/workout/exercise-card';
import { ExerciseContextStrip } from '@/components/workout/exercise-context-strip';
import {
  EmptyWorkoutView,
  WorkoutStageActions,
  WorkoutStageHeader,
} from '@/components/workout/workout-stage-bars';
import { KeypadSheet } from '@/components/workout/keypad-sheet';
import { RestBar } from '@/components/workout/rest-bar';
import { PocketLock } from '@/components/workout/pocket-lock';
import { FinishSheet } from '@/components/workout/finish-sheet';
import { WorkoutRecapSheet } from '@/components/workout/workout-recap-sheet';
import { ExercisePickerSheet } from '@/components/exercises/exercise-picker-sheet';
import { ExerciseDetailSheet } from '@/components/stats/exercise-detail-sheet';
import { ExerciseReorderSheet } from '@/components/workout/exercise-reorder-sheet';
import { MuscleDistributionSheet } from '@/components/workout/muscle-distribution-sheet';
import { computeMuscleSetDistribution } from '@/lib/muscles/distribution';
import {
  appendExerciseToDraft,
  appendSetToExercise,
  applyKeypadValueToSet,
  applyPrevHintToSet,
  buildPrevHintsMap,
  duplicateSetInExercise,
  formatNextSetSummary,
  getNowMs,
  removeExerciseFromDraft,
  removeSetFromExercise,
  resolveKeypadDisplayValue,
  resolveKeypadEquipmentProps,
  togglePauseDraft,
  updateExerciseUnitSnapshot,
} from '@/components/workout/workout-stage-helpers';
import type { CatalogExercise } from '@/types/exercise';
import type { ActiveWorkoutDraft, SetPhase, SetType, WorkoutSession } from '@/types/workout';

interface KeypadTarget {
  exIdx: number;
  setIdx: number;
  field: 'weightKg' | 'reps' | 'rir';
  side?: 'L' | 'R';
}

export function WorkoutStage() {
  const router = useRouter();
  const [catalog, setCatalog] = useState<CatalogExercise[]>([]);
  const [pickerMode, setPickerMode] = useState<'add' | number | null>(null);
  const [keypadTarget, setKeypadTarget] = useState<KeypadTarget | null>(null);
  const [pocketLockOpen, setPocketLockOpen] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [finishOpenedAt, setFinishOpenedAt] = useState<number | null>(null);
  const [finishDraftSnapshot, setFinishDraftSnapshot] = useState<ActiveWorkoutDraft | null>(null);
  const [completedRecap, setCompletedRecap] = useState<{
    session: WorkoutSession;
    isReopened: boolean;
  } | null>(null);
  const [inspectExerciseId, setInspectExerciseId] = useState<string | null>(null);
  const [muscleSheetOpen, setMuscleSheetOpen] = useState(false);
  const [reorderOpen, setReorderOpen] = useState(false);
  const [livePrToast, setLivePrToast] = useState<LivePrHit | null>(null);
  const [warmupHints, setWarmupHints] = useState<Record<string, string>>({});
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const [optimisticDraft, setOptimisticDraft] = useState<ActiveWorkoutDraft | null>(null);

  const draftQuery = useLiveQuery(
    () => db.activeWorkout.get('current').then((d) => d ?? null),
    [],
    'loading' as const,
  );
  const liveDraft =
    draftQuery === 'loading'
      ? undefined
      : (draftQuery ?? (finishOpenedAt !== null ? finishDraftSnapshot : null));
  const draft =
    liveDraft === undefined
      ? undefined
      : liveDraft === null
        ? null
        : optimisticDraft &&
            optimisticDraft.id === liveDraft.id &&
            optimisticDraft.updatedAt >= liveDraft.updatedAt
          ? optimisticDraft
          : liveDraft;
  const isDraftLoading = draftQuery === 'loading';
  const latestDraftRef = useRef<ActiveWorkoutDraft | null>(null);
  useEffect(() => {
    if (!draft) {
      latestDraftRef.current = null;
      return;
    }
    if (!latestDraftRef.current || draft.updatedAt >= latestDraftRef.current.updatedAt) {
      latestDraftRef.current = draft;
    }
  }, [draft]);

  const settings = useLiveQuery(() => db.userSettings.get('active'), []);
  const refData = useLiveQuery(async () => {
    const [workoutsRows, exerciseNotesRows, restDaysRows, exerciseConfigsRows, customExercisesRows] =
      await Promise.all([
        db.workouts.orderBy('startedAt').reverse().toArray(),
        db.exerciseNotes.toArray(),
        db.restDays.toArray(),
        db.exerciseConfigs.toArray(),
        db.customExercises.toArray(),
      ]);
    return {
      workouts: workoutsRows,
      exerciseNotes: exerciseNotesRows,
      restDays: restDaysRows,
      exerciseConfigs: exerciseConfigsRows,
      customExercises: customExercisesRows,
    };
  }, []);
  const workouts = refData?.workouts;
  const exerciseNotes = refData?.exerciseNotes;
  const restDays = refData?.restDays;
  const exerciseConfigs = refData?.exerciseConfigs;
  const customExercises = refData?.customExercises;
  const sourceRoutine = useLiveQuery(
    () => (draft?.routineId ? db.routines.get(draft.routineId) : undefined),
    [draft?.routineId],
  );
  const activeGym = useLiveQuery(
    () => (settings?.activeGymId ? db.gymProfiles.get(settings.activeGymId) : undefined),
    [settings?.activeGymId],
  );

  const configById = useMemo(
    () => new Map((exerciseConfigs ?? []).map((c) => [c.id, c])),
    [exerciseConfigs],
  );
  const pinnedNoteByExerciseId = useMemo(
    () => new Map((exerciseNotes ?? []).map((n) => [n.exerciseId, n.note])),
    [exerciseNotes],
  );
  const routineSlotNotes = useMemo(() => {
    const bySlotId = new Map<string, string>();
    const byExerciseList = new Map<string, Array<string | null>>();
    for (const slot of sourceRoutine?.slots ?? []) {
      const trimmed = slot.note?.trim() || null;
      if (trimmed) bySlotId.set(slot.id, trimmed);
      const list = byExerciseList.get(slot.exerciseId) ?? [];
      list.push(trimmed);
      byExerciseList.set(slot.exerciseId, list);
    }
    return { bySlotId, byExerciseList };
  }, [sourceRoutine]);

  const effectiveSettings = settings ?? createDefaultUserSettings(0);
  const unit: WeightUnit = effectiveSettings.weightUnit;
  const effortScale = effectiveSettings.effortScale ?? 'rir';
  const startRest = useTimerStore((s) => s.startRest);
  const hydrateFromDraft = useTimerStore((s) => s.hydrateFromDraft);
  const skipTimer = useTimerStore((s) => s.skipTimer);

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

  useEffect(() => {
    if (!draft) return;
    if (useTimerStore.getState().mode === 'idle' && (draft.restEndsAt || draft.holdEndsAt)) {
      hydrateFromDraft(draft);
    }
  }, [draft, hydrateFromDraft]);

  const hasActiveDraft = Boolean(draft);
  useEffect(() => {
    if (!hasActiveDraft || !effectiveSettings.wakeLockEnabled) return;
    void acquireWakeLock('workout');
    return () => {
      void releaseWakeLock('workout');
    };
  }, [hasActiveDraft, effectiveSettings.wakeLockEnabled]);

  const { combinedCatalog, catalogById } = useMemo(() => {
    const map = new Map<string, CatalogExercise>();
    for (const c of catalog) map.set(c.id, c);
    for (const c of customExercises ?? []) map.set(c.id, c);
    return { combinedCatalog: Array.from(map.values()), catalogById: map };
  }, [catalog, customExercises]);

  const customPhotoById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of customExercises ?? []) {
      if (c.photoDataUrl) map.set(c.id, c.photoDataUrl);
    }
    return map;
  }, [customExercises]);

  const priorWorkouts = useMemo(
    () => (workouts ?? []).filter((w) => w.id !== draft?.reopenedFromWorkoutId),
    [workouts, draft?.reopenedFromWorkoutId],
  );

  const prevHintsByExerciseId = useMemo(
    () => buildPrevHintsMap(priorWorkouts),
    [priorWorkouts],
  );

  // Derive deterministic session PR count from currently completed sets against prior history
  const sessionPrCount = useMemo(() => {
    if (!draft) return 0;
    const peaks = new Map<string, number>();
    let prSets = 0;
    for (const ex of draft.exercises) {
      for (const s of ex.sets) {
        if (!s.done || s.phase === 'warmup') continue;
        const hits = detectLiveSetPrs(ex, s, priorWorkouts, peaks, draft.bodyWeightKgSnapshot);
        if (hits.length > 0) prSets += 1;
      }
    }
    return prSets;
  }, [draft, priorWorkouts]);

  const persistDraft = async (next: ActiveWorkoutDraft) => {
    const stamped = {
      ...next,
      updatedAt: Math.max(next.updatedAt, (latestDraftRef.current?.updatedAt ?? 0) + 1),
    };
    latestDraftRef.current = stamped;
    setOptimisticDraft(stamped);
    await db.activeWorkout.put(stamped);
  };

  const mutateDraft = async (updater: (cur: ActiveWorkoutDraft) => ActiveWorkoutDraft) => {
    const cur = latestDraftRef.current ?? draft;
    if (!cur) return;
    await persistDraft(updater(cur));
  };

  const handleToggleDone = async (exIdx: number, setIdx: number, side?: 'L' | 'R') => {
    const cur = latestDraftRef.current ?? draft;
    if (!cur) return;
    unlockAudio();
    const now = getNowMs();
    const exConfigRestSec = configById.get(cur.exercises[exIdx]?.exerciseId ?? '')?.restSec;
    const result = toggleSetDone(cur, exIdx, setIdx, {
      side,
      sideRestSec: effectiveSettings.defaultSwitchSidesSec ?? 15,
      defaultRestSec: exConfigRestSec ?? effectiveSettings.defaultRestSec ?? 90,
      now,
    });

    let nextDraft = result.draft;
    if (result.triggerRestSec !== null && result.triggerRestSec > 0) {
      const label = result.isSwitchSides ? 'Switch Sides' : 'Rest';
      startRest(result.triggerRestSec, label, now, result.isSwitchSides);
      nextDraft = {
        ...nextDraft,
        restEndsAt: now + result.triggerRestSec * 1000,
        restTotalSec: result.triggerRestSec,
        restIsSwitchSides: result.isSwitchSides,
      };
    }
    await persistDraft(nextDraft);

    const updatedEx = nextDraft.exercises[exIdx];
    const updatedSet = updatedEx?.sets[setIdx];
    const wasDone = cur.exercises[exIdx]?.sets[setIdx]?.done ?? false;
    const justCompleted = Boolean(updatedSet?.done && !wasDone);

    if (justCompleted && updatedEx && updatedSet) {
      // Live PR detection against uncapped prior sessions (excluding reopened self)
      // Build current session peaks from all OTHER completed sets before this one
      const priorPeaks = new Map<string, number>();
      for (const ex of cur.exercises) {
        for (const s of ex.sets) {
          if (!s.done || s.phase === 'warmup' || s.id === updatedSet.id) continue;
          detectLiveSetPrs(ex, s, priorWorkouts, priorPeaks, nextDraft.bodyWeightKgSnapshot);
        }
      }
      const hits = detectLiveSetPrs(
        updatedEx,
        updatedSet,
        priorWorkouts,
        priorPeaks,
        nextDraft.bodyWeightKgSnapshot,
      );
      if (hits.length > 0) {
        setLivePrToast(hits[0]);
      }

      // Smart Superset Scrolling (suppressed when KeypadSheet is open or disabled in Settings)
      const latestSettings = (await db.userSettings.get('active')) ?? effectiveSettings;
      if (
        updatedSet.phase !== 'warmup' &&
        updatedEx.supersetGroupId &&
        latestSettings.smartSupersetScroll !== false &&
        !keypadTarget
      ) {
        const groupId = updatedEx.supersetGroupId;
        const groupIndices: number[] = [];
        nextDraft.exercises.forEach((ex, i) => {
          if (ex.supersetGroupId === groupId) groupIndices.push(i);
        });
        const pos = groupIndices.indexOf(exIdx);
        if (pos >= 0 && groupIndices.length > 1) {
          let targetIdx: number | null = null;
          for (let offset = 1; offset < groupIndices.length; offset++) {
            const candidateIdx = groupIndices[(pos + offset) % groupIndices.length];
            const candidateEx = nextDraft.exercises[candidateIdx];
            const hasIncompleteWork = candidateEx.sets.some(
              (s) => s.phase !== 'warmup' && !s.done,
            );
            if (hasIncompleteWork) {
              targetIdx = candidateIdx;
              break;
            }
          }
          if (targetIdx !== null) {
            const targetEx = nextDraft.exercises[targetIdx];
            const targetEl = targetEx ? cardRefs.current[targetEx.id] : null;
            if (targetEl && typeof targetEl.scrollIntoView === 'function') {
              const reduced =
                typeof window !== 'undefined' &&
                window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
              targetEl.scrollIntoView({
                behavior: reduced ? 'auto' : 'smooth',
                block: 'center',
              });
            }
          }
        }
      }
    }
  };

  const handleCopyPrev = async (exIdx: number, setIdx: number) => {
    await mutateDraft((cur) => {
      const ex = cur.exercises[exIdx];
      const targetSet = ex?.sets[setIdx];
      if (!ex || !targetSet || targetSet.phase === 'warmup') return cur;
      const workIdx = ex.sets.slice(0, setIdx).filter((s) => s.phase !== 'warmup').length;
      const hint = prevHintsByExerciseId.get(ex.exerciseId)?.[workIdx];
      return applyPrevHintToSet(cur, exIdx, setIdx, hint);
    });
  };

  const handleKeypadConfirm = async (value: number | null) => {
    if (!keypadTarget) return;
    await mutateDraft((cur) => applyKeypadValueToSet(cur, keypadTarget, value, effortScale));
  };

  const handlePickExercise = async (exercise: CatalogExercise) => {
    const exConfig = configById.get(exercise.id) ?? null;
    const bwMeta = resolveExerciseBodyweightMeta(exercise, exConfig);
    await mutateDraft((cur) => {
      if (pickerMode === 'add') {
        const added = appendExerciseToDraft(cur, exercise, getNowMs(), exConfig);
        return {
          ...added,
          exercises: added.exercises.map((item, idx) =>
            idx === added.exercises.length - 1
              ? {
                  ...item,
                  bodyweightLoadPctSnapshot: bwMeta.loadPct,
                  bodyweightModeSnapshot: bwMeta.mode,
                }
              : item,
          ),
        };
      }
      if (typeof pickerMode === 'number') {
        const swappedRaw = swapActiveExercise(cur, pickerMode, {
          exerciseId: exercise.id,
          name: exercise.name,
          dbLoadSnapshot: exConfig?.dbLoad ?? exercise.dbLoadDefault,
          isUnilateral: resolveIsUnilateral(exercise, exConfig),
        });
        const targetIdx = swappedRaw.exercises.findIndex(
          (ex, i) => i >= pickerMode && ex.exerciseId === exercise.id && ex.sets.some((s) => !s.done),
        );
        const swapped =
          targetIdx >= 0
            ? {
                ...swappedRaw,
                exercises: swappedRaw.exercises.map((item, idx) =>
                  idx === targetIdx
                    ? {
                        ...item,
                        bodyweightLoadPctSnapshot: bwMeta.loadPct,
                        bodyweightModeSnapshot: bwMeta.mode,
                      }
                    : item,
                ),
              }
            : swappedRaw;
        const hints = prevHintsByExerciseId.get(exercise.id) ?? [];
        if (hints.length === 0 || targetIdx < 0) return swapped;
        return {
          ...swapped,
          exercises: swapped.exercises.map((ex, i) => {
            if (i !== targetIdx) return ex;
            let workIdx = 0;
            return {
              ...ex,
              sets: ex.sets.map((s) => {
                if (s.phase === 'warmup') return s;
                const h = hints[workIdx++];
                if (s.done || !h) return s;
                if (s.sides) {
                  return {
                    ...s,
                    sides: {
                      L: {
                        ...s.sides.L,
                        weightKg: s.sides.L.weightKg ?? h.weightKg ?? null,
                        reps: s.sides.L.reps ?? h.reps ?? null,
                      },
                      R: {
                        ...s.sides.R,
                        weightKg: s.sides.R.weightKg ?? h.weightKg ?? null,
                        reps: s.sides.R.reps ?? h.reps ?? null,
                      },
                    },
                  };
                }
                return {
                  ...s,
                  weightKg: s.weightKg ?? h.weightKg ?? null,
                  reps: s.reps ?? h.reps ?? null,
                };
              }),
            };
          }),
        };
      }
      return cur;
    });
    setPickerMode(null);
  };

  const handleChangeExerciseRestTimer = async (exIdx: number, nextSec: number) => {
    const clamped = Math.max(0, Math.round(nextSec));
    const cur = latestDraftRef.current ?? draft;
    const targetEx = cur?.exercises[exIdx];
    await mutateDraft((d) => {
      const ex = d.exercises[exIdx];
      if (!ex) return d;
      return {
        ...d,
        exercises: d.exercises.map((item, idx) =>
          idx !== exIdx
            ? item
            : {
                ...item,
                sets: item.sets.map((s) =>
                  s.phase === 'warmup' ? s : { ...s, restSecOverride: clamped },
                ),
              },
        ),
        updatedAt: getNowMs(),
      };
    });
    if (targetEx && clamped > 0) {
      const existingCfg =
        (await db.exerciseConfigs.get(targetEx.exerciseId)) ??
        configById.get(targetEx.exerciseId);
      await db.exerciseConfigs.put({
        ...(existingCfg ?? { id: targetEx.exerciseId }),
        id: targetEx.exerciseId,
        restSec: clamped,
        updatedAt: getNowMs(),
      });
    }
  };

  const handleToggleExerciseUnilateral = async (exIdx: number, nextUnilateral: boolean) => {
    const cur = latestDraftRef.current ?? draft;
    const targetEx = cur?.exercises[exIdx];
    if (!targetEx) return;
    await mutateDraft((d) => ({
      ...d,
      exercises: d.exercises.map((item, idx) =>
        idx === exIdx ? convertExerciseUnilateral(item, nextUnilateral) : item,
      ),
      updatedAt: getNowMs(),
    }));
    const existingCfg =
      (await db.exerciseConfigs.get(targetEx.exerciseId)) ??
      configById.get(targetEx.exerciseId);
    await db.exerciseConfigs.put({
      ...(existingCfg ?? { id: targetEx.exerciseId }),
      id: targetEx.exerciseId,
      eachSide: nextUnilateral,
      updatedAt: getNowMs(),
    });
  };

  const handleAddWarmups = async (exIdx: number) => {
    const cur = latestDraftRef.current ?? draft;
    if (!cur) return;
    const ex = cur.exercises[exIdx];
    if (!ex) return;
    if (ex.bodyweightModeSnapshot === 'assisted') {
      setWarmupHints((prev) => ({
        ...prev,
        [ex.id]: 'Warm-up ramps are disabled for assisted lifts — add lighter assistance warm-up sets manually.',
      }));
      return;
    }
    const firstWork = ex.sets.find((s) => s.phase !== 'warmup');
    const workWeightKg = firstWork
      ? firstWork.sides
        ? (firstWork.sides.L.weightKg ?? firstWork.sides.R.weightKg ?? 0)
        : (firstWork.weightKg ?? 0)
      : 0;
    if (!workWeightKg || workWeightKg <= 0) {
      setWarmupHints((prev) => ({
        ...prev,
        [ex.id]:
          ex.bodyweightModeSnapshot === 'bodyweight'
            ? 'Enter added working weight first, or add bodyweight warm-up sets manually.'
            : 'Enter a working weight first to generate warm-up sets.',
      }));
      return;
    }

    const exMeta = catalogById.get(ex.exerciseId);
    const exConfig = configById.get(ex.exerciseId);
    const equipProps = resolveKeypadEquipmentProps(
      ex.exerciseId,
      true,
      configById,
      catalogById,
      activeGym,
    );
    const barKg = equipProps.barKg ?? 0;
    const stackWeights =
      exConfig?.stackWeightsKg ?? activeGym?.machineStacksKg?.[ex.exerciseId] ?? null;
    const dumbbellRack =
      exMeta?.equipment === 'dumbbell' ? (activeGym?.dumbbellRackKg ?? null) : null;
    const ramp = generateWarmupRamp(workWeightKg, barKg, {
      stackWeights,
      dumbbellRack,
    });
    if (ramp.length === 0) {
      setWarmupHints((prev) => ({
        ...prev,
        [ex.id]: 'Working weight is already at or below the starting bar weight.',
      }));
      return;
    }

    setWarmupHints((prev) => {
      const next = { ...prev };
      delete next[ex.id];
      return next;
    });

    const isUnilateral = Boolean(firstWork?.sides);
    await mutateDraft((d) => ({
      ...d,
      exercises: d.exercises.map((item, idx) => {
        if (idx !== exIdx) return item;
        const doneWarmups = item.sets.filter((s) => s.phase === 'warmup' && s.done);
        const nonWarmups = item.sets.filter((s) => s.phase !== 'warmup');
        const generated = ramp.map((step) =>
          isUnilateral
            ? {
                id: generateId('set'),
                phase: 'warmup' as const,
                type: 'normal' as const,
                weightKg: null,
                reps: null,
                done: false,
                sides: {
                  L: { weightKg: step.weightKg, reps: step.reps, done: false, weightOrigin: 'plan' as const },
                  R: { weightKg: step.weightKg, reps: step.reps, done: false, weightOrigin: 'plan' as const },
                },
                weightOrigin: 'plan' as const,
              }
            : {
                id: generateId('set'),
                phase: 'warmup' as const,
                type: 'normal' as const,
                weightKg: step.weightKg,
                reps: step.reps,
                done: false,
                weightOrigin: 'plan' as const,
              },
        );
        return {
          ...item,
          sets: [...doneWarmups, ...generated, ...nonWarmups],
        };
      }),
      updatedAt: getNowMs(),
    }));
  };

  const handleDiscard = async () => {
    const snapshot = latestDraftRef.current ?? draft ?? null;
    skipTimer();
    latestDraftRef.current = null;
    setLivePrToast(null);
    await db.activeWorkout.delete('current');
    if (snapshot) {
      useUiStore.getState().showUndoToast(`Discarded "${snapshot.name}"`, async () => {
        await db.activeWorkout.put({ ...snapshot, updatedAt: Date.now() });
        router.push('/workout');
      });
    }
    router.push('/');
  };

  const nextSetSummary = useMemo(
    () => formatNextSetSummary(draft ?? undefined, unit),
    [draft, unit],
  );

  const liveDistribution = useMemo(
    () => computeMuscleSetDistribution(draft?.exercises ?? [], catalogById),
    [draft?.exercises, catalogById],
  );

  const recapData = useMemo(() => {
    if (!completedRecap) return null;
    return buildWorkoutRecap(
      completedRecap.session,
      workouts ?? [],
      restDays ?? [],
      catalogById,
      effectiveSettings.weeklyWorkoutGoal ?? 4,
      unit,
    );
  }, [completedRecap, workouts, restDays, catalogById, effectiveSettings.weeklyWorkoutGoal, unit]);

  if (completedRecap && recapData) {
    return (
      <WorkoutRecapSheet
        open
        session={completedRecap.session}
        recap={recapData}
        unit={unit}
        bodyMapSex={effectiveSettings.bodyMapSex}
        isReopened={completedRecap.isReopened}
        onDone={() => {
          router.push('/');
        }}
      />
    );
  }

  if (isDraftLoading) {
    return (
      <div className="px-4 sm:px-6 py-6 max-w-3xl mx-auto w-full space-y-4" aria-busy="true">
        <div className="h-10 w-48 rounded-lg bg-surface-elevated/60 animate-pulse" />
        <div className="surface-glass-card rounded-xl p-5 h-56 animate-pulse" />
      </div>
    );
  }

  if (!draft) {
    return (
      <EmptyWorkoutView
        onStartFreestyle={async () => {
          const base = startFreestyleWorkout('Freestyle Workout', effectiveSettings.activeGymId);
          const stamped = await attachLatestBodyweightSnapshots(base, {
            catalogMap: catalogById,
            configs: configById,
          });
          await db.activeWorkout.put(stamped);
        }}
      />
    );
  }

  const activeKeypadExercise = keypadTarget ? draft.exercises[keypadTarget.exIdx] : null;
  const displayKeypadValue = resolveKeypadDisplayValue(draft, keypadTarget, effortScale);
  const keypadEquip = resolveKeypadEquipmentProps(
    activeKeypadExercise?.exerciseId,
    effectiveSettings.modules.equipmentMath,
    configById,
    catalogById,
    activeGym,
  );
  const liveWorkingSets = countWorkingSets(draft);
  const liveVolumeKg = computeWorkingVolumeKg(draft);

  return (
    <div className="w-full flex flex-col flex-1">
      <WorkoutStageHeader
        name={draft.name}
        paused={Boolean(draft.pausedAt)}
        draft={draft}
        workingSets={liveWorkingSets}
        volumeKg={liveVolumeKg}
        unit={unit}
        muscleValues={liveDistribution.mapValues}
        bodyMapSex={effectiveSettings.bodyMapSex}
        onOpenMuscleDistribution={() => setMuscleSheetOpen(true)}
        onMinimize={() => router.push('/')}
        onTogglePause={() => void mutateDraft((cur) => togglePauseDraft(cur))}
        onOpenPocketLock={() => setPocketLockOpen(true)}
        onFinish={() => {
          setFinishDraftSnapshot(draft);
          setFinishOpenedAt(getNowMs());
        }}
      />

      <div className="px-4 sm:px-6 py-5 pb-36 max-w-3xl mx-auto w-full space-y-4">
      <AnimatePresence>
        {livePrToast ? (
          <motion.div
            key={`${livePrToast.exerciseName}-${livePrToast.kind}-${livePrToast.valueKg}`}
            role="status"
            aria-live="polite"
            data-testid="live-pr-banner"
            variants={PR_BANNER_VARIANTS}
            initial={isTestEnvironment() ? false : 'hidden'}
            animate="visible"
            exit={isTestEnvironment() ? undefined : 'hidden'}
            className="surface-glass-card rounded-xl border border-amber/40 bg-amber/10 px-4 py-2.5 flex items-center justify-between gap-2 text-xs"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Trophy className="w-4 h-4 text-amber shrink-0" aria-hidden="true" />
              <span className="font-semibold text-foreground truncate">
                New {livePrToast.kind === 'e1rm' ? 'Est. 1RM' : livePrToast.kind === 'volume' ? 'Set Volume' : 'Weight'} PR ·{' '}
                {livePrToast.exerciseName} ({formatWeight(livePrToast.valueKg, unit)})
              </span>
            </div>
            <button
              type="button"
              aria-label="Dismiss PR banner"
              onClick={() => setLivePrToast(null)}
              className="touch-target w-7 h-7 rounded-md inline-flex items-center justify-center text-muted-foreground hover:text-foreground shrink-0"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {draft.exercises.length === 0 ? (
        <div className="surface-glass-card rounded-xl p-8 text-center space-y-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-foreground">Add your first exercise</h2>
            <p className="text-xs text-muted-foreground">
              Pick from 900+ movements to start logging sets, rest timers, and live muscle volume.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => setPickerMode('add')}
              className="touch-target h-10 px-4 rounded-lg liquid-pill-primary text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <span>Add Exercise</span>
            </button>
            {confirmDiscard ? (
              <>
                <button
                  type="button"
                  onClick={() => void handleDiscard()}
                  className="touch-target h-10 px-3.5 rounded-lg bg-coral/15 border border-coral/40 text-coral text-xs font-semibold"
                >
                  Confirm Discard
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDiscard(false)}
                  className="touch-target h-10 px-3 rounded-lg liquid-pill-glass text-xs font-medium"
                >
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDiscard(true)}
                aria-label="Discard workout"
                className="touch-target h-10 px-3.5 rounded-lg liquid-pill-glass text-xs font-medium text-coral"
              >
                Discard
              </button>
            )}
          </div>
        </div>
      ) : (
      <div className="space-y-3">
        {draft.exercises.length >= 2 ? (
          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={() => setReorderOpen(true)}
              aria-label="Reorder exercises"
              className="touch-target h-8 px-2.5 rounded-lg liquid-pill-glass text-xs font-medium text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5"
            >
              <ArrowUpDown className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reorder</span>
            </button>
          </div>
        ) : null}
        {draft.exercises.map((ex, exIdx) => {
          const exMeta = catalogById.get(ex.exerciseId);
          const exConfig = configById.get(ex.exerciseId) ?? null;
          const getSetWeight = (s: (typeof ex.sets)[number] | undefined) =>
            s ? (s.sides ? (s.sides.L.weightKg ?? s.sides.R.weightKg ?? null) : (s.weightKg ?? null)) : null;
          const nextUnchecked = ex.sets.find((s) => !s.done && s.phase !== 'warmup');
          const lastDone = [...ex.sets].reverse().find((s) => s.done && s.phase !== 'warmup');
          const activeWorkWeight = getSetWeight(nextUnchecked) ?? getSetWeight(ex.sets.find((s) => s.phase !== 'warmup'));
          const prevCompletedWeight = getSetWeight(lastDone);
          const exRestTimerSec =
            ex.sets.find((s) => s.phase !== 'warmup')?.restSecOverride ??
            exConfig?.restSec ??
            effectiveSettings.defaultRestSec ??
            90;
          const convertibleWorkSets = ex.sets.filter(
            (s) => s.phase !== 'warmup' && !s.done && !s.halfDone,
          );
          const allWorkSets = ex.sets.filter((s) => s.phase !== 'warmup');
          const exIsUnilateral =
            convertibleWorkSets.length > 0
              ? convertibleWorkSets.some((s) => Boolean(s.sides))
              : typeof exConfig?.eachSide === 'boolean'
                ? exConfig.eachSide
                : allWorkSets.length > 0
                  ? allWorkSets.some((s) => Boolean(s.sides))
                  : resolveIsUnilateral(exMeta ?? { name: ex.nameSnapshot }, exConfig);
          const occurrenceIdx = draft.exercises
            .slice(0, exIdx)
            .filter((prevEx) => prevEx.exerciseId === ex.exerciseId).length;
          const resolvedRoutineSlotNote =
            (ex.routineSlotId ? routineSlotNotes.bySlotId.get(ex.routineSlotId) : undefined) ??
            routineSlotNotes.byExerciseList.get(ex.exerciseId)?.[occurrenceIdx] ??
            null;
          return (
          <div
            key={ex.id}
            ref={(el) => {
              cardRefs.current[ex.id] = el;
            }}
          >
          <ExerciseCard
            exercise={ex}
            artSlug={exMeta?.artSlug}
            equipment={exMeta?.equipment}
            catalogExercise={exMeta}
            bodyweightKgSnapshot={draft.bodyWeightKgSnapshot ?? null}
            unit={ex.unitSnapshot ?? unit}
            prevHints={prevHintsByExerciseId.get(ex.exerciseId) ?? []}
            showEffort={effectiveSettings.modules.effort}
            effortScale={effortScale}
            showIntensifiers={effectiveSettings.modules.intensifiers}
            restTimerSec={exRestTimerSec}
            isUnilateral={exIsUnilateral}
            pinnedExerciseNote={pinnedNoteByExerciseId.get(ex.exerciseId) ?? ''}
            routineSlotNote={resolvedRoutineSlotNote}
            warmupHint={warmupHints[ex.id] ?? null}
            onChangeLoadPct={(nextPct) => {
              const clamped = Math.min(1, Math.max(0, nextPct));
              const nextMode =
                clamped <= 0
                  ? 'none'
                  : exConfig?.assisted ||
                      exMeta?.assisted ||
                      exMeta?.bodyweightMode === 'assisted' ||
                      ex.bodyweightModeSnapshot === 'assisted'
                    ? 'assisted'
                    : 'bodyweight';
              void db.exerciseConfigs.put({
                ...(exConfig ?? { id: ex.exerciseId }),
                id: ex.exerciseId,
                bodyweightLoadPctOverride: clamped,
                updatedAt: getNowMs(),
              });
              void mutateDraft((cur) => ({
                ...cur,
                exercises: cur.exercises.map((item, idx) =>
                  idx === exIdx
                    ? {
                        ...item,
                        bodyweightLoadPctSnapshot: clamped,
                        bodyweightModeSnapshot: nextMode,
                      }
                    : item,
                ),
                updatedAt: getNowMs(),
              }));
            }}
            onLogBodyweight={(weightKg) => {
              const now = getNowMs();
              void db.weightLogs
                .put({
                  id: generateId('wt'),
                  date: getTodayIsoDate(new Date(now)),
                  weightKg,
                  source: 'openlyft',
                  recordedAt: new Date(now).toISOString(),
                  createdAt: now,
                  updatedAt: now,
                })
                .then(() => {
                  void maybeAutoSyncSuite('weight').catch(() => {});
                });
              void mutateDraft((cur) => ({
                ...cur,
                bodyWeightKgSnapshot: weightKg,
                updatedAt: now,
              }));
            }}
            onToggleUnilateral={() => void handleToggleExerciseUnilateral(exIdx, !exIsUnilateral)}
            onChangeRestTimerSec={(nextSec) => void handleChangeExerciseRestTimer(exIdx, nextSec)}
            onSavePinnedExerciseNote={(noteText) => {
              void db.exerciseNotes.put({
                exerciseId: ex.exerciseId,
                note: noteText.trim(),
                updatedAt: getNowMs(),
              });
            }}
            onChangeSessionNote={(noteText) => {
              void mutateDraft((cur) => ({
                ...cur,
                exercises: cur.exercises.map((item, idx) =>
                  idx === exIdx ? { ...item, note: noteText.trim() || null } : item,
                ),
                updatedAt: getNowMs(),
              }));
            }}
            onAddWarmups={() => void handleAddWarmups(exIdx)}
            contextStrip={
              <ExerciseContextStrip
                exerciseId={ex.exerciseId}
                exerciseName={ex.nameSnapshot}
                equipment={exMeta?.equipment}
                assisted={Boolean(exMeta?.assisted || exMeta?.bodyweightMode === 'assisted')}
                setCount={ex.sets.filter((s) => s.phase !== 'warmup').length}
                currentWeightKg={activeWorkWeight}
                prevWeightKg={prevCompletedWeight}
                unit={ex.unitSnapshot ?? unit}
                history={priorWorkouts}
                config={exConfig}
                gym={activeGym ?? null}
                showProgression={effectiveSettings.modules.progression}
                showEquipmentMath={effectiveSettings.modules.equipmentMath}
                onApplyTargetWeight={(targetKg) => {
                  const firstWorkIdx = ex.sets.findIndex((s) => !s.done && s.phase !== 'warmup');
                  if (firstWorkIdx < 0) return;
                  const targetSet = ex.sets[firstWorkIdx];
                  void mutateDraft((cur) => {
                    if (targetSet?.sides) {
                      const afterL = updateSetValue(cur, exIdx, firstWorkIdx, { weightKg: targetKg }, { cascade: true, side: 'L' });
                      return updateSetValue(afterL, exIdx, firstWorkIdx, { weightKg: targetKg }, { cascade: true, side: 'R' });
                    }
                    return updateSetValue(cur, exIdx, firstWorkIdx, { weightKg: targetKg }, { cascade: true });
                  });
                }}
              />
            }
            onCopyPrev={(setIdx) => void handleCopyPrev(exIdx, setIdx)}
            onEditField={(setIdx, field, side) => {
              unlockAudio();
              setKeypadTarget({ exIdx, setIdx, field, side });
            }}
            onToggleDone={(setIdx, side) => void handleToggleDone(exIdx, setIdx, side)}
            onChangeSetKind={(setIdx, phase: SetPhase, type: SetType) => {
              void mutateDraft((cur) => updateSetValue(cur, exIdx, setIdx, { phase, type }));
            }}
            onDuplicateSet={(setIdx) => {
              void mutateDraft((cur) => duplicateSetInExercise(cur, exIdx, setIdx));
            }}
            onMoveSet={(setIdx, delta) => {
              void mutateDraft((cur) => reorderSets(cur, exIdx, setIdx, setIdx + delta));
            }}
            onDeleteSet={(setIdx) => {
              const snapshot = latestDraftRef.current ?? draft;
              void mutateDraft((cur) => removeSetFromExercise(cur, exIdx, setIdx));
              if (snapshot) {
                useUiStore.getState().showUndoToast(
                  `Removed set ${setIdx + 1} from ${ex.nameSnapshot}`,
                  async () => {
                    await persistDraft({ ...snapshot, updatedAt: Date.now() });
                  },
                );
              }
            }}
            onAddSet={() =>
              void mutateDraft((cur) =>
                appendSetToExercise(cur, exIdx, getNowMs(), {
                  isUnilateral: exIsUnilateral,
                  restSec: exRestTimerSec,
                }),
              )
            }
            onSwapExercise={() => setPickerMode(exIdx)}
            onInspectExercise={() => setInspectExerciseId(ex.exerciseId)}
            onRemoveExercise={() => {
              const snapshot = latestDraftRef.current ?? draft;
              void mutateDraft((cur) => removeExerciseFromDraft(cur, exIdx));
              if (snapshot) {
                useUiStore.getState().showUndoToast(
                  `Removed ${ex.nameSnapshot}`,
                  async () => {
                    await persistDraft({ ...snapshot, updatedAt: Date.now() });
                  },
                );
              }
            }}
          />
          </div>
          );
        })}
      </div>
      )}

      {draft.exercises.length > 0 ? (
        <WorkoutStageActions
          confirmDiscard={confirmDiscard}
          onAddExercise={() => setPickerMode('add')}
          onRequestDiscard={() => setConfirmDiscard(true)}
          onConfirmDiscard={() => void handleDiscard()}
          onCancelDiscard={() => setConfirmDiscard(false)}
        />
      ) : null}
      </div>

      <RestBar
        respectSilentSwitch={false}
        onAdjustTimer={(endsAt, durationSec, mode) => {
          void mutateDraft((cur) => ({
            ...cur,
            ...(mode === 'hold'
              ? { holdEndsAt: endsAt, holdTotalSec: durationSec }
              : { restEndsAt: endsAt, restTotalSec: durationSec }),
            updatedAt: getNowMs(),
          }));
        }}
        onClearTimer={() => {
          void mutateDraft((cur) => ({
            ...cur,
            restEndsAt: null,
            holdEndsAt: null,
            updatedAt: getNowMs(),
          }));
        }}
      />

      <PocketLock
        open={pocketLockOpen}
        nextSetSummary={nextSetSummary}
        onUnlock={() => setPocketLockOpen(false)}
      />

      <KeypadSheet
        open={Boolean(keypadTarget)}
        label={
          keypadTarget?.field === 'weightKg'
            ? activeKeypadExercise?.bodyweightModeSnapshot === 'assisted' &&
              (activeKeypadExercise?.bodyweightLoadPctSnapshot ?? 0) > 0
              ? `Assistance (-${activeKeypadExercise.unitSnapshot ?? unit})`
              : activeKeypadExercise?.bodyweightModeSnapshot === 'bodyweight' &&
                  (activeKeypadExercise?.bodyweightLoadPctSnapshot ?? 0) > 0
                ? `Added Weight (+${activeKeypadExercise.unitSnapshot ?? unit})`
                : 'Weight'
            : keypadTarget?.field === 'reps'
              ? 'Reps'
              : effortScale.toUpperCase()
        }
        mode={keypadTarget?.field === 'weightKg' ? 'weight' : keypadTarget?.field === 'reps' ? 'reps' : 'rir'}
        initialValue={displayKeypadValue}
        unit={activeKeypadExercise?.unitSnapshot ?? unit}
        stepValuesKg={keypadEquip.stepValuesKg}
        barKg={keypadEquip.barKg}
        onChangeUnit={(nextUnit) => {
          if (!keypadTarget) return;
          void mutateDraft((cur) => updateExerciseUnitSnapshot(cur, keypadTarget.exIdx, nextUnit));
        }}
        onConfirm={(val) => void handleKeypadConfirm(val)}
        onClose={() => setKeypadTarget(null)}
      />

      <FinishSheet
        open={finishOpenedAt !== null}
        openedAt={finishOpenedAt ?? draft.updatedAt}
        draft={draft}
        sourceRoutine={sourceRoutine ?? null}
        unit={unit}
        workoutMilestoneCount={
          draft.reopenedFromWorkoutId ? (workouts ?? []).length : (workouts ?? []).length + 1
        }
        prCount={sessionPrCount}
        onClose={() => {
          setFinishOpenedAt(null);
          setFinishDraftSnapshot(null);
        }}
        onFinished={(savedSession) => {
          const wasReopened = Boolean(draft.reopenedFromWorkoutId);
          skipTimer();
          latestDraftRef.current = null;
          setLivePrToast(null);
          setFinishOpenedAt(null);
          setFinishDraftSnapshot(null);
          setCompletedRecap({ session: savedSession, isReopened: wasReopened });
        }}
      />

      <ExercisePickerSheet
        open={pickerMode !== null}
        title={pickerMode === 'add' ? 'Add Exercise' : 'Replace Exercise'}
        catalog={combinedCatalog}
        initialMuscleFilter={
          typeof pickerMode === 'number'
            ? (catalogById.get(draft.exercises[pickerMode]?.exerciseId ?? '')?.primaryMuscle ?? null)
            : null
        }
        onSelect={(ex) => void handlePickExercise(ex)}
        onClose={() => setPickerMode(null)}
      />

      <ExerciseDetailSheet
        exerciseId={inspectExerciseId}
        catalogById={catalogById}
        unit={unit}
        effortScale={effortScale}
        bodyMapSex={effectiveSettings.bodyMapSex}
        onClose={() => setInspectExerciseId(null)}
      />

      <MuscleDistributionSheet
        open={muscleSheetOpen}
        distribution={liveDistribution}
        sex={effectiveSettings.bodyMapSex}
        onClose={() => setMuscleSheetOpen(false)}
      />

      <ExerciseReorderSheet
        open={reorderOpen && draft.exercises.length >= 2}
        items={draft.exercises.map((ex) => {
          const exMeta = catalogById.get(ex.exerciseId);
          const workingCount = ex.sets.filter((s) => s.phase !== 'warmup').length;
          return {
            id: ex.id,
            name: ex.nameSnapshot,
            artSlug: exMeta?.artSlug,
            photoDataUrl: customPhotoById.get(ex.exerciseId),
            subtitle: `${workingCount} working ${workingCount === 1 ? 'set' : 'sets'}`,
            supersetGroupId: ex.supersetGroupId,
          };
        })}
        onSave={(orderedIds) => {
          void mutateDraft((cur) => reorderExercises(cur, orderedIds, getNowMs()));
        }}
        onClose={() => setReorderOpen(false)}
      />
    </div>
  );
}
