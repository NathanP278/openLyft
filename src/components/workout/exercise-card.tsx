'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Flame,
  Plus,
  StickyNote,
  Timer,
  Trash2,
} from 'lucide-react';
import { ExerciseArt } from '@/components/exercises/exercise-art';
import { SetRow, type PreviousSetHint } from '@/components/workout/set-row';
import { formatWeight, type WeightUnit } from '@/lib/units';
import type { EquipmentKind } from '@/types/exercise';
import type { EffortScale } from '@/types/settings';
import type { SetPhase, SetType, WorkoutExercise } from '@/types/workout';

export interface ExerciseCardProps {
  exercise: WorkoutExercise;
  artSlug?: string;
  equipment?: EquipmentKind;
  unit: WeightUnit;
  prevHints: PreviousSetHint[];
  showEffort: boolean;
  effortScale: EffortScale;
  showIntensifiers: boolean;
  /** Plan 03 plugs stateless progression target + DP plate delta / pin stack readout here */
  contextStrip?: React.ReactNode;
  restTimerSec?: number | null;
  pinnedExerciseNote?: string;
  routineSlotNote?: string | null;
  warmupHint?: string | null;
  onToggleRestTimer?: () => void;
  onSavePinnedExerciseNote?: (note: string) => void;
  onChangeSessionNote?: (note: string) => void;
  onAddWarmups?: () => void;
  onCopyPrev: (setIdx: number) => void;
  onEditField: (setIdx: number, field: 'weightKg' | 'reps' | 'rir', side?: 'L' | 'R') => void;
  onToggleDone: (setIdx: number, side?: 'L' | 'R') => void;
  onChangeSetKind: (setIdx: number, phase: SetPhase, type: SetType) => void;
  onDuplicateSet: (setIdx: number) => void;
  onMoveSet: (setIdx: number, delta: -1 | 1) => void;
  onDeleteSet: (setIdx: number) => void;
  onAddSet: () => void;
  onSwapExercise: () => void;
  onRemoveExercise: () => void;
  onInspectExercise?: () => void;
}

function buildCollapsedSummary(exercise: WorkoutExercise, unit: WeightUnit): string {
  const workSets = exercise.sets.filter((s) => s.phase !== 'warmup' && s.done);
  if (workSets.length === 0) return `${exercise.sets.length} sets ✓`;
  const topWeight = workSets.reduce((m, s) => {
    const w = s.sides
      ? Math.max(s.sides.L.weightKg ?? 0, s.sides.R.weightKg ?? 0)
      : (s.weightKg ?? 0);
    return Math.max(m, w);
  }, 0);
  const first = workSets[0];
  const sampleReps = first.sides
    ? (first.sides.L.reps ?? first.sides.R.reps)
    : first.reps;
  const repsPart = sampleReps != null ? `×${sampleReps}` : '';
  const weightPart = topWeight > 0 ? ` @ ${formatWeight(topWeight, unit)}` : '';
  return `${workSets.length}${repsPart}${weightPart} ✓`;
}

const SUPERSET_BAR_COLORS = ['bg-cobalt', 'bg-violet', 'bg-emerald', 'bg-amber'] as const;

function supersetBarClass(groupId: string | null | undefined): string | null {
  if (!groupId) return null;
  let hash = 0;
  for (let i = 0; i < groupId.length; i++) {
    hash = (hash * 31 + groupId.charCodeAt(i)) >>> 0;
  }
  return SUPERSET_BAR_COLORS[hash % SUPERSET_BAR_COLORS.length];
}

function formatRestChip(sec: number | null | undefined): string {
  if (sec == null || sec <= 0) return 'Off';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m > 0 && s > 0) return `${m}min ${s}s`;
  if (m > 0) return `${m}min`;
  return `${s}s`;
}

