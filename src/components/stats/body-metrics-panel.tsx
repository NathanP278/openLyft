'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'motion/react';
import { Camera, ChevronDown, ChevronUp, Columns2, Lock, Plus, Ruler, Scale, Trash2, X } from 'lucide-react';
import {
  OVERLAY_BACKDROP_VARIANTS,
  POPOVER_VARIANTS,
  SHEET_PANEL_VARIANTS,
  SPRING_PILL,
  isTestEnvironment,
  triggerHaptic,
  usePillLayoutId,
} from '@/lib/motion';
import { useDialogA11y } from '@/lib/a11y/use-dialog-a11y';
import { db, generateId } from '@/lib/db/openlyft-db';
import { compressImageToWebp } from '@/lib/media/progress-photos';
import { maybeAutoSyncSuite } from '@/lib/suite/auto-sync';
import { useUiStore } from '@/stores/ui-store';
import {
  formatWeight,
  getTodayIsoDate,
  lbToKg,
  round2,
  type WeightUnit,
} from '@/lib/units';
import type { BodyMeasurementEntry, MeasurementPoint } from '@/types/settings';
import type { ProgressPhotoPose, ProgressPhotoRecord } from '@/types/workout';

const MEASUREMENT_POINTS: ReadonlyArray<{
  key: MeasurementPoint;
  label: string;
  cmField: keyof BodyMeasurementEntry;
}> = [
  { key: 'neck', label: 'Neck', cmField: 'neckCm' },
  { key: 'shoulders', label: 'Shoulders', cmField: 'shouldersCm' },
  { key: 'chest', label: 'Chest', cmField: 'chestCm' },
  { key: 'leftBicep', label: 'Left Bicep', cmField: 'bicepLeftCm' },
  { key: 'rightBicep', label: 'Right Bicep', cmField: 'bicepRightCm' },
  { key: 'leftForearm', label: 'Left Forearm', cmField: 'forearmLeftCm' },
  { key: 'rightForearm', label: 'Right Forearm', cmField: 'forearmRightCm' },
  { key: 'waist', label: 'Waist', cmField: 'waistCm' },
  { key: 'abdomen', label: 'Abdomen', cmField: 'abdomenCm' },
  { key: 'hips', label: 'Hips', cmField: 'hipsCm' },
  { key: 'leftThigh', label: 'Left Thigh', cmField: 'thighLeftCm' },
  { key: 'rightThigh', label: 'Right Thigh', cmField: 'thighRightCm' },
  { key: 'leftCalf', label: 'Left Calf', cmField: 'calfLeftCm' },
  { key: 'rightCalf', label: 'Right Calf', cmField: 'calfRightCm' },
];

const POSES: ReadonlyArray<{ id: ProgressPhotoPose; label: string }> = [
  { id: 'front', label: 'Front' },
  { id: 'side', label: 'Side' },
  { id: 'back', label: 'Back' },
];

async function saveWeighIn(weightKg: number, note: string): Promise<void> {
  const now = Date.now();
  await db.weightLogs.put({
    id: generateId('wt'),
    date: getTodayIsoDate(),
    weightKg: round2(weightKg),
    note: note.trim() || undefined,
    source: 'openlyft',
    recordedAt: new Date(now).toISOString(),
    createdAt: now,
    updatedAt: now,
  });
  void maybeAutoSyncSuite('weight');
}

function extractMeasurementParts(
  entry: BodyMeasurementEntry,
  displayUnit: 'cm' | 'in',
): string[] {
  const savedUnit = entry.unit ?? 'cm';
  const parts: string[] = [];
  for (const pt of MEASUREMENT_POINTS) {
    const rawCm = entry[pt.cmField] as number | null | undefined;
    const rawVal = entry.values?.[pt.key];
    let cm: number | null = null;
    if (typeof rawCm === 'number' && Number.isFinite(rawCm)) {
      cm = rawCm;
    } else if (typeof rawVal === 'number' && Number.isFinite(rawVal)) {
      cm = savedUnit === 'in' ? rawVal * 2.54 : rawVal;
    }
    if (cm !== null) {
      const shown =
        displayUnit === savedUnit && typeof rawVal === 'number' && Number.isFinite(rawVal)
          ? round2(rawVal)
          : round2(displayUnit === 'in' ? cm / 2.54 : cm);
      parts.push(`${pt.label} ${shown}${displayUnit}`);
    }
  }
  return parts;
}

