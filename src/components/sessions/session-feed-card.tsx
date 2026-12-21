'use client';

import React, { useMemo } from 'react';
import {
  ChevronRight,
  Edit3,
  Link2,
  MapPin,
  Repeat,
  Share2,
  Trash2,
  Trophy,
} from 'lucide-react';
import { BodyMap } from '@/components/muscles/body-map';
import { ExerciseArt } from '@/components/exercises/exercise-art';
import { computeWorkingVolumeKg, countWorkingSets } from '@/lib/workout/training-days';
import { formatWeight, type WeightUnit } from '@/lib/units';
import { triggerHaptic } from '@/lib/motion';
import type { MuscleSetDistribution } from '@/lib/muscles/distribution';
import type { ExercisePreviewRow, SessionPrSummary } from '@/lib/sessions/session-metrics';
import type { WorkoutSession } from '@/types/workout';

export interface SessionFeedCardProps {
  session: WorkoutSession;
  distribution: MuscleSetDistribution;
  prSummary?: SessionPrSummary;
  volumeDelta: { pct: number; previousDate: string } | null;
  previewRows: ExercisePreviewRow[];
  photoUrlByExerciseId?: Map<string, string | null | undefined>;
  gymName?: string | null;
  unit: WeightUnit;
  bodyMapSex: 'male' | 'female';
  onSelect: (session: WorkoutSession) => void;
  onRepeat: (session: WorkoutSession) => void;
  onShareRecap: (session: WorkoutSession) => void;
  onEdit: (session: WorkoutSession) => void;
  onDelete: (session: WorkoutSession) => void;
}

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

function formatSessionDateTime(dateIso: string, startedAt: number): string {
  const parts = dateIso.split('-').map(Number);
  const dateLabel =
    parts.length === 3 && parts.every((n) => Number.isFinite(n))
      ? `${MONTH_SHORT[parts[1] - 1] ?? ''} ${parts[2]}, ${parts[0]}`.trim()
      : dateIso;

  if (!Number.isFinite(startedAt) || startedAt <= 0) return dateLabel;
  try {
    const timeLabel = new Date(startedAt).toLocaleTimeString(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    });
    return `${dateLabel} · ${timeLabel}`;
  } catch {
    return dateLabel;
  }
}

