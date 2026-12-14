'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Trophy, X } from 'lucide-react';
import { useDialogA11y } from '@/lib/a11y/use-dialog-a11y';
import {
  OVERLAY_BACKDROP_VARIANTS,
  SHEET_PANEL_VARIANTS,
  isTestEnvironment,
  triggerHaptic,
} from '@/lib/motion';
import { MUSCLE_METADATA } from '@/lib/muscles/muscles';
import {
  formatCompactVolume,
  formatDurationHuman,
  formatPeriodReviewHeading,
  renderShareCardPng,
  type ShareCardBackground,
  type ShareSlideKind,
} from '@/lib/analytics/share-cards';
import { formatWeight, type WeightUnit } from '@/lib/units';
import { BodyMap } from '@/components/muscles/body-map';
import {
  getShareCardPalette,
  ShareCardFooter,
  ShareDeckShell,
  type ShareDeckSlide,
} from '@/components/share/share-deck-shell';
import { PeriodDotCalendar } from '@/components/share/period-dot-calendar';
import { StreakFlameBadge } from '@/components/share/streak-flame-badge';
import type { MonthlyReport } from '@/lib/analytics/monthly-report';
import type { MuscleSlug } from '@/types/exercise';

type PeriodSlideId = Extract<
  ShareSlideKind,
  | 'period-hero'
  | 'activity-calendar'
  | 'longest-streak'
  | 'muscle-focus'
  | 'top-exercises'
  | 'period-prs'
>;

const THEME_ORDER: readonly ShareCardBackground[] = ['dark', 'light', 'transparent'];

export interface ShareCardCarouselProps {
  open: boolean;
  report: MonthlyReport;
  unit: WeightUnit;
  bodyMapSex?: 'male' | 'female';
  onClose: () => void;
}

export function ShareCardCarousel({
  open,
  report,
  unit,
  bodyMapSex = 'male',
  onClose,
}: ShareCardCarouselProps) {
  return (
    <AnimatePresence>
      {open ? (
        <ShareCardCarouselInner
          key={report.periodKey}
          report={report}
          unit={unit}
          bodyMapSex={bodyMapSex}
          onClose={onClose}
        />
      ) : null}
    </AnimatePresence>
  );
}

