'use client';

import React, { useId, useState } from 'react';
import {
  Check,
  Cloud,
  CloudOff,
  Dumbbell,
  Lock,
  Scale,
  Sparkles,
} from 'lucide-react';
import { SyncUnlockCard } from '@/components/auth/sync-unlock-card';
import { isLocalOnlyMode, useLocalOnlyConfig } from '@/lib/config/local-only';
import { disableLocalOnlyWithSessionCheck } from '@/lib/config/local-only-client';
import {
  setSyncAuthLocked,
  syncWithServer,
  useSyncAuthLocked,
} from '@/lib/db/cloud-sync';
import {
  hasReturningUserData,
  type BodyweightPrefillSource,
  type OnboardingGymSelection,
  type UnitSystem,
} from '@/lib/onboarding/onboarding';
import { GOAL_PRESETS, GOAL_PRESET_ORDER } from '@/lib/settings/modules';
import { STARTER_PROGRAMS } from '@/lib/routines/starters';
import {
  ALL_GYM_EQUIPMENT_ITEMS,
  GYM_EQUIPMENT_PRESETS,
  type GymPresetId,
} from '@/lib/equipment/gym-presets';
import { triggerHaptic } from '@/lib/motion';
import type { WeightUnit } from '@/lib/units';
import type { EquipmentKind, GymProfile } from '@/types/exercise';
import type { GoalPresetId } from '@/types/settings';

const WEEKLY_GOAL_OPTIONS = [2, 3, 4, 5, 6, 7] as const;

export interface Step1Props {
  unitSystem: UnitSystem;
  weightUnit: WeightUnit;
  sharedOpenCaloryHint: boolean;
  isRerun: boolean;
  onSelectUnits: (unitSystem: UnitSystem, weightUnit: WeightUnit) => void;
  onReturningUserSynced: () => void;
  onHintsRefreshed: () => void;
}

