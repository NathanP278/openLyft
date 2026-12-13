'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Camera, ChevronDown, ChevronUp, Columns2, Lock, Plus, Ruler, Scale, Trash2 } from 'lucide-react';
import { db, generateId } from '@/lib/db/openlyft-db';
import { compressImageToWebp } from '@/lib/media/progress-photos';
import { maybeAutoSyncSuite } from '@/lib/suite/auto-sync';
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

function summarizeMeasurement(entry: BodyMeasurementEntry): string {
  const u = entry.unit ?? 'cm';
  const parts: string[] = [];
  for (const pt of MEASUREMENT_POINTS) {
    const val = entry.values?.[pt.key] ?? (entry[pt.cmField] as number | null | undefined);
    if (typeof val === 'number' && Number.isFinite(val)) {
      parts.push(`${pt.label} ${val}${u}`);
    }
  }
  return parts.slice(0, 4).join(' · ') || 'Logged';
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

export function BodyMetricsPanel({ unit }: BodyMetricsPanelProps) {
  const [weightInput, setWeightInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [tapeOpen, setTapeOpen] = useState(false);
  const [tapeUnit, setTapeUnit] = useState<'cm' | 'in'>(unit === 'lb' ? 'in' : 'cm');
  const [tapeDraft, setTapeDraft] = useState<Partial<Record<MeasurementPoint, string>>>({});
  const [poseFilter, setPoseFilter] = useState<ProgressPhotoPose>('front');
  const [compareOpen, setCompareOpen] = useState(false);
  const [beforePhotoId, setBeforePhotoId] = useState<string>('');
  const [afterPhotoId, setAfterPhotoId] = useState<string>('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const weightLogs = useLiveQuery(
    () => db.weightLogs.orderBy('date').reverse().limit(30).toArray(),
    [],
    [],
  );
  const measurements = useLiveQuery(
    () => db.bodyMeasurements.orderBy('date').reverse().limit(12).toArray(),
    [],
    [],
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

  const handleDeletePhoto = async (id: string) => {
    await db.progressPhotos.delete(id);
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
    x: chronWeights.length === 1 ? 150 : (idx / (chronWeights.length - 1)) * 280 + 10,
    y: chronWeights.length === 1 ? 38 : 66 - ((entry.weightKg - minW) / span) * 52,
  }));
  const trendPoints = weightCoords.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  return (
    <div className="space-y-5">
      <section className="surface-glass-card rounded-3xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Scale className="w-4 h-4 text-cobalt" aria-hidden="true" />
          <h2 className="text-base font-bold text-foreground">Bodyweight</h2>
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
              className="liquid-input-well w-32 px-3 py-2 rounded-xl text-sm tabular-nums text-foreground"
            />
          </label>
          <label className="flex-1 min-w-[140px] space-y-1">
            <span className="text-[11px] font-medium text-muted-foreground block">Note</span>
            <input
              type="text"
              placeholder="Optional note (e.g. morning fasted)"
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              className="liquid-input-well w-full px-3 py-2 rounded-xl text-sm text-foreground"
            />
          </label>
          <button
            type="submit"
            className="touch-target h-10 px-4 rounded-full liquid-pill-primary text-xs font-semibold inline-flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Log</span>
          </button>
        </form>

        {chronWeights.length > 0 ? (
          <svg viewBox="0 0 300 76" className="w-full h-20" role="img" aria-label="Bodyweight trend">
            {weightCoords.length > 1 ? (
              <polyline
                fill="none"
                stroke="var(--accent-cobalt, #6c8eff)"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={trendPoints}
              />
            ) : null}
            {weightCoords.map((pt) => (
              <circle key={pt.id} cx={pt.x} cy={pt.y} r={3.5} fill="var(--accent-cobalt, #6c8eff)" />
            ))}
          </svg>
        ) : (
          <p className="text-xs text-muted-foreground">
            Log your first weigh-in above to track your bodyweight trend over time.
          </p>
        )}

        <div className="divide-y divide-border/40 text-xs">
          {(weightLogs ?? []).slice(0, 5).map((entry) => (
            <div key={entry.id} className="py-2 flex items-center justify-between tabular-nums">
              <span className="text-muted-foreground">{entry.date}</span>
              <span className="font-semibold text-foreground">
                {formatWeight(entry.weightKg, unit)}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Opt-In 14-Point Tape Measurements */}
      <section className="surface-glass-card rounded-3xl p-5 space-y-4">
        <button
          type="button"
          aria-expanded={tapeOpen}
          onClick={() => setTapeOpen((v) => !v)}
          className="w-full flex items-center justify-between gap-2 text-left"
        >
          <div className="flex items-center gap-2">
            <Ruler className="w-4 h-4 text-cobalt" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-bold text-foreground">14-Point Tape Measurements</h2>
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

        {tapeOpen ? (
          <form onSubmit={handleSaveMeasurements} className="space-y-3 pt-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-muted-foreground">Tape unit</span>
              <div role="group" aria-label="Tape measurement unit" className="inline-flex rounded-full p-0.5 surface-glass-pill gap-1">
                {(['cm', 'in'] as const).map((u) => (
                  <button
                    key={u}
                    type="button"
                    aria-pressed={tapeUnit === u}
                    onClick={() => setTapeUnit(u)}
                    className={`touch-target px-3 py-1 rounded-full text-xs font-semibold ${
                      tapeUnit === u ? 'liquid-pill-primary' : 'text-muted-foreground'
                    }`}
                  >
                    {u}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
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
                    className="liquid-input-well w-full px-3 py-1.5 rounded-xl text-xs tabular-nums text-foreground"
                  />
                </label>
              ))}
            </div>

            <button
              type="submit"
              className="touch-target px-4 py-2 rounded-full liquid-pill-primary text-xs font-semibold"
            >
              Save Measurements
            </button>
          </form>
        ) : null}

        {(measurements ?? []).length > 0 ? (
          <div className="divide-y divide-border/40 text-xs tabular-nums">
            {(measurements ?? []).slice(0, 5).map((m) => (
              <div key={m.id} className="py-2 flex items-center justify-between gap-2">
                <span className="text-muted-foreground shrink-0">{m.date}</span>
                <span className="text-foreground truncate">{summarizeMeasurement(m)}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            Expand above to log any combination of the 14 body measurement points.
          </p>
        )}
      </section>

      {/* Local-Only Progress Photos */}
      <section className="surface-glass-card rounded-3xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-1">
            <h2 className="text-sm font-bold text-foreground inline-flex items-center gap-1.5">
              <Camera className="w-4 h-4 text-cobalt" aria-hidden="true" />
              <span>Progress Photos</span>
            </h2>
            <p className="text-[11px] text-muted-foreground inline-flex items-center gap-1">
              <Lock className="w-3 h-3 text-emerald shrink-0" aria-hidden="true" />
              <span>100% local WebP storage — excluded from cloud sync and backups.</span>
            </p>
          </div>

          <div className="flex items-center gap-2">
            {filteredPhotos.length >= 2 ? (
              <button
                type="button"
                aria-pressed={compareOpen}
                onClick={() => setCompareOpen((v) => !v)}
                className={`touch-target px-3 py-1.5 rounded-full text-xs font-medium inline-flex items-center gap-1 ${
                  compareOpen ? 'liquid-pill-primary' : 'liquid-pill-glass text-foreground'
                }`}
              >
                <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Compare Side-by-Side</span>
              </button>
            ) : null}

            <label className="touch-target px-3.5 py-1.5 rounded-full liquid-pill-primary text-xs font-semibold inline-flex items-center gap-1 cursor-pointer">
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{photoBusy ? 'Saving…' : 'Add Photo'}</span>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => void handlePhotoUpload(e)}
                className="hidden"
              />
            </label>
          </div>
        </div>

        <div
          role="group"
          aria-label="Progress photo pose"
          className="inline-flex rounded-full p-1 surface-glass-pill gap-1"
        >
          {POSES.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={poseFilter === p.id}
              onClick={() => {
                setPoseFilter(p.id);
                setCompareOpen(false);
              }}
              className={`touch-target h-8 px-3 rounded-full text-xs font-medium ${
                poseFilter === p.id ? 'liquid-pill-primary' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {photoError ? <p className="text-xs text-coral">{photoError}</p> : null}

        {compareOpen && effectiveBeforePhoto && effectiveAfterPhoto ? (
          <div
            data-testid="progress-photo-compare"
            className="grid grid-cols-2 gap-3 rounded-2xl bg-surface-sub/45 border border-border/50 p-3"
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
                      {p.date}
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
                      {p.date}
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
          <p className="text-xs text-muted-foreground">
            No {poseFilter} progress photos saved yet. Photos stay strictly on this device.
          </p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {filteredPhotos.map((photo) => (
              <div
                key={photo.id}
                data-testid="progress-photo-card"
                className="rounded-2xl overflow-hidden border border-border/50 bg-surface-sub/40"
              >
                <LocalPhotoImg
                  blob={photo.blob}
                  alt={`${photo.pose} progress photo (${photo.date})`}
                  className="w-full aspect-[3/4] object-cover"
                />
                <div className="px-2.5 py-1.5 flex items-center justify-between text-[11px] tabular-nums">
                  <span className="text-muted-foreground">{photo.date}</span>
                  <button
                    type="button"
                    aria-label={`Delete photo from ${photo.date}`}
                    onClick={() => void handleDeletePhoto(photo.id)}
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
  );
}
