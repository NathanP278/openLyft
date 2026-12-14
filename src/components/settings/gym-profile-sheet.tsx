'use client';

import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ChevronDown, ChevronUp, Pencil, Plus, Trash2, X } from 'lucide-react';
import {
  OVERLAY_BACKDROP_VARIANTS,
  SHEET_PANEL_VARIANTS,
  isTestEnvironment,
} from '@/lib/motion';
import { db, generateId } from '@/lib/db/openlyft-db';
import { useDialogA11y } from '@/lib/a11y/use-dialog-a11y';
import {
  ALL_GYM_EQUIPMENT_ITEMS,
  DEFAULT_CABLE_ATTACHMENTS,
  GYM_EQUIPMENT_PRESETS,
  type GymPresetId,
} from '@/lib/equipment/gym-presets';
import { summarizeGymEquipment } from '@/lib/equipment/gym-filter';
import {
  DEFAULT_KG_PLATE_PAIRS,
  DEFAULT_LB_PLATE_PAIRS,
} from '@/lib/training/plates';
import { ensureDefaultSettings } from '@/lib/settings/modules';
import { kgToLb, lbToKg, round2 } from '@/lib/units';
import { GlassSwitch } from '@/components/ui/glass-switch';
import type { EquipmentKind, GymProfile } from '@/types/exercise';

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

async function activateGymProfile(gymId: string | null): Promise<void> {
  const settings = await ensureDefaultSettings();
  await db.userSettings.put({ ...settings, activeGymId: gymId, updatedAt: Date.now() });
}

async function deleteGymProfile(gymId: string): Promise<void> {
  await db.transaction('rw', [db.gymProfiles, db.userSettings], async () => {
    await db.gymProfiles.delete(gymId);
    const settings = await db.userSettings.get('active');
    if (settings && settings.activeGymId === gymId) {
      await db.userSettings.put({ ...settings, activeGymId: null, updatedAt: Date.now() });
    }
  });
}

export interface GymProfileSheetProps {
  open: boolean;
  onClose: () => void;
}

export function GymProfileSheet({ open, onClose }: GymProfileSheetProps) {
  return (
    <AnimatePresence>
      {open ? <GymProfileSheetInner key="gym-profile-open" onClose={onClose} /> : null}
    </AnimatePresence>
  );
}

