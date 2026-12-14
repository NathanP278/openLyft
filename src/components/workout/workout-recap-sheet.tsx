'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  Copy,
  Download,
  Flame,
  Share2,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import { useDialogA11y } from '@/lib/a11y/use-dialog-a11y';
import {
  DURATION_EXIT,
  EASE_EXPRESSIVE,
  SPRING_SHEET,
  isTestEnvironment,
  triggerHaptic,
} from '@/lib/motion';
import { MUSCLE_METADATA } from '@/lib/muscles/muscles';
import { formatWeight, type WeightUnit } from '@/lib/units';
import { BodyMap } from '@/components/muscles/body-map';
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
  onDone: () => void;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, radius);
  } else {
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }
}

function renderShareCardCanvas(
  session: WorkoutSession,
  recap: WorkoutRecapData,
  unit: WeightUnit,
  cardTheme: 'dark' | 'light',
): string | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const dark = cardTheme === 'dark';
  const brandBlue = dark ? '#3B82F6' : '#2563EB';
  ctx.fillStyle = dark ? '#0F1115' : '#F8FAFC';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Outer card frame
  ctx.fillStyle = dark ? '#161920' : '#FFFFFF';
  ctx.strokeStyle = dark ? '#262B36' : '#E2E8F0';
  ctx.lineWidth = 3;
  drawRoundedRect(ctx, 64, 64, 952, 1222, 32);
  ctx.fill();
  ctx.stroke();

  // Brand header
  ctx.fillStyle = brandBlue;
  ctx.font = '700 32px Inter, system-ui, sans-serif';
  ctx.fillText('openLyft', 120, 150, 420);

  ctx.fillStyle = dark ? '#94A3B8' : '#64748B';
  ctx.font = '500 28px Inter, system-ui, sans-serif';
  ctx.fillText(session.date, 800, 150, 180);

  // Title & milestone
  ctx.fillStyle = dark ? '#F8FAFC' : '#0F172A';
  ctx.font = '700 62px Inter, system-ui, sans-serif';
  ctx.fillText(session.name.slice(0, 32), 120, 270, 840);

  ctx.fillStyle = brandBlue;
  ctx.font = '600 34px Inter, system-ui, sans-serif';
  ctx.fillText(
    `Workout #${recap.workoutNumber}  ·  ${recap.streak.activeWeeklyStreak}-week streak`,
    120,
    330,
    840,
  );

  // KPI grid
  const kpis = [
    { label: 'DURATION', value: `${Math.max(1, Math.round(recap.kpis.durationSec / 60))}m` },
    { label: 'VOLUME', value: formatWeight(recap.kpis.volumeKg, unit) },
    { label: 'WORKING SETS', value: String(recap.kpis.workingSets) },
    { label: 'NEW PRs', value: String(recap.kpis.prCount) },
  ];

  kpis.forEach((item, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = 120 + col * 430;
    const y = 410 + row * 180;
    ctx.fillStyle = dark ? '#1D222B' : '#F1F5F9';
    drawRoundedRect(ctx, x, y, 400, 150, 20);
    ctx.fill();

    ctx.fillStyle = dark ? '#94A3B8' : '#64748B';
    ctx.font = '600 22px Inter, system-ui, sans-serif';
    ctx.fillText(item.label, x + 28, y + 52, 344);

    ctx.fillStyle = dark ? '#F8FAFC' : '#0F172A';
    ctx.font = '700 46px Inter, system-ui, sans-serif';
    ctx.fillText(item.value, x + 28, y + 114, 344);
  });

  // PR Highlights
  if (recap.prs.length > 0) {
    ctx.fillStyle = dark ? '#F59E0B' : '#926706';
    ctx.font = '700 26px Inter, system-ui, sans-serif';
    ctx.fillText('PR HIGHLIGHTS', 120, 845, 840);

    recap.prs.slice(0, 4).forEach((pr, idx) => {
      const y = 900 + idx * 74;
      ctx.fillStyle = dark ? '#F8FAFC' : '#0F172A';
      ctx.font = '600 28px Inter, system-ui, sans-serif';
      ctx.fillText(pr.exerciseName.slice(0, 34), 120, y, 840);

      ctx.fillStyle = dark ? '#F59E0B' : '#926706';
      ctx.font = '600 26px Inter, system-ui, sans-serif';
      ctx.fillText(`${pr.valueLabel} (${pr.deltaLabel})`, 120, y + 34, 840);
    });
  }

  return canvas.toDataURL('image/png');
}