export interface BodyMetricsPanelProps {
  unit: WeightUnit;
}

function isQuotaError(err: unknown): boolean {
  const names = ['QuotaExceededError', 'NS_ERROR_DOM_QUOTA_REACHED'];
  if (err && typeof err === 'object') {
    const rec = err as { name?: unknown; inner?: { name?: unknown } };
    if (typeof rec.name === 'string' && names.includes(rec.name)) return true;
    if (typeof rec.inner?.name === 'string' && names.includes(rec.inner.name)) return true;
  }
  return false;
}

function LocalPhotoImg({
  blob,
  alt,
  className,
}: {
  blob: Blob;
  alt: string;
  className: string;
}) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    const objectUrl = URL.createObjectURL(blob);
    const frameId = window.requestAnimationFrame(() => setUrl(objectUrl));
    return () => {
      window.cancelAnimationFrame(frameId);
      URL.revokeObjectURL(objectUrl);
    };
  }, [blob]);

  if (!url) {
    return <div role="img" aria-label={alt} className={`${className} bg-surface-sub`} />;
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt={alt} className={className} />
  );
}

function PhotoLightbox({
  photo,
  onClose,
}: {
  photo: ProgressPhotoRecord | null;
  onClose: () => void;
}) {
  const dialogRef = useDialogA11y(Boolean(photo), onClose);
  const skipMotion = isTestEnvironment();
  return (
    <AnimatePresence>
      {photo ? (
        <motion.div
          key={photo.id}
          role="dialog"
          aria-modal="true"
          aria-label={`Progress photo from ${photo.date}`}
          variants={OVERLAY_BACKDROP_VARIANTS}
          initial={skipMotion ? false : 'hidden'}
          animate="visible"
          exit={skipMotion ? undefined : 'hidden'}
          className="modal-viewport-overlay fixed inset-0 z-50 flex items-center justify-center bg-[var(--surface-scrim)] p-4"
          onClick={onClose}
        >
          <motion.div
            ref={dialogRef}
            tabIndex={-1}
            variants={SHEET_PANEL_VARIANTS}
            initial={skipMotion ? false : 'hidden'}
            animate="visible"
            exit={skipMotion ? undefined : 'hidden'}
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-lg w-full surface-elevated-sheet rounded-xl p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-foreground capitalize">
                {photo.pose} · {photo.date}
              </span>
              <button
                type="button"
                aria-label="Close photo preview"
                onClick={onClose}
                className="touch-target w-8 h-8 rounded-full liquid-pill-glass inline-flex items-center justify-center text-foreground"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <LocalPhotoImg
              blob={photo.blob}
              alt={`${photo.pose} progress photo (${photo.date}) full size`}
              className="w-full max-h-[75dvh] object-contain rounded-lg bg-surface-sub"
            />
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

export function BodyMetricsPanel({ unit }: BodyMetricsPanelProps) {
  const posePillId = usePillLayoutId('body-pose-pill');
  const [weightInput, setWeightInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [tapeOpen, setTapeOpen] = useState(false);
  const [tapeUnitOverride, setTapeUnitOverride] = useState<'cm' | 'in' | null>(null);
  const tapeUnit: 'cm' | 'in' = tapeUnitOverride ?? (unit === 'lb' ? 'in' : 'cm');
  const [tapeDraft, setTapeDraft] = useState<Partial<Record<MeasurementPoint, string>>>({});
  const [expandedMeasId, setExpandedMeasId] = useState<string | null>(null);
  const [poseFilter, setPoseFilter] = useState<ProgressPhotoPose>('front');
  const [compareOpen, setCompareOpen] = useState(false);
  const [beforePhotoId, setBeforePhotoId] = useState<string>('');
  const [afterPhotoId, setAfterPhotoId] = useState<string>('');
  const [lightboxPhoto, setLightboxPhoto] = useState<ProgressPhotoRecord | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const rawWeightLogs = useLiveQuery(() => db.weightLogs.toArray(), [], []);
  const weightLogs = useMemo(
    () =>
      [...(rawWeightLogs ?? [])]
        .sort(
          (a, b) =>
            b.date.localeCompare(a.date) ||
            (b.recordedAt ?? '').localeCompare(a.recordedAt ?? '') ||
            (b.createdAt ?? 0) - (a.createdAt ?? 0),
        )
        .slice(0, 30),
    [rawWeightLogs],
  );
  const rawMeasurements = useLiveQuery(() => db.bodyMeasurements.toArray(), [], []);
  const measurements = useMemo(
    () =>
      [...(rawMeasurements ?? [])]
        .sort(
          (a, b) =>
            b.date.localeCompare(a.date) ||
            (b.recordedAt ?? b.createdAt ?? 0) - (a.recordedAt ?? a.createdAt ?? 0),
        )
        .slice(0, 12),
    [rawMeasurements],
  );
  const allPhotos = useLiveQuery(
    () => db.progressPhotos.orderBy('createdAt').reverse().toArray(),
    [],
    [],
  );

  const filteredPhotos = useMemo(
    () => (allPhotos ?? []).filter((p) => p.pose === poseFilter),
    [allPhotos, poseFilter],
  );

  const photoOptionLabels = useMemo(() => {
    const countsByDate = new Map<string, number>();
    for (const p of filteredPhotos) {
      countsByDate.set(p.date, (countsByDate.get(p.date) ?? 0) + 1);
    }
    const seenByDate = new Map<string, number>();
    const map = new Map<string, string>();
    for (const p of filteredPhotos) {
      const total = countsByDate.get(p.date) ?? 1;
      if (total > 1) {
        const idx = (seenByDate.get(p.date) ?? 0) + 1;
        seenByDate.set(p.date, idx);
        map.set(p.id, `${p.date} (#${idx})`);
      } else {
        map.set(p.id, p.date);
      }
    }
    return map;
  }, [filteredPhotos]);

  const handleLogWeight = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(weightInput);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    const kg = unit === 'lb' ? lbToKg(parsed) : parsed;
    await saveWeighIn(kg, noteInput);
    setWeightInput('');
    setNoteInput('');
  };

  const handleSaveMeasurements = async (e: React.FormEvent) => {
    e.preventDefault();
    const values: Partial<Record<MeasurementPoint, number>> = {};
    const flatCm: Partial<Record<string, number>> = {};
    const toCmFactor = tapeUnit === 'in' ? 2.54 : 1;

    for (const pt of MEASUREMENT_POINTS) {
      const raw = tapeDraft[pt.key];
      if (!raw?.trim()) continue;
      const num = Number(raw);
      if (Number.isFinite(num) && num > 0) {
        const rounded = round2(num);
        values[pt.key] = rounded;
        flatCm[pt.cmField] = round2(rounded * toCmFactor);
      }
    }

    if (Object.keys(values).length === 0) return;
    const now = Date.now();
    await db.bodyMeasurements.put({
      id: generateId('bm'),
      date: getTodayIsoDate(),
      recordedAt: now,
      unit: tapeUnit,
      values,
      ...(flatCm as Partial<BodyMeasurementEntry>),
      createdAt: now,
      updatedAt: now,
    });
    setTapeDraft({});
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoBusy(true);
    setPhotoError(null);
    try {
      const compressed = await compressImageToWebp(file);
      const now = Date.now();
      const record: ProgressPhotoRecord = {
        id: generateId('pp'),
        date: getTodayIsoDate(),
        pose: poseFilter,
        blob: compressed.blob,
        mimeType: compressed.mimeType,
        width: compressed.width,
        height: compressed.height,
        createdAt: now,
      };
      await db.progressPhotos.put(record);
    } catch (err) {
      if (isQuotaError(err)) {
        setPhotoError('Local device storage quota exceeded. Delete older progress photos to free space.');
      } else {
        setPhotoError(err instanceof Error ? err.message : 'Failed to save progress photo.');
      }
    } finally {
      setPhotoBusy(false);
      e.target.value = '';
    }
  };

  const handleDeletePhoto = async (photo: ProgressPhotoRecord) => {
    await db.progressPhotos.delete(photo.id);
    if (lightboxPhoto?.id === photo.id) setLightboxPhoto(null);
    useUiStore.getState().showUndoToast(`Deleted ${photo.pose} photo (${photo.date})`, async () => {
      await db.progressPhotos.put(photo);
    });
  };

  const effectiveBeforePhoto =
    filteredPhotos.find((p) => p.id === beforePhotoId) ??
    filteredPhotos[filteredPhotos.length - 1] ??
    null;
  const effectiveAfterPhoto =
    filteredPhotos.find((p) => p.id === afterPhotoId) ??
    filteredPhotos[0] ??
    null;

  const chronWeights = [...(weightLogs ?? [])].reverse();
  const minW = chronWeights.length > 0 ? Math.min(...chronWeights.map((w) => w.weightKg)) : 0;
  const maxW = chronWeights.length > 0 ? Math.max(...chronWeights.map((w) => w.weightKg)) : 0;
  const span = Math.max(0.5, maxW - minW);
  const weightCoords = chronWeights.map((entry, idx) => ({
    id: entry.id,
    x: chronWeights.length === 1 ? 290 : 54 + (idx / (chronWeights.length - 1)) * 468,
    y: chronWeights.length === 1 ? 60 : 102 - ((entry.weightKg - minW) / span) * 78,
  }));
  const trendPoints = weightCoords.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const latestWeightEntry = weightLogs[0] ?? null;
  const oldestWeightEntry = chronWeights.length > 1 ? chronWeights[0] : null;
  const weightDeltaKg =
    latestWeightEntry && oldestWeightEntry
      ? round2(latestWeightEntry.weightKg - oldestWeightEntry.weightKg)
      : null;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section className="lg:col-span-7 surface-glass-card rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex items-center gap-2">
                <Scale className="w-4 h-4 text-cobalt" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-foreground">Bodyweight</h2>
              </div>
              {latestWeightEntry ? (
                <div className="flex items-baseline gap-2 tabular-nums">
                  <span className="text-lg font-bold text-foreground">
                    {formatWeight(latestWeightEntry.weightKg, unit)}
                  </span>
                  {weightDeltaKg !== null && weightDeltaKg !== 0 ? (
                    <span className="text-xs font-medium text-muted-foreground">
                      {weightDeltaKg > 0 ? '+' : ''}
                      {formatWeight(weightDeltaKg, unit)}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>

            <form onSubmit={handleLogWeight} className="flex flex-wrap items-end gap-2.5">
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-muted-foreground block">
                  Weight ({unit})
                </span>
                <input
                  type="number"
                  step="0.1"
                  min="20"
                  required
                  placeholder={`e.g. ${unit === 'lb' ? '175' : '79.5'}`}
                  value={weightInput}
                  onChange={(e) => setWeightInput(e.target.value)}
                  className="liquid-input-well w-28 sm:w-32 px-3 py-2 rounded-lg text-sm tabular-nums text-foreground"
                />
              </label>
              <label className="flex-1 min-w-[140px] space-y-1">
                <span className="text-[11px] font-medium text-muted-foreground block">Note</span>
                <input
                  type="text"
                  placeholder="Optional note (e.g. morning fasted)"
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  className="liquid-input-well w-full px-3 py-2 rounded-lg text-sm text-foreground"
                />
              </label>
              <button
                type="submit"
                className="touch-target h-10 px-4 rounded-lg liquid-pill-primary text-xs font-semibold inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Log</span>
              </button>
            </form>

            {chronWeights.length > 0 ? (
              <svg viewBox="0 0 540 124" className="w-full h-32" role="img" aria-label="Bodyweight trend">
                {(maxW === minW
                  ? [
                      { y: 24, label: '' },
                      { y: 63, label: formatWeight(maxW, unit) },
                      { y: 102, label: '' },
                    ]
                  : [
                      { y: 24, label: formatWeight(maxW, unit) },
                      { y: 63, label: formatWeight((maxW + minW) / 2, unit) },
                      { y: 102, label: formatWeight(minW, unit) },
                    ]
                ).map((tick) => (
                  <g key={tick.y}>
                    <line
                      x1="48"
                      y1={tick.y}
                      x2="528"
                      y2={tick.y}
                      stroke="currentColor"
                      className="text-border"
                      strokeWidth="1"
                      strokeDasharray={tick.y < 102 ? '3 3' : undefined}
                    />
                    {tick.label ? (
                      <text
                        x="42"
                        y={tick.y + 4}
                        textAnchor="end"
                        fill="currentColor"
                        className="text-[11px] fill-muted-foreground tabular-nums"
                      >
                        {tick.label}
                      </text>
                    ) : null}
                  </g>
                ))}
                {weightCoords.length > 1 ? (
                  <polyline
                    fill="none"
                    stroke="var(--accent-cobalt, #6c8eff)"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={trendPoints}
                  />
                ) : null}
                {weightCoords.map((pt) => (
                  <circle key={pt.id} cx={pt.x} cy={pt.y} r={4} fill="var(--accent-cobalt, #6c8eff)" />
                ))}
              </svg>
            ) : (
              <p className="text-xs text-muted-foreground py-4">
                Log your first weigh-in above to track your bodyweight trend over time.
              </p>
            )}
          </div>

          {(weightLogs ?? []).length > 0 ? (
            <div className="divide-y divide-border/50 border-t border-border/60 pt-1 text-xs">
              {(weightLogs ?? []).slice(0, 5).map((entry) => (
                <div key={entry.id} className="py-2 flex items-center justify-between gap-3 tabular-nums">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-muted-foreground shrink-0">{entry.date}</span>
                    {entry.note ? (
                      <span className="text-muted-foreground/80 truncate">· {entry.note}</span>
                    ) : null}
                  </div>
                  <span className="font-semibold text-foreground shrink-0">
                    {formatWeight(entry.weightKg, unit)}
                  </span>
                </div>
              ))}
            </div>
          ) : null}
        </section>

        {/* Local-Only Progress Photos — paired beside Bodyweight on desktop */}
        <section className="lg:col-span-5 surface-glass-card rounded-xl p-5 flex flex-col gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                <Camera className="w-4 h-4 text-cobalt" aria-hidden="true" />
                <span>Progress Photos</span>
              </h2>
              <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                <Lock className="w-3 h-3 text-emerald shrink-0" aria-hidden="true" />
                <span>100% local WebP storage — excluded from cloud sync and backups.</span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {filteredPhotos.length >= 2 ? (
                <button
                  type="button"
                  aria-pressed={compareOpen}
                  onClick={() => setCompareOpen((v) => !v)}
                  className={`touch-target h-9 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 ${
                    compareOpen ? 'liquid-pill-primary' : 'liquid-pill-glass text-foreground'
                  }`}
                >
                  <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Compare Side-by-Side</span>
                </button>
              ) : null}

              <label className="touch-target h-9 px-3.5 rounded-lg liquid-pill-primary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer focus-within:ring-2 focus-within:ring-cobalt">
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{photoBusy ? 'Saving…' : 'Add Photo'}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handlePhotoUpload(e)}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          <div
            role="group"
            aria-label="Progress photo pose"
            className="inline-flex self-start rounded-lg p-0.5 bg-surface-sub border border-border gap-0.5"
          >
            {POSES.map((p) => {
              const active = poseFilter === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    triggerHaptic(6);
                    setPoseFilter(p.id);
                    setCompareOpen(false);
                  }}
                  className={`relative touch-target h-8 px-3 rounded-md text-xs font-medium transition-colors ${
                    active ? 'text-foreground font-semibold' : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {active ? (
                    <motion.span
                      layoutId={posePillId}
                      transition={SPRING_PILL}
                      aria-hidden="true"
                      className="absolute inset-0 rounded-md segmented-pill-active"
                    />
                  ) : null}
                  <span className="relative z-10">{p.label}</span>
                </button>
              );
            })}
          </div>

          {photoError ? <p className="text-xs text-coral">{photoError}</p> : null}

          {compareOpen && effectiveBeforePhoto && effectiveAfterPhoto ? (
            <div
              data-testid="progress-photo-compare"
              className="grid grid-cols-2 gap-3 rounded-xl bg-surface-sub border border-border p-3"
            >
              <div className="space-y-2">
                <label className="block space-y-1 text-xs">
                  <span className="text-muted-foreground">Before photo</span>
                  <select
                    aria-label="Before photo"
                    value={effectiveBeforePhoto.id}
                    onChange={(e) => setBeforePhotoId(e.target.value)}
                    className="liquid-input-well w-full rounded-xl px-2.5 py-1.5 text-xs text-foreground tabular-nums"
                  >
                    {filteredPhotos.map((p) => (
                      <option key={p.id} value={p.id}>
                        {photoOptionLabels.get(p.id) ?? p.date}
                      </option>
                    ))}
                  </select>
                </label>
                <LocalPhotoImg
                  blob={effectiveBeforePhoto.blob}
                  alt={`Before ${poseFilter} progress photo (${effectiveBeforePhoto.date})`}
                  className="w-full aspect-[3/4] object-cover rounded-xl bg-surface-sub"
                />
              </div>

              <div className="space-y-2">
                <label className="block space-y-1 text-xs">
                  <span className="text-muted-foreground">After photo</span>
                  <select
                    aria-label="After photo"
                    value={effectiveAfterPhoto.id}
                    onChange={(e) => setAfterPhotoId(e.target.value)}
                    className="liquid-input-well w-full rounded-xl px-2.5 py-1.5 text-xs text-foreground tabular-nums"
                  >
                    {filteredPhotos.map((p) => (
                      <option key={p.id} value={p.id}>
                        {photoOptionLabels.get(p.id) ?? p.date}
                      </option>
                    ))}
                  </select>
                </label>
                <LocalPhotoImg
                  blob={effectiveAfterPhoto.blob}
                  alt={`After ${poseFilter} progress photo (${effectiveAfterPhoto.date})`}
                  className="w-full aspect-[3/4] object-cover rounded-xl bg-surface-sub"
                />
              </div>
            </div>
          ) : null}

          {filteredPhotos.length === 0 ? (
            <div className="flex-1 flex items-center justify-center rounded-xl border border-dashed border-border bg-surface-sub/40 px-4 py-8 text-center">
              <p className="text-xs text-muted-foreground max-w-[240px]">
                No {poseFilter} progress photos saved yet. Photos stay strictly on this device.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-2.5">
              {filteredPhotos.map((photo) => (
                <div
                  key={photo.id}
                  data-testid="progress-photo-card"
                  className="rounded-xl overflow-hidden border border-border bg-surface-sub"
                >
                  <button
                    type="button"
                    onClick={() => setLightboxPhoto(photo)}
                    aria-label={`View ${photo.pose} photo from ${photo.date}`}
                    className="block w-full text-left rounded-t-xl"
                  >
                    <LocalPhotoImg
                      blob={photo.blob}
                      alt={`${photo.pose} progress photo (${photo.date})`}
                      className="w-full aspect-[3/4] object-cover"
                    />
                  </button>
                  <div className="px-2.5 py-1.5 flex items-center justify-between text-[11px] tabular-nums">
                    <span className="text-muted-foreground">{photo.date}</span>
                    <button
                      type="button"
                      aria-label={`Delete photo from ${photo.date}`}
                      onClick={() => void handleDeletePhoto(photo)}
                      className="text-coral hover:opacity-80"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Opt-In 14-Point Tape Measurements */}
      <section className="surface-glass-card rounded-xl p-5 space-y-4">
        <button
          type="button"
          aria-expanded={tapeOpen}
          onClick={() => setTapeOpen((v) => !v)}
          className="w-full flex items-center justify-between gap-2 text-left"
        >
          <div className="flex items-center gap-2">
            <Ruler className="w-4 h-4 text-cobalt shrink-0" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-semibold text-foreground">14-Point Tape Measurements</h2>
              <p className="text-xs text-muted-foreground">
                Opt-in circumference tracking across neck, torso, arms, and legs.
              </p>
            </div>
          </div>
          {tapeOpen ? (
            <ChevronUp className="w-4 h-4 text-muted-foreground shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" aria-hidden="true" />
          )}
        </button>

        <AnimatePresence initial={false}>
          {tapeOpen ? (
            <motion.form
              key="tape-form"
              variants={POPOVER_VARIANTS}
              initial={isTestEnvironment() ? false : 'hidden'}
              animate="visible"
              exit={isTestEnvironment() ? undefined : 'hidden'}
              onSubmit={handleSaveMeasurements}
              className="space-y-3 pt-1 border-t border-border"
            >
            <div className="flex items-center justify-between gap-2 text-xs pt-2">
              <span className="text-muted-foreground">Tape unit</span>
              <div role="group" aria-label="Tape measurement unit" className="inline-flex rounded-lg p-0.5 bg-surface-sub border border-border gap-0.5">
                {(['cm', 'in'] as const).map((u) => (
                  <button
                    key={u}
                    type="button"
                    aria-pressed={tapeUnit === u}
                    onClick={() => setTapeUnitOverride(u)}
                    className={`touch-target px-3 py-1 rounded-md text-xs font-semibold ${
                      tapeUnit === u ? 'bg-surface-elevated text-foreground' : 'text-muted-foreground'
                    }`}
                  >
                    {u}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
              {MEASUREMENT_POINTS.map((pt) => (
                <label key={pt.key} className="space-y-1">
                  <span className="text-[11px] font-medium text-muted-foreground block">
                    {pt.label} ({tapeUnit})
                  </span>
                  <input
                    type="number"
                    min="1"
                    step="0.1"
                    aria-label={`${pt.label} (${tapeUnit})`}
                    value={tapeDraft[pt.key] ?? ''}
                    onChange={(e) =>
                      setTapeDraft((prev) => ({ ...prev, [pt.key]: e.target.value }))
                    }
                    className="liquid-input-well w-full px-3 py-1.5 rounded-lg text-xs tabular-nums text-foreground"
                  />
                </label>
              ))}
            </div>

            <button
              type="submit"
              className="touch-target h-9 px-4 rounded-lg liquid-pill-primary text-xs font-semibold"
            >
              Save Measurements
            </button>
            </motion.form>
          ) : null}
        </AnimatePresence>

        {measurements.length > 0 ? (
          <div className="divide-y divide-border/40 border-t border-border/60 pt-1 text-xs tabular-nums">
            {measurements.slice(0, 5).map((m) => {
              const parts = extractMeasurementParts(m, tapeUnit);
              const isExpanded = expandedMeasId === m.id;
              const visible = isExpanded ? parts : parts.slice(0, 4);
              const remaining = parts.length - visible.length;
              return (
                <div key={m.id} className="py-2 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-muted-foreground shrink-0">{m.date}</span>
                    <div className="text-right space-y-1 min-w-0">
                      <span className="text-foreground break-words">
                        {visible.join(' · ') || 'Logged'}
                      </span>
                      {parts.length > 4 ? (
                        <div>
                          <button
                            type="button"
                            onClick={() => setExpandedMeasId(isExpanded ? null : m.id)}
                            className="text-[11px] font-medium text-cobalt hover:underline"
                          >
                            {isExpanded ? 'Show less' : `+${remaining} more`}
                          </button>
                        </div>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </section>

      <PhotoLightbox photo={lightboxPhoto} onClose={() => setLightboxPhoto(null)} />
    </div>
  );
}