export function ExerciseCard({
  exercise,
  artSlug,
  equipment,
  unit,
  prevHints,
  showEffort,
  effortScale,
  showIntensifiers,
  contextStrip,
  restTimerSec,
  pinnedExerciseNote = '',
  routineSlotNote = null,
  warmupHint = null,
  onToggleRestTimer,
  onSavePinnedExerciseNote,
  onChangeSessionNote,
  onAddWarmups,
  onCopyPrev,
  onEditField,
  onToggleDone,
  onChangeSetKind,
  onDuplicateSet,
  onMoveSet,
  onDeleteSet,
  onAddSet,
  onSwapExercise,
  onRemoveExercise,
  onInspectExercise,
}: ExerciseCardProps) {
  const allDone =
    exercise.sets.length > 0 && exercise.sets.every((s) => s.done);
  const [manualToggle, setManualToggle] = useState<boolean | null>(null);
  const [notesOpen, setNotesOpen] = useState(false);
  const [pinnedDraft, setPinnedDraft] = useState<string | null>(null);
  const [sessionDraft, setSessionDraft] = useState<string | null>(null);
  const pendingNotesRef = useRef<{
    pinned: string | null;
    session: string | null;
    savePinned?: (note: string) => void;
    saveSession?: (note: string) => void;
  }>({
    pinned: null,
    session: null,
    savePinned: onSavePinnedExerciseNote,
    saveSession: onChangeSessionNote,
  });

  useEffect(() => {
    pendingNotesRef.current = {
      pinned: pinnedDraft,
      session: sessionDraft,
      savePinned: onSavePinnedExerciseNote,
      saveSession: onChangeSessionNote,
    };
  }, [pinnedDraft, sessionDraft, onSavePinnedExerciseNote, onChangeSessionNote]);

  useEffect(() => {
    return () => {
      const pending = pendingNotesRef.current;
      if (pending.pinned !== null && pending.savePinned) {
        pending.savePinned(pending.pinned);
      }
      if (pending.session !== null && pending.saveSession) {
        pending.saveSession(pending.session);
      }
    };
  }, []);

  const flushNotes = () => {
    if (pinnedDraft !== null && onSavePinnedExerciseNote) {
      onSavePinnedExerciseNote(pinnedDraft);
      setPinnedDraft(null);
    }
    if (sessionDraft !== null && onChangeSessionNote) {
      onChangeSessionNote(sessionDraft);
      setSessionDraft(null);
    }
  };

  const isCollapsed = manualToggle !== null ? manualToggle : allDone;
  const supersetBar = supersetBarClass(exercise.supersetGroupId);
  const hasAnyNote = Boolean(
    pinnedExerciseNote.trim() || routineSlotNote?.trim() || exercise.note?.trim(),
  );

  if (isCollapsed) {
    return (
      <section
        data-testid={`exercise-card-${exercise.id}`}
        data-collapsed="true"
        className="relative surface-glass-card rounded-xl px-4 py-3 overflow-hidden"
      >
        {supersetBar ? (
          <span
            aria-hidden="true"
            data-superset-bar={exercise.supersetGroupId ?? undefined}
            className={`absolute left-0 top-2.5 bottom-2.5 w-1 rounded-r-full ${supersetBar}`}
          />
        ) : null}
        <button
          type="button"
          onClick={() => setManualToggle(false)}
          className="w-full flex items-center justify-between gap-3 text-left touch-target"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald shrink-0" aria-hidden="true" />
            <span className="text-sm font-semibold text-foreground truncate">
              {exercise.nameSnapshot}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-medium text-muted-foreground tabular-nums">
              {buildCollapsedSummary(exercise, unit)}
            </span>
            <ChevronDown className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
          </div>
        </button>
      </section>
    );
  }

  const workingIndices = exercise.sets.reduce<number[]>((acc, set) => {
    const prev = acc.length > 0 ? acc[acc.length - 1] : 0;
    acc.push(set.phase === 'warmup' ? prev : prev + 1);
    return acc;
  }, []);

  return (
    <section
      data-testid={`exercise-card-${exercise.id}`}
      data-collapsed="false"
      className="relative surface-glass-card rounded-xl p-3 sm:p-4 space-y-3 overflow-hidden"
    >
      {supersetBar ? (
        <span
          aria-hidden="true"
          data-superset-bar={exercise.supersetGroupId ?? undefined}
          className={`absolute left-0 top-3 bottom-3 w-1 rounded-r-full ${supersetBar}`}
        />
      ) : null}
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        {onInspectExercise ? (
          <button
            type="button"
            onClick={onInspectExercise}
            aria-label={`Inspect ${exercise.nameSnapshot}`}
            className="group flex items-center gap-2.5 min-w-0 flex-1 text-left rounded-xl py-0.5 pr-1 hover:text-cobalt transition-colors touch-target"
          >
            <ExerciseArt slug={artSlug} size={40} animate={false} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1 min-w-0">
                <h2 className="text-base font-bold text-foreground group-hover:text-cobalt transition-colors leading-snug line-clamp-2">
                  {exercise.nameSnapshot}
                </h2>
                <ChevronRight
                  className="w-4 h-4 text-muted-foreground group-hover:text-cobalt shrink-0 transition-colors"
                  aria-hidden="true"
                />
              </div>
              {exercise.supersetGroupId ? (
                <span className="text-[11px] font-medium text-violet">
                  {exercise.supersetMode === 'jump' ? 'Jump Set' : 'Superset'}
                </span>
              ) : null}
            </div>
          </button>
        ) : (
          <div className="flex items-center gap-2.5 min-w-0">
            <ExerciseArt slug={artSlug} size={40} animate={false} />
            <div className="min-w-0">
              <h2 className="text-base font-bold text-foreground truncate">
                {exercise.nameSnapshot}
              </h2>
              {exercise.supersetGroupId ? (
                <span className="text-[11px] font-medium text-violet">
                  {exercise.supersetMode === 'jump' ? 'Jump Set' : 'Superset'}
                </span>
              ) : null}
            </div>
          </div>
        )}

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onSwapExercise}
            aria-label={`Swap ${exercise.nameSnapshot}`}
            className="touch-target w-8 h-8 rounded-lg liquid-pill-glass inline-flex items-center justify-center text-muted-foreground hover:text-cobalt"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onRemoveExercise}
            aria-label={`Remove ${exercise.nameSnapshot}`}
            className="touch-target w-8 h-8 rounded-lg liquid-pill-glass inline-flex items-center justify-center text-muted-foreground hover:text-coral"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Quiet Inline Rest Timer + Notes Triggers */}
      {(onToggleRestTimer || onSavePinnedExerciseNote || onChangeSessionNote) ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {onToggleRestTimer ? (
              <button
                type="button"
                onClick={onToggleRestTimer}
                aria-label={`Rest Timer for ${exercise.nameSnapshot}: ${formatRestChip(restTimerSec)}`}
                className={`touch-target inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium hover:bg-surface-elevated transition-colors ${
                  restTimerSec && restTimerSec > 0
                    ? 'text-cobalt'
                    : 'text-muted-foreground'
                }`}
              >
                <Timer className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Rest: {formatRestChip(restTimerSec)}</span>
              </button>
            ) : null}

            {(onSavePinnedExerciseNote || onChangeSessionNote) ? (
              <button
                type="button"
                onClick={() => {
                  if (notesOpen) flushNotes();
                  setNotesOpen((v) => !v);
                }}
                aria-expanded={notesOpen}
                className="touch-target inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-surface-elevated transition-colors"
              >
                <StickyNote className="w-3.5 h-3.5 text-amber" aria-hidden="true" />
                <span>Notes</span>
                {hasAnyNote ? (
                  <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-amber" />
                ) : null}
              </button>
            ) : null}
          </div>

          {notesOpen ? (
            <div className="rounded-lg bg-surface-sub border border-border p-3 space-y-2.5 text-xs">
              {onSavePinnedExerciseNote ? (
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-foreground">
                    Pinned Exercise Note (persists across workouts)
                  </span>
                  <input
                    type="text"
                    value={pinnedDraft ?? pinnedExerciseNote}
                    onChange={(e) => setPinnedDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.currentTarget.blur();
                    }}
                    onBlur={() => {
                      if (pinnedDraft !== null) {
                        onSavePinnedExerciseNote(pinnedDraft);
                        setPinnedDraft(null);
                      }
                    }}
                    placeholder="Seat height, cue, grip width…"
                    className="liquid-input-well w-full rounded-lg px-3 py-1.5 text-xs text-foreground"
                  />
                </label>
              ) : null}

              {routineSlotNote ? (
                <div className="space-y-0.5">
                  <span className="text-[11px] font-semibold text-muted-foreground">
                    Pinned Routine Note
                  </span>
                  <p className="text-xs text-foreground/90">{routineSlotNote}</p>
                </div>
              ) : null}

              {onChangeSessionNote ? (
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-muted-foreground">
                    Session Note (today only)
                  </span>
                  <input
                    type="text"
                    value={sessionDraft ?? (exercise.note ?? '')}
                    onChange={(e) => setSessionDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.currentTarget.blur();
                    }}
                    onBlur={() => {
                      if (sessionDraft !== null) {
                        onChangeSessionNote(sessionDraft);
                        setSessionDraft(null);
                      }
                    }}
                    placeholder="How did this exercise feel today?"
                    className="liquid-input-well w-full rounded-lg px-3 py-1.5 text-xs text-foreground"
                  />
                </label>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Plan 03 Context Strip Slot */}
      {contextStrip ? <div>{contextStrip}</div> : null}

      {/* Column Headers */}
      <div
        className={`grid gap-1 sm:gap-1.5 px-1 sm:px-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground ${
          showEffort
            ? 'grid-cols-[30px_minmax(52px,1fr)_54px_46px_36px_34px] sm:grid-cols-[38px_1fr_72px_58px_46px_42px]'
            : 'grid-cols-[30px_minmax(64px,1fr)_64px_54px_34px] sm:grid-cols-[38px_1fr_76px_64px_42px]'
        }`}
      >
        <span className="text-center">SET</span>
        <span>PREV</span>
        <span className="text-center">{unit.toUpperCase()}</span>
        <span className="text-center">REPS</span>
        {showEffort ? (
          <span className="text-center">{effortScale.toUpperCase()}</span>
        ) : null}
        <span className="text-center">✓</span>
      </div>

      {/* Set Rows */}
      <div className="space-y-1">
        {exercise.sets.map((set, idx) => (
          <SetRow
            key={set.id}
            set={set}
            index={idx}
            workingIndex={workingIndices[idx]}
            totalSets={exercise.sets.length}
            unit={unit}
            equipment={equipment}
            prevHint={set.phase === 'warmup' ? undefined : prevHints[workingIndices[idx] - 1]}
            showEffort={showEffort}
            effortScale={effortScale}
            showIntensifiers={showIntensifiers}
            onCopyPrev={() => onCopyPrev(idx)}
            onEditField={(field, side) => onEditField(idx, field, side)}
            onToggleDone={(side) => onToggleDone(idx, side)}
            onChangeKind={(phase, type) => onChangeSetKind(idx, phase, type)}
            onDuplicate={() => onDuplicateSet(idx)}
            onMove={(delta) => onMoveSet(idx, delta)}
            onDelete={() => onDeleteSet(idx)}
          />
        ))}
      </div>

      {/* Add Set + One-Tap Add Warm-Up Sets */}
      <div className="space-y-1.5 pt-1">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onAddSet}
            className="touch-target flex-1 py-2 rounded-lg liquid-pill-glass text-xs font-medium text-foreground inline-flex items-center justify-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add Set</span>
          </button>
          {onAddWarmups ? (
            <button
              type="button"
              onClick={onAddWarmups}
              className="touch-target px-3 py-2 rounded-lg liquid-pill-glass text-xs font-medium text-muted-foreground hover:text-amber inline-flex items-center justify-center gap-1.5 shrink-0"
            >
              <Flame className="w-3.5 h-3.5 text-amber" aria-hidden="true" />
              <span>Add Warm-Up Sets</span>
            </button>
          ) : null}
        </div>
        {warmupHint ? (
          <p className="text-[11px] text-amber px-1">{warmupHint}</p>
        ) : null}
      </div>
    </section>
  );
}
