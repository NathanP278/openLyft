'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { POPOVER_VARIANTS, isTestEnvironment } from '@/lib/motion';
import {
  ArrowLeftRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Flame,
  Plus,
  Scale,
  SlidersHorizontal,
  StickyNote,
  Timer,
  Trash2,
} from 'lucide-react';
import { ExerciseArt } from '@/components/exercises/exercise-art';
import { RestDurationPicker } from '@/components/workout/rest-duration-picker';
import { SetRow, type PreviousSetHint } from '@/components/workout/set-row';
import { computeEffectiveLoadKg, formatBodyweightSetLabel } from '@/lib/training/bodyweight-load';
import { formatWeight, lbToKg, type WeightUnit } from '@/lib/units';
import type { BodyweightMode, CatalogExercise, EquipmentKind } from '@/types/exercise';
import type { EffortScale } from '@/types/settings';
import type { SetPhase, SetType, WorkoutExercise } from '@/types/workout';

export interface ExerciseCardProps {
  exercise: WorkoutExercise;
  artSlug?: string;
  equipment?: EquipmentKind;
  catalogExercise?: CatalogExercise;
  bodyweightKgSnapshot?: number | null;
  unit: WeightUnit;
  prevHints: PreviousSetHint[];
  showEffort: boolean;
  effortScale: EffortScale;
  showIntensifiers?: boolean;
  /** Plan 03 plugs stateless progression target + DP plate delta / pin stack readout here */
  contextStrip?: React.ReactNode;
  restTimerSec?: number | null;
  isUnilateral?: boolean;
  pinnedExerciseNote?: string;
  routineSlotNote?: string | null;
  warmupHint?: string | null;
  onToggleUnilateral?: () => void;
  onChangeRestTimerSec?: (nextSec: number) => void;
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
  onChangeLoadPct?: (nextPct: number) => void;
  onLogBodyweight?: (weightKg: number) => void;
}

