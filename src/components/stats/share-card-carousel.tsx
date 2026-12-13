'use client';

import React, { useState } from 'react';
import { Download, Share2, Trophy, X } from 'lucide-react';
import { useDialogA11y } from '@/lib/a11y/use-dialog-a11y';
import {
  renderShareCardPng,
  type ShareCardBackground,
  type ShareSlideKind,
} from '@/lib/analytics/share-cards';
import { formatWeight, type WeightUnit } from '@/lib/units';
import type { MonthlyReport } from '@/lib/analytics/monthly-report';

const SLIDES: ReadonlyArray<{ id: ShareSlideKind; label: string }> = [
  { id: 'overview', label: 'Monthly Workouts' },
  { id: 'prs', label: 'Personal Records' },
  { id: 'calendar', label: 'Workout Days' },
];

const BACKGROUNDS: ReadonlyArray<{ id: ShareCardBackground; label: string }> = [
  { id: 'dark', label: 'Dark' },
  { id: 'light', label: 'Light' },
  { id: 'transparent', label: 'Transparent' },
];

function formatDurationCompact(sec: number): string {
  const safe = Math.max(0, Math.round(sec));
  const totalMins = Math.round(safe / 60);
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${m}m`;
}

function formatPreviewDelta(
  pct: number | null | undefined,
  isLightCard: boolean,
): { text: string; toneClass: string } {
  if (pct == null || !Number.isFinite(pct)) {
    return { text: '— vs prev', toneClass: 'opacity-60' };
  }
  if (pct > 0) {
    return { text: `+${pct}% vs prev`, toneClass: isLightCard ? 'text-[#217a4b]' : 'text-emerald' };
  }
  if (pct < 0) {
    return { text: `${pct}% vs prev`, toneClass: isLightCard ? 'text-[#c24127]' : 'text-coral' };
  }
  return { text: '0% vs prev', toneClass: 'opacity-65' };
}

export interface ShareCardCarouselProps {
  open: boolean;
  report: MonthlyReport;
  unit: WeightUnit;
  onClose: () => void;
}

export function ShareCardCarousel({
  open,
  report,
  unit,
  onClose,
}: ShareCardCarouselProps) {
  const [activeSlide, setActiveSlide] = useState<ShareSlideKind>('overview');
  const [background, setBackground] = useState<ShareCardBackground>('dark');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const dialogRef = useDialogA11y(open, onClose);

  if (!open) return null;

  const monthMatch = /^(\d{4})-(\d{2})$/.exec(report.periodKey);
  const daysInMonth = monthMatch
    ? new Date(Date.UTC(Number(monthMatch[1]), Number(monthMatch[2]), 0)).getUTCDate()
    : null;
  const monthStartOffset = monthMatch
    ? (new Date(Date.UTC(Number(monthMatch[1]), Number(monthMatch[2]) - 1, 1)).getUTCDay() + 6) % 7
    : 0;

  const activeDayNums = new Set(
    report.activeDates.map((iso) => Number(iso.slice(8, 10))).filter((n) => Number.isFinite(n)),
  );

  const activeCountByMonth = new Map<number, number>();
  for (const iso of report.activeDates) {
    const mIdx = Number(iso.slice(5, 7)) - 1;
    if (Number.isFinite(mIdx) && mIdx >= 0 && mIdx < 12) {
      activeCountByMonth.set(mIdx, (activeCountByMonth.get(mIdx) ?? 0) + 1);
    }
  }
  const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

  const handleExport = async (useNativeShare: boolean) => {
    setExporting(true);
    setExportError(null);
    try {
      const blob = await renderShareCardPng(activeSlide, report, unit, { background });
      const filename = `openlyft-${report.periodKey}-${activeSlide}.png`;

      if (
        useNativeShare &&
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof File !== 'undefined'
      ) {
        const file = new File([blob], filename, { type: 'image/png' });
        if (!navigator.canShare || navigator.canShare({ files: [file] })) {
          await navigator.share({ title: `openLyft · ${report.periodLabel}`, files: [file] });
          return;
        }
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      if (!isAbort) {
        setExportError(err instanceof Error ? err.message : 'Failed to export share card PNG.');
      }
    } finally {
      setExporting(false);
    }
  };

  const isLightCard = background === 'light';
  const tileSurfaceClass = isLightCard ? 'bg-slate-900/5 border border-slate-900/8' : 'bg-white/10';
  const inactiveCellClass =
    isLightCard ? 'bg-slate-900/10 text-slate-600' : 'bg-white/10 opacity-55';
  const accentCobaltClass = isLightCard ? 'text-[#3f5fd6]' : 'text-cobalt';
  const accentAmberClass = isLightCard ? 'text-[#926706]' : 'text-amber';
  const accentEmeraldClass = isLightCard ? 'text-[#217a4b]' : 'text-emerald';
  const activeDayClass = isLightCard ? 'bg-[#4f6fe6] text-white' : 'bg-cobalt text-[#09090b]';
  const overviewCards = [
    {
      label: 'WORKOUTS',
      value: String(report.workoutCount),
      delta: formatPreviewDelta(report.workoutsDeltaPct, isLightCard),
    },
    {
      label: 'DURATION',
      value: formatDurationCompact(report.totalDurationSec),
      delta: formatPreviewDelta(report.durationDeltaPct, isLightCard),
    },
    {
      label: 'VOLUME',
      value: formatWeight(report.totalVolumeKg, unit),
      delta: formatPreviewDelta(report.volumeDeltaPct, isLightCard),
    },
    {
      label: 'SETS',
      value: String(report.totalWorkingSets),
      delta: formatPreviewDelta(report.setsDeltaPct, isLightCard),
    },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Share Report Cards"
      className="modal-viewport-overlay fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[var(--surface-scrim)]"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="surface-elevated-sheet w-full sm:max-w-md rounded-t-2xl sm:rounded-xl p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-foreground">Share Report Card</h2>
          <button
            type="button"
            aria-label="Close share cards"
            onClick={onClose}
            className="touch-target w-9 h-9 rounded-lg liquid-pill-glass inline-flex items-center justify-center"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1 rounded-lg p-1 bg-surface-sub border border-border">
          {SLIDES.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setActiveSlide(s.id)}
              className={`touch-target px-2 py-1.5 rounded-md text-[11px] leading-tight font-medium text-center transition-colors ${
                activeSlide === s.id
                  ? 'bg-surface-elevated text-foreground font-semibold'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-muted-foreground font-medium">Background</span>
          <div role="group" aria-label="Share card background" className="inline-flex rounded-lg p-0.5 bg-surface-sub border border-border gap-0.5">
            {BACKGROUNDS.map((bg) => (
              <button
                key={bg.id}
                type="button"
                aria-pressed={background === bg.id}
                onClick={() => setBackground(bg.id)}
                className={`touch-target px-2.5 py-1 rounded-md text-[11px] font-medium ${
                  background === bg.id ? 'bg-surface-elevated text-foreground font-semibold' : 'text-muted-foreground'
                }`}
              >
                {bg.label}
              </button>
            ))}
          </div>
        </div>

        {/* Live Card Preview */}
        <div
          className={`rounded-xl p-5 border space-y-3 min-h-[240px] flex flex-col justify-between ${
            background === 'light'
              ? 'bg-[#f6f7f9] text-[#09090b] border-slate-200'
              : background === 'transparent'
                ? 'bg-zinc-900/75 text-white border-dashed border-white/30'
                : 'bg-[#09090b] text-white border-white/10'
          }`}
        >
          <div className="space-y-1">
            <p className={`text-[11px] font-semibold tracking-widest uppercase ${accentCobaltClass}`}>
              openLyft Training Report
            </p>
            <h3 className="text-xl font-bold">{report.periodLabel}</h3>
          </div>

          {activeSlide === 'overview' ? (
            <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
              {overviewCards.map((c) => (
                <div key={c.label} className={`rounded-xl ${tileSurfaceClass} p-2.5 space-y-0.5`}>
                  <p className="opacity-70 text-[11px]">{c.label}</p>
                  <p className="text-lg font-bold">{c.value}</p>
                  <p className={`text-[10px] font-semibold ${c.delta.toneClass}`}>{c.delta.text}</p>
                </div>
              ))}
            </div>
          ) : activeSlide === 'prs' ? (
            <div className="space-y-1.5 text-xs">
              {report.prs.length === 0 ? (
                <p className="opacity-70">No new PRs logged in this period yet.</p>
              ) : (
                report.prs.slice(0, 5).map((pr) => (
                  <div
                    key={`${pr.exerciseId}-${pr.kind}-${pr.workoutId}`}
                    className={`flex items-center gap-1.5 truncate rounded-lg ${tileSurfaceClass} px-2.5 py-1.5`}
                  >
                    <Trophy className={`w-3.5 h-3.5 shrink-0 ${accentAmberClass}`} aria-hidden="true" />
                    <span className="font-semibold truncate">{pr.exerciseName}</span>
                    <span className={`font-medium shrink-0 ${accentAmberClass}`}>· {pr.detail}</span>
                  </div>
                ))
              )}
            </div>
          ) : (
            <div className="space-y-2 tabular-nums">
              <div className="flex items-baseline justify-between">
                <p className="text-lg font-bold">
                  {report.activeDates.length} active {report.activeDates.length === 1 ? 'day' : 'days'}
                </p>
                <p className={`text-xs font-medium ${accentEmeraldClass}`}>
                  {report.longestWeeklyStreak}w streak
                </p>
              </div>
              {daysInMonth !== null ? (
                <div className="space-y-1">
                  <div className="grid grid-cols-7 gap-1 text-center text-[9px] font-semibold opacity-65">
                    {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((wd, idx) => (
                      <span key={idx}>{wd}</span>
                    ))}
                  </div>
                  <div className="grid grid-cols-7 gap-1">
                    {Array.from({ length: monthStartOffset }, (_, i) => (
                      <span key={`pad-${i}`} aria-hidden="true" className="h-5" />
                    ))}
                    {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((day) => (
                      <span
                        key={day}
                        className={`h-5 rounded text-[10px] font-semibold flex items-center justify-center ${
                          activeDayNums.has(day) ? activeDayClass : inactiveCellClass
                        }`}
                      >
                        {day}
                      </span>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-4 gap-1.5">
                  {SHORT_MONTHS.map((label, idx) => {
                    const count = activeCountByMonth.get(idx) ?? 0;
                    return (
                      <div
                        key={label}
                        className={`rounded-lg px-2 py-1 text-[10px] flex items-center justify-between ${
                          count > 0 ? `${activeDayClass} font-semibold` : inactiveCellClass
                        }`}
                      >
                        <span>{label}</span>
                        <span>{count}d</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <p className="text-[11px] opacity-65">openLyft · Offline-First Gym Tracker</p>
        </div>

        {exportError ? (
          <p role="alert" className="text-xs text-coral">
            {exportError}
          </p>
        ) : null}

        <div className="flex gap-2">
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleExport(false)}
            className="touch-target flex-1 py-2.5 rounded-lg liquid-pill-glass text-xs font-semibold inline-flex items-center justify-center gap-1.5"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>Download PNG</span>
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleExport(true)}
            className="touch-target flex-1 py-2.5 rounded-lg liquid-pill-primary text-xs font-semibold inline-flex items-center justify-center gap-1.5"
          >
            <Share2 className="w-4 h-4" aria-hidden="true" />
            <span>Share</span>
          </button>
        </div>
      </div>
    </div>
  );
}