export function OnboardingStep1({
  unitSystem,
  sharedOpenCaloryHint,
  isRerun,
  onSelectUnits,
  onReturningUserSynced,
  onHintsRefreshed,
}: Step1Props) {
  const { isLocalOnly, isLockedByServer, setLocalOnly } = useLocalOnlyConfig();
  const syncAuthLocked = useSyncAuthLocked();
  const [checkingSession, setCheckingSession] = useState(false);
  const [modeNote, setModeNote] = useState<string | null>(null);

  async function handleSelectStandardMode() {
    if (isLockedByServer || checkingSession) return;
    triggerHaptic(6);

    if (!isLocalOnly && !syncAuthLocked) {
      setModeNote(null);
      return;
    }

    setCheckingSession(true);
    setModeNote('Checking Cloud Sync session…');
    try {
      const result = await disableLocalOnlyWithSessionCheck({ awaitSync: true });
      if (result.status === 'auth-locked') {
        setModeNote('Enter your sync passphrase to unlock Cloud Sync.');
      } else if (result.status === 'offline') {
        setModeNote('Offline right now — changes will sync when back online.');
      } else {
        setModeNote(null);
        if (!isRerun && (await hasReturningUserData())) {
          onReturningUserSynced();
          return;
        }
        onHintsRefreshed();
      }
    } finally {
      setCheckingSession(false);
    }
  }

  function handleSelectLocalOnly() {
    if (checkingSession) return;
    triggerHaptic(6);
    setLocalOnly(true);
    setSyncAuthLocked(false);
    setModeNote(null);
  }

  async function handleInlineUnlocked() {
    setCheckingSession(true);
    setModeNote('Syncing your cloud data…');
    try {
      try {
        await syncWithServer();
      } catch {
        // Allow user to proceed locally if sync transiently fails after unlock
      }
      if (isLocalOnlyMode()) {
        return;
      }
      if (!isRerun && (await hasReturningUserData())) {
        if (isLocalOnlyMode()) {
          return;
        }
        onReturningUserSynced();
        return;
      }
      setModeNote('Cloud Sync unlocked.');
      onHintsRefreshed();
    } finally {
      setCheckingSession(false);
    }
  }

  return (
    <div className="space-y-5">
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Units
          </h2>
          {sharedOpenCaloryHint && (
            <span className="inline-flex items-center gap-1 rounded-md surface-glass-pill px-2 py-0.5 text-[11px] font-medium text-cobalt">
              <Sparkles className="w-3 h-3" aria-hidden="true" />
              Matched to openCalory
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            aria-pressed={unitSystem === 'metric'}
            onClick={() => {
              triggerHaptic(6);
              onSelectUnits('metric', 'kg');
            }}
            className={`text-left rounded-xl p-3.5 transition-colors surface-glass-card flex items-start justify-between gap-2 ${
              unitSystem === 'metric'
                ? 'ring-1 ring-cobalt border-cobalt/60'
                : 'hover:border-border-focus'
            }`}
          >
            <div>
              <div className="text-sm font-semibold text-foreground">Metric</div>
              <div className="text-xs text-muted-foreground font-mono mt-0.5">kg · cm</div>
            </div>
            <SelectionDot selected={unitSystem === 'metric'} />
          </button>

          <button
            type="button"
            aria-pressed={unitSystem === 'imperial'}
            onClick={() => {
              triggerHaptic(6);
              onSelectUnits('imperial', 'lb');
            }}
            className={`text-left rounded-xl p-3.5 transition-colors surface-glass-card flex items-start justify-between gap-2 ${
              unitSystem === 'imperial'
                ? 'ring-1 ring-cobalt border-cobalt/60'
                : 'hover:border-border-focus'
            }`}
          >
            <div>
              <div className="text-sm font-semibold text-foreground">Imperial</div>
              <div className="text-xs text-muted-foreground font-mono mt-0.5">lb · ft·in</div>
            </div>
            <SelectionDot selected={unitSystem === 'imperial'} />
          </button>
        </div>
      </section>

      <section className="space-y-2.5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Connection Mode
        </h2>

        {isLockedByServer ? (
          <div className="surface-glass-card rounded-xl p-3.5 flex items-start gap-3">
            <div className="w-8 h-8 rounded-lg surface-glass-pill flex items-center justify-center text-muted-foreground shrink-0">
              <CloudOff className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="space-y-0.5 min-w-0">
              <div className="text-sm font-semibold text-foreground">
                Local-Only Mode (Server Locked)
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                This deployment enforces LOCAL_ONLY on the server. All workouts stay strictly on
                this device with zero sync requests.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={checkingSession}
                aria-pressed={!isLocalOnly}
                onClick={() => void handleSelectStandardMode()}
                className={`text-left rounded-xl p-3.5 transition-colors surface-glass-card flex items-start justify-between gap-2 disabled:opacity-60 ${
                  !isLocalOnly
                    ? 'ring-1 ring-cobalt border-cobalt/60'
                    : 'hover:border-border-focus'
                }`}
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                    <Cloud className="w-3.5 h-3.5 text-cobalt" aria-hidden="true" />
                    <span>Standard Mode</span>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Cloud Sync &amp; openSuite when configured on your server.
                  </p>
                </div>
                <SelectionDot selected={!isLocalOnly} />
              </button>

              <button
                type="button"
                disabled={checkingSession}
                aria-pressed={isLocalOnly}
                onClick={handleSelectLocalOnly}
                className={`text-left rounded-xl p-3.5 transition-colors surface-glass-card flex items-start justify-between gap-2 disabled:opacity-60 ${
                  isLocalOnly
                    ? 'ring-1 ring-cobalt border-cobalt/60'
                    : 'hover:border-border-focus'
                }`}
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                    <CloudOff className="w-3.5 h-3.5 text-muted-foreground" aria-hidden="true" />
                    <span>Local-Only Mode</span>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Device-only IndexedDB storage with zero network sync calls.
                  </p>
                </div>
                <SelectionDot selected={isLocalOnly} />
              </button>
            </div>

            {!isLocalOnly && syncAuthLocked && (
              <div className="surface-glass-card rounded-xl p-3.5 space-y-2.5 border-amber/40">
                <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                  <Lock className="w-3.5 h-3.5 text-amber" aria-hidden="true" />
                  <span>Unlock Cloud Sync</span>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Your server requires a sync passphrase. Unlock now to restore existing data or
                  switch back to Local-Only Mode.
                </p>
                <SyncUnlockCard compact onUnlocked={handleInlineUnlocked} />
              </div>
            )}

            {modeNote && (
              <p className="text-xs text-muted-foreground px-1">{modeNote}</p>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

export interface Step2Props {
  goalPreset: GoalPresetId;
  existingGoalPreset: GoalPresetId | null;
  isRerun: boolean;
  onSelectGoalPreset: (preset: GoalPresetId) => void;
}

export function OnboardingStep2({
  goalPreset,
  existingGoalPreset,
  isRerun,
  onSelectGoalPreset,
}: Step2Props) {
  return (
    <div className="space-y-2.5">
      {GOAL_PRESET_ORDER.map((presetId) => {
        const preset = GOAL_PRESETS[presetId];
        const isSelected = goalPreset === presetId;
        const enabledCount = Object.values(preset.modules).filter(Boolean).length;
        const keepsCustom = isRerun && existingGoalPreset === presetId;
        return (
          <button
            key={presetId}
            type="button"
            aria-pressed={isSelected}
            onClick={() => {
              triggerHaptic(6);
              onSelectGoalPreset(presetId);
            }}
            className={`w-full text-left rounded-xl p-3.5 transition-colors surface-glass-card flex items-start justify-between gap-3 ${
              isSelected
                ? 'ring-1 ring-cobalt border-cobalt/60'
                : 'hover:border-border-focus'
            }`}
          >
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-semibold text-foreground">
                  {preset.label}
                </span>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-md surface-glass-pill text-muted-foreground">
                  {enabledCount} {enabledCount === 1 ? 'module' : 'modules'}
                </span>
                {keepsCustom && (
                  <span className="text-[11px] px-2 py-0.5 rounded-md surface-glass-pill text-cobalt font-medium">
                    Current · keeps custom modules
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {preset.description}
              </p>
            </div>
            <SelectionDot selected={isSelected} />
          </button>
        );
      })}
    </div>
  );
}

export interface Step3Props {
  weeklyWorkoutGoal: number;
  weightUnit: WeightUnit;
  bodyweightInput: string;
  bodyweightSource: BodyweightPrefillSource;
  onSelectWeeklyGoal: (days: number) => void;
  onChangeBodyweight: (value: string) => void;
}

export function OnboardingStep3({
  weeklyWorkoutGoal,
  weightUnit,
  bodyweightInput,
  bodyweightSource,
  onSelectWeeklyGoal,
  onChangeBodyweight,
}: Step3Props) {
  const weightInputId = useId();

  return (
    <div className="space-y-5">
      <section className="space-y-2.5">
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Weekly Training Target
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            How many days per week do you plan to lift?
          </p>
        </div>

        <div className="grid grid-cols-6 gap-2">
          {WEEKLY_GOAL_OPTIONS.map((days) => {
            const isSelected = weeklyWorkoutGoal === days;
            return (
              <button
                key={days}
                type="button"
                aria-label={`${days} days per week`}
                aria-pressed={isSelected}
                onClick={() => {
                  triggerHaptic(6);
                  onSelectWeeklyGoal(days);
                }}
                className={`touch-target tactile-press rounded-lg py-2.5 flex flex-col items-center justify-center font-mono text-sm font-semibold transition-colors ${
                  isSelected
                    ? 'liquid-pill-primary'
                    : 'surface-glass-card text-foreground hover:border-border-focus'
                }`}
              >
                <span>{days}</span>
                <span className="text-[10px] font-sans font-normal opacity-80">
                  days
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <label
            htmlFor={weightInputId}
            className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground"
          >
            <Scale className="w-3.5 h-3.5 text-cobalt" aria-hidden="true" />
            <span>Bodyweight ({weightUnit})</span>
            <span className="normal-case font-normal text-muted-foreground/80">
              · Optional
            </span>
          </label>

          {bodyweightSource === 'suite-hint' && (
            <span className="inline-flex items-center gap-1 rounded-md surface-glass-pill px-2 py-0.5 text-[11px] font-medium text-cobalt">
              <Sparkles className="w-3 h-3" aria-hidden="true" />
              Prefilled from openCalory
            </span>
          )}
        </div>

        <div className="relative">
          <input
            id={weightInputId}
            type="number"
            inputMode="decimal"
            step="0.1"
            min="20"
            max="500"
            value={bodyweightInput}
            onChange={(e) => onChangeBodyweight(e.target.value)}
            placeholder={weightUnit === 'kg' ? 'e.g. 78.5' : 'e.g. 173'}
            className="liquid-input-well w-full rounded-lg px-3.5 py-2.5 pr-12 text-sm font-mono tabular-nums text-foreground"
          />
          <span
            aria-hidden="true"
            className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-mono text-muted-foreground"
          >
            {weightUnit}
          </span>
        </div>

        <p className="text-xs text-muted-foreground leading-relaxed">
          Used for bodyweight exercises, relative strength metrics, and shared openSuite trends.
          Leave blank to skip.
        </p>
      </section>
    </div>
  );
}

export interface StepGymProps {
  gymSelection: OnboardingGymSelection;
  existingGym: GymProfile | null;
  isRerun: boolean;
  onChangeGymSelection: (next: OnboardingGymSelection) => void;
}

export function OnboardingStepGym({
  gymSelection,
  existingGym,
  isRerun,
  onChangeGymSelection,
}: StepGymProps) {
  const selectPreset = (presetId: GymPresetId) => {
    const preset = GYM_EQUIPMENT_PRESETS[presetId];
    triggerHaptic(6);
    onChangeGymSelection({
      mode: 'custom',
      presetId,
      name: preset.label,
      availableEquipment: { ...preset.availableEquipment },
      hasPlates: preset.hasPlates,
      cableAttachments: [...preset.cableAttachments],
    });
  };

  const toggleItem = (kind: EquipmentKind) => {
    if (gymSelection.mode !== 'custom' || !gymSelection.availableEquipment) return;
    triggerHaptic(4);
    onChangeGymSelection({
      ...gymSelection,
      availableEquipment: {
        ...gymSelection.availableEquipment,
        [kind]: !gymSelection.availableEquipment[kind],
      },
    });
  };

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        {isRerun && existingGym ? (
          <button
            type="button"
            aria-pressed={gymSelection.mode === 'keep-existing'}
            onClick={() => {
              triggerHaptic(6);
              onChangeGymSelection({ mode: 'keep-existing' });
            }}
            className={`w-full text-left rounded-xl p-3.5 transition-colors surface-glass-card flex items-start justify-between gap-3 ${
              gymSelection.mode === 'keep-existing'
                ? 'ring-1 ring-cobalt border-cobalt/60'
                : 'hover:border-border-focus'
            }`}
          >
            <div className="min-w-0 space-y-0.5">
              <div className="text-sm font-semibold text-foreground">
                Keep current gym profile ({existingGym.name})
              </div>
              <p className="text-xs text-muted-foreground">
                Leave your active gym equipment setup unchanged.
              </p>
            </div>
            <SelectionDot selected={gymSelection.mode === 'keep-existing'} />
          </button>
        ) : null}

        <button
          type="button"
          aria-pressed={gymSelection.mode === 'all-equipment'}
          onClick={() => {
            triggerHaptic(6);
            onChangeGymSelection({ mode: 'all-equipment' });
          }}
          className={`w-full text-left rounded-xl p-3.5 transition-colors surface-glass-card flex items-start justify-between gap-3 ${
            gymSelection.mode === 'all-equipment'
              ? 'ring-1 ring-cobalt border-cobalt/60'
              : 'hover:border-border-focus'
          }`}
        >
          <div className="min-w-0 space-y-0.5">
            <div className="text-sm font-semibold text-foreground">
              All Equipment (Skip filter)
            </div>
            <p className="text-xs text-muted-foreground">
              Show every exercise in the library. You can set up a gym profile anytime in Exercises.
            </p>
          </div>
          <SelectionDot selected={gymSelection.mode === 'all-equipment'} />
        </button>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {Object.values(GYM_EQUIPMENT_PRESETS).map((preset) => {
            const selected =
              gymSelection.mode === 'custom' && gymSelection.presetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={selected}
                onClick={() => selectPreset(preset.id)}
                className={`text-left rounded-xl p-3.5 transition-colors surface-glass-card flex items-start justify-between gap-2 ${
                  selected
                    ? 'ring-1 ring-cobalt border-cobalt/60'
                    : 'hover:border-border-focus'
                }`}
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="text-sm font-semibold text-foreground">{preset.label}</div>
                  <p className="text-[11px] text-muted-foreground leading-relaxed">
                    {preset.description}
                  </p>
                </div>
                <SelectionDot selected={selected} />
              </button>
            );
          })}
        </div>
      </div>

      {gymSelection.mode === 'custom' && gymSelection.availableEquipment ? (
        <section className="rounded-xl border border-border bg-surface-sub p-3.5 space-y-2">
          <p className="text-xs font-semibold text-foreground">Fine-tune available equipment</p>
          <div className="flex flex-wrap gap-1.5">
            {ALL_GYM_EQUIPMENT_ITEMS.map((item) => {
              const enabled = gymSelection.availableEquipment?.[item.kind] === true;
              return (
                <button
                  key={item.kind}
                  type="button"
                  aria-pressed={enabled}
                  onClick={() => toggleItem(item.kind)}
                  className={`touch-target h-8 px-2.5 rounded-lg text-xs font-medium border transition-colors ${
                    enabled
                      ? 'bg-cobalt/15 border-cobalt/40 text-cobalt font-semibold'
                      : 'bg-surface-elevated/40 border-border text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </section>
      ) : null}
    </div>
  );
}

export interface Step4Props {
  unitSystem: UnitSystem;
  weightUnit: WeightUnit;
  goalPreset: GoalPresetId;
  weeklyWorkoutGoal: number;
  starterProgramId: string | null;
  hasExistingRoutines: boolean;
  gymPresetId?: string | null;
  onSelectStarterProgram: (programId: string | null) => void;
}

export function OnboardingStep4({
  unitSystem,
  weightUnit,
  goalPreset,
  weeklyWorkoutGoal,
  starterProgramId,
  hasExistingRoutines,
  gymPresetId,
  onSelectStarterProgram,
}: Step4Props) {
  const { isLocalOnly } = useLocalOnlyConfig();
  const preset = GOAL_PRESETS[goalPreset];
  const enabledCount = Object.values(preset.modules).filter(Boolean).length;
  const selectedProgram = STARTER_PROGRAMS.find((p) => p.id === starterProgramId) ?? null;

  const blankLabel = hasExistingRoutines
    ? 'Keep my current routines'
    : 'Start blank — build my own';
  const blankDescription = hasExistingRoutines
    ? 'Keep your existing routines and schedule untouched.'
    : 'Skip starter templates and build custom routines whenever you want.';

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <p className="text-xs text-muted-foreground leading-relaxed">
          Selecting a starter program installs its routines and sets it as your active rotation.
        </p>

        <button
          type="button"
          aria-pressed={starterProgramId === null}
          onClick={() => {
            triggerHaptic(6);
            onSelectStarterProgram(null);
          }}
          className={`w-full text-left rounded-xl p-3.5 transition-colors surface-glass-card flex items-start justify-between gap-3 ${
            starterProgramId === null
              ? 'ring-1 ring-cobalt border-cobalt/60'
              : 'hover:border-border-focus'
          }`}
        >
          <div className="min-w-0 space-y-0.5">
            <div className="text-sm font-semibold text-foreground">{blankLabel}</div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              {blankDescription}
            </p>
          </div>
          <SelectionDot selected={starterProgramId === null} />
        </button>

        {STARTER_PROGRAMS.map((program) => {
          const isSelected = starterProgramId === program.id;
          return (
            <button
              key={program.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => {
                triggerHaptic(6);
                onSelectStarterProgram(program.id);
              }}
              className={`w-full text-left rounded-xl p-3.5 transition-colors surface-glass-card flex items-start justify-between gap-3 ${
                isSelected
                  ? 'ring-1 ring-cobalt border-cobalt/60'
                  : 'hover:border-border-focus'
              }`}
            >
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <Dumbbell className="w-3.5 h-3.5 text-cobalt" aria-hidden="true" />
                  <span className="text-sm font-semibold text-foreground">
                    {program.name}
                  </span>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded-md surface-glass-pill text-muted-foreground">
                    {program.routines.length}{' '}
                    {program.routines.length === 1 ? 'routine' : 'routines'}
                  </span>
                  {gymPresetId === 'bodyweight-only' && program.id === 'calisthenics-levels' ? (
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-emerald/15 text-emerald">
                      Matches your gym
                    </span>
                  ) : null}
                </div>
                <p className="text-xs text-muted-foreground">{program.tagline}</p>
                <p className="text-[11px] text-muted-foreground/85">
                  Installs as your active rotation.
                </p>
              </div>
              <SelectionDot selected={isSelected} />
            </button>
          );
        })}
      </div>

      <section
        aria-label="Setup summary"
        className="surface-glass-card rounded-xl p-3.5 space-y-2"
      >
        <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Ready to lift
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
          <div>
            <dt className="text-muted-foreground">Units</dt>
            <dd className="font-semibold text-foreground">
              {unitSystem === 'imperial' ? 'Imperial' : 'Metric'} ({weightUnit})
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Mode</dt>
            <dd className="font-semibold text-foreground">
              {isLocalOnly ? 'Local-Only' : 'Standard'}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Focus</dt>
            <dd className="font-semibold text-foreground">
              {preset.label} ({enabledCount} {enabledCount === 1 ? 'module' : 'modules'})
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Weekly Goal</dt>
            <dd className="font-semibold text-foreground tabular-nums">
              {weeklyWorkoutGoal} days / week
            </dd>
          </div>
          <div className="col-span-2">
            <dt className="text-muted-foreground">Starter Split</dt>
            <dd className="font-semibold text-foreground">
              {selectedProgram ? selectedProgram.name : blankLabel}
            </dd>
          </div>
        </dl>
      </section>
    </div>
  );
}

function SelectionDot({ selected }: { selected: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`mt-0.5 w-5 h-5 rounded-full flex items-center justify-center shrink-0 transition-colors ${
        selected
          ? 'bg-cobalt text-primary-foreground'
          : 'border border-border-focus/50 bg-surface-sub'
      }`}
    >
      {selected && <Check className="w-3 h-3 stroke-[3]" />}
    </span>
  );
}