function GymProfileSheetInner({ onClose }: { onClose: () => void }) {
  const profiles = useLiveQuery(() => db.gymProfiles.toArray(), [], []);
  const settings = useLiveQuery(() => db.userSettings.get('active'), []);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [availableEquipment, setAvailableEquipment] = useState<Partial<Record<EquipmentKind, boolean>>>(
    () => ({ ...GYM_EQUIPMENT_PRESETS.commercial.availableEquipment }),
  );
  const [hasPlates, setHasPlates] = useState(true);
  const [cableAttachments, setCableAttachments] = useState<string[]>([
    ...GYM_EQUIPMENT_PRESETS.commercial.cableAttachments,
  ]);
  const [showPlateMath, setShowPlateMath] = useState(false);
  const [plateUnit, setPlateUnit] = useState<'kg' | 'lb'>('kg');
  const [barbellInput, setBarbellInput] = useState(20);
  const [platePairs, setPlatePairs] = useState<Record<string, number>>(DEFAULT_KG_PLATE_PAIRS);

  const dialogRef = useDialogA11y(true, onClose);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setAvailableEquipment({ ...GYM_EQUIPMENT_PRESETS.commercial.availableEquipment });
    setHasPlates(true);
    setCableAttachments([...GYM_EQUIPMENT_PRESETS.commercial.cableAttachments]);
    setShowPlateMath(false);
    setPlateUnit('kg');
    setBarbellInput(20);
    setPlatePairs({ ...DEFAULT_KG_PLATE_PAIRS });
  };

  const applyPreset = (presetId: GymPresetId) => {
    const preset = GYM_EQUIPMENT_PRESETS[presetId];
    setAvailableEquipment({ ...preset.availableEquipment });
    setHasPlates(preset.hasPlates);
    setCableAttachments([...preset.cableAttachments]);
    if (!name.trim()) {
      setName(preset.label);
    }
    if (!preset.hasPlates) {
      setShowPlateMath(false);
    }
  };

  const startEdit = (gym: GymProfile) => {
    setEditingId(gym.id);
    setName(gym.name);
    setAvailableEquipment(
      gym.availableEquipment
        ? { ...gym.availableEquipment }
        : { ...GYM_EQUIPMENT_PRESETS.commercial.availableEquipment },
    );
    setHasPlates(gym.hasPlates !== false);
    setCableAttachments(gym.cableAttachments ? [...gym.cableAttachments] : []);
    setPlateUnit(gym.plateUnit);
    setBarbellInput(
      gym.plateUnit === 'lb' ? round2(kgToLb(gym.barDefaultsKg.barbell)) : gym.barDefaultsKg.barbell,
    );
    setPlatePairs({ ...gym.platePairs });
    setShowPlateMath(false);
  };

  const toggleEquipment = (kind: EquipmentKind) => {
    setAvailableEquipment((prev) => ({
      ...prev,
      [kind]: prev[kind] === false ? true : !prev[kind],
    }));
  };

  const toggleAttachment = (tag: string) => {
    setCableAttachments((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag],
    );
  };

  const handleUnitChange = (nextUnit: 'kg' | 'lb') => {
    setPlateUnit(nextUnit);
    setBarbellInput(nextUnit === 'lb' ? 45 : 20);
    setPlatePairs(nextUnit === 'kg' ? { ...DEFAULT_KG_PLATE_PAIRS } : { ...DEFAULT_LB_PLATE_PAIRS });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const now = Date.now();
    const existing = editingId ? (profiles ?? []).find((p) => p.id === editingId) : undefined;
    const canonicalBarKg = plateUnit === 'lb' ? round2(lbToKg(barbellInput)) : barbellInput;
    const profile: GymProfile = {
      id: existing?.id ?? generateId('gym'),
      name: trimmed,
      plateUnit,
      platePairs,
      barDefaultsKg: {
        barbell: canonicalBarKg,
        ezBar: plateUnit === 'lb' ? round2(lbToKg(25)) : 10,
        trapBar: plateUnit === 'lb' ? round2(lbToKg(55)) : 25,
        smith: plateUnit === 'lb' ? round2(lbToKg(35)) : 15,
      },
      availableEquipment,
      hasPlates,
      cableAttachments: availableEquipment.cable ? cableAttachments : [],
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    await persistGymProfile(profile, !existing || settings?.activeGymId === existing.id);
    resetForm();
  };

  const activeGymId = settings?.activeGymId ?? null;

  const skipMotion = isTestEnvironment();

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label="Gym Profiles"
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
        className="surface-elevated-sheet modal-viewport-sheet w-full sm:max-w-lg max-h-[88dvh] rounded-t-2xl sm:rounded-xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-5 overflow-y-auto overscroll-contain space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-foreground">Gym Profiles</h2>
            <p className="text-xs text-muted-foreground">
              Choose what equipment your gym has to filter exercises transparently.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close gym profiles"
            onClick={onClose}
            className="touch-target w-9 h-9 rounded-lg liquid-pill-glass inline-flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Active Profile Switcher (including All Equipment reset) */}
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => void activateGymProfile(null)}
            className={`surface-glass-card rounded-xl p-3 w-full flex items-center gap-2.5 text-left transition-colors ${
              activeGymId === null ? 'ring-1 ring-cobalt border-cobalt/60' : 'hover:border-border-focus'
            }`}
          >
            <span
              className={`w-6 h-6 rounded-md inline-flex items-center justify-center shrink-0 ${
                activeGymId === null ? 'bg-cobalt text-primary-foreground' : 'liquid-pill-glass'
              }`}
            >
              {activeGymId === null ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : null}
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground">All Equipment (No Filter)</p>
              <p className="text-[11px] text-muted-foreground">
                Show the complete exercise library without gym filtering.
              </p>
            </div>
          </button>

          {(profiles ?? []).map((gym) => {
            const isActive = activeGymId === gym.id;
            return (
              <div
                key={gym.id}
                className={`surface-glass-card rounded-xl p-3 flex items-center justify-between gap-2 ${
                  isActive ? 'ring-1 ring-cobalt border-cobalt/60' : ''
                }`}
              >
                <button
                  type="button"
                  onClick={() => void activateGymProfile(gym.id)}
                  className="flex-1 text-left flex items-center gap-2.5 min-w-0 touch-target"
                >
                  <span
                    className={`w-6 h-6 rounded-md inline-flex items-center justify-center shrink-0 ${
                      isActive ? 'bg-cobalt text-primary-foreground' : 'liquid-pill-glass'
                    }`}
                  >
                    {isActive ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : null}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground truncate">{gym.name}</p>
                    <p className="text-[11px] text-muted-foreground tabular-nums truncate">
                      {summarizeGymEquipment(gym)}
                    </p>
                  </div>
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    aria-label={`Edit ${gym.name}`}
                    onClick={() => startEdit(gym)}
                    className="touch-target w-8 h-8 rounded-lg liquid-pill-glass text-muted-foreground hover:text-foreground inline-flex items-center justify-center"
                  >
                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${gym.name}`}
                    onClick={() => {
                      if (editingId === gym.id) resetForm();
                      void deleteGymProfile(gym.id);
                    }}
                    className="touch-target w-8 h-8 rounded-lg liquid-pill-glass text-coral inline-flex items-center justify-center"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Create / Edit Gym Profile Form */}
        <form onSubmit={handleSubmit} className="surface-glass-card rounded-xl p-4 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {editingId ? 'Edit Gym Profile' : 'Add Gym Profile'}
            </h3>
            {editingId ? (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                Cancel edit
              </button>
            ) : null}
          </div>

          <input
            type="text"
            required
            aria-label="Gym profile name"
            placeholder="e.g. Commercial Gym or Home Garage"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="liquid-input-well w-full px-3.5 py-2 rounded-lg text-sm text-foreground"
          />

          {/* 1-Tap Presets */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-muted-foreground">Quick Presets</p>
            <div className="grid grid-cols-2 gap-1.5">
              {(Object.values(GYM_EQUIPMENT_PRESETS)).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset.id)}
                  className="touch-target px-2.5 py-2 rounded-lg bg-surface-sub border border-border hover:border-border-focus text-left text-xs font-medium text-foreground transition-colors"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Available Equipment Checklist */}
          <div className="space-y-2">
            <p className="text-[11px] font-medium text-muted-foreground">Available Equipment</p>
            <div className="flex flex-wrap gap-1.5">
              {ALL_GYM_EQUIPMENT_ITEMS.map((item) => {
                const enabled = availableEquipment[item.kind] === true;
                return (
                  <button
                    key={item.kind}
                    type="button"
                    aria-pressed={enabled}
                    onClick={() => toggleEquipment(item.kind)}
                    className={`touch-target h-8 px-2.5 rounded-lg text-xs font-medium border transition-colors ${
                      enabled
                        ? 'bg-cobalt/15 border-cobalt/40 text-cobalt font-semibold'
                        : 'bg-surface-sub border-border text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Cable Attachments (when Cable Machine is enabled) */}
          {availableEquipment.cable ? (
            <div className="space-y-1.5 pt-1">
              <p className="text-[11px] font-medium text-muted-foreground">
                Cable Attachments (Optional)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {DEFAULT_CABLE_ATTACHMENTS.map((tag) => {
                  const active = cableAttachments.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleAttachment(tag)}
                      className={`h-7 px-2.5 rounded-md text-[11px] font-medium border transition-colors ${
                        active
                          ? 'bg-surface-elevated border-cobalt/40 text-foreground font-semibold'
                          : 'bg-surface-sub border-border text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* Free-weight Plates Toggle + Collapsed Advanced Plate Math */}
          <div className="rounded-lg border border-border bg-surface-sub p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-medium text-foreground">Free-Weight Plates</p>
                <p className="text-[11px] text-muted-foreground">
                  Enables barbell plate-loading helper during workouts.
                </p>
              </div>
              <GlassSwitch
                ariaLabel="Free-weight plates available"
                checked={hasPlates}
                onChange={() => {
                  const next = !hasPlates;
                  setHasPlates(next);
                  if (!next) setShowPlateMath(false);
                }}
              />
            </div>

            {hasPlates ? (
              <div className="pt-1 border-t border-border">
                <button
                  type="button"
                  aria-expanded={showPlateMath}
                  onClick={() => setShowPlateMath((v) => !v)}
                  className="touch-target w-full flex items-center justify-between py-1 text-xs font-medium text-muted-foreground hover:text-foreground"
                >
                  <span>Barbell &amp; Plate Math (Advanced)</span>
                  {showPlateMath ? (
                    <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>

                {showPlateMath ? (
                  <div className="pt-2 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {(['kg', 'lb'] as const).map((u) => (
                        <button
                          key={u}
                          type="button"
                          onClick={() => handleUnitChange(u)}
                          className={`touch-target h-8 px-3 rounded-lg text-xs font-semibold uppercase whitespace-nowrap shrink-0 ${
                            plateUnit === u
                              ? 'liquid-pill-primary'
                              : 'liquid-pill-glass text-muted-foreground'
                          }`}
                        >
                          {u} plates
                        </button>
                      ))}
                      <label className="ml-auto flex items-center gap-1.5 text-xs text-muted-foreground whitespace-nowrap">
                        <span>Bar ({plateUnit})</span>
                        <input
                          type="number"
                          aria-label="Barbell weight"
                          min={0}
                          step={2.5}
                          value={barbellInput}
                          onChange={(e) => setBarbellInput(Number(e.target.value) || 0)}
                          className="liquid-input-well w-16 px-2 py-1 rounded-md text-xs tabular-nums text-foreground"
                        />
                      </label>
                    </div>

                    <div className="grid grid-cols-4 gap-2">
                      {Object.entries(platePairs).map(([size, count]) => (
                        <label key={size} className="space-y-1 text-[11px] tabular-nums">
                          <span className="text-muted-foreground block">
                            {size} {plateUnit}
                          </span>
                          <input
                            type="number"
                            min={0}
                            max={10}
                            value={count}
                            onChange={(e) =>
                              setPlatePairs((prev) => ({
                                ...prev,
                                [size]: Math.max(0, Number(e.target.value) || 0),
                              }))
                            }
                            className="liquid-input-well w-full px-2 py-1 rounded-md text-foreground"
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>

          <button
            type="submit"
            className="touch-target w-full h-10 rounded-lg liquid-pill-primary text-xs font-semibold inline-flex items-center justify-center gap-1.5"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>{editingId ? 'Update Gym Profile' : 'Save Gym Profile'}</span>
          </button>
        </form>
      </motion.div>
    </motion.div>
  );
}
