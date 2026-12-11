'use client';

import React, { useEffect, useState } from 'react';
import { Download, Share2, X } from 'lucide-react';
import {
  renderShareCardPng,
  type ShareSlideKind,
} from '@/lib/analytics/share-cards';
import { MUSCLE_METADATA } from '@/lib/muscles/muscles';
import { formatWeight, type WeightUnit } from '@/lib/units';
import type { MonthlyReport } from '@/lib/analytics/monthly-report';

const SLIDES: ReadonlyArray<{ id: ShareSlideKind; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'muscles', label: 'Muscles' },
  { id: 'prs', label: 'PRs' },
  { id: 'calendar', label: 'Consistency' },
];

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
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleExport = async (useNativeShare: boolean) => {
    setExporting(true);
    try {
      const blob = await renderShareCardPng(activeSlide, report, unit);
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
    } catch {
      // Ignore user-cancelled share sheet
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Share Report Cards"
      className="modal-viewport-overlay fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60"
      onClick={onClose}
    >
      <div
        className="surface-elevated-sheet w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-foreground">Share Report Card</h2>
          <button
            type="button"
            aria-label="Close share cards"
            onClick={onClose}
            className="touch-target w-9 h-9 rounded-full liquid-pill-glass inline-flex items-center justify-center"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex gap-1.5 overflow-x-auto">
          {SLIDES.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setActiveSlide(s.id)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium shrink-0 ${
                activeSlide === s.id ? 'liquid-pill-primary' : 'liquid-pill-glass text-muted-foreground'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        {/* Live Card Preview */}
        <div className="rounded-3xl bg-[#1e2229] text-white p-5 border border-white/10 space-y-3 min-h-[220px] flex flex-col justify-between">
          <div className="space-y-1">
            <p className="text-[10px] font-semibold tracking-widest text-cobalt uppercase">
              openLyft Training Report
            </p>
            <h3 className="text-xl font-bold">{report.periodLabel}</h3>
          </div>

          {activeSlide === 'overview' ? (
            <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
              <div className="rounded-xl bg-white/5 p-2.5">
                <p className="text-neutral-400 text-[10px]">WORKOUTS</p>
                <p className="text-lg font-bold">{report.workoutCount}</p>
              </div>
              <div className="rounded-xl bg-white/5 p-2.5">
                <p className="text-neutral-400 text-[10px]">VOLUME</p>
                <p className="text-lg font-bold">{formatWeight(report.totalVolumeKg, unit)}</p>
              </div>
              <div className="col-span-2 text-[11px] text-emerald font-medium">
                {report.volumeComparison}
              </div>
            </div>
          ) : activeSlide === 'muscles' ? (
            <div className="space-y-1.5 text-xs">
              {report.topMuscles.slice(0, 4).map((m) => (
                <div key={m.slug} className="flex justify-between tabular-nums">
                  <span>{MUSCLE_METADATA[m.slug].label}</span>
                  <span className="text-cobalt font-semibold">{m.sets} sets</span>
                </div>
              ))}
            </div>
          ) : activeSlide === 'prs' ? (
            <div className="space-y-1.5 text-xs">
              {report.prs.length === 0 ? (
                <p className="text-neutral-400">No new PRs logged in this period yet.</p>
              ) : (
                report.prs.slice(0, 4).map((pr) => (
                  <div key={`${pr.exerciseId}-${pr.kind}`} className="truncate">
                    <span className="font-semibold">{pr.exerciseName}</span>{' '}
                    <span className="text-emerald">· {pr.detail}</span>
                  </div>
                ))
              )}
            </div>
          ) : (
            <div className="space-y-1 tabular-nums">
              <p className="text-3xl font-bold">{report.activeDates.length} active days</p>
              <p className="text-xs text-emerald font-medium">
                {report.longestWeeklyStreak}-week consistency streak
              </p>
            </div>
          )}

          <p className="text-[10px] text-neutral-500">openLyft · Offline-First Gym Tracker</p>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleExport(false)}
            className="touch-target flex-1 py-2.5 rounded-full liquid-pill-glass text-xs font-semibold inline-flex items-center justify-center gap-1.5"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>Download PNG</span>
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleExport(true)}
            className="touch-target flex-1 py-2.5 rounded-full liquid-pill-primary text-xs font-semibold inline-flex items-center justify-center gap-1.5"
          >
            <Share2 className="w-4 h-4" aria-hidden="true" />
            <span>Share</span>
          </button>
        </div>
      </div>
    </div>
  );
}
