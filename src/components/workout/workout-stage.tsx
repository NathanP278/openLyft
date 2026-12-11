'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { Lock, Pause, Play, Plus, Trash2 } from 'lucide-react';
import { db } from '@/lib/db/openlift-db';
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
import { formatWeight, type WeightUnit } from '@/lib/units';
import { ExerciseCard } from '@/components/workout/exercise-card';
import { KeypadSheet } from '@/components/workout/keypad-sheet';
import { RestBar } from '@/components/workout/rest-bar';
import { PocketLock } from '@/components/workout/pocket-lock';
import { FinishSheet } from '@/components/workout/finish-sheet';
import { ExercisePickerSheet } from '@/components/exercises/exercise-picker-sheet';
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
  const [elapsedLabel, setElapsedLabel] = useState('0:00');

  const draft = useLiveQuery(() => db.activeWorkout.get('current'), []);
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
    () => db.workouts.orderBy('startedAt').reverse().limit(60).toArray(),
    [],
    [],
  );
  const sourceRoutine = useLiveQuery(
    () => (draft?.routineId ? db.routines.get(draft.routineId) : undefined),
    [draft?.routineId],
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

  const catalogById = useMemo(
    () => new Map(catalog.map((c) => [c.id, c])),
    [catalog],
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
    skipTimer();
    latestDraftRef.current = null;
    await db.activeWorkout.delete('current');
    router.push('/');
  };

  const nextSetSummary = useMemo(
    () => formatNextSetSummary(draft, unit),
    [draft, unit],
  );

  if (!draft) {
    return (
      <div className="px-4 sm:px-6 py-12 max-w-lg mx-auto text-center">
        <div className="surface-glass-card rounded-3xl p-6 space-y-4">
          <h1 className="text-xl font-bold text-foreground">No active workout</h1>
          <p className="text-sm text-muted-foreground">
            Start a blank freestyle session or choose a scheduled routine.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={async () => {
                await db.activeWorkout.put(
                  startFreestyleWorkout('Freestyle Workout', effectiveSettings.activeGymId),
                );
              }}
              className="touch-target px-5 py-2.5 rounded-full liquid-pill-primary text-sm font-semibold"
            >
              Start Freestyle
            </button>
            <Link
              href="/routines"
              className="touch-target px-4 py-2.5 rounded-full liquid-pill-glass text-sm font-medium text-foreground"
            >
              Pick Routine
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const activeKeypadExercise = keypadTarget ? draft.exercises[keypadTarget.exIdx] : null;
  const displayKeypadValue = resolveKeypadDisplayValue(draft, keypadTarget, effortScale);
  const liveWorkingSets = countWorkingSets(draft);
  const liveVolumeKg = computeWorkingVolumeKg(draft);

  return (
    <div className="px-3 sm:px-6 py-4 pb-32 max-w-2xl mx-auto w-full space-y-4">
      <header className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-lg font-bold text-foreground truncate">{draft.name}</h1>
          <p className="text-xs font-medium text-muted-foreground tabular-nums">
            {draft.pausedAt ? `Paused · ${elapsedLabel}` : elapsedLabel} · {liveWorkingSets} sets ·{' '}
            {formatWeight(liveVolumeKg, unit)}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void mutateDraft((cur) => togglePauseDraft(cur))}
            aria-label={draft.pausedAt ? 'Resume timer' : 'Pause timer'}
            className="touch-target w-9 h-9 rounded-full liquid-pill-glass inline-flex items-center justify-center text-foreground"
          >
            {draft.pausedAt ? (
              <Play className="w-4 h-4 fill-current" aria-hidden="true" />
            ) : (
              <Pause className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setPocketLockOpen(true)}
            aria-label="OLED Pocket Lock"
            className="touch-target w-9 h-9 rounded-full liquid-pill-glass inline-flex items-center justify-center text-foreground"
          >
            <Lock className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setFinishOpenedAt(getNowMs())}
            className="touch-target px-4 py-2 rounded-full liquid-pill-primary text-xs font-semibold"
          >
            Finish
          </button>
        </div>
      </header>

      <div className="space-y-3">
        {draft.exercises.map((ex, exIdx) => (
          <ExerciseCard
            key={ex.id}
            exercise={ex}
            artSlug={catalogById.get(ex.exerciseId)?.artSlug}
            unit={ex.unitSnapshot ?? unit}
            prevHints={prevHintsByExerciseId.get(ex.exerciseId) ?? []}
            showEffort={effectiveSettings.modules.effort}
            effortScale={effortScale}
            showIntensifiers={effectiveSettings.modules.intensifiers}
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
            onDeleteSet={(setIdx) => void mutateDraft((cur) => removeSetFromExercise(cur, exIdx, setIdx))}
            onAddSet={() => void mutateDraft((cur) => appendSetToExercise(cur, exIdx))}
            onSwapExercise={() => setPickerMode(exIdx)}
            onRemoveExercise={() => void mutateDraft((cur) => removeExerciseFromDraft(cur, exIdx))}
          />
        ))}
      </div>

      <div className="flex items-center gap-2 pt-1">
        <button
          type="button"
          onClick={() => setPickerMode('add')}
          className="touch-target flex-1 py-3 rounded-2xl liquid-pill-primary text-sm font-semibold inline-flex items-center justify-center gap-1.5"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
          <span>Add Exercise</span>
        </button>

        {confirmDiscard ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleDiscard()}
              className="touch-target px-3.5 py-3 rounded-2xl bg-coral text-white text-xs font-semibold"
            >
              Confirm Discard
            </button>
            <button
              type="button"
              onClick={() => setConfirmDiscard(false)}
              className="touch-target px-3 py-3 rounded-2xl liquid-pill-glass text-xs font-medium"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmDiscard(true)}
            aria-label="Discard workout"
            className="touch-target px-4 py-3 rounded-2xl liquid-pill-glass text-xs font-medium text-coral inline-flex items-center gap-1.5"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
            <span>Discard</span>
          </button>
        )}
      </div>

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
        catalog={catalog}
        onSelect={(ex) => void handlePickExercise(ex)}
        onClose={() => setPickerMode(null)}
      />
    </div>
  );
}
