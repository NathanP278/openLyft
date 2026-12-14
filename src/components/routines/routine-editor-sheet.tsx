'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'motion/react';
import {
  OVERLAY_BACKDROP_VARIANTS,
  SHEET_PANEL_VARIANTS,
  isTestEnvironment,
} from '@/lib/motion';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Copy,
  Download,
  Flame,
  Plus,
  Share2,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import { db, generateId } from '@/lib/db/openlyft-db';
import {
  exportRoutineAsHevyText,
  exportRoutinesJson,
} from '@/lib/export/routine-export';
import { loadExerciseCatalog, prefetchRoutineArt } from '@/lib/exercises/catalog-client';
import { computeRoutineSlotCues } from '@/lib/routines/routine-coach';
import { computeRoutineMuscleLoad } from '@/lib/routines/routine-muscle-map';
import { MUSCLE_METADATA } from '@/lib/muscles/muscles';
import { BodyMap } from '@/components/muscles/body-map';
import { ExerciseArt } from '@/components/exercises/exercise-art';
import { ExercisePickerSheet } from '@/components/exercises/exercise-picker-sheet';
import { ExerciseDetailSheet } from '@/components/stats/exercise-detail-sheet';
import { useDialogA11y } from '@/lib/a11y/use-dialog-a11y';
import { kgToLb, lbToKg, round2 } from '@/lib/units';
import type { CatalogExercise, CustomExercise, MuscleSlug } from '@/types/exercise';
import type { Routine, RoutineSetTarget, RoutineSlot } from '@/types/workout';

function ensureSlotSetTargets(slot: RoutineSlot): RoutineSetTarget[] {
  if (slot.setTargets && slot.setTargets.length > 0) {
    return slot.setTargets;
  }
  const warmups = Math.max(0, slot.warmupSets ?? 0);
  const works = Math.max(1, slot.sets);
  const rows: RoutineSetTarget[] = [];
  for (let i = 0; i < warmups; i++) {
    rows.push({
      phase: 'warmup',
      targetWeightKg: null,
      repsMin: slot.targetDurationSec ? null : (slot.repsMin ?? 8),
      repsMax: slot.targetDurationSec ? null : (slot.repsMax ?? 8),
      targetDurationSec: slot.targetDurationSec ?? null,
    });
  }
  for (let i = 0; i < works; i++) {
    rows.push({
      phase: 'work',
      targetWeightKg: slot.targetWeightKg ?? null,
      repsMin: slot.targetDurationSec ? null : (slot.repsMin ?? 8),
      repsMax: slot.targetDurationSec ? null : (slot.repsMax ?? 12),
      targetDurationSec: slot.targetDurationSec ?? null,
    });
  }
  return rows;
}

function syncSlotFromTargets(slot: RoutineSlot, nextTargets: RoutineSetTarget[]): RoutineSlot {
  const warmups = nextTargets.filter((t) => t.phase === 'warmup');
  const works = nextTargets.filter((t) => t.phase === 'work');
  const repsMins = works
    .map((t) => t.repsMin)
    .filter((v): v is number => typeof v === 'number' && v > 0);
  const repsMaxes = works
    .map((t) => t.repsMax ?? t.repsMin)
    .filter((v): v is number => typeof v === 'number' && v > 0);
  const weights = works
    .map((t) => t.targetWeightKg)
    .filter((v): v is number => typeof v === 'number' && v > 0);
  const durations = works
    .map((t) => t.targetDurationSec)
    .filter((v): v is number => typeof v === 'number' && v > 0);

  return {
    ...slot,
    sets: Math.max(1, works.length),
    warmupSets: warmups.length,
    repsMin: repsMins.length > 0 ? Math.min(...repsMins) : (durations.length > 0 ? null : slot.repsMin ?? null),
    repsMax: repsMaxes.length > 0 ? Math.max(...repsMaxes) : (durations.length > 0 ? null : slot.repsMax ?? null),
    targetWeightKg: weights.length > 0 ? Math.max(...weights) : null,
    targetDurationSec: durations.length > 0 ? durations[0] : (slot.targetDurationSec ?? null),
    setTargets: nextTargets,
  };
}

export interface RoutineEditorSheetProps {
  open: boolean;
  initialRoutine: Routine | null;
  catalog?: CatalogExercise[];
  bodyMapSex?: 'male' | 'female';
  onClose: () => void;
  onSaved?: (routine: Routine) => void;
}

