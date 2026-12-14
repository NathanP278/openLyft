'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ChevronDown, ChevronUp, Copy, Download, Edit3, FileUp, Play, Share2, Sparkles, Trash2 } from 'lucide-react';
import { POPOVER_VARIANTS, isTestEnvironment } from '@/lib/motion';
import { db, generateId } from '@/lib/db/openlyft-db';
import {
  exportRoutineAsHevyText,
  exportRoutinesJson,
} from '@/lib/export/routine-export';
import {
  computeRoutineGoalChips,
  computeRoutineSlotCues,
} from '@/lib/routines/routine-coach';
import { STARTER_PROGRAMS, installStarterProgram } from '@/lib/routines/starters';
import { useUiStore } from '@/stores/ui-store';
import type { WeightUnit } from '@/lib/units';
import type { CatalogExercise, ExerciseConfig, GymProfile, MuscleSlug } from '@/types/exercise';
import type { Routine, RoutineFolder, WorkoutSession } from '@/types/workout';

async function copyTextWithFallback(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall back to textarea copy when clipboard API is denied or insecure
    }
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand?.('copy') ?? false;
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function downloadJsonFile(json: string, filename: string): void {
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export interface RoutineListProps {
  routines: Routine[];
  folders: RoutineFolder[];
  weightUnit?: WeightUnit;
  catalogById?: Map<string, CatalogExercise>;
  sessions?: WorkoutSession[];
  configsById?: Map<string, ExerciseConfig>;
  weeklyGoals?: Partial<Record<MuscleSlug, number>>;
  activeGym?: GymProfile | null;
  onStartRoutine: (routine: Routine) => void;
  onEditRoutine: (routine: Routine) => void;
  onOpenImportWizard?: () => void;
}

export function RoutineList({
  routines,
  folders,
  weightUnit = 'kg',
  catalogById = new Map(),
  sessions = [],
  configsById = new Map(),
  weeklyGoals = {},
  activeGym = null,
  onStartRoutine,
  onEditRoutine,
  onOpenImportWizard,
}: RoutineListProps) {
  const [installingId, setInstallingId] = useState<string | null>(null);
  const [startersExpanded, setStartersExpanded] = useState(false);
  const [shareOpenId, setShareOpenId] = useState<string | null>(null);
  const [shareNotice, setShareNotice] = useState<string | null>(null);
  const [shareNoticeIsError, setShareNoticeIsError] = useState(false);
  const sharePopoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!shareOpenId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setShareOpenId(null);
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      if (sharePopoverRef.current && !sharePopoverRef.current.contains(e.target as Node)) {
        setShareOpenId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [shareOpenId]);

  useEffect(() => {
    if (!shareNotice) return;
    const id = window.setTimeout(() => setShareNotice(null), 4000);
    return () => window.clearTimeout(id);
  }, [shareNotice]);

  const routineMetricsById = useMemo(() => {
    const map = new Map<
      string,
      {
        upWeightCount: number;
        repsUpCount: number;
        repsDownCount: number;
        deloadCount: number;
        goalChips: ReturnType<typeof computeRoutineGoalChips>;
      }
    >();
    for (const routine of routines) {
      const cues =
        sessions.length > 0
          ? computeRoutineSlotCues(routine, sessions, configsById, catalogById, weightUnit, activeGym)
          : [];
      const goalChips =
        catalogById.size > 0 ? computeRoutineGoalChips(routine, catalogById, weeklyGoals) : [];
      map.set(routine.id, {
        upWeightCount: cues.filter((c) => c.kind === 'up_weight').length,
        repsUpCount: cues.filter((c) => c.kind === 'adjust_reps' && c.repDirection !== 'down').length,
        repsDownCount: cues.filter((c) => c.kind === 'adjust_reps' && c.repDirection === 'down').length,
        deloadCount: cues.filter((c) => c.kind === 'deload').length,
        goalChips,
      });
    }
    return map;
  }, [routines, sessions, configsById, catalogById, weightUnit, activeGym, weeklyGoals]);

  const handleDuplicate = async (routine: Routine) => {
    const now = Date.now();
    await db.routines.put({
      ...routine,
      id: generateId('rtn'),
      name: `${routine.name} (Copy)`,
      order: routines.length,
      slots: routine.slots.map((s) => ({ ...s, id: generateId('slot') })),
      createdAt: now,
      updatedAt: now,
    });
  };

  const handleDelete = async (routine: Routine) => {
    const prevSettings = await db.userSettings.get('active');
    await db.transaction('rw', [db.routines, db.userSettings], async () => {
      await db.routines.delete(routine.id);
      const settings = await db.userSettings.get('active');
      if (!settings) return;
      const nextRotation = settings.rotationIds.filter((id) => id !== routine.id);
      const nextWeekly = { ...settings.weeklyPlan };
      let weeklyChanged = false;
      for (const [day, val] of Object.entries(nextWeekly)) {
        if (val === routine.id) {
          delete nextWeekly[day as keyof typeof nextWeekly];
          weeklyChanged = true;
        }
      }
      if (nextRotation.length !== settings.rotationIds.length || weeklyChanged) {
        await db.userSettings.put({
          ...settings,
          rotationIds: nextRotation,
          rotationIndex:
            nextRotation.length === 0
              ? 0
              : Math.min(settings.rotationIndex, nextRotation.length - 1),
          weeklyPlan: nextWeekly,
          updatedAt: Date.now(),
        });
      }
    });
    useUiStore.getState().showUndoToast(`Deleted "${routine.name}"`, async () => {
      await db.transaction('rw', [db.routines, db.userSettings], async () => {
        await db.routines.put({ ...routine, updatedAt: Date.now() });
        if (prevSettings) {
          await db.userSettings.put({ ...prevSettings, updatedAt: Date.now() });
        }
      });
    });
  };

  const handleInstallProgram = async (programId: string) => {
    setInstallingId(programId);
    try {
      await installStarterProgram(programId);
    } finally {
      setInstallingId(null);
    }
  };

  const handleCopyRoutineText = async (routine: Routine) => {
    const text = exportRoutineAsHevyText(routine, catalogById, weightUnit);
    const copied = await copyTextWithFallback(text);
    setShareOpenId(null);
    if (copied) {
      setShareNoticeIsError(false);
      setShareNotice(`Copied "${routine.name}" as Hevy-style routine text.`);
    } else {
      setShareNoticeIsError(true);
      setShareNotice('Could not copy to clipboard — try Download JSON instead.');
    }
  };

  const handleDownloadRoutineJson = (routine: Routine) => {
    const matchingFolder = routine.folderId
      ? folders.filter((f) => f.id === routine.folderId)
      : [];
    const json = exportRoutinesJson([routine], matchingFolder);
    const slug = routine.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'routine';
    downloadJsonFile(json, `openlyft-routine-${slug}.json`);
    setShareOpenId(null);
    setShareNoticeIsError(false);
    setShareNotice(`Downloaded "${routine.name}" JSON.`);
  };

  const folderNameById = new Map(folders.map((f) => [f.id, f.name]));
  const installedFolderNames = new Set(folders.map((f) => f.name));
  const showStartersGrid = routines.length === 0 || startersExpanded;

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">
            My Routines ({routines.length})
          </h2>
          {onOpenImportWizard ? (
            <button
              type="button"
              onClick={onOpenImportWizard}
              className="touch-target inline-flex items-center gap-1.5 rounded-lg liquid-pill-glass px-3 py-1.5 text-xs font-medium text-foreground"
            >
              <FileUp className="w-3.5 h-3.5 text-cobalt" aria-hidden="true" />
              <span>Import Routine</span>
            </button>
          ) : null}
        </div>
        {shareNotice ? (
          <p
            role="status"
            aria-live="polite"
            className={`text-xs font-medium ${shareNoticeIsError ? 'text-destructive' : 'text-cobalt'}`}
          >
            {shareNotice}
          </p>
        ) : null}

        {routines.length === 0 ? (
          <div className="surface-glass-card rounded-xl p-6 text-center space-y-1.5">
            <p className="text-sm font-medium text-foreground">No routines saved yet</p>
            <p className="text-xs text-muted-foreground">
              Create a custom routine above or install a starter program below.
            </p>
          </div>
        ) : (
          <div
            className={`grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch ${
              routines.length >= 3 ? 'xl:grid-cols-3' : ''
            }`}
          >
            {routines.map((routine) => {
              const workingSets = routine.slots.reduce((sum, s) => sum + Math.max(0, s.sets), 0);
              const folderLabel = routine.folderId ? folderNameById.get(routine.folderId) : null;
              const metrics = routineMetricsById.get(routine.id);
              const upWeightCount = metrics?.upWeightCount ?? 0;
              const repsUpCount = metrics?.repsUpCount ?? 0;
              const repsDownCount = metrics?.repsDownCount ?? 0;
              const adjustRepsCount = repsUpCount + repsDownCount;
              const deloadCount = metrics?.deloadCount ?? 0;
              const repsArrow =
                repsUpCount > 0 && repsDownCount > 0 ? '↕' : repsDownCount > 0 ? '↘' : '↗';
              const primaryCoachHint =
                upWeightCount > 0
                  ? { tone: 'text-emerald', text: `↗ Ready to add weight on ${upWeightCount} ${upWeightCount === 1 ? 'lift' : 'lifts'}` }
                  : deloadCount > 0
                    ? { tone: 'text-amber', text: `↘ Deload suggested on ${deloadCount} ${deloadCount === 1 ? 'lift' : 'lifts'}` }
                    : adjustRepsCount > 0
                      ? { tone: 'text-cobalt', text: `${repsArrow} Rep targets ready on ${adjustRepsCount} ${adjustRepsCount === 1 ? 'lift' : 'lifts'}` }
                      : null;

              return (
                <article
                  key={routine.id}
                  className="surface-glass-card rounded-xl p-4 flex flex-col justify-between gap-3.5"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-base font-semibold text-foreground truncate">
                          {routine.name}
                        </h3>
                        {folderLabel ? (
                          <p className="text-[11px] text-muted-foreground truncate">
                            {folderLabel}
                          </p>
                        ) : null}
                      </div>
                      <span className="text-[11px] font-medium text-muted-foreground tabular-nums shrink-0 pt-0.5">
                        {routine.slots.length} ex · {workingSets} sets
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                      {routine.slots.map((s) => s.nameSnapshot).join(' · ') || 'Empty routine'}
                    </p>
                    {primaryCoachHint ? (
                      <p className={`text-[11px] font-medium tabular-nums ${primaryCoachHint.tone}`}>
                        {primaryCoachHint.text}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-border">
                    <button
                      type="button"
                      onClick={() => {
                        setShareOpenId(null);
                        onStartRoutine(routine);
                      }}
                      className="touch-target h-8 px-3.5 rounded-lg liquid-pill-primary text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                      <span>Start</span>
                    </button>

                    <div
                      ref={shareOpenId === routine.id ? sharePopoverRef : undefined}
                      className="flex items-center gap-1 relative"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setShareOpenId((prev) => (prev === routine.id ? null : routine.id))
                        }
                        aria-label={`Export or share ${routine.name}`}
                        aria-haspopup="true"
                        aria-expanded={shareOpenId === routine.id}
                        className="touch-target w-8 h-8 rounded-lg liquid-pill-glass inline-flex items-center justify-center text-muted-foreground hover:text-foreground"
                      >
                        <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <AnimatePresence>
                        {shareOpenId === routine.id ? (
                          <motion.div
                            key="share-popover"
                            variants={POPOVER_VARIANTS}
                            initial={isTestEnvironment() ? false : 'hidden'}
                            animate="visible"
                            exit={isTestEnvironment() ? undefined : 'hidden'}
                            className="absolute right-0 bottom-10 z-20 min-w-[168px] surface-elevated-sheet rounded-xl p-1 space-y-0.5"
                          >
                            <button
                              type="button"
                              onClick={() => void handleCopyRoutineText(routine)}
                              className="w-full text-left px-3 py-2 rounded-lg hover:bg-surface-elevated text-xs font-medium text-foreground inline-flex items-center gap-2 transition-colors"
                            >
                              <Copy className="w-3.5 h-3.5 text-cobalt" aria-hidden="true" />
                              <span>Copy Hevy Text</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadRoutineJson(routine)}
                              className="w-full text-left px-3 py-2 rounded-lg hover:bg-surface-elevated text-xs font-medium text-foreground inline-flex items-center gap-2 transition-colors"
                            >
                              <Download className="w-3.5 h-3.5 text-cobalt" aria-hidden="true" />
                              <span>Download JSON</span>
                            </button>
                          </motion.div>
                        ) : null}
                      </AnimatePresence>
                      <button
                        type="button"
                        onClick={() => {
                          setShareOpenId(null);
                          onEditRoutine(routine);
                        }}
                        aria-label={`Edit ${routine.name}`}
                        className="touch-target w-8 h-8 rounded-lg liquid-pill-glass inline-flex items-center justify-center text-muted-foreground hover:text-foreground"
                      >
                        <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShareOpenId(null);
                          void handleDuplicate(routine);
                        }}
                        aria-label={`Duplicate ${routine.name}`}
                        className="touch-target w-8 h-8 rounded-lg liquid-pill-glass inline-flex items-center justify-center text-muted-foreground hover:text-foreground"
                      >
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShareOpenId(null);
                          void handleDelete(routine);
                        }}
                        aria-label={`Delete ${routine.name}`}
                        className="touch-target w-8 h-8 rounded-lg liquid-pill-glass inline-flex items-center justify-center text-muted-foreground hover:text-coral"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="space-y-3">
        {routines.length > 0 ? (
          <button
            type="button"
            aria-expanded={showStartersGrid}
            onClick={() => setStartersExpanded((v) => !v)}
            className="touch-target w-full surface-glass-card lift-card-interactive rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-left"
          >
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-cobalt shrink-0" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-semibold text-foreground">
                  Browse Starter Programs ({STARTER_PROGRAMS.length})
                </h2>
                <p className="text-xs text-muted-foreground">
                  One-tap splits: Full Body, Upper/Lower, PPL, StrongLifts 5×5, 5/3/1, and Calisthenics
                </p>
              </div>
            </div>
            {showStartersGrid ? (
              <ChevronUp className="w-4 h-4 text-muted-foreground shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" aria-hidden="true" />
            )}
          </button>
        ) : (
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-cobalt" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-foreground">Starter Programs</h2>
          </div>
        )}

        <AnimatePresence initial={false}>
          {showStartersGrid ? (
            <motion.div
              key="starters-grid"
              variants={POPOVER_VARIANTS}
              initial={isTestEnvironment() ? false : 'hidden'}
              animate="visible"
              exit={isTestEnvironment() ? undefined : 'hidden'}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
            >
            {STARTER_PROGRAMS.map((program) => {
              const isInstalled = installedFolderNames.has(program.name);
              return (
                <article
                  key={program.id}
                  className="surface-glass-card rounded-xl p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-foreground">{program.name}</h3>
                      {isInstalled ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-emerald/12 px-2 py-0.5 text-[11px] font-semibold text-emerald shrink-0">
                          <Check className="w-3 h-3" aria-hidden="true" />
                          <span>Installed</span>
                        </span>
                      ) : null}
                    </div>
                    <p className="text-[11px] text-muted-foreground">{program.tagline}</p>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {program.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={installingId === program.id}
                    onClick={() => void handleInstallProgram(program.id)}
                    className="touch-target w-full py-2 rounded-lg liquid-pill-glass text-xs font-semibold text-foreground disabled:opacity-50"
                  >
                    {installingId === program.id
                      ? 'Installing...'
                      : isInstalled
                        ? `Install Again (${program.routines.length} routines)`
                        : `Install (${program.routines.length} routines)`}
                  </button>
                </article>
              );
            })}
            </motion.div>
          ) : null}
        </AnimatePresence>
      </section>
    </div>
  );
}
