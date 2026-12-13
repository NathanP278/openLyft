'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/lib/db/openlyft-db';
import { loadExerciseCatalog } from '@/lib/exercises/catalog-client';
import {
  computeActiveDurationSec,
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
import type { WeightUnit } from '@/lib/units';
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
import { ExercisePickerSheet } from '@/components/exercises/exercise-picker-sheet';
import { ExerciseDetailSheet } from '@/components/stats/exercise-detail-sheet';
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
import type { ActiveWorkoutDraft, SetPhase, SetType } from '@/types/workout';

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
  const [inspectExerciseId, setInspectExerciseId] = useState<string | null>(null);
  const [muscleSheetOpen, setMuscleSheetOpen] = useState(false);
  const [elapsedLabel, setElapsedLabel] = useState('0:00');

  const draftQuery = useLiveQuery(
    () => db.activeWorkout.get('current').then((d) => d ?? null),
    [],
    'loading' as const,
  );
  const draft = draftQuery === 'loading' ? undefined : draftQuery;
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
  const workouts = useLiveQuery(
    () => db.workouts.orderBy('startedAt').reverse().limit(250).toArray(),
    [],
    [],
  );
  const sourceRoutine = useLiveQuery(
    () => (draft?.routineId ? db.routines.get(draft.routineId) : undefined),
    [draft?.routineId],
  );
  const exerciseConfigs = useLiveQuery(() => db.exerciseConfigs.toArray(), [], []);
  const customExercises = useLiveQuery(() => db.customExercises.toArray(), [], []);
  const activeGym = useLiveQuery(
    () => (settings?.activeGymId ? db.gymProfiles.get(settings.activeGymId) : undefined),
    [settings?.activeGymId],
  );

  const configById = useMemo(
    () => new Map((exerciseConfigs ?? []).map((c) => [c.id, c])),
    [exerciseConfigs],
  );

  const effectiveSettings = settings ?? createDefaultUserSettings(0);
  const unit: WeightUnit = effectiveSettings.weightUnit;
  const effortScale = effectiveSettings.effortScale ?? 'rir';
  const startRest = useTimerStore((s) => s.startRest);
  const hydrateFromDraft = useTimerStore((s) => s.hydrateFromDraft);
  const skipTimer = useTimerStore((s) => s.skipTimer);

  useEffect(() => {
    let cancelled = false;
    void loadExerciseCatalog().then((items) => {
      if (!cancelled) setCatalog(items);
    });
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

  useEffect(() => {
    if (!draft || !effectiveSettings.wakeLockEnabled) return;
    void acquireWakeLock('workout');
    return () => {
      void releaseWakeLock('workout');
    };
  }, [draft, effectiveSettings.wakeLockEnabled]);

  useEffect(() => {
    if (!draft) return;
    const updateElapsed = () => {
      const { durationSec } = computeActiveDurationSec(draft, Date.now());
      const m = Math.floor(durationSec / 60);
      const s = durationSec % 60;
      setElapsedLabel(`${m}:${String(s).padStart(2, '0')}`);
    };
    updateElapsed();
    const id = window.setInterval(updateElapsed, 1000);
    return () => window.clearInterval(id);
  }, [draft]);

  const combinedCatalog = useMemo(() => {
    const map = new Map<string, CatalogExercise>();
    for (const c of catalog) map.set(c.id, c);
    for (const c of customExercises ?? []) map.set(c.id, c);
    return Array.from(map.values());
  }, [catalog, customExercises]);

  const catalogById = useMemo(
    () => new Map(combinedCatalog.map((c) => [c.id, c])),
    [combinedCatalog],
  );

  const prevHintsByExerciseId = useMemo(
    () => buildPrevHintsMap(workouts ?? []),
    [workouts],
  );

  const persistDraft = async (next: ActiveWorkoutDraft) => {
    const stamped = {
      ...next,
      updatedAt: Math.max(next.updatedAt, (latestDraftRef.current?.updatedAt ?? 0) + 1),
    };
    latestDraftRef.current = stamped;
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
    const result = toggleSetDone(cur, exIdx, setIdx, {
      side,
      sideRestSec: effectiveSettings.defaultSwitchSidesSec ?? 15,
      defaultRestSec: effectiveSettings.defaultRestSec ?? 90,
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
  };

  const handleCopyPrev = async (exIdx: number, setIdx: number) => {
    await mutateDraft((cur) => {
      const ex = cur.exercises[exIdx];
      const hint = ex ? prevHintsByExerciseId.get(ex.exerciseId)?.[setIdx] : undefined;
      return applyPrevHintToSet(cur, exIdx, setIdx, hint);
    });
  };

  const handleKeypadConfirm = async (value: number | null) => {
    if (!keypadTarget) return;
    await mutateDraft((cur) => applyKeypadValueToSet(cur, keypadTarget, value, effortScale));
  };

  const handlePickExercise = async (exercise: CatalogExercise) => {
    await mutateDraft((cur) => {
      if (pickerMode === 'add') return appendExerciseToDraft(cur, exercise);
      if (typeof pickerMode === 'number') {
        return swapActiveExercise(cur, pickerMode, {
          exerciseId: exercise.id,
          name: exercise.name,
          dbLoadSnapshot: exercise.dbLoadDefault,
        });
      }
      return cur;
    });
    setPickerMode(null);
  };

  const handleDiscard = async () => {
    const snapshot = latestDraftRef.current ?? draft ?? null;
    skipTimer();
    latestDraftRef.current = null;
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

  if (isDraftLoading) {
    return (
      <div className="px-3 sm:px-6 py-6 max-w-2xl mx-auto w-full space-y-4" aria-busy="true">
        <div className="h-10 w-48 rounded-2xl bg-surface-sub/60 animate-pulse" />
        <div className="surface-glass-card rounded-3xl p-5 h-56 animate-pulse" />
      </div>
    );
  }

  if (!draft) {
    return (
      <EmptyWorkoutView
        onStartFreestyle={async () => {
          await db.activeWorkout.put(
            startFreestyleWorkout('Freestyle Workout', effectiveSettings.activeGymId),
          );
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
    <div className="px-3 sm:px-6 py-4 pb-32 max-w-2xl mx-auto w-full space-y-4">
      <WorkoutStageHeader
        name={draft.name}
        paused={Boolean(draft.pausedAt)}
        elapsedLabel={elapsedLabel}
        workingSets={liveWorkingSets}
        volumeKg={liveVolumeKg}
        unit={unit}
        muscleValues={liveDistribution.mapValues}
        bodyMapSex={effectiveSettings.bodyMapSex}
        onOpenMuscleDistribution={() => setMuscleSheetOpen(true)}
        onMinimize={() => router.push('/')}
        onTogglePause={() => void mutateDraft((cur) => togglePauseDraft(cur))}
        onOpenPocketLock={() => setPocketLockOpen(true)}
        onFinish={() => setFinishOpenedAt(getNowMs())}
      />

      <div className="space-y-3">
        {draft.exercises.map((ex, exIdx) => {
          const exMeta = catalogById.get(ex.exerciseId);
          const exConfig = configById.get(ex.exerciseId) ?? null;
          const getSetWeight = (s: (typeof ex.sets)[number] | undefined) =>
            s ? (s.sides ? (s.sides.L.weightKg ?? s.sides.R.weightKg ?? null) : (s.weightKg ?? null)) : null;
          const nextUnchecked = ex.sets.find((s) => !s.done && s.phase !== 'warmup');
          const lastDone = [...ex.sets].reverse().find((s) => s.done && s.phase !== 'warmup');
          const activeWorkWeight = getSetWeight(nextUnchecked) ?? getSetWeight(ex.sets.find((s) => s.phase !== 'warmup'));
          const prevCompletedWeight = getSetWeight(lastDone);
          return (
          <ExerciseCard
            key={ex.id}
            exercise={ex}
            artSlug={exMeta?.artSlug}
            unit={ex.unitSnapshot ?? unit}
            prevHints={prevHintsByExerciseId.get(ex.exerciseId) ?? []}
            showEffort={effectiveSettings.modules.effort}
            effortScale={effortScale}
            showIntensifiers={effectiveSettings.modules.intensifiers}
            contextStrip={
              <ExerciseContextStrip
                exerciseId={ex.exerciseId}
                exerciseName={ex.nameSnapshot}
                equipment={exMeta?.equipment}
                assisted={exMeta?.assisted}
                setCount={ex.sets.filter((s) => s.phase !== 'warmup').length}
                currentWeightKg={activeWorkWeight}
                prevWeightKg={prevCompletedWeight}
                unit={ex.unitSnapshot ?? unit}
                history={workouts ?? []}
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
            onAddSet={() => void mutateDraft((cur) => appendSetToExercise(cur, exIdx))}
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
          );
        })}
      </div>

      <WorkoutStageActions
        confirmDiscard={confirmDiscard}
        onAddExercise={() => setPickerMode('add')}
        onRequestDiscard={() => setConfirmDiscard(true)}
        onConfirmDiscard={() => void handleDiscard()}
        onCancelDiscard={() => setConfirmDiscard(false)}
      />

      <RestBar
        respectSilentSwitch={effectiveSettings.audioRespectSilentSwitch}
        onAdjustTimer={(endsAt, durationSec) => {
          void mutateDraft((cur) => ({
            ...cur,
            restEndsAt: endsAt,
            restTotalSec: durationSec,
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
        label={keypadTarget?.field === 'weightKg' ? 'Weight' : keypadTarget?.field === 'reps' ? 'Reps' : effortScale.toUpperCase()}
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
        onClose={() => setFinishOpenedAt(null)}
        onFinished={() => {
          skipTimer();
          latestDraftRef.current = null;
          setFinishOpenedAt(null);
          router.push('/');
        }}
      />

      <ExercisePickerSheet
        open={pickerMode !== null}
        title={pickerMode === 'add' ? 'Add Exercise' : 'Swap Exercise'}
        catalog={combinedCatalog}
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
    </div>
  );
}