function formatDuration(sec: number): string {
  const safe = Math.max(0, Math.round(sec));
  const totalMins = Math.round(safe / 60);
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${Math.max(1, m)}m`;
}

export function SessionFeedCard({
  session,
  distribution,
  prSummary,
  volumeDelta,
  previewRows,
  photoUrlByExerciseId,
  gymName,
  unit,
  bodyMapSex,
  onSelect,
  onRepeat,
  onShareRecap,
  onEdit,
  onDelete,
}: SessionFeedCardProps) {
  const workingSets = useMemo(() => countWorkingSets(session), [session]);
  const volumeKg = useMemo(() => computeWorkingVolumeKg(session), [session]);
  const prCount = prSummary?.count ?? 0;

  const muscleBars = useMemo(() => {
    const total = distribution.rows.reduce((sum, r) => sum + r.sets, 0);
    if (total <= 0) return [];
    return distribution.rows.slice(0, 3).map((row) => ({
      slug: row.slug,
      label: row.label,
      pct: Math.max(1, Math.round((row.sets / total) * 100)),
    }));
  }, [distribution.rows]);

  const extraMuscleCount = Math.max(0, distribution.rows.length - 3);
  const visibleExercises = previewRows.slice(0, 4);
  const hasMoreExercises = previewRows.length > 4;
  const dateTimeLabel = formatSessionDateTime(session.date, session.startedAt);
  const trimmedNote = session.note?.trim() ?? '';

  return (
    <article
      data-testid="session-feed-card"
      className="surface-glass-card rounded-xl overflow-hidden flex flex-col"
    >
      {/* Card Body — stretched-link button inside <h2> keeps full semantic structure */}
      <div className="relative p-4 sm:p-5 space-y-4 hover:bg-surface-elevated/35 transition-colors cursor-pointer">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <h2 className="text-base sm:text-lg font-bold tracking-tight text-foreground min-w-0">
              <button
                type="button"
                aria-label={`View ${session.name} details`}
                onClick={() => {
                  triggerHaptic(6);
                  onSelect(session);
                }}
                className="block max-w-full text-left focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring after:content-[''] after:absolute after:inset-0 after:rounded-t-xl cursor-pointer"
              >
                <span className="block truncate">{session.name}</span>
              </button>
            </h2>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground tabular-nums">
              <span>{dateTimeLabel}</span>
              {gymName ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-surface-sub border border-border px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                  <MapPin className="w-2.5 h-2.5 text-cobalt" aria-hidden="true" />
                  <span className="truncate max-w-[140px]">{gymName}</span>
                </span>
              ) : null}
              {session.isDeload ? (
                <span className="inline-flex items-center rounded-full bg-violet/15 border border-violet/30 px-2 py-0.5 text-[10px] font-semibold text-violet">
                  Deload
                </span>
              ) : null}
            </div>
          </div>

          {volumeDelta !== null ? (
            <span
              data-testid="volume-delta-pill"
              className={`shrink-0 inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold tabular-nums border ${
                volumeDelta.pct > 0
                  ? 'bg-emerald/15 border-emerald/30 text-emerald'
                  : 'bg-surface-sub border-border text-muted-foreground'
              }`}
            >
              {volumeDelta.pct > 0 ? `+${volumeDelta.pct}% vol` : `${volumeDelta.pct}% vol`}
            </span>
          ) : null}
        </div>

        {/* 4-Metric KPI Strip */}
        <div className="grid grid-cols-4 divide-x divide-border rounded-xl border border-border bg-surface-sub/80 tabular-nums overflow-hidden">
          <div className="px-2 py-2.5 text-center">
            <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
              Duration
            </p>
            <p className="text-xs sm:text-sm font-bold text-foreground mt-0.5 truncate">
              {formatDuration(session.durationSec)}
            </p>
          </div>
          <div className="px-2 py-2.5 text-center">
            <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
              Volume
            </p>
            <p className="text-xs sm:text-sm font-bold text-foreground mt-0.5 truncate">
              {formatWeight(volumeKg, unit)}
            </p>
          </div>
          <div className="px-2 py-2.5 text-center">
            <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
              Sets
            </p>
            <p className="text-xs sm:text-sm font-bold text-foreground mt-0.5">
              {workingSets}
            </p>
          </div>
          <div className="px-2 py-2.5 text-center">
            <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
              PRs
            </p>
            <p
              className={`text-xs sm:text-sm font-bold mt-0.5 inline-flex items-center justify-center gap-1 ${
                prCount > 0 ? 'text-amber' : 'text-foreground'
              }`}
            >
              {prCount > 0 ? (
                <Trophy className="w-3 h-3 shrink-0" aria-hidden="true" />
              ) : null}
              <span>{prCount}</span>
            </p>
          </div>
        </div>

        {/* 22-Muscle Granular Split + Compact Body Map */}
        {muscleBars.length > 0 ? (
          <div className="flex items-center justify-between gap-4 rounded-xl border border-border/70 bg-surface-sub/45 px-3.5 py-2.5">
            <div className="flex-1 min-w-0 space-y-2">
              {muscleBars.map((bar) => (
                <div
                  key={bar.slug}
                  data-testid="feed-muscle-bar"
                  className="space-y-1 tabular-nums"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-foreground truncate">{bar.label}</span>
                    <span className="text-[11px] font-semibold text-muted-foreground shrink-0">
                      {bar.pct}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[var(--surface-track)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-cobalt"
                      style={{ width: `${Math.min(100, Math.max(5, bar.pct))}%` }}
                    />
                  </div>
                </div>
              ))}
              {extraMuscleCount > 0 ? (
                <p className="text-[11px] font-medium text-muted-foreground tabular-nums">
                  +{extraMuscleCount} more {extraMuscleCount === 1 ? 'muscle' : 'muscles'}
                </p>
              ) : null}
            </div>

            <div className="pointer-events-none shrink-0" aria-hidden="true">
              <BodyMap
                mode="volume"
                size="compact"
                sex={bodyMapSex}
                values={distribution.mapValues}
                className="w-[104px] h-24! shrink-0 [&>div]:h-24!"
              />
            </div>
          </div>
        ) : null}

        {/* Optional Session Note */}
        {trimmedNote ? (
          <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2 rounded-lg bg-surface-sub/60 border border-border/60 px-3 py-2">
            {trimmedNote}
          </p>
        ) : null}

        {/* Exercise Preview List (first 4 exercises) */}
        {visibleExercises.length > 0 ? (
          <div className="space-y-2">
            <ul className="space-y-1.5">
              {visibleExercises.map((row, idx) => (
                <li
                  key={`${row.exerciseId}-${idx}`}
                  className="flex items-center justify-between gap-2.5 text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <ExerciseArt
                      slug={row.artSlug}
                      photoDataUrl={photoUrlByExerciseId?.get(row.exerciseId)}
                      size={32}
                      animate={false}
                      className="rounded-lg bg-surface-sub border border-border/60 p-0.5 text-foreground/80 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-semibold text-foreground truncate">
                          {row.name}
                        </span>
                        {row.hasPr ? (
                          <span
                            aria-label="Personal record"
                            className="inline-flex items-center justify-center text-amber shrink-0"
                          >
                            <Trophy className="w-3 h-3" aria-hidden="true" />
                          </span>
                        ) : null}
                        {row.supersetGroupId ? (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-violet/15 border border-violet/30 px-1.5 py-0.5 text-[10px] font-semibold text-violet shrink-0">
                            <Link2 className="w-2.5 h-2.5" aria-hidden="true" />
                            <span>{row.supersetMode === 'jump' ? 'Jump Set' : 'Superset'}</span>
                          </span>
                        ) : null}
                      </div>
                      <p className="text-[11px] text-muted-foreground tabular-nums">
                        {row.workingSets} {row.workingSets === 1 ? 'set' : 'sets'}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-foreground/90 tabular-nums shrink-0">
                    {row.bestSetLabel}
                  </span>
                </li>
              ))}
            </ul>

            {hasMoreExercises ? (
              <div className="pt-1 flex items-center justify-end text-xs font-semibold text-cobalt">
                <span>See all {previewRows.length} exercises</span>
                <ChevronRight className="w-3.5 h-3.5 ml-0.5" aria-hidden="true" />
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Footer Quick Actions — outside clickable card body */}
      <div className="border-t border-border/70 px-3 sm:px-4 py-2 bg-surface-sub/40 flex items-center justify-between gap-1.5 flex-wrap">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => {
              triggerHaptic(8);
              onRepeat(session);
            }}
            className="touch-target h-8 px-2.5 rounded-lg liquid-pill-glass text-xs font-medium text-foreground inline-flex items-center gap-1.5"
          >
            <Repeat className="w-3.5 h-3.5 text-cobalt" aria-hidden="true" />
            <span>Repeat</span>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic(6);
              onShareRecap(session);
            }}
            className="touch-target h-8 px-2.5 rounded-lg liquid-pill-glass text-xs font-medium text-foreground inline-flex items-center gap-1.5"
          >
            <Share2 className="w-3.5 h-3.5 text-cobalt" aria-hidden="true" />
            <span>Share Recap</span>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic(6);
              onEdit(session);
            }}
            className="touch-target h-8 px-2.5 rounded-lg liquid-pill-glass text-xs font-medium text-foreground inline-flex items-center gap-1.5"
          >
            <Edit3 className="w-3.5 h-3.5 text-muted-foreground" aria-hidden="true" />
            <span>Edit</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            triggerHaptic(10);
            onDelete(session);
          }}
          aria-label={`Delete ${session.name}`}
          className="touch-target h-8 px-2.5 rounded-lg text-xs font-medium text-muted-foreground hover:text-coral hover:bg-coral/15 transition-colors inline-flex items-center gap-1.5"
        >
          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Delete</span>
        </button>
      </div>
    </article>
  );
}