function ShareCardCarouselInner({
  report,
  unit,
  bodyMapSex,
  onClose,
}: Omit<ShareCardCarouselProps, 'open'> & { bodyMapSex: 'male' | 'female' }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [theme, setTheme] = useState<ShareCardBackground>('dark');
  const [copied, setCopied] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const copiedTimerRef = useRef<number | null>(null);

  const dialogRef = useDialogA11y(true, onClose);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
    };
  }, []);

  const normalizedMuscleMap = useMemo(() => {
    const entries = Object.entries(report.muscleLoad) as Array<[MuscleSlug, number]>;
    const maxVal = entries.reduce((m, [, v]) => Math.max(m, v ?? 0), 0);
    if (maxVal <= 0) return {};
    const out: Partial<Record<MuscleSlug, number>> = {};
    for (const [slug, val] of entries) {
      if ((val ?? 0) > 0) out[slug] = Math.min(1, (val ?? 0) / maxVal);
    }
    return out;
  }, [report.muscleLoad]);

  const reviewHeading = useMemo(
    () => formatPeriodReviewHeading(report.periodKey, report.periodLabel),
    [report.periodKey, report.periodLabel],
  );

  const slides = useMemo<Array<ShareDeckSlide & { id: PeriodSlideId }>>(() => {
    const periodNoun = /^\d{4}$/.test(report.periodKey)
      ? 'this year'
      : /^\d{4}-Q[1-4]$/i.test(report.periodKey)
        ? 'this quarter'
        : 'this month';
    const maxMuscleSets = Math.max(1, report.topMuscles[0]?.sets ?? 1);

    return [
      {
        id: 'period-hero',
        label: 'Period Hero',
        render: (cardTheme) => {
          const pal = getShareCardPalette(cardTheme);
          const strokeColor =
            cardTheme === 'light'
              ? 'rgba(59, 99, 230, 0.12)'
              : 'rgba(108, 142, 255, 0.14)';
          return (
            <div className="relative flex-1 flex flex-col min-h-0">
              {cardTheme !== 'transparent' ? (
                <svg
                  aria-hidden="true"
                  viewBox="0 0 320 260"
                  className="pointer-events-none absolute inset-x-0 top-6 w-full h-44 opacity-90"
                >
                  <line
                    x1="12"
                    y1="140"
                    x2="96"
                    y2="92"
                    stroke={strokeColor}
                    strokeWidth="12"
                    strokeLinecap="round"
                  />
                  <line
                    x1="36"
                    y1="168"
                    x2="112"
                    y2="124"
                    stroke={strokeColor}
                    strokeWidth="10"
                    strokeLinecap="round"
                  />
                  <line
                    x1="214"
                    y1="132"
                    x2="306"
                    y2="80"
                    stroke={strokeColor}
                    strokeWidth="12"
                    strokeLinecap="round"
                  />
                  <line
                    x1="230"
                    y1="162"
                    x2="306"
                    y2="118"
                    stroke={strokeColor}
                    strokeWidth="10"
                    strokeLinecap="round"
                  />
                </svg>
              ) : null}

              <p
                className={`relative z-10 text-center text-[11px] font-bold uppercase tracking-wider ${pal.cobaltText}`}
              >
                {reviewHeading}
              </p>

              <div className="relative z-10 flex-1 flex flex-col items-center justify-center gap-4 tabular-nums">
                <div className="text-center">
                  <p className={`text-5xl font-extrabold tracking-tight leading-none ${pal.primaryText}`}>
                    {report.workoutCount}
                  </p>
                  <p className={`text-xs font-semibold mt-1 ${pal.mutedText}`}>
                    {report.workoutCount === 1 ? 'Workout' : 'Workouts'}
                  </p>
                </div>

                <div className="w-full grid grid-cols-2 gap-3 text-center pt-1">
                  <div>
                    <p className={`text-xl font-bold tracking-tight ${pal.primaryText}`}>
                      {formatDurationHuman(report.totalDurationSec, false)}
                    </p>
                    <p className={`text-[11px] ${pal.mutedText}`}>Duration</p>
                  </div>
                  <div>
                    <p className={`text-xl font-bold tracking-tight truncate ${pal.primaryText}`}>
                      {formatCompactVolume(report.totalVolumeKg, unit)}
                    </p>
                    <p className={`text-[11px] ${pal.mutedText}`}>Volume</p>
                  </div>
                </div>

                <p className={`text-[11px] font-semibold text-center ${pal.emeraldText}`}>
                  {report.totalWorkingSets.toLocaleString('en-US')}{' '}
                  {report.totalWorkingSets === 1 ? 'set' : 'sets'} · {report.activeDates.length}{' '}
                  active {report.activeDates.length === 1 ? 'day' : 'days'}
                  {report.volumeDeltaPct != null && Number.isFinite(report.volumeDeltaPct)
                    ? ` · ${report.volumeDeltaPct >= 0 ? '+' : ''}${report.volumeDeltaPct}% vol`
                    : ''}
                </p>
              </div>
              <ShareCardFooter rightLabel={report.periodLabel} theme={cardTheme} />
            </div>
          );
        },
      },
      {
        id: 'activity-calendar',
        label: 'Activity Calendar',
        render: (cardTheme) => {
          const pal = getShareCardPalette(cardTheme);
          return (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="text-center space-y-0.5 pb-1.5 tabular-nums">
                <p className={`text-[10px] font-semibold uppercase tracking-wider ${pal.mutedText}`}>
                  {reviewHeading}
                </p>
                <p className={`text-2xl font-extrabold leading-tight ${pal.primaryText}`}>
                  {report.workoutCount}
                </p>
                <p className={`text-[11px] font-medium ${pal.mutedText}`}>
                  {report.workoutCount === 1 ? 'Workout' : 'Workouts'} {periodNoun} ·{' '}
                  {report.activeDates.length} active{' '}
                  {report.activeDates.length === 1 ? 'day' : 'days'}
                </p>
              </div>
              <div className="flex-1 min-h-0 flex items-center justify-center overflow-hidden pt-0.5 pb-1.5">
                <PeriodDotCalendar
                  periodKey={report.periodKey}
                  activeDates={report.activeDates}
                  theme={cardTheme}
                />
              </div>
              <ShareCardFooter rightLabel={report.periodLabel} theme={cardTheme} />
            </div>
          );
        },
      },
      {
        id: 'longest-streak',
        label: 'Longest Streak',
        render: (cardTheme) => {
          const pal = getShareCardPalette(cardTheme);
          return (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="text-center space-y-0.5">
                <p className={`text-[10px] font-semibold uppercase tracking-wider ${pal.mutedText}`}>
                  {reviewHeading}
                </p>
                <h3 className={`text-base font-bold ${pal.primaryText}`}>Your Longest Streak</h3>
              </div>
              <div className="flex-1 flex flex-col items-center justify-center gap-3 py-2 text-center">
                <StreakFlameBadge weeks={report.longestWeeklyStreak} theme={cardTheme} />
                <p className={`text-xs max-w-[240px] ${pal.mutedText}`}>
                  consistent {report.longestWeeklyStreak === 1 ? 'week' : 'weeks'} of training{' '}
                  {periodNoun}
                </p>
                <p className={`text-[11px] font-semibold tabular-nums ${pal.primaryText}`}>
                  {report.activeDates.length} active{' '}
                  {report.activeDates.length === 1 ? 'day' : 'days'} ·{' '}
                  {report.totalWorkingSets.toLocaleString('en-US')} working{' '}
                  {report.totalWorkingSets === 1 ? 'set' : 'sets'}
                </p>
              </div>
              <ShareCardFooter rightLabel={report.periodLabel} theme={cardTheme} />
            </div>
          );
        },
      },
      {
        id: 'muscle-focus',
        label: 'Muscles Trained',
        render: (cardTheme) => {
          const pal = getShareCardPalette(cardTheme);
          const barFill = cardTheme === 'light' ? 'bg-[#3B63E6]' : 'bg-[#6C8EFF]';
          return (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="text-center space-y-0.5">
                <p className={`text-[10px] font-semibold uppercase tracking-wider ${pal.mutedText}`}>
                  {reviewHeading}
                </p>
                <h3 className={`text-sm font-bold ${pal.primaryText}`}>Muscles Trained</h3>
              </div>
              <div className="flex-1 min-h-0 flex items-center justify-center overflow-hidden py-1">
                <BodyMap
                  mode="volume"
                  size="compact"
                  sex={bodyMapSex}
                  surfaceTheme={cardTheme}
                  values={normalizedMuscleMap}
                  className="max-w-[165px] [&>div]:h-36 sm:[&>div]:h-40"
                />
              </div>
              <div className="space-y-1 pb-1.5 tabular-nums shrink-0">
                {report.topMuscles.slice(0, 4).map((m) => (
                  <div key={m.slug} className="space-y-0.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className={`font-semibold truncate ${pal.primaryText}`}>
                        {MUSCLE_METADATA[m.slug].label}
                      </span>
                      <span className={`font-semibold shrink-0 ${pal.cobaltText}`}>
                        {m.sets} {m.sets === 1 ? 'set' : 'sets'}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-current/10 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${barFill}`}
                        style={{
                          width: `${Math.max(8, Math.round((m.sets / maxMuscleSets) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
              <ShareCardFooter rightLabel={report.periodLabel} theme={cardTheme} />
            </div>
          );
        },
      },
      {
        id: 'top-exercises',
        label: 'Top Exercises',
        render: (cardTheme) => {
          const pal = getShareCardPalette(cardTheme);
          const rankBadge =
            cardTheme === 'light' ? 'bg-[#3B63E6] text-white' : 'bg-[#6C8EFF] text-[#09090B]';
          return (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="space-y-0.5 pb-2.5">
                <p className={`text-[10px] font-bold uppercase tracking-wider ${pal.cobaltText}`}>
                  {reviewHeading}
                </p>
                <h3 className={`text-base font-bold ${pal.primaryText}`}>Most Trained Lifts</h3>
              </div>
              <div className="flex-1 space-y-1.5 overflow-hidden tabular-nums">
                {report.topExercises.length === 0 ? (
                  <p className={`text-xs ${pal.mutedText}`}>
                    No exercises logged in this period yet.
                  </p>
                ) : (
                  report.topExercises.slice(0, 5).map((ex, idx) => (
                    <div
                      key={ex.exerciseId}
                      className={`rounded-lg px-2.5 py-1.5 flex items-center gap-2 ${pal.subSurface}`}
                    >
                      <span
                        className={`w-5 h-5 rounded-full text-[10px] font-extrabold inline-flex items-center justify-center shrink-0 ${rankBadge}`}
                      >
                        {idx + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className={`text-xs font-semibold truncate ${pal.primaryText}`}>
                          {ex.name}
                        </p>
                        <p className={`text-[10px] ${pal.mutedText}`}>
                          {ex.sessions} {ex.sessions === 1 ? 'session' : 'sessions'} · {ex.sets}{' '}
                          {ex.sets === 1 ? 'set' : 'sets'}
                        </p>
                      </div>
                      <span className={`text-[11px] font-bold shrink-0 ${pal.primaryText}`}>
                        {formatCompactVolume(ex.volumeKg, unit)}
                      </span>
                    </div>
                  ))
                )}
              </div>
              <ShareCardFooter rightLabel={report.periodLabel} theme={cardTheme} />
            </div>
          );
        },
      },
      {
        id: 'period-prs',
        label: 'Personal Records',
        render: (cardTheme) => {
          const pal = getShareCardPalette(cardTheme);
          return (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="space-y-0.5 pb-2.5">
                <p
                  className={`text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1 ${pal.amberText}`}
                >
                  <Trophy className="w-3 h-3" aria-hidden="true" />
                  <span>{reviewHeading}</span>
                </p>
                <h3 className={`text-base font-bold ${pal.primaryText}`}>
                  Personal Records ({report.prs.length})
                </h3>
              </div>
              <div className="flex-1 space-y-1.5 overflow-hidden tabular-nums">
                {report.prs.length === 0 ? (
                  <p className={`text-xs ${pal.mutedText}`}>
                    No new PRs logged in this period yet.
                  </p>
                ) : (
                  report.prs.slice(0, 5).map((pr, idx) => {
                    const badgeLabel =
                      pr.kind === '1rm' ? '1RM' : pr.kind === 'session-volume' ? 'VOL' : 'RM';
                    const badgeBg =
                      pr.kind === '1rm'
                        ? cardTheme === 'light'
                          ? 'bg-[#926706] text-white'
                          : 'bg-[#E8C547] text-[#09090B]'
                        : pr.kind === 'session-volume'
                          ? cardTheme === 'light'
                            ? 'bg-[#3B63E6] text-white'
                            : 'bg-[#6C8EFF] text-[#09090B]'
                          : cardTheme === 'light'
                            ? 'bg-[#217A4B] text-white'
                            : 'bg-[#4CAF79] text-[#09090B]';
                    const detailTone =
                      pr.kind === '1rm'
                        ? pal.amberText
                        : pr.kind === 'session-volume'
                          ? pal.cobaltText
                          : pal.emeraldText;
                    return (
                      <div
                        key={`${pr.exerciseId}-${pr.kind}-${pr.workoutId}-${idx}`}
                        className={`rounded-lg px-2.5 py-1.5 flex items-center gap-2 ${pal.subSurface}`}
                      >
                        <span
                          className={`w-7 h-7 rounded-full text-[9px] font-extrabold inline-flex items-center justify-center shrink-0 ${badgeBg}`}
                        >
                          {badgeLabel}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className={`text-xs font-semibold truncate ${pal.primaryText}`}>
                            {pr.exerciseName}
                          </p>
                          <p className={`text-[11px] font-semibold truncate ${detailTone}`}>
                            {pr.detail}
                          </p>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
              <ShareCardFooter rightLabel={report.periodLabel} theme={cardTheme} />
            </div>
          );
        },
      },
    ];
  }, [report, unit, bodyMapSex, normalizedMuscleMap, reviewHeading]);

  const safeIndex = Math.max(0, Math.min(slides.length - 1, activeIndex));

  const handleCycleTheme = () => {
    triggerHaptic(6);
    setTheme((prev) => {
      const idx = THEME_ORDER.indexOf(prev);
      return THEME_ORDER[(idx + 1) % THEME_ORDER.length];
    });
  };

  const handleExport = async (useNativeShare: boolean) => {
    const activeSlide = slides[safeIndex];
    if (!activeSlide) return;
    setExporting(true);
    setExportError(null);
    try {
      const blob = await renderShareCardPng(activeSlide.id, report, unit, {
        background: theme,
        bodyMapSex,
      });
      const filename = `openlyft-${report.periodKey}-${activeSlide.id}.png`;

      if (
        useNativeShare &&
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof File !== 'undefined'
      ) {
        const file = new File([blob], filename, { type: 'image/png' });
        if (!navigator.canShare || navigator.canShare({ files: [file] })) {
          await navigator.share({ title: `openLyft · ${reviewHeading}`, files: [file] });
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

  const handleCopyText = async () => {
    if (typeof navigator === 'undefined' || typeof navigator.clipboard?.writeText !== 'function') {
      return;
    }
    const text = `${reviewHeading} — openLyft\n${report.workoutCount} ${report.workoutCount === 1 ? 'workout' : 'workouts'} · ${formatDurationHuman(report.totalDurationSec, false)} · ${formatWeight(report.totalVolumeKg, unit)} · ${report.totalWorkingSets} ${report.totalWorkingSets === 1 ? 'set' : 'sets'} · ${report.longestWeeklyStreak}w longest streak`;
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

  const skipMotion = isTestEnvironment();

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label="Share Report Cards"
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
        className="surface-elevated-sheet modal-viewport-sheet w-full sm:max-w-md max-h-[92dvh] rounded-t-2xl sm:rounded-xl p-4 sm:p-5 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-5 overflow-y-auto overflow-x-hidden overscroll-contain space-y-3.5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="grid grid-cols-[32px_minmax(0,1fr)_32px] items-center gap-2 min-h-[36px]">
          <span aria-hidden="true" />
          <h2 className="text-base font-bold text-foreground truncate text-center">
            {reviewHeading}
          </h2>
          <button
            type="button"
            aria-label="Close share cards"
            onClick={onClose}
            className="touch-target w-8 h-8 rounded-lg liquid-pill-glass inline-flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <ShareDeckShell
          slides={slides}
          activeIndex={safeIndex}
          onActiveIndexChange={setActiveIndex}
          theme={theme}
          onCycleTheme={handleCycleTheme}
          onShare={() => void handleExport(true)}
          onDownloadPng={() => void handleExport(false)}
          onCopyText={() => void handleCopyText()}
          copied={copied}
          exporting={exporting}
          exportError={exportError}
        />
      </motion.div>
    </motion.div>
  );
}
