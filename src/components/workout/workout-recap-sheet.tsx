'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Award, Check, Star, Trophy, X } from 'lucide-react';
import { useDialogA11y } from '@/lib/a11y/use-dialog-a11y';
import {
  OVERLAY_BACKDROP_VARIANTS,
  SHEET_PANEL_VARIANTS,
  isTestEnvironment,
  triggerHaptic,
} from '@/lib/motion';
import {
  formatCompactVolume,
  formatDurationHuman,
  formatOrdinal,
  renderWorkoutRecapCardPng,
  type ShareCardBackground,
  type WorkoutRecapSlideId,
} from '@/lib/analytics/share-cards';
import { formatWeight, type WeightUnit } from '@/lib/units';
import { BodyMap } from '@/components/muscles/body-map';
import {
  getShareCardPalette,
  ShareCardFooter,
  ShareDeckShell,
  type ShareDeckSlide,
} from '@/components/share/share-deck-shell';
import { StreakFlameBadge } from '@/components/share/streak-flame-badge';
import type { WorkoutRecapData } from '@/lib/analytics/workout-recap';
import type { MuscleSlug } from '@/types/exercise';
import type { WorkoutSession } from '@/types/workout';

export interface WorkoutRecapSheetProps {
  open: boolean;
  session: WorkoutSession | null;
  recap: WorkoutRecapData | null;
  unit: WeightUnit;
  bodyMapSex: 'male' | 'female';
  isReopened?: boolean;
  isHistorical?: boolean;
  onDone: () => void;
}

const THEME_ORDER: readonly ShareCardBackground[] = ['dark', 'light', 'transparent'];

function normalizeMuscles(
  muscleSets: Partial<Record<MuscleSlug, number>>,
): Partial<Record<MuscleSlug, number>> {
  const entries = Object.entries(muscleSets) as Array<[MuscleSlug, number]>;
  const maxVal = entries.reduce((m, [, v]) => Math.max(m, v ?? 0), 0);
  if (maxVal <= 0) return {};
  const result: Partial<Record<MuscleSlug, number>> = {};
  for (const [slug, val] of entries) {
    if ((val ?? 0) > 0) result[slug] = Math.min(1, (val ?? 0) / maxVal);
  }
  return result;
}

