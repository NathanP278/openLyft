'use client';

import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, Plus, Trash2, X } from 'lucide-react';
import { db, generateId } from '@/lib/db/openlift-db';
import {
  DEFAULT_KG_PLATE_PAIRS,
  DEFAULT_LB_PLATE_PAIRS,
} from '@/lib/training/plates';
import { ensureDefaultSettings } from '@/lib/settings/modules';
import type { GymProfile } from '@/types/exercise';

async function persistGymProfile(profile: GymProfile, makeActive: boolean): Promise<void> {
  await db.gymProfiles.put(profile);
  if (makeActive) {
    const settings = await ensureDefaultSettings();
    await db.userSettings.put({
      ...settings,
      activeGymId: profile.id,
      updatedAt: Date.now(),
    });
  }
}

async function activateGymProfile(gymId: string): Promise<void> {
  const settings = await ensureDefaultSettings();
  await db.userSettings.put({ ...settings, activeGymId: gymId, updatedAt: Date.now() });
}

export interface GymProfileSheetProps {
  open: boolean;
  onClose: () => void;
}

export function GymProfileSheet({ open, onClose }: GymProfileSheetProps) {
  const profiles = useLiveQuery(() => db.gymProfiles.toArray(), [], []);
  const settings = useLiveQuery(() => db.userSettings.get('active'), []);

  const [name, setName] = useState('');
  const [plateUnit, setPlateUnit] = useState<'kg' | 'lb'>('kg');
  const [barbellKg, setBarbellKg] = useState(20);
  const [platePairs, setPlatePairs] = useState<Record<string, number>>(DEFAULT_KG_PLATE_PAIRS);

  if (!open) return null;

  const handleUnitChange = (nextUnit: 'kg' | 'lb') => {
    setPlateUnit(nextUnit);
    setPlatePairs(nextUnit === 'kg' ? { ...DEFAULT_KG_PLATE_PAIRS } : { ...DEFAULT_LB_PLATE_PAIRS });
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const now = Date.now();
    const profile: GymProfile = {
      id: generateId('gym'),
      name: trimmed,
      plateUnit,
      platePairs,
      barDefaultsKg: {
        barbell: barbellKg,
        ezBar: 10,
        trapBar: 25,
        smith: 15,
      },
      createdAt: now,
      updatedAt: now,
    };
    await persistGymProfile(profile, true);
    setName('');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Gym Profiles & Plate Inventory"
      className="modal-viewport-overlay fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/55"
      onClick={onClose}
    >
      <div
        className="surface-elevated-sheet w-full sm:max-w-lg max-h-[88dvh] rounded-t-3xl sm:rounded-3xl p-5 overflow-y-auto space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-foreground">Gym Profiles</h2>
            <p className="text-xs text-muted-foreground">
              Owned plate pairs &amp; bar weights power the DP plate solver.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close gym profiles"
            onClick={onClose}
            className="touch-target w-9 h-9 rounded-full liquid-pill-glass inline-flex items-center justify-center"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {(profiles ?? []).length > 0 ? (
          <div className="space-y-2">
            {(profiles ?? []).map((gym) => {
              const isActive = settings?.activeGymId === gym.id;
              return (
                <div
                  key={gym.id}
                  className="surface-glass-card rounded-2xl p-3 flex items-center justify-between gap-2"
                >
                  <button
                    type="button"
                    onClick={() => void activateGymProfile(gym.id)}
                    className="flex-1 text-left flex items-center gap-2 min-w-0"
                  >
                    <span
                      className={`w-6 h-6 rounded-full inline-flex items-center justify-center shrink-0 ${
                        isActive ? 'bg-cobalt text-white' : 'liquid-pill-glass'
                      }`}
                    >
                      {isActive ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : null}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-foreground truncate">{gym.name}</p>
                      <p className="text-[11px] text-muted-foreground tabular-nums">
                        {gym.plateUnit.toUpperCase()} · Bar {gym.barDefaultsKg.barbell} kg
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${gym.name}`}
                    onClick={() => void db.gymProfiles.delete(gym.id)}
                    className="touch-target w-8 h-8 rounded-full liquid-pill-glass text-coral inline-flex items-center justify-center"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
        ) : null}

        <form onSubmit={handleCreate} className="surface-glass-card rounded-2xl p-4 space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Add Gym Profile
          </h3>
          <input
            type="text"
            required
            aria-label="Gym profile name"
            placeholder="e.g. Commercial Gym or Home Garage"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="liquid-input-well w-full px-3.5 py-2 rounded-xl text-sm"
          />

          <div className="flex items-center gap-2">
            {(['kg', 'lb'] as const).map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => handleUnitChange(u)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold uppercase ${
                  plateUnit === u ? 'liquid-pill-primary' : 'liquid-pill-glass text-muted-foreground'
                }`}
              >
                {u} plates
              </button>
            ))}
            <label className="ml-auto flex items-center gap-1.5 text-xs">
              <span className="text-muted-foreground">Bar (kg)</span>
              <input
                type="number"
                min={0}
                step={2.5}
                value={barbellKg}
                onChange={(e) => setBarbellKg(Number(e.target.value) || 0)}
                className="liquid-input-well w-16 px-2 py-1 rounded-lg text-xs tabular-nums"
              />
            </label>
          </div>

          <div className="grid grid-cols-4 gap-2 text-xs tabular-nums">
            {Object.entries(platePairs).map(([plate, pairs]) => (
              <label key={plate} className="space-y-0.5">
                <span className="text-[11px] text-muted-foreground">{plate} {plateUnit}</span>
                <input
                  type="number"
                  min={0}
                  max={10}
                  value={pairs}
                  onChange={(e) =>
                    setPlatePairs((prev) => ({
                      ...prev,
                      [plate]: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="liquid-input-well w-full px-2 py-1 rounded-lg"
                />
              </label>
            ))}
          </div>

          <button
            type="submit"
            className="touch-target w-full py-2.5 rounded-full liquid-pill-primary text-xs font-semibold inline-flex items-center justify-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Save &amp; Activate Gym</span>
          </button>
        </form>
      </div>
    </div>
  );
}