function buildCollapsedSummary(
  exercise: WorkoutExercise,
  unit: WeightUnit,
  bodyweightKgSnapshot?: number | null,
): string {
  const workSets = exercise.sets.filter((s) => s.phase !== 'warmup' && s.done);
  if (workSets.length === 0) return `${exercise.sets.length} sets ✓`;

  const bwMode = exercise.bodyweightModeSnapshot ?? 'none';
  const bwPct = exercise.bodyweightLoadPctSnapshot ?? 0;
  const isBw = bwMode !== 'none' && bwPct > 0;
  const hasBw = typeof bodyweightKgSnapshot === 'number' && bodyweightKgSnapshot > 0;

  let bestExternal: number | null = null;
  let bestEffective = -1;
  for (const s of workSets) {
    const candidates = s.sides
      ? [s.sides.L.weightKg ?? null, s.sides.R.weightKg ?? null]
      : [s.weightKg ?? null];
    for (const raw of candidates) {
      const eff = isBw
        ? computeEffectiveLoadKg(raw, {
            bodyweightKg: bodyweightKgSnapshot,
            loadPct: bwPct,
            mode: bwMode,
          })
        : Math.max(0, raw ?? 0);
      const isBetterAssistedUnloaded =
        bwMode === 'assisted' &&
        !hasBw &&
        (bestExternal === null || (raw ?? Infinity) < (bestExternal ?? Infinity));
      if (eff > bestEffective || isBetterAssistedUnloaded) {
        bestEffective = eff;
        bestExternal = raw;
      }
    }
  }

  const first = workSets[0];
  const sampleReps = first.sides
    ? (first.sides.L.reps ?? first.sides.R.reps)
    : first.reps;
  const repsPart = sampleReps != null ? `×${sampleReps}` : '';

  if (isBw) {
    const bwLabel = formatBodyweightSetLabel({
      externalWeightKg: bestExternal,
      effectiveWeightKg: Math.max(0, bestEffective),
      mode: bwMode,
      hasBodyweightSnapshot: hasBw,
      unit,
    });
    return `${workSets.length}${repsPart} @ ${bwLabel} ✓`;
  }

  const weightPart = bestEffective > 0 ? ` @ ${formatWeight(bestEffective, unit)}` : '';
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
  catalogExercise,
  bodyweightKgSnapshot = null,
  unit,
  prevHints,
  showEffort,
  effortScale,
  showIntensifiers,
  contextStrip,
  restTimerSec,
  isUnilateral = false,
  pinnedExerciseNote = '',
  routineSlotNote = null,
  warmupHint = null,
  onToggleUnilateral,
  onChangeRestTimerSec,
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
  onChangeLoadPct,
  onLogBodyweight,
}: ExerciseCardProps) {
  const allDone =
    exercise.sets.length > 0 && exercise.sets.every((s) => s.done);
  const [manualToggle, setManualToggle] = useState<boolean | null>(null);
  const [restPickerOpen, setRestPickerOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [adjustPctOpen, setAdjustPctOpen] = useState(false);
  const [pctDraft, setPctDraft] = useState<string>('');
  const [bwPromptOpen, setBwPromptOpen] = useState(false);
  const [bwInput, setBwInput] = useState<string>('');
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
              {buildCollapsedSummary(exercise, unit, bodyweightKgSnapshot)}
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

  const bwMode: BodyweightMode = exercise.bodyweightModeSnapshot ?? 'none';
  const bwPct = exercise.bodyweightLoadPctSnapshot ?? 0;
  const isActiveBw = bwMode !== 'none' && bwPct > 0;
  const isBwEligible =
    isActiveBw ||
    (catalogExercise?.bodyweightLoadPct ?? 0) > 0 ||
    (catalogExercise?.bodyweightMode == null &&
      (equipment === 'bodyweight' || Boolean(catalogExercise?.assisted)));
  const weightHeaderLabel = isActiveBw
    ? bwMode === 'assisted'
      ? `-${unit.toUpperCase()}`
      : `+${unit.toUpperCase()}`
    : unit.toUpperCase();

  const sampleWorkSet =
    exercise.sets.find((s) => !s.done && s.phase !== 'warmup') ??
    exercise.sets.find((s) => s.phase !== 'warmup') ??
    exercise.sets[0];
  const sampleExternalKg = sampleWorkSet
    ? sampleWorkSet.sides
      ? (sampleWorkSet.sides.L.weightKg ?? sampleWorkSet.sides.R.weightKg ?? 0)
      : (sampleWorkSet.weightKg ?? 0)
    : 0;
  const hasBwSnapshot =
    typeof bodyweightKgSnapshot === 'number' &&
    Number.isFinite(bodyweightKgSnapshot) &&
    bodyweightKgSnapshot > 0;
  const effectiveLoadKg =
    isActiveBw && hasBwSnapshot
      ? computeEffectiveLoadKg(sampleExternalKg, {
          bodyweightKg: bodyweightKgSnapshot,
          loadPct: bwPct,
          mode: bwMode,
        })
      : null;

  const openAdjustPct = () => {
    setPctDraft(String(Math.round(bwPct * 100)));
    setAdjustPctOpen((v) => !v);
  };

  const applyPctOverride = () => {
    if (!onChangeLoadPct) return;
    if (pctDraft.trim() === '') return;
    const parsed = Number(pctDraft);
    if (!Number.isFinite(parsed)) return;
    const clampedPct = Math.min(100, Math.max(0, Math.round(parsed))) / 100;
    onChangeLoadPct(clampedPct);
    setAdjustPctOpen(false);
  };

  const submitInlineBodyweight = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onLogBodyweight) return;
    const parsed = Number(bwInput);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    const kg = unit === 'lb' ? lbToKg(parsed) : parsed;
    onLogBodyweight(Math.round(kg * 100) / 100);
    setBwPromptOpen(false);
    setBwInput('');
  };

  return (
    <>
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
      {/* Header — full-width readable title on mobile, unified inline toolbar on sm+ */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {onInspectExercise ? (
          <button
            type="button"
            onClick={onInspectExercise}
            aria-label={`Inspect ${exercise.nameSnapshot}`}
            className="group flex items-center gap-2.5 min-w-[200px] flex-1 text-left rounded-xl py-0.5 pr-1 hover:text-cobalt transition-colors touch-target"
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
          <div className="flex items-center gap-2.5 min-w-[200px] flex-1">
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

        <div className="flex items-center justify-between sm:justify-end gap-1 sm:gap-1.5 w-full sm:w-auto shrink-0">
          <div className="flex items-center gap-1">
            {onToggleUnilateral ? (
              <button
                type="button"
                onClick={onToggleUnilateral}
                aria-label={`Unilateral L/R for ${exercise.nameSnapshot}`}
                aria-pressed={Boolean(isUnilateral)}
                className={`touch-target h-8 inline-flex items-center rounded-lg px-2 text-xs font-semibold transition-colors ${
                  isUnilateral
                    ? 'bg-cobalt/15 border border-cobalt/40 text-cobalt'
                    : 'liquid-pill-glass text-muted-foreground hover:text-foreground'
                }`}
              >
                L/R
              </button>
            ) : null}
            {(onChangeRestTimerSec || onToggleRestTimer) ? (
              <button
                type="button"
                onClick={() => {
                  if (onChangeRestTimerSec) {
                    setRestPickerOpen(true);
                  } else {
                    onToggleRestTimer?.();
                  }
                }}
                aria-label={`Rest Timer for ${exercise.nameSnapshot}: ${formatRestChip(restTimerSec)}`}
                className={`touch-target h-8 inline-flex items-center gap-1 rounded-lg px-2 text-xs font-medium hover:bg-surface-elevated transition-colors ${
                  restTimerSec && restTimerSec > 0
                    ? 'text-cobalt'
                    : 'text-muted-foreground'
                }`}
              >
                <Timer className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="tabular-nums">{formatRestChip(restTimerSec)}</span>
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
                aria-label={`Notes for ${exercise.nameSnapshot}`}
                className={`touch-target h-8 inline-flex items-center gap-1 rounded-lg px-2 text-xs font-medium hover:bg-surface-elevated transition-colors ${
                  notesOpen || hasAnyNote ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <StickyNote className="w-3.5 h-3.5 text-amber" aria-hidden="true" />
                <span>Notes</span>
                {hasAnyNote ? (
                  <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-amber" />
                ) : null}
              </button>
            ) : null}
          </div>
          <div className="flex items-center gap-1">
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
      </div>

      {/* Bodyweight Effective Load Subtitle & Inline Adjust % / Log Bodyweight */}
      {isBwEligible ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-sub/80 border border-border px-2.5 py-1.5 text-xs">
            <div className="min-w-0 flex-1 text-muted-foreground tabular-nums">
              {isActiveBw ? (
                hasBwSnapshot && effectiveLoadKg != null ? (
                  <span data-testid="bw-effective-load">
                    Effective load:{' '}
                    <strong className="text-foreground font-semibold">
                      ~{formatWeight(effectiveLoadKg, unit)}
                    </strong>{' '}
                    ({Math.round(bwPct * 100)}% of {formatWeight(bodyweightKgSnapshot!, unit)}
                    {bwMode === 'assisted'
                      ? sampleExternalKg > 0
                        ? ` − ${formatWeight(sampleExternalKg, unit)} assist`
                        : ' BW'
                      : sampleExternalKg > 0
                        ? ` BW + ${formatWeight(sampleExternalKg, unit)}`
                        : ' BW'}
                    )
                  </span>
                ) : onLogBodyweight ? (
                  <button
                    type="button"
                    onClick={() => setBwPromptOpen((v) => !v)}
                    className="touch-target inline-flex items-center gap-1.5 text-cobalt hover:underline font-medium text-left"
                  >
                    <Scale className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Log bodyweight to calculate BW load</span>
                  </button>
                ) : (
                  <span>Log bodyweight to calculate BW load</span>
                )
              ) : (
                <span>BW load off (0%)</span>
              )}
            </div>

            {onChangeLoadPct ? (
              <button
                type="button"
                onClick={openAdjustPct}
                aria-expanded={adjustPctOpen}
                className="touch-target h-7 px-2 rounded-md text-[11px] font-medium text-muted-foreground hover:text-foreground hover:bg-surface-elevated inline-flex items-center gap-1 shrink-0 transition-colors"
              >
                <SlidersHorizontal className="w-3 h-3" aria-hidden="true" />
                <span>Adjust %</span>
              </button>
            ) : null}
          </div>

          {bwPromptOpen && onLogBodyweight ? (
            <form
              onSubmit={submitInlineBodyweight}
              className="flex flex-wrap items-center gap-2 rounded-lg bg-surface-sub border border-border p-2.5 text-xs"
            >
              <label className="flex items-center gap-2 flex-1 min-w-[160px]">
                <span className="text-muted-foreground shrink-0">Bodyweight ({unit})</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min={20}
                  max={unit === 'lb' ? 900 : 400}
                  step={0.1}
                  aria-label={`Current bodyweight (${unit})`}
                  placeholder={unit === 'lb' ? '175' : '80'}
                  value={bwInput}
                  onChange={(e) => setBwInput(e.target.value)}
                  className="liquid-input-well w-24 h-8 px-2.5 rounded-lg text-xs font-mono tabular-nums text-foreground"
                />
              </label>
              <button
                type="submit"
                aria-label="Save bodyweight"
                className="touch-target h-8 px-3 rounded-lg liquid-pill-primary text-xs font-semibold"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => setBwPromptOpen(false)}
                className="touch-target h-8 px-2.5 rounded-lg liquid-pill-glass text-xs text-muted-foreground"
              >
                Cancel
              </button>
            </form>
          ) : null}

          {adjustPctOpen && onChangeLoadPct ? (
            <div className="rounded-lg bg-surface-sub border border-border p-2.5 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-foreground">Bodyweight load % (0% disables)</span>
                <span className="font-mono tabular-nums text-cobalt font-semibold">
                  {Math.min(100, Math.max(0, Number(pctDraft) || 0))}%
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  aria-label="Bodyweight load percentage slider"
                  value={Math.min(100, Math.max(0, Number(pctDraft) || 0))}
                  onChange={(e) => setPctDraft(e.target.value)}
                  className="flex-1 min-w-[120px] accent-[var(--color-cobalt)]"
                />
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={100}
                  aria-label="Bodyweight load percentage"
                  value={pctDraft}
                  onChange={(e) => setPctDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      applyPctOverride();
                    }
                  }}
                  className="liquid-input-well w-16 h-8 px-2 rounded-lg text-xs font-mono tabular-nums text-foreground text-center"
                />
                <button
                  type="button"
                  onClick={applyPctOverride}
                  aria-label="Apply %"
                  className="touch-target h-8 px-3 rounded-lg liquid-pill-primary text-xs font-semibold"
                >
                  Apply
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Expandable Exercise Notes Drawer */}
      <AnimatePresence initial={false}>
        {(onSavePinnedExerciseNote || onChangeSessionNote) && notesOpen ? (
          <motion.div
            key="notes-drawer"
            variants={POPOVER_VARIANTS}
            initial={isTestEnvironment() ? false : 'hidden'}
            animate="visible"
            exit={isTestEnvironment() ? undefined : 'hidden'}
            className="rounded-lg bg-surface-sub border border-border p-3 space-y-2.5 text-xs"
          >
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
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* Plan 03 Context Strip Slot */}
      {contextStrip ? <div>{contextStrip}</div> : null}

      {/* Column Headers */}
      <div
        className={`grid gap-1 sm:gap-2 px-1 sm:px-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground ${
          showEffort
            ? 'grid-cols-[36px_minmax(48px,1fr)_54px_46px_36px_34px] sm:grid-cols-[42px_minmax(110px,1fr)_96px_76px_56px_46px]'
            : 'grid-cols-[36px_minmax(58px,1fr)_64px_54px_34px] sm:grid-cols-[42px_minmax(110px,1fr)_104px_82px_46px]'
        }`}
      >
        <span className="text-center">SET</span>
        <span>PREV</span>
        <span className="text-center">{weightHeaderLabel}</span>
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
            bodyweightMode={isActiveBw ? bwMode : 'none'}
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

    {onChangeRestTimerSec ? (
      <RestDurationPicker
        open={restPickerOpen}
        title={`Rest Timer · ${exercise.nameSnapshot}`}
        valueSec={restTimerSec ?? null}
        allowOff
        onSelect={(sec) => {
          onChangeRestTimerSec(sec);
          setRestPickerOpen(false);
        }}
        onClose={() => setRestPickerOpen(false)}
      />
    ) : null}
    </>
  );
}