export function RoutineEditorSheet(props: RoutineEditorSheetProps) {
  return (
    <AnimatePresence>
      {props.open ? (
        <RoutineEditorSheetInner
          key={props.initialRoutine?.id ?? 'new'}
          {...props}
        />
      ) : null}
    </AnimatePresence>
  );
}

function RoutineEditorSheetInner({
  open,
  initialRoutine,
  catalog: providedCatalog,
  bodyMapSex,
  onClose,
  onSaved,
}: RoutineEditorSheetProps) {
  const [name, setName] = useState(initialRoutine?.name ?? '');
  const [slots, setSlots] = useState<RoutineSlot[]>(initialRoutine?.slots ?? []);
  const [notesOpenIds, setNotesOpenIds] = useState<Record<string, boolean>>({});
  const [heatmapOpen, setHeatmapOpen] = useState(true);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [shareMenuOpen, setShareMenuOpen] = useState(false);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [shareStatusIsError, setShareStatusIsError] = useState(false);
  const shareMenuRef = useRef<HTMLDivElement | null>(null);
  const shareTriggerRef = useRef<HTMLButtonElement | null>(null);
  const [inspectExerciseId, setInspectExerciseId] = useState<string | null>(null);
  const [loadedCatalog, setLoadedCatalog] = useState<CatalogExercise[]>([]);
  const customExercises = useLiveQuery(() => db.customExercises.toArray(), [], []);
  const routineFolders = useLiveQuery(() => db.routineFolders.toArray(), [], []);
  const settings = useLiveQuery(() => db.userSettings.get('active'), []);
  const activeGym = useLiveQuery(
    () => (settings?.activeGymId ? db.gymProfiles.get(settings.activeGymId) : undefined),
    [settings?.activeGymId],
  );
  const workouts = useLiveQuery(
    () => db.workouts.orderBy('startedAt').reverse().toArray(),
    [],
    [],
  );
  const exerciseConfigs = useLiveQuery(() => db.exerciseConfigs.toArray(), [], []);
  const unit = settings?.weightUnit ?? 'kg';
  const effortScale = settings?.effortScale ?? 'rir';
  const effectiveBodyMapSex = bodyMapSex ?? settings?.bodyMapSex ?? 'male';

  useEffect(() => {
    if (!shareMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.preventDefault();
        setShareMenuOpen(false);
        shareTriggerRef.current?.focus();
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      if (shareMenuRef.current && !shareMenuRef.current.contains(e.target as Node)) {
        setShareMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [shareMenuOpen]);

  useEffect(() => {
    if (!shareStatus) return;
    const id = window.setTimeout(() => setShareStatus(null), 4000);
    return () => window.clearTimeout(id);
  }, [shareStatus]);

  useEffect(() => {
    if (providedCatalog || !open) return;
    let cancelled = false;
    void loadExerciseCatalog().then((items) => {
      if (!cancelled) setLoadedCatalog(items);
    });
    return () => {
      cancelled = true;
    };
  }, [open, providedCatalog]);

  const effectiveCatalog = providedCatalog ?? loadedCatalog;

  const catalogById = useMemo(() => {
    const map = new Map<string, CatalogExercise>();
    for (const ex of effectiveCatalog) map.set(ex.id, ex);
    for (const ex of customExercises ?? []) map.set(ex.id, ex);
    return map;
  }, [effectiveCatalog, customExercises]);

  const muscleLoad = useMemo(
    () => computeRoutineMuscleLoad({ slots }, catalogById),
    [slots, catalogById],
  );

  const normalizedMapValues = useMemo(() => {
    const entries = Object.entries(muscleLoad) as Array<[MuscleSlug, number]>;
    const maxVal = entries.reduce((m, [, v]) => Math.max(m, v), 0);
    if (maxVal <= 0) return {};
    const out: Partial<Record<MuscleSlug, number>> = {};
    for (const [slug, val] of entries) {
      out[slug] = Math.min(1, val / Math.max(6, maxVal));
    }
    return out;
  }, [muscleLoad]);

  const rankedMuscles = useMemo(
    () =>
      (Object.entries(muscleLoad) as Array<[MuscleSlug, number]>)
        .filter(([, v]) => v > 0)
        .sort((a, b) => b[1] - a[1]),
    [muscleLoad],
  );

  const muscleValueLabels = useMemo(() => {
    const out: Partial<Record<MuscleSlug, string>> = {};
    for (const [slug, count] of rankedMuscles) {
      const label = Number.isInteger(count) ? String(count) : count.toFixed(1);
      out[slug] = `${label} ${count === 1 ? 'set' : 'sets'}`;
    }
    return out;
  }, [rankedMuscles]);

  const coachCueBySlotId = useMemo(() => {
    if (!(workouts?.length)) return new Map<string, ReturnType<typeof computeRoutineSlotCues>[number]>();
    const cfgMap = new Map((exerciseConfigs ?? []).map((c) => [c.id, c]));
    const draftRoutine: Routine = {
      id: initialRoutine?.id ?? 'draft',
      name: name || 'Routine',
      folderId: initialRoutine?.folderId ?? null,
      order: 0,
      slots,
      createdAt: 0,
      updatedAt: 0,
    };
    return new Map(
      computeRoutineSlotCues(
        draftRoutine,
        workouts ?? [],
        cfgMap,
        catalogById,
        unit,
        activeGym ?? null,
      )
        .filter((c) => c.hasHistory)
        .map((c) => [c.slotId, c]),
    );
  }, [initialRoutine?.id, initialRoutine?.folderId, name, slots, workouts, exerciseConfigs, catalogById, unit, activeGym]);

  const totalWorkingSets = useMemo(
    () => slots.reduce((sum, s) => sum + Math.max(0, s.sets), 0),
    [slots],
  );

  const buildSlotForExercise = (exercise: CatalogExercise): RoutineSlot => {
    const setTargets: RoutineSetTarget[] = Array.from({ length: 3 }, () => ({
      phase: 'work' as const,
      targetWeightKg: null,
      repsMin: exercise.hold ? null : 8,
      repsMax: exercise.hold ? null : 12,
      targetDurationSec: exercise.hold ? 30 : null,
    }));
    return {
      id: generateId('slot'),
      exerciseId: exercise.id,
      nameSnapshot: exercise.name,
      sets: 3,
      warmupSets: 0,
      repsMin: exercise.hold ? null : 8,
      repsMax: exercise.hold ? null : 12,
      targetWeightKg: null,
      targetDurationSec: exercise.hold ? 30 : null,
      restSec: 90,
      setTargets,
    };
  };

  const handleAddExercise = (exercise: CatalogExercise) => {
    setSlots((prev) => [...prev, buildSlotForExercise(exercise)]);
    setPickerOpen(false);
  };

  const handleAddExercises = (exercises: CatalogExercise[]) => {
    if (exercises.length === 0) return;
    setSlots((prev) => [...prev, ...exercises.map(buildSlotForExercise)]);
    setPickerOpen(false);
  };

  const updateSlot = (slotId: string, patch: Partial<RoutineSlot>) => {
    setSlots((prev) => prev.map((s) => (s.id === slotId ? { ...s, ...patch } : s)));
  };

  const updateSlotTargets = (
    slotId: string,
    updater: (targets: RoutineSetTarget[], slot: RoutineSlot) => RoutineSetTarget[],
  ) => {
    setSlots((prev) =>
      prev.map((slot) => {
        if (slot.id !== slotId) return slot;
        const current = ensureSlotSetTargets(slot);
        const next = updater(current, slot);
        return syncSlotFromTargets(slot, next);
      }),
    );
  };

  const alreadyAddedIds = useMemo(() => new Set(slots.map((s) => s.exerciseId)), [slots]);
  const customPhotoById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of (customExercises ?? []) as CustomExercise[]) {
      if (c.photoDataUrl) map.set(c.id, c.photoDataUrl);
    }
    return map;
  }, [customExercises]);

  const removeSlot = (slotId: string) => {
    setSlots((prev) => prev.filter((s) => s.id !== slotId));
  };

  const moveSlot = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= slots.length) return;
    setSlots((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const buildRoutineSnapshot = (): Routine => {
    const now = Date.now();
    return {
      id: initialRoutine?.id ?? generateId('rtn'),
      name: name.trim() || 'Untitled Routine',
      folderId: initialRoutine?.folderId ?? null,
      order: initialRoutine?.order ?? 0,
      note: initialRoutine?.note ?? null,
      slots,
      createdAt: initialRoutine?.createdAt ?? now,
      updatedAt: now,
    };
  };

  const handleCopyHevyText = async () => {
    const text = exportRoutineAsHevyText(buildRoutineSnapshot(), catalogById, unit);
    let copied = false;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch {
        // Fall back to textarea copy when clipboard API is denied or insecure
      }
    }
    if (!copied) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand?.('copy') ?? false;
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }
    setShareMenuOpen(false);
    if (copied) {
      setShareStatusIsError(false);
      setShareStatus('Copied Hevy-style routine text.');
    } else {
      setShareStatusIsError(true);
      setShareStatus('Could not copy to clipboard — try Download JSON instead.');
    }
  };

  const handleDownloadJson = () => {
    const snap = buildRoutineSnapshot();
    const matchingFolder = snap.folderId
      ? (routineFolders ?? []).filter((f) => f.id === snap.folderId)
      : [];
    const json = exportRoutinesJson([snap], matchingFolder);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug = snap.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'routine';
    a.download = `openlyft-routine-${slug}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setShareMenuOpen(false);
    setShareStatusIsError(false);
    setShareStatus('Downloaded routine JSON.');
  };

  const handleSave = async () => {
    const now = Date.now();
    const existingCount = await db.routines.count();
    const routine: Routine = {
      id: initialRoutine?.id ?? generateId('rtn'),
      name: name.trim() || 'Untitled Routine',
      folderId: initialRoutine?.folderId ?? null,
      order: initialRoutine?.order ?? existingCount,
      note: initialRoutine?.note ?? null,
      slots,
      createdAt: initialRoutine?.createdAt ?? now,
      updatedAt: now,
    };

    await db.routines.put(routine);

    const artSlugs = slots
      .map((slot) => catalogById.get(slot.exerciseId)?.artSlug)
      .filter((slug): slug is string => Boolean(slug));
    if (artSlugs.length > 0) {
      void prefetchRoutineArt(artSlugs).catch(() => {});
    }

    onSaved?.(routine);
    onClose();
  };

  const dialogRef = useDialogA11y(open, onClose, {
    suspended: pickerOpen || inspectExerciseId !== null || shareMenuOpen,
  });

  const skipMotion = isTestEnvironment();

  return (
    <>
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label={initialRoutine ? 'Edit Routine' : 'New Routine'}
        variants={OVERLAY_BACKDROP_VARIANTS}
        initial={skipMotion ? false : 'hidden'}
        animate="visible"
        exit={skipMotion ? undefined : 'hidden'}
        className="modal-viewport-overlay fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[var(--surface-scrim)]"
        onClick={onClose}
      >
        <motion.div
          ref={dialogRef}
          tabIndex={-1}
          variants={SHEET_PANEL_VARIANTS}
          initial={skipMotion ? false : 'hidden'}
          animate="visible"
          exit={skipMotion ? undefined : 'hidden'}
          className="surface-elevated-sheet modal-viewport-sheet w-full sm:max-w-2xl max-h-[90dvh] rounded-t-2xl sm:rounded-xl flex flex-col overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-5 pt-4 pb-3 border-b border-border space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-foreground">
                {initialRoutine ? 'Edit Routine' : 'New Routine'}
              </h2>
              <div className="flex items-center gap-1.5 shrink-0">
                <div ref={shareMenuRef} className="relative">
                  <button
                    ref={shareTriggerRef}
                    type="button"
                    aria-label="Export or share routine"
                    aria-haspopup="true"
                    aria-expanded={shareMenuOpen}
                    onClick={() => setShareMenuOpen((v) => !v)}
                    className="touch-target w-9 h-9 rounded-lg liquid-pill-glass inline-flex items-center justify-center text-muted-foreground hover:text-foreground shrink-0"
                  >
                    <Share2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                  {shareMenuOpen ? (
                    <div className="absolute right-0 top-10 z-20 min-w-[168px] surface-elevated-sheet rounded-xl p-1 space-y-0.5">
                      <button
                        type="button"
                        onClick={() => void handleCopyHevyText()}
                        className="w-full text-left px-3 py-2 rounded-lg hover:bg-surface-elevated text-xs font-medium text-foreground inline-flex items-center gap-2"
                      >
                        <Copy className="w-3.5 h-3.5 text-cobalt" aria-hidden="true" />
                        <span>Copy Hevy Text</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadJson}
                        className="w-full text-left px-3 py-2 rounded-lg hover:bg-surface-elevated text-xs font-medium text-foreground inline-flex items-center gap-2"
                      >
                        <Download className="w-3.5 h-3.5 text-cobalt" aria-hidden="true" />
                        <span>Download JSON</span>
                      </button>
                    </div>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={handleSave}
                  className="touch-target h-9 px-3.5 rounded-lg liquid-pill-primary text-xs font-semibold shrink-0"
                >
                  Save Routine
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close routine editor"
                  className="touch-target w-9 h-9 rounded-lg liquid-pill-glass inline-flex items-center justify-center text-muted-foreground hover:text-foreground"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <input
              type="text"
              aria-label="Routine name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Routine name (e.g. Push A)"
              className="liquid-input-well w-full px-3 py-2 rounded-lg text-sm font-semibold text-foreground"
            />
          </div>

          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
            {shareStatus ? (
              <p
                role="status"
                aria-live="polite"
                className={`text-xs font-medium ${shareStatusIsError ? 'text-destructive' : 'text-cobalt'}`}
              >
                {shareStatus}
              </p>
            ) : null}
            {/* Exercises first */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground min-w-0">
                  Exercises ({slots.length}) · {totalWorkingSets}{' '}
                  {totalWorkingSets === 1 ? 'working set' : 'working sets'}
                </h3>
                <button
                  type="button"
                  onClick={() => setPickerOpen(true)}
                  className="touch-target h-8 px-3 rounded-lg liquid-pill-primary text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Add Exercise</span>
                </button>
              </div>

              {slots.length === 0 ? (
                <div className="surface-glass-card rounded-xl p-6 text-center space-y-2">
                  <p className="text-sm font-medium text-foreground">No exercises yet</p>
                  <p className="text-xs text-muted-foreground">
                    Add exercises first — your 21-muscle volume balance updates live below.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {slots.map((slot, idx) => {
                    const meta = catalogById.get(slot.exerciseId);
                    const targets = ensureSlotSetTargets(slot);
                    const isHold = Boolean(meta?.hold || (slot.targetDurationSec ?? 0) > 0);
                    const noteVisible = Boolean(notesOpenIds[slot.id] || slot.note);
                    const workingCount = targets.filter((t) => t.phase === 'work').length;
                    let workNum = 0;

                    return (
                      <div key={slot.id} className="surface-glass-card rounded-xl p-4 space-y-3">
                        {/* Workout-Style Card Header */}
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <ExerciseArt
                              slug={meta?.artSlug}
                              photoDataUrl={customPhotoById.get(slot.exerciseId)}
                              size={40}
                              animate={false}
                            />
                            <div className="min-w-0 flex-1">
                              <button
                                type="button"
                                onClick={() => setInspectExerciseId(slot.exerciseId)}
                                aria-label={`Inspect ${slot.nameSnapshot}`}
                                className="touch-target py-0.5 group inline-flex items-center gap-1 max-w-full text-left text-sm font-semibold text-foreground hover:text-cobalt transition-colors"
                              >
                                <span className="truncate">{slot.nameSnapshot}</span>
                                <ChevronRight
                                  className="w-3.5 h-3.5 text-muted-foreground group-hover:text-cobalt shrink-0 transition-colors"
                                  aria-hidden="true"
                                />
                              </button>
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground tabular-nums">
                                <span>
                                  {slot.sets} {slot.sets === 1 ? 'set' : 'sets'}
                                  {slot.warmupSets ? ` · ${slot.warmupSets}W` : ''}
                                </span>
                                {coachCueBySlotId.get(slot.id) ? (
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                      coachCueBySlotId.get(slot.id)?.kind === 'up_weight'
                                        ? 'bg-emerald/15 text-emerald'
                                        : coachCueBySlotId.get(slot.id)?.kind === 'adjust_reps'
                                          ? 'bg-cobalt/15 text-cobalt'
                                          : coachCueBySlotId.get(slot.id)?.kind === 'deload'
                                            ? 'bg-amber/15 text-amber'
                                            : 'surface-glass-pill text-muted-foreground'
                                    }`}
                                  >
                                    {coachCueBySlotId.get(slot.id)?.label}
                                  </span>
                                ) : null}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              aria-label={`Move ${slot.nameSnapshot} up`}
                              disabled={idx === 0}
                              onClick={() => moveSlot(idx, -1)}
                              className="touch-target w-8 h-8 rounded-lg liquid-pill-glass inline-flex items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-35"
                            >
                              <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Move ${slot.nameSnapshot} down`}
                              disabled={idx === slots.length - 1}
                              onClick={() => moveSlot(idx, 1)}
                              className="touch-target w-8 h-8 rounded-lg liquid-pill-glass inline-flex items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-35"
                            >
                              <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Remove ${slot.nameSnapshot}`}
                              onClick={() => removeSlot(slot.id)}
                              className="touch-target w-8 h-8 rounded-lg liquid-pill-glass text-muted-foreground hover:text-coral inline-flex items-center justify-center"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>

                        {/* Inline Rest, Hold, and Notes Toolbar */}
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <label className="inline-flex items-center gap-1.5 rounded-lg bg-surface-sub border border-border px-2.5 py-1 text-muted-foreground">
                            <Clock className="w-3 h-3 text-cobalt" aria-hidden="true" />
                            <span>Rest</span>
                            <input
                              type="number"
                              aria-label={`Rest seconds for ${slot.nameSnapshot}`}
                              min={0}
                              step={15}
                              placeholder="90"
                              value={slot.restSec ?? ''}
                              onChange={(e) =>
                                updateSlot(slot.id, {
                                  restSec: e.target.value === '' ? null : Math.max(0, Number(e.target.value)),
                                })
                              }
                              className="w-12 bg-transparent text-foreground font-mono tabular-nums text-right focus:outline-none"
                            />
                            <span>s</span>
                          </label>

                          <label className="inline-flex items-center gap-1.5 rounded-lg bg-surface-sub border border-border px-2.5 py-1 text-muted-foreground">
                            <span>Hold (sec)</span>
                            <input
                              type="number"
                              aria-label={`Hold (sec) for ${slot.nameSnapshot}`}
                              min={0}
                              step={5}
                              placeholder="—"
                              value={slot.targetDurationSec ?? ''}
                              onChange={(e) => {
                                const raw = e.target.value;
                                const parsed = raw === '' ? null : Math.max(0, Math.floor(Number(raw)));
                                const val = parsed != null && Number.isFinite(parsed) ? parsed : null;
                                updateSlot(slot.id, {
                                  targetDurationSec: val,
                                  setTargets: targets.map((t) => ({
                                    ...t,
                                    targetDurationSec: val,
                                  })),
                                });
                              }}
                              onBlur={() => {
                                if (slot.targetDurationSec != null && slot.targetDurationSec > 0 && slot.targetDurationSec < 5) {
                                  updateSlot(slot.id, {
                                    targetDurationSec: 5,
                                    setTargets: targets.map((t) => ({
                                      ...t,
                                      targetDurationSec: 5,
                                    })),
                                  });
                                }
                              }}
                              className="w-12 bg-transparent text-foreground font-mono tabular-nums text-right focus:outline-none"
                            />
                          </label>

                          <button
                            type="button"
                            onClick={() =>
                              setNotesOpenIds((prev) => ({ ...prev, [slot.id]: !noteVisible }))
                            }
                            className={`touch-target h-8 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1 border transition-colors ${
                              noteVisible
                                ? 'bg-cobalt/12 border-cobalt/35 text-cobalt'
                                : 'bg-surface-sub border-border text-muted-foreground hover:text-foreground'
                            }`}
                          >
                            <StickyNote className="w-3 h-3" aria-hidden="true" />
                            <span>Notes</span>
                          </button>
                        </div>

                        {noteVisible ? (
                          <input
                            type="text"
                            aria-label={`Routine note for ${slot.nameSnapshot}`}
                            placeholder="Cues pinned to this routine slot (e.g. Pause 2s at bottom)…"
                            value={slot.note ?? ''}
                            onChange={(e) =>
                              updateSlot(slot.id, { note: e.target.value || null })
                            }
                            className="liquid-input-well w-full px-3 py-2 rounded-lg text-xs text-foreground"
                          />
                        ) : null}

                        {/* Per-Set Target Table (Workout-Style) */}
                        <div className="space-y-1.5">
                          <div className="grid grid-cols-[28px_minmax(60px,0.9fr)_minmax(96px,1.25fr)_28px] gap-1.5 px-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                            <span>Set</span>
                            <span>Target ({unit})</span>
                            <span>{isHold ? 'Hold (s)' : 'Reps'}</span>
                            <span className="sr-only">Remove</span>
                          </div>

                          {targets.map((target, tIdx) => {
                            const isWarmup = target.phase === 'warmup';
                            if (!isWarmup) workNum += 1;
                            const badgeLabel = isWarmup ? 'W' : String(workNum);
                            const canDeleteRow = isWarmup || workingCount > 1;
                            const setLabel = isWarmup ? `warmup ${tIdx + 1}` : `set ${workNum}`;
                            const displayTargetWeight =
                              target.targetWeightKg == null
                                ? ''
                                : unit === 'lb'
                                  ? round2(kgToLb(target.targetWeightKg))
                                  : round2(target.targetWeightKg);

                            return (
                              <div
                                key={`${slot.id}-t-${tIdx}`}
                                className="grid grid-cols-[28px_minmax(60px,0.9fr)_minmax(96px,1.25fr)_28px] gap-1.5 items-center"
                              >
                                <span
                                  className={`h-8 rounded-lg inline-flex items-center justify-center text-xs font-bold tabular-nums border ${
                                    isWarmup
                                      ? 'bg-amber/12 border-amber/35 text-amber'
                                      : 'bg-surface-sub border-border text-foreground'
                                  }`}
                                >
                                  {badgeLabel}
                                </span>

                                <input
                                  type="number"
                                  inputMode="decimal"
                                  min={0}
                                  step={0.5}
                                  aria-label={`Target weight for ${setLabel}`}
                                  placeholder="—"
                                  value={displayTargetWeight}
                                  onChange={(e) => {
                                    const raw = e.target.value;
                                    const parsed = raw === '' ? null : Math.max(0, Number(raw));
                                    const nextKg =
                                      parsed == null || !Number.isFinite(parsed)
                                        ? null
                                        : unit === 'lb'
                                          ? Math.round(lbToKg(parsed) * 10000) / 10000
                                          : parsed;
                                    updateSlotTargets(slot.id, (rows) =>
                                      rows.map((r, i) => (i === tIdx ? { ...r, targetWeightKg: nextKg } : r)),
                                    );
                                  }}
                                  className="liquid-input-well w-full min-w-0 h-8 px-2 rounded-lg text-xs font-mono tabular-nums text-foreground"
                                />

                                {isHold ? (
                                  <input
                                    type="number"
                                    inputMode="numeric"
                                    min={1}
                                    step={5}
                                    aria-label={`Target hold for ${setLabel}`}
                                    placeholder="30"
                                    value={target.targetDurationSec ?? ''}
                                    onChange={(e) => {
                                      const raw = e.target.value;
                                      const parsed = raw === '' ? null : Math.max(0, Math.floor(Number(raw)));
                                      const nextVal = parsed != null && Number.isFinite(parsed) ? parsed : null;
                                      updateSlotTargets(slot.id, (rows) =>
                                        rows.map((r, i) => (i === tIdx ? { ...r, targetDurationSec: nextVal } : r)),
                                      );
                                    }}
                                    onBlur={() => {
                                      if (target.targetDurationSec != null && target.targetDurationSec > 0 && target.targetDurationSec < 5) {
                                        updateSlotTargets(slot.id, (rows) =>
                                          rows.map((r, i) => (i === tIdx ? { ...r, targetDurationSec: 5 } : r)),
                                        );
                                      }
                                    }}
                                    className="liquid-input-well w-full min-w-0 h-8 px-2 rounded-lg text-xs font-mono tabular-nums text-foreground"
                                  />
                                ) : (
                                  <div className="flex items-center gap-1 min-w-0">
                                    <input
                                      type="number"
                                      inputMode="numeric"
                                      min={1}
                                      aria-label={`Min reps for ${setLabel}`}
                                      placeholder="8"
                                      value={target.repsMin ?? ''}
                                      onChange={(e) => {
                                        const nextVal = e.target.value === '' ? null : Math.max(1, Number(e.target.value));
                                        updateSlotTargets(slot.id, (rows) =>
                                          rows.map((r, i) => (i === tIdx ? { ...r, repsMin: nextVal } : r)),
                                        );
                                      }}
                                      className="liquid-input-well w-full min-w-0 h-8 px-1 rounded-lg text-xs font-mono tabular-nums text-foreground text-center"
                                    />
                                    <span className="text-[10px] text-muted-foreground shrink-0">–</span>
                                    <input
                                      type="number"
                                      inputMode="numeric"
                                      min={1}
                                      aria-label={`Max reps for ${setLabel}`}
                                      placeholder="12"
                                      value={target.repsMax ?? ''}
                                      onChange={(e) => {
                                        const nextVal = e.target.value === '' ? null : Math.max(1, Number(e.target.value));
                                        updateSlotTargets(slot.id, (rows) =>
                                          rows.map((r, i) => (i === tIdx ? { ...r, repsMax: nextVal } : r)),
                                        );
                                      }}
                                      className="liquid-input-well w-full min-w-0 h-8 px-1 rounded-lg text-xs font-mono tabular-nums text-foreground text-center"
                                    />
                                  </div>
                                )}

                                <button
                                  type="button"
                                  disabled={!canDeleteRow}
                                  aria-label={`Remove ${setLabel}`}
                                  onClick={() =>
                                    updateSlotTargets(slot.id, (rows) => rows.filter((_, i) => i !== tIdx))
                                  }
                                  className="touch-target w-7 h-8 rounded-lg inline-flex items-center justify-center text-muted-foreground hover:text-coral disabled:opacity-25"
                                >
                                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              </div>
                            );
                          })}
                        </div>

                        {/* Workout-Style Card Footer */}
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() =>
                              updateSlotTargets(slot.id, (rows) => {
                                const lastWork = [...rows].reverse().find((r) => r.phase === 'work');
                                return [
                                  ...rows,
                                  {
                                    phase: 'work',
                                    targetWeightKg: lastWork?.targetWeightKg ?? null,
                                    repsMin: lastWork?.repsMin ?? (isHold ? null : 8),
                                    repsMax: lastWork?.repsMax ?? (isHold ? null : 12),
                                    targetDurationSec: lastWork?.targetDurationSec ?? (isHold ? 30 : null),
                                  },
                                ];
                              })
                            }
                            className="touch-target flex-1 h-8 px-3 rounded-lg liquid-pill-glass text-xs font-medium text-foreground inline-flex items-center justify-center gap-1"
                          >
                            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Add Set</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateSlotTargets(slot.id, (rows) => [
                                {
                                  phase: 'warmup',
                                  targetWeightKg: null,
                                  repsMin: isHold ? null : 8,
                                  repsMax: isHold ? null : 8,
                                  targetDurationSec: isHold ? 20 : null,
                                },
                                ...rows,
                              ])
                            }
                            className="touch-target h-8 px-3 rounded-lg bg-amber/10 border border-amber/30 text-xs font-medium text-amber inline-flex items-center justify-center gap-1"
                          >
                            <Flame className="w-3 h-3" aria-hidden="true" />
                            <span>+ Warm-up</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Collapsible Live 21-Muscle Heatmap */}
            <section
              data-testid="routine-live-heatmap"
              className="surface-glass-card rounded-xl p-4 space-y-3"
            >
              <button
                type="button"
                onClick={() => setHeatmapOpen((v) => !v)}
                aria-expanded={heatmapOpen}
                className="w-full flex items-center justify-between text-left"
              >
                <div>
                  <h3 className="text-sm font-semibold text-foreground">Live Muscle Volume Map</h3>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    Primary 1.0 · Secondary 0.5 · Warm-ups excluded
                  </p>
                </div>
                {heatmapOpen ? (
                  <ChevronUp className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
                )}
              </button>

              {heatmapOpen ? (
                <div className="flex flex-col items-center gap-4 pt-2">
                  <div className="w-full max-w-[260px] mx-auto">
                    <BodyMap
                      mode="volume"
                      size="compact"
                      sex={effectiveBodyMapSex}
                      values={normalizedMapValues}
                      valueLabels={muscleValueLabels}
                    />
                  </div>
                  <div className="w-full flex flex-wrap justify-center gap-1.5">
                    {rankedMuscles.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        Add working sets to preview targeted muscle load.
                      </p>
                    ) : (
                      rankedMuscles.map(([slug, count]) => (
                        <span
                          key={slug}
                          className="surface-glass-pill px-2.5 py-1 rounded-full text-xs tabular-nums"
                        >
                          <span className="font-medium text-foreground">
                            {MUSCLE_METADATA[slug].label}
                          </span>{' '}
                          <span className="text-cobalt font-semibold">{count}</span>
                        </span>
                      ))
                    )}
                  </div>
                </div>
              ) : null}
            </section>
          </div>
        </motion.div>
      </motion.div>

      <ExercisePickerSheet
        open={pickerOpen}
        title="Add Exercises to Routine"
        catalog={effectiveCatalog}
        multiSelect
        alreadyAddedIds={alreadyAddedIds}
        onSelect={handleAddExercise}
        onSelectMany={handleAddExercises}
        onClose={() => setPickerOpen(false)}
      />

      <ExerciseDetailSheet
        exerciseId={inspectExerciseId}
        catalogById={catalogById}
        unit={unit}
        effortScale={effortScale}
        bodyMapSex={effectiveBodyMapSex}
        zIndexClass="z-[60]"
        onClose={() => setInspectExerciseId(null)}
      />
    </>
  );
}