export function WorkoutRecapSheet({
  open,
  session,
  recap,
  unit,
  bodyMapSex,
  isReopened = false,
  isHistorical = false,
  onDone,
}: WorkoutRecapSheetProps) {
  const [slideState, setSlideState] = useState<{ sessionId: string | null; index: number }>({
    sessionId: session?.id ?? null,
    index: 0,
  });
  const [theme, setTheme] = useState<ShareCardBackground>('dark');
  const [copied, setCopied] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const copiedTimerRef = useRef<number | null>(null);
  const activeIndex =
    open && session && slideState.sessionId === session.id ? slideState.index : 0;
  const setActiveIndex = (nextIdx: number) =>
    setSlideState({ sessionId: session?.id ?? null, index: nextIdx });

  const handleClose = () => {
    setSlideState({ sessionId: null, index: 0 });
    setCopied(false);
    setExportError(null);
    onDone();
  };

  const dialogRef = useDialogA11y(open && Boolean(session && recap), handleClose);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  const normalizedSessionMap = useMemo(
    () => (recap ? normalizeMuscles(recap.muscleSets) : {}),
    [recap],
  );

  const normalized7DayMap = useMemo(
    () => (recap ? normalizeMuscles(recap.last7Days.muscleSets) : {}),
    [recap],
  );

  const slides = useMemo<Array<ShareDeckSlide & { id: WorkoutRecapSlideId }>>(() => {
    if (!session || !recap) return [];
    const durationLabel = formatDurationHuman(recap.kpis.durationSec, true);
    const volumeLabel = formatCompactVolume(recap.kpis.volumeKg, unit);
    const span = Math.max(1, recap.nextMilestone - recap.prevMilestone);
    const milestonePct = recap.isMilestoneHit
      ? 100
      : Math.min(100, Math.max(6, Math.round(((recap.workoutNumber - recap.prevMilestone) / span) * 100)));
    const remainingToMilestone = Math.max(0, recap.nextMilestone - recap.workoutNumber);

    const list: Array<ShareDeckSlide & { id: WorkoutRecapSlideId }> = [
      {
        id: 'session-muscles',
        label: 'Session Muscles',
        render: (cardTheme) => {
          const pal = getShareCardPalette(cardTheme);
          return (
            <div className="flex-1 flex flex-col min-h-0">
              <p className={`text-center text-base font-bold truncate ${pal.primaryText}`}>
                {session.name}
              </p>
              <div className="flex-1 min-h-0 flex items-center justify-center py-2">
                <BodyMap
                  mode="volume"
                  size="compact"
                  sex={bodyMapSex}
                  surfaceTheme={cardTheme}
                  values={normalizedSessionMap}
                  className="max-w-[215px]"
                />
              </div>
              <div className="grid grid-cols-3 gap-2 text-center pb-2.5 tabular-nums">
                <div>
                  <p className={`text-[10px] font-medium ${pal.mutedText}`}>Duration</p>
                  <p className={`text-sm font-bold ${pal.primaryText}`}>{durationLabel}</p>
                </div>
                <div>
                  <p className={`text-[10px] font-medium ${pal.mutedText}`}>Volume</p>
                  <p className={`text-sm font-bold truncate ${pal.primaryText}`}>{volumeLabel}</p>
                </div>
                <div>
                  <p className={`text-[10px] font-medium ${pal.mutedText}`}>Sets</p>
                  <p className={`text-sm font-bold ${pal.primaryText}`}>
                    {recap.kpis.workingSets}
                  </p>
                </div>
              </div>
              <ShareCardFooter rightLabel={session.date} theme={cardTheme} />
            </div>
          );
        },
      },
      {
        id: 'seven-day-rhythm',
        label: '7-Day Rhythm',
        render: (cardTheme) => {
          const pal = getShareCardPalette(cardTheme);
          const n = recap.last7Days.trainedDays;
          const activeCircle =
            cardTheme === 'light'
              ? 'bg-[#3B63E6] text-white'
              : 'bg-[#6C8EFF] text-[#09090B]';
          const idleDot =
            cardTheme === 'light'
              ? 'bg-[#3B63E6]/15'
              : 'bg-[#6C8EFF]/20';
          return (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="flex-1 min-h-0 flex items-center justify-center py-1">
                <BodyMap
                  mode="volume"
                  size="compact"
                  sex={bodyMapSex}
                  surfaceTheme={cardTheme}
                  values={normalized7DayMap}
                  className="max-w-[195px]"
                />
              </div>
              <div className="space-y-2 pb-2.5">
                <div className="grid grid-cols-7 text-center text-[10px] font-semibold">
                  {recap.last7Days.strip.map((day) => (
                    <span key={day.dateIso} className={pal.mutedText}>
                      {day.weekdayLetter}
                    </span>
                  ))}
                </div>
                <div
                  className={`grid grid-cols-7 items-center justify-items-center rounded-full py-2 px-1.5 ${pal.subSurface}`}
                >
                  {recap.last7Days.strip.map((day) =>
                    day.hasWorkout ? (
                      <span
                        key={day.dateIso}
                        data-trained="true"
                        className={`w-7 h-7 rounded-full inline-flex items-center justify-center ${activeCircle}`}
                      >
                        <Check className="w-3.5 h-3.5 stroke-[2.75]" aria-hidden="true" />
                      </span>
                    ) : (
                      <span
                        key={day.dateIso}
                        data-trained="false"
                        className={`w-3.5 h-3.5 rounded-full ${idleDot}`}
                      />
                    ),
                  )}
                </div>
                <p className={`text-center text-xs font-medium ${pal.primaryText} tabular-nums`}>
                  You trained <span className="font-bold">{n}</span> {n === 1 ? 'day' : 'days'} in
                  the last 7 days
                </p>
              </div>
              <ShareCardFooter rightLabel={session.date} theme={cardTheme} />
            </div>
          );
        },
      },
      {
        id: 'workout-breakdown',
        label: 'Workout Breakdown',
        render: (cardTheme) => {
          const pal = getShareCardPalette(cardTheme);
          return (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="space-y-0.5">
                <p className={`text-[11px] font-semibold uppercase tracking-wider ${pal.cobaltText}`}>
                  Workout #{recap.workoutNumber}
                </p>
                <h3 className={`text-lg font-bold truncate ${pal.primaryText}`}>{session.name}</h3>
              </div>

              <div className="flex-1 flex flex-col justify-center gap-5 py-3 tabular-nums">
                <div className="grid grid-cols-2 gap-x-4 gap-y-5">
                  <div>
                    <p className={`text-2xl font-bold tracking-tight ${pal.primaryText}`}>
                      {durationLabel}
                    </p>
                    <p className={`text-xs ${pal.mutedText}`}>Duration</p>
                  </div>
                  <div>
                    <p className={`text-2xl font-bold tracking-tight truncate ${pal.primaryText}`}>
                      {volumeLabel}
                    </p>
                    <p className={`text-xs ${pal.mutedText}`}>Volume</p>
                  </div>
                  <div>
                    <p className={`text-2xl font-bold tracking-tight ${pal.primaryText}`}>
                      {recap.kpis.exerciseCount}
                    </p>
                    <p className={`text-xs ${pal.mutedText}`}>Exercises</p>
                  </div>
                  <div>
                    <p
                      className={`text-2xl font-bold tracking-tight inline-flex items-center gap-1.5 ${
                        recap.kpis.prCount > 0 ? pal.amberText : pal.primaryText
                      }`}
                    >
                      <span>{recap.kpis.prCount}</span>
                      {recap.kpis.prCount > 0 ? (
                        <Award className="w-5 h-5" aria-hidden="true" />
                      ) : null}
                    </p>
                    <p className={`text-xs ${pal.mutedText}`}>
                      {recap.kpis.prCount === 1 ? 'Record' : 'Records'}
                    </p>
                  </div>
                </div>
                <p className={`text-xs ${pal.mutedText}`}>
                  {recap.kpis.workingSets} working {recap.kpis.workingSets === 1 ? 'set' : 'sets'} ·{' '}
                  {recap.kpis.totalReps} total {recap.kpis.totalReps === 1 ? 'rep' : 'reps'}
                </p>
              </div>
              <ShareCardFooter rightLabel={session.date} theme={cardTheme} />
            </div>
          );
        },
      },
    ];

    if (recap.exerciseHighlights.length > 0) {
      list.push({
        id: 'exercise-highlights',
        label: 'Top Sets',
        render: (cardTheme) => {
          const pal = getShareCardPalette(cardTheme);
          const visible = recap.exerciseHighlights.slice(0, 6);
          const extra = recap.exerciseHighlights.length - visible.length;
          return (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="space-y-0.5 pb-2">
                <p className={`text-[10px] font-bold uppercase tracking-wider ${pal.cobaltText}`}>
                  Top Sets
                </p>
                <h3 className={`text-base font-bold truncate ${pal.primaryText}`}>{session.name}</h3>
              </div>
              <div className="flex-1 min-h-0 space-y-1 overflow-hidden tabular-nums">
                {visible.map((ex, idx) => (
                  <div
                    key={`${ex.exerciseId}-${idx}`}
                    className={`rounded-lg px-2.5 py-1 flex items-center justify-between gap-2 ${pal.subSurface}`}
                  >
                    <div className="min-w-0">
                      <p className={`text-xs font-semibold truncate leading-tight ${pal.primaryText}`}>
                        {ex.exerciseName}
                      </p>
                      <p className={`text-[10px] leading-tight ${pal.mutedText}`}>
                        {ex.workingSets} {ex.workingSets === 1 ? 'set' : 'sets'}
                      </p>
                    </div>
                    <span
                      className={`text-xs font-bold shrink-0 inline-flex items-center gap-1 ${
                        ex.hasPr ? pal.amberText : pal.primaryText
                      }`}
                    >
                      {ex.hasPr ? (
                        <Star className="w-3 h-3 fill-current" aria-hidden="true" />
                      ) : null}
                      <span>{ex.bestSetLabel}</span>
                    </span>
                  </div>
                ))}
              </div>
              {extra > 0 ? (
                <p className={`text-[11px] font-medium pt-1 pb-1 shrink-0 tabular-nums ${pal.mutedText}`}>
                  +{extra} more {extra === 1 ? 'exercise' : 'exercises'}
                </p>
              ) : null}
              <ShareCardFooter rightLabel={session.date} theme={cardTheme} />
            </div>
          );
        },
      });
    }

    if (recap.prs.length > 0) {
      list.push({
        id: 'personal-records',
        label: 'Personal Records',
        render: (cardTheme) => {
          const pal = getShareCardPalette(cardTheme);
          const visible = recap.prs.slice(0, 5);
          const extra = recap.prs.length - visible.length;
          return (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="space-y-0.5 pb-2">
                <p
                  className={`text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1 ${pal.amberText}`}
                >
                  <Trophy className="w-3 h-3" aria-hidden="true" />
                  <span>Personal Records</span>
                </p>
                <h3 className={`text-base font-bold ${pal.primaryText}`}>
                  {recap.prs.length} New {recap.prs.length === 1 ? 'Record' : 'Records'}
                </h3>
              </div>
              <div className="flex-1 min-h-0 space-y-1 overflow-hidden tabular-nums">
                {visible.map((pr) => (
                  <div
                    key={`${pr.exerciseId}-${pr.kind}`}
                    className={`rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2 ${pal.subSurface}`}
                  >
                    <div className="min-w-0">
                      <p className={`text-xs font-semibold truncate leading-tight ${pal.primaryText}`}>
                        {pr.exerciseName}
                      </p>
                      <p className={`text-[11px] font-semibold leading-tight ${pal.amberText}`}>
                        {pr.deltaLabel}
                      </p>
                    </div>
                    <span className={`text-xs font-bold shrink-0 ${pal.primaryText}`}>
                      {pr.valueLabel}
                    </span>
                  </div>
                ))}
              </div>
              {extra > 0 ? (
                <p className={`text-[11px] font-medium pt-1 pb-1 shrink-0 tabular-nums ${pal.mutedText}`}>
                  +{extra} more {extra === 1 ? 'PR' : 'PRs'}
                </p>
              ) : null}
              <ShareCardFooter rightLabel={session.date} theme={cardTheme} />
            </div>
          );
        },
      });
    }

    list.push({
      id: 'streak-milestone',
      label: 'Streak & Milestone',
      render: (cardTheme) => {
        const pal = getShareCardPalette(cardTheme);
        return (
          <div className="flex-1 flex flex-col min-h-0">
            <p className={`text-center text-xs font-semibold ${pal.mutedText}`}>
              Active Weekly Streak
            </p>
            <div className="flex-1 flex flex-col items-center justify-center gap-3 py-2">
              <StreakFlameBadge weeks={recap.streak.activeWeeklyStreak} theme={cardTheme} />
              <p className={`text-xs font-semibold tabular-nums ${pal.emeraldText}`}>
                {recap.streak.thisWeekDays}/{recap.streak.weeklyGoalDays} this week
                {recap.streak.goalMetThisWeek ? ' · Goal met' : ''}
              </p>
              {!isReopened && !isHistorical ? (
                <div className="w-full space-y-1.5 pt-1 tabular-nums">
                  <div
                    className={`h-2 w-full rounded-full overflow-hidden ${
                      cardTheme === 'light'
                        ? 'bg-slate-900/10'
                        : cardTheme === 'transparent'
                          ? 'bg-white/15'
                          : 'bg-white/10'
                    }`}
                  >
                    <div
                      className={`h-full rounded-full ${
                        cardTheme === 'light' ? 'bg-[#3B63E6]' : 'bg-[#6C8EFF]'
                      }`}
                      style={{ width: `${milestonePct}%` }}
                    />
                  </div>
                  <p className={`text-center text-[11px] font-medium ${pal.mutedText}`}>
                    {recap.isMilestoneHit
                      ? `Milestone #${recap.workoutNumber} reached · Next: #${recap.nextMilestone}`
                      : `Workout #${recap.workoutNumber} · ${remainingToMilestone} to #${recap.nextMilestone}`}
                  </p>
                </div>
              ) : null}
            </div>
            <ShareCardFooter rightLabel={session.date} theme={cardTheme} />
          </div>
        );
      },
    });

    return list;
  }, [session, recap, unit, bodyMapSex, normalizedSessionMap, normalized7DayMap, isReopened, isHistorical]);

  const safeIndex = Math.max(0, Math.min(slides.length - 1, activeIndex));
  const isVisible = Boolean(open && session && recap);

  const handleCycleTheme = () => {
    triggerHaptic(6);
    setTheme((prev) => {
      const idx = THEME_ORDER.indexOf(prev);
      return THEME_ORDER[(idx + 1) % THEME_ORDER.length];
    });
  };

  const handleExportPng = async (useNativeShare: boolean) => {
    if (!session || !recap) return;
    const currentSlide = slides[safeIndex];
    if (!currentSlide) return;
    setExporting(true);
    setExportError(null);
    try {
      const blob = await renderWorkoutRecapCardPng(currentSlide.id, session, recap, unit, {
        background: theme,
        bodyMapSex,
        isReopened: isReopened || isHistorical,
      });
      const slug = session.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'workout';
      const filename = `openlyft-${session.date}-${slug}-${currentSlide.id}.png`;

      if (
        useNativeShare &&
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof File !== 'undefined'
      ) {
        const file = new File([blob], filename, { type: 'image/png' });
        if (!navigator.canShare || navigator.canShare({ files: [file] })) {
          await navigator.share({ title: `openLyft · ${session.name}`, files: [file] });
          return;
        }
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      triggerHaptic(10);
    } catch (err) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      if (!isAbort) {
        setExportError(err instanceof Error ? err.message : 'Failed to export share card PNG.');
      }
    } finally {
      setExporting(false);
    }
  };

  const handleCopySummary = async () => {
    if (!session || !recap) return;
    if (typeof navigator === 'undefined' || typeof navigator.clipboard?.writeText !== 'function') {
      return;
    }
    const prLines =
      recap.prs.length > 0
        ? `\nPRs:\n${recap.prs.map((p) => `- ${p.exerciseName}: ${p.valueLabel} (${p.deltaLabel})`).join('\n')}`
        : '';
    const text = `${session.name} (${session.date})\nWorkout #${recap.workoutNumber} · ${formatDurationHuman(recap.kpis.durationSec, true)} · ${recap.kpis.workingSets} ${recap.kpis.workingSets === 1 ? 'set' : 'sets'} · ${formatWeight(recap.kpis.volumeKg, unit)}${prLines}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      triggerHaptic(8);
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable in insecure contexts
    }
  };

  const headingTitle = !recap
    ? ''
    : isHistorical
      ? 'Workout Recap'
      : isReopened
        ? 'Workout updated'
        : recap.isMilestoneHit
          ? `Milestone #${recap.workoutNumber}!`
          : 'Nice work!';

  const headingSubtitle = !session || !recap
    ? ''
    : isHistorical || isReopened || recap.isMilestoneHit
      ? `${session.name} · ${session.date}`
      : `This is your ${formatOrdinal(recap.workoutNumber)} workout`;

  return (
    <AnimatePresence>
      {isVisible && session && recap ? (
        <motion.div
          key={session.id}
          role="dialog"
          aria-modal="true"
          aria-label={
            isHistorical ? 'Workout Recap' : isReopened ? 'Workout Updated' : 'Workout Complete'
          }
          variants={OVERLAY_BACKDROP_VARIANTS}
          initial={isTestEnvironment() ? false : 'hidden'}
          animate="visible"
          exit={isTestEnvironment() ? undefined : 'hidden'}
          className="modal-viewport-overlay fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[var(--surface-scrim)]"
          onClick={handleClose}
        >
          <motion.div
            ref={dialogRef}
            tabIndex={-1}
            variants={SHEET_PANEL_VARIANTS}
            initial={isTestEnvironment() ? false : 'hidden'}
            animate="visible"
            exit={isTestEnvironment() ? undefined : 'hidden'}
            className="surface-elevated-sheet modal-viewport-sheet w-full sm:max-w-md max-h-[92dvh] rounded-t-2xl sm:rounded-xl p-4 sm:p-5 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-5 overflow-y-auto overflow-x-hidden overscroll-contain space-y-3.5"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Compact Centered Celebration Header */}
            <div className="grid grid-cols-[32px_minmax(0,1fr)_32px] items-center gap-2 min-h-[42px]">
              <span aria-hidden="true" />
              <div className="text-center min-w-0">
                <h2 className="text-lg font-bold tracking-tight text-foreground truncate inline-flex items-center justify-center gap-1.5">
                  {recap.isMilestoneHit && !isReopened && !isHistorical ? (
                    <Trophy className="w-4 h-4 text-amber shrink-0" aria-hidden="true" />
                  ) : null}
                  <span>{headingTitle}</span>
                </h2>
                <p className="text-xs text-muted-foreground truncate">{headingSubtitle}</p>
              </div>
              <button
                type="button"
                aria-label="Close recap"
                onClick={handleClose}
                className="touch-target w-8 h-8 rounded-lg liquid-pill-glass inline-flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {/* Unified Swipeable Share Card Deck */}
            <ShareDeckShell
              slides={slides}
              activeIndex={safeIndex}
              onActiveIndexChange={setActiveIndex}
              theme={theme}
              onCycleTheme={handleCycleTheme}
              onShare={() => void handleExportPng(true)}
              onDownloadPng={() => void handleExportPng(false)}
              onCopyText={() => void handleCopySummary()}
              copied={copied}
              exporting={exporting}
              exportError={exportError}
              primaryAction={
                <button
                  type="button"
                  onClick={handleClose}
                  className="touch-target w-full h-11 px-4 rounded-xl liquid-pill-primary text-sm font-semibold"
                >
                  Done
                </button>
              }
            />
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
