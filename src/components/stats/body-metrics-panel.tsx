'use client';

import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Scale } from 'lucide-react';
import { db, generateId } from '@/lib/db/openlift-db';
import {
  formatWeight,
  getTodayIsoDate,
  lbToKg,
  round2,
  type WeightUnit,
} from '@/lib/units';

async function saveWeighIn(weightKg: number, note: string): Promise<void> {
  const now = Date.now();
  await db.weightLogs.put({
    id: generateId('wt'),
    date: getTodayIsoDate(),
    weightKg: round2(weightKg),
    note: note.trim() || undefined,
    source: 'openlift',
    recordedAt: new Date(now).toISOString(),
    createdAt: now,
    updatedAt: now,
  });
}

async function saveBodyMeasurement(waistCm: number | null, chestCm: number | null): Promise<void> {
  const now = Date.now();
  await db.bodyMeasurements.put({
    id: generateId('bm'),
    date: getTodayIsoDate(),
    waistCm,
    chestCm,
    createdAt: now,
    updatedAt: now,
  });
}

export interface BodyMetricsPanelProps {
  unit: WeightUnit;
}

export function BodyMetricsPanel({ unit }: BodyMetricsPanelProps) {
  const [weightInput, setWeightInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [waistInput, setWaistInput] = useState('');
  const [chestInput, setChestInput] = useState('');

  const weightLogs = useLiveQuery(
    () => db.weightLogs.orderBy('date').reverse().limit(30).toArray(),
    [],
    [],
  );
  const measurements = useLiveQuery(
    () => db.bodyMeasurements.orderBy('date').reverse().limit(10).toArray(),
    [],
    [],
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

  const handleLogMeasurement = async (e: React.FormEvent) => {
    e.preventDefault();
    const waist = waistInput ? Number(waistInput) : null;
    const chest = chestInput ? Number(chestInput) : null;
    if (waist === null && chest === null) return;
    await saveBodyMeasurement(waist, chest);
    setWaistInput('');
    setChestInput('');
  };

  const chronWeights = [...(weightLogs ?? [])].reverse();
  const minW = Math.min(...chronWeights.map((w) => w.weightKg), 100);
  const maxW = Math.max(...chronWeights.map((w) => w.weightKg), 0);
  const span = Math.max(0.5, maxW - minW);
  const trendPoints = chronWeights
    .map((entry, idx) => {
      const x = chronWeights.length === 1 ? 150 : (idx / (chronWeights.length - 1)) * 280 + 10;
      const y = 66 - ((entry.weightKg - minW) / span) * 52;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div className="space-y-5">
      <section className="surface-glass-card rounded-3xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Scale className="w-4 h-4 text-cobalt" aria-hidden="true" />
          <h2 className="text-base font-bold text-foreground">Bodyweight</h2>
        </div>

        <form onSubmit={handleLogWeight} className="flex flex-wrap gap-2">
          <input
            type="number"
            step="0.1"
            min="20"
            required
            aria-label={`Bodyweight in ${unit}`}
            placeholder={`Weight (${unit})`}
            value={weightInput}
            onChange={(e) => setWeightInput(e.target.value)}
            className="liquid-input-well w-32 px-3 py-2 rounded-xl text-sm tabular-nums"
          />
          <input
            type="text"
            aria-label="Weigh-in note"
            placeholder="Optional note"
            value={noteInput}
            onChange={(e) => setNoteInput(e.target.value)}
            className="liquid-input-well flex-1 min-w-[140px] px-3 py-2 rounded-xl text-sm"
          />
          <button
            type="submit"
            className="touch-target px-4 py-2 rounded-full liquid-pill-primary text-xs font-semibold inline-flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Log</span>
          </button>
        </form>

        {chronWeights.length > 0 ? (
          <svg viewBox="0 0 300 76" className="w-full h-20" role="img" aria-label="Bodyweight trend">
            <polyline
              fill="none"
              stroke="var(--accent-cobalt, #6c8eff)"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={trendPoints}
            />
          </svg>
        ) : null}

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

      <section className="surface-glass-card rounded-3xl p-5 space-y-3">
        <h2 className="text-sm font-bold text-foreground">Tape Measurements (cm)</h2>
        <form onSubmit={handleLogMeasurement} className="flex flex-wrap gap-2">
          <input
            type="number"
            step="0.1"
            aria-label="Waist cm"
            placeholder="Waist (cm)"
            value={waistInput}
            onChange={(e) => setWaistInput(e.target.value)}
            className="liquid-input-well w-32 px-3 py-2 rounded-xl text-xs tabular-nums"
          />
          <input
            type="number"
            step="0.1"
            aria-label="Chest cm"
            placeholder="Chest (cm)"
            value={chestInput}
            onChange={(e) => setChestInput(e.target.value)}
            className="liquid-input-well w-32 px-3 py-2 rounded-xl text-xs tabular-nums"
          />
          <button
            type="submit"
            className="touch-target px-4 py-2 rounded-full liquid-pill-glass text-xs font-semibold"
          >
            Save
          </button>
        </form>

        {(measurements ?? []).length > 0 ? (
          <div className="divide-y divide-border/40 text-xs tabular-nums">
            {(measurements ?? []).slice(0, 5).map((m) => (
              <div key={m.id} className="py-2 flex items-center justify-between">
                <span className="text-muted-foreground">{m.date}</span>
                <span className="text-foreground">
                  {m.waistCm != null ? `Waist ${m.waistCm}cm ` : ''}
                  {m.chestCm != null ? `Chest ${m.chestCm}cm` : ''}
                </span>
              </div>
            ))}
          </div>
        ) : null}
      </section>
    </div>
  );
}