export function WorkoutRecapSheet({
  open,
  session,
  recap,
  unit,
  bodyMapSex,
  isReopened = false,
  onDone,
}: WorkoutRecapSheetProps) {
  const [showShare, setShowShare] = useState(false);
  const [shareTheme, setShareTheme] = useState<'dark' | 'light'>('dark');
  const [copied, setCopied] = useState(false);
  const copiedTimerRef = useRef<number | null>(null);
  const shareCardRef = useRef<HTMLDivElement | null>(null);
  const dialogRef = useDialogA11y(open && Boolean(session && recap), onDone);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!showShare) return;
    const rafId = window.requestAnimationFrame(() => {
      shareCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [showShare]);

  const normalizedMuscleMap = useMemo(() => {
    if (!recap) return {};
    const entries = Object.entries(recap.muscleSets) as Array<[MuscleSlug, number]>;
    const maxVal = entries.reduce((m, [, v]) => Math.max(m, v ?? 0), 0);
    if (maxVal <= 0) return {};
    const result: Partial<Record<MuscleSlug, number>> = {};
    for (const [slug, val] of entries) {
      result[slug] = Math.min(1, (val ?? 0) / maxVal);
    }
    return result;
  }, [recap]);

  const topMuscles = useMemo(() => {
    if (!recap) return [];
    return (Object.entries(recap.muscleSets) as Array<[MuscleSlug, number]>)
      .filter(([, v]) => (v ?? 0) > 0)
      .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))
      .slice(0, 5);
  }, [recap]);

  const isVisible = Boolean(open && session && recap);

  const durationMin = recap ? Math.max(1, Math.round(recap.kpis.durationSec / 60)) : 1;
  const milestoneSpan = recap ? Math.max(1, recap.nextMilestone - recap.prevMilestone) : 1;
  const milestoneProgressPct = !recap
    ? 0
    : recap.isMilestoneHit
      ? 100
      : Math.min(100, Math.max(6, Math.round(((recap.workoutNumber - recap.prevMilestone) / milestoneSpan) * 100)));
  const remainingToMilestone = recap ? Math.max(0, recap.nextMilestone - recap.workoutNumber) : 0;

  const handleCopySummary = async () => {
    if (!session || !recap) return;
    const prLines =
      recap.prs.length > 0
        ? `\nPRs:\n${recap.prs.map((p) => `- ${p.exerciseName}: ${p.valueLabel} (${p.deltaLabel})`).join('\n')}`
        : '';
    const text = `${session.name} (${session.date})\nWorkout #${recap.workoutNumber} · ${durationMin}m · ${recap.kpis.workingSets} ${recap.kpis.workingSets === 1 ? 'set' : 'sets'} · ${formatWeight(recap.kpis.volumeKg, unit)}${prLines}`;
    try {
      await navigator.clipboard?.writeText(text);
      setCopied(true);
      triggerHaptic(8);
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable in insecure contexts
    }
  };

  const handleDownloadPng = () => {
    if (!session || !recap) return;
    const url = renderShareCardCanvas(session, recap, unit, shareTheme);
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = `openlyft-${session.date}-${session.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
    a.click();
    triggerHaptic(10);
  };

  const handleClose = () => {
    setShowShare(false);
    setCopied(false);
    onDone();
  };

  return (
    <AnimatePresence>
      {isVisible && session && recap ? (
      <motion.div
        key={session.id}
        role="dialog"
        aria-modal="true"
        aria-label={isReopened ? 'Workout Updated' : 'Workout Complete'}
        initial={isTestEnvironment() ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={isTestEnvironment() ? undefined : { opacity: 0 }}
        transition={{ duration: DURATION_EXIT, ease: EASE_EXPRESSIVE }}
        className="modal-viewport-overlay fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[var(--surface-scrim)]"
      >
        <motion.div
          ref={dialogRef}
          tabIndex={-1}
          initial={isTestEnvironment() ? false : { opacity: 0, y: 28, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={isTestEnvironment() ? undefined : { opacity: 0, y: 18, scale: 0.97 }}
          transition={SPRING_SHEET}
          className="surface-elevated-sheet modal-viewport-sheet w-full sm:max-w-lg max-h-[90dvh] rounded-t-2xl sm:rounded-xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-5 overflow-y-auto overscroll-contain space-y-4"
        >
          {/* Celebration / Updated Header */}
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <span
                className={`w-11 h-11 rounded-xl inline-flex items-center justify-center shrink-0 border ${
                  isReopened
                    ? 'bg-cobalt/12 border-cobalt/30 text-cobalt'
                    : recap.isMilestoneHit
                      ? 'bg-amber/15 border-amber/40 text-amber'
                      : 'bg-emerald/15 border-emerald/35 text-emerald'
                }`}
              >
                {isReopened ? (
                  <Check className="w-5 h-5" aria-hidden="true" />
                ) : recap.isMilestoneHit ? (
                  <Trophy className="w-5 h-5" aria-hidden="true" />
                ) : (
                  <Sparkles className="w-5 h-5" aria-hidden="true" />
                )}
              </span>
              <div className="min-w-0">
                <h2 className="text-base font-bold text-foreground truncate">
                  {isReopened ? 'Workout Updated' : `Workout #${recap.workoutNumber} Complete`}
                </h2>
                <p className="text-xs text-muted-foreground truncate">
                  {session.name} · {session.date}
                </p>
              </div>
            </div>
            <button
              type="button"
              aria-label="Close recap"
              onClick={handleClose}
              className="touch-target w-9 h-9 rounded-lg liquid-pill-glass inline-flex items-center justify-center shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {/* Streak & Milestone Progress */}
          <div className="rounded-xl border border-border bg-surface-sub p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald">
                <Flame className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{recap.streak.activeWeeklyStreak}-week streak</span>
              </span>
              <span className="text-muted-foreground font-medium">
                {recap.streak.thisWeekDays}/{recap.streak.weeklyGoalDays} this week
                {recap.streak.goalMetThisWeek ? ' · Goal met' : ''}
              </span>
            </div>

            {!isReopened ? (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] tabular-nums">
                  <span className="text-muted-foreground">
                    {recap.isMilestoneHit
                      ? `Milestone reached: #${recap.workoutNumber}`
                      : `Next milestone`}
                  </span>
                  <span className="font-semibold text-foreground">
                    {recap.isMilestoneHit
                      ? `Next: #${recap.nextMilestone}`
                      : `${remainingToMilestone} to #${recap.nextMilestone}`}
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-surface-elevated overflow-hidden">
                  <div
                    className="h-full rounded-full bg-cobalt transition-all duration-300"
                    style={{ width: `${milestoneProgressPct}%` }}
                  />
                </div>
              </div>
            ) : null}
          </div>

          {/* 4-KPI Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-border rounded-xl border border-border bg-surface-sub overflow-hidden">
            <div className="p-3 text-center">
              <p className="text-[11px] text-muted-foreground">Duration</p>
              <p className="text-sm font-bold tabular-nums text-foreground">{durationMin}m</p>
            </div>
            <div className="p-3 text-center">
              <p className="text-[11px] text-muted-foreground">Volume</p>
              <p className="text-sm font-bold tabular-nums text-foreground">
                {formatWeight(recap.kpis.volumeKg, unit)}
              </p>
            </div>
            <div className="p-3 text-center">
              <p className="text-[11px] text-muted-foreground">Sets</p>
              <p className="text-sm font-bold tabular-nums text-foreground">
                {recap.kpis.workingSets}
              </p>
            </div>
            <div className="p-3 text-center">
              <p className="text-[11px] text-muted-foreground">PRs</p>
              <p
                className={`text-sm font-bold tabular-nums ${
                  recap.kpis.prCount > 0 ? 'text-amber' : 'text-foreground'
                }`}
              >
                {recap.kpis.prCount}
              </p>
            </div>
          </div>

          {/* Itemized PR Highlights */}
          {recap.prs.length > 0 ? (
            <div className="rounded-xl border border-amber/30 bg-amber/8 p-3.5 space-y-2">
              <p className="text-xs font-semibold text-amber inline-flex items-center gap-1.5">
                <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {recap.prs.length} New {recap.prs.length === 1 ? 'PR' : 'PRs'}
                </span>
              </p>
              <ul className="space-y-1.5">
                {recap.prs.map((pr) => (
                  <li
                    key={`${pr.exerciseId}-${pr.kind}`}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="font-medium text-foreground truncate">{pr.exerciseName}</span>
                    <span className="tabular-nums text-right shrink-0">
                      <span className="text-foreground font-semibold">{pr.valueLabel}</span>{' '}
                      <span className="text-amber font-semibold">{pr.deltaLabel}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {/* Session Muscles Trained */}
          {topMuscles.length > 0 ? (
            <div className="rounded-xl border border-border bg-surface-sub p-3.5 space-y-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Muscles Trained
              </p>
              <div className="w-full max-w-[240px] mx-auto">
                <BodyMap
                  mode="volume"
                  size="compact"
                  sex={bodyMapSex}
                  values={normalizedMuscleMap}
                />
              </div>
              <div className="flex flex-wrap justify-center gap-1.5">
                {topMuscles.map(([slug, sets]) => (
                  <span
                    key={slug}
                    className="px-2 py-0.5 rounded-md bg-surface-elevated border border-border text-[11px] font-medium text-foreground tabular-nums"
                  >
                    {MUSCLE_METADATA[slug].label} · {sets}
                  </span>
                ))}
              </div>
            </div>
          ) : null}

          {/* Expandable Share Card Panel */}
          {showShare ? (
            <div
              ref={shareCardRef}
              className="rounded-xl border border-border bg-surface-sub p-3.5 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">Workout Share Card</span>
                <div className="inline-flex rounded-lg p-0.5 bg-surface-elevated border border-border gap-0.5">
                  {(['dark', 'light'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      aria-pressed={shareTheme === t}
                      onClick={() => setShareTheme(t)}
                      className={`h-7 px-2.5 rounded-md text-[11px] font-medium capitalize ${
                        shareTheme === t
                          ? 'bg-cobalt text-primary-foreground font-semibold'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <div
                className={`rounded-xl p-4 border space-y-2 ${
                  shareTheme === 'dark'
                    ? 'bg-[#161920] border-[#262B36] text-[#F8FAFC]'
                    : 'bg-[#FFFFFF] border-[#E2E8F0] text-[#0F172A]'
                }`}
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span
                    className={`font-bold ${
                      shareTheme === 'dark' ? 'text-[#3B82F6]' : 'text-[#2563EB]'
                    }`}
                  >
                    openLyft
                  </span>
                  <span className="opacity-70 tabular-nums">{session.date}</span>
                </div>
                <p className="text-sm font-bold truncate">{session.name}</p>
                <p className="text-xs opacity-80 tabular-nums">
                  Workout #{recap.workoutNumber} · {durationMin}m · {recap.kpis.workingSets}{' '}
                  {recap.kpis.workingSets === 1 ? 'set' : 'sets'} ·{' '}
                  {formatWeight(recap.kpis.volumeKg, unit)}
                </p>
                {recap.prs.length > 0 ? (
                  <p
                    className={`text-[11px] font-semibold ${
                      shareTheme === 'dark' ? 'text-[#F59E0B]' : 'text-[#926706]'
                    }`}
                  >
                    ★ {recap.prs.length} New {recap.prs.length === 1 ? 'PR' : 'PRs'}:{' '}
                    {recap.prs.slice(0, 2).map((p) => p.exerciseName).join(', ')}
                  </p>
                ) : null}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleDownloadPng}
                  className="touch-target h-9 px-3 rounded-lg liquid-pill-primary text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Download PNG</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopySummary()}
                  className="touch-target h-9 px-3 rounded-lg liquid-pill-glass text-xs font-medium text-foreground inline-flex items-center justify-center gap-1.5"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{copied ? 'Copied' : 'Copy Summary'}</span>
                </button>
              </div>
            </div>
          ) : null}

          {/* Footer Actions */}
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              aria-expanded={showShare}
              onClick={() => setShowShare((v) => !v)}
              className="touch-target h-10 px-3.5 rounded-lg liquid-pill-glass text-xs font-semibold text-foreground inline-flex items-center justify-center gap-1.5 shrink-0"
            >
              <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Share Card</span>
            </button>
            <button
              type="button"
              onClick={handleClose}
              className="touch-target flex-1 h-10 px-4 rounded-lg liquid-pill-primary text-sm font-semibold"
            >
              Done
            </button>
          </div>
        </motion.div>
      </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
