'use client';

import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, ArrowRight, Sparkles } from 'lucide-react';
import { db } from '@/lib/db/openlyft-db';
import {
  getLastOpenSuiteHints,
  subscribeOpenSuiteHints,
} from '@/lib/db/cloud-sync';
import {
  clearOnboardingDraft,
  completeOnboarding,
  getLatestWeightLog,
  loadOnboardingDraft,
  saveOnboardingDraft,
  skipOnboarding,
  type BodyweightPrefillSource,
  type OnboardingDraftTouched,
  type OnboardingGymSelection,
  type OnboardingStepNumber,
  type UnitSystem,
} from '@/lib/onboarding/onboarding';
import {
  OnboardingStep1,
  OnboardingStep2,
  OnboardingStep3,
  OnboardingStep4,
  OnboardingStepGym,
} from './onboarding-steps';
import {
  DURATION_UI,
  EASE_EXPRESSIVE,
  isTestEnvironment,
  triggerHaptic,
} from '@/lib/motion';
import { kgToLb, lbToKg, round2, type WeightUnit } from '@/lib/units';
import type { GymProfile } from '@/types/exercise';
import type { GoalPresetId, UserSettings } from '@/types/settings';
import type { OpenSuiteHints } from '@/types/suite';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

const STEP_META: Record<
  OnboardingStepNumber,
  { title: string; subtitle: string }
> = {
  1: {
    title: 'Welcome to openLyft',
    subtitle: 'Choose your units and how you want to store your training data.',
  },
  2: {
    title: 'How do you like to train?',
    subtitle: 'Starts calm. Every module can be toggled anytime in Settings.',
  },
  3: {
    title: 'Weekly goal & body snapshot',
    subtitle: 'Set a realistic target and optionally log your starting bodyweight.',
  },
  4: {
    title: 'Your gym equipment',
    subtitle: 'Tell us what equipment you have so your exercise library stays relevant.',
  },
  5: {
    title: 'Pick a starter split',
    subtitle: 'Install a proven rotation in one tap or start completely blank.',
  },
};

function formatWeightInput(weightKg: number, unit: WeightUnit): string {
  const val = unit === 'lb' ? kgToLb(weightKg) : weightKg;
  return String(round2(val));
}

function deriveUnitsFromHints(hints: OpenSuiteHints | null): {
  unitSystem: UnitSystem;
  weightUnit: WeightUnit;
  fromHints: boolean;
} {
  if (hints?.unitSystem || hints?.weightUnit) {
    const unitSystem: UnitSystem =
      hints.unitSystem ?? (hints.weightUnit === 'lb' ? 'imperial' : 'metric');
    const weightUnit: WeightUnit =
      hints.weightUnit ?? (unitSystem === 'imperial' ? 'lb' : 'kg');
    return { unitSystem, weightUnit, fromHints: true };
  }
  return { unitSystem: 'metric', weightUnit: 'kg', fromHints: false };
}

interface InitialWizardState {
  step: OnboardingStepNumber;
  unitSystem: UnitSystem;
  weightUnit: WeightUnit;
  goalPreset: GoalPresetId;
  weeklyWorkoutGoal: number;
  bodyweightInput: string;
  bodyweightSource: BodyweightPrefillSource;
  prefillWeightKg: number | null;
  gymSelection: OnboardingGymSelection;
  starterProgramId: string | null;
  sharedOpenCaloryHint: boolean;
  touched: OnboardingDraftTouched;
}

function buildInitialState(isRerun: boolean): InitialWizardState {
  const hints = getLastOpenSuiteHints();
  const draft = isRerun ? null : loadOnboardingDraft();
  const hintUnits = deriveUnitsFromHints(hints);
  const touched: OnboardingDraftTouched = draft?.touched ? { ...draft.touched } : {};

  const unitSystem: UnitSystem =
    draft?.unitSystem === 'metric' || draft?.unitSystem === 'imperial'
      ? draft.unitSystem
      : hintUnits.unitSystem;
  const weightUnit: WeightUnit =
    draft?.weightUnit === 'kg' || draft?.weightUnit === 'lb'
      ? draft.weightUnit
      : hintUnits.weightUnit;

  const step: OnboardingStepNumber =
    draft?.step === 1 ||
    draft?.step === 2 ||
    draft?.step === 3 ||
    draft?.step === 4 ||
    draft?.step === 5
      ? draft.step
      : 1;

  const goalPreset: GoalPresetId = draft?.goalPreset ?? 'general';
  const weeklyWorkoutGoal =
    typeof draft?.weeklyWorkoutGoal === 'number' &&
    draft.weeklyWorkoutGoal >= 2 &&
    draft.weeklyWorkoutGoal <= 7
      ? draft.weeklyWorkoutGoal
      : 4;

  let bodyweightInput = typeof draft?.bodyweightInput === 'string' ? draft.bodyweightInput : '';
  let bodyweightSource: BodyweightPrefillSource = draft?.bodyweightSource ?? null;
  let prefillWeightKg: number | null = null;

  if (
    !touched.bodyweight &&
    !bodyweightInput &&
    typeof hints?.profileWeightKg === 'number' &&
    hints.profileWeightKg > 0
  ) {
    prefillWeightKg = hints.profileWeightKg;
    bodyweightInput = formatWeightInput(hints.profileWeightKg, weightUnit);
    bodyweightSource = 'suite-hint';
  }

  return {
    step,
    unitSystem,
    weightUnit,
    goalPreset,
    weeklyWorkoutGoal,
    bodyweightInput,
    bodyweightSource,
    prefillWeightKg,
    gymSelection: draft?.gymSelection ?? { mode: 'all-equipment' },
    starterProgramId: isRerun ? null : (draft?.starterProgramId ?? null),
    sharedOpenCaloryHint: Boolean(hints?.sharedOpenCalory && hintUnits.fromHints),
    touched,
  };
}

interface HydrationSnapshot {
  existingSettings: UserSettings | undefined;
  existingGym: GymProfile | null;
  routineCount: number;
  latestWeight: Awaited<ReturnType<typeof getLatestWeightLog>>;
  hints: OpenSuiteHints | null;
}

async function readOnboardingHydrationSnapshot(): Promise<HydrationSnapshot> {
  const [existingSettings, routineCount, latestWeight] = await Promise.all([
    db.userSettings.get('active'),
    db.routines.count(),
    getLatestWeightLog(db),
  ]);
  const existingGym = existingSettings?.activeGymId
    ? ((await db.gymProfiles.get(existingSettings.activeGymId)) ?? null)
    : null;
  return {
    existingSettings,
    existingGym,
    routineCount,
    latestWeight,
    hints: getLastOpenSuiteHints(),
  };
}

export interface OnboardingWizardProps {
  open: boolean;
  isRerun?: boolean;
  onClose: () => void;
}

export function OnboardingWizard({
  open,
  isRerun = false,
  onClose,
}: OnboardingWizardProps): React.ReactElement | null {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const [initial] = useState<InitialWizardState>(() => buildInitialState(isRerun));
  const [step, setStep] = useState<OnboardingStepNumber>(initial.step);
  const [unitSystem, setUnitSystem] = useState<UnitSystem>(initial.unitSystem);
  const [weightUnit, setWeightUnit] = useState<WeightUnit>(initial.weightUnit);
  const [goalPreset, setGoalPreset] = useState<GoalPresetId>(initial.goalPreset);
  const [weeklyWorkoutGoal, setWeeklyWorkoutGoal] = useState<number>(initial.weeklyWorkoutGoal);
  const [bodyweightInput, setBodyweightInput] = useState<string>(initial.bodyweightInput);
  const [bodyweightSource, setBodyweightSource] = useState<BodyweightPrefillSource>(
    initial.bodyweightSource,
  );
  const [prefillWeightKg, setPrefillWeightKg] = useState<number | null>(
    initial.prefillWeightKg,
  );
  const [gymSelection, setGymSelection] = useState<OnboardingGymSelection>(initial.gymSelection);
  const [existingGym, setExistingGym] = useState<GymProfile | null>(null);
  const [starterProgramId, setStarterProgramId] = useState<string | null>(
    initial.starterProgramId,
  );
  const [sharedOpenCaloryHint, setSharedOpenCaloryHint] = useState<boolean>(
    initial.sharedOpenCaloryHint,
  );
  const [hasExistingRoutines, setHasExistingRoutines] = useState<boolean>(false);
  const [existingGoalPreset, setExistingGoalPreset] = useState<GoalPresetId | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [touched, setTouched] = useState<OnboardingDraftTouched>(initial.touched);

  const userTouchedUnitsRef = useRef(Boolean(initial.touched.units));
  const userTouchedGoalRef = useRef(Boolean(initial.touched.goalPreset));
  const userTouchedWeeklyRef = useRef(Boolean(initial.touched.weeklyWorkoutGoal));
  const userTouchedWeightRef = useRef(Boolean(initial.touched.bodyweight));
  const userTouchedGymRef = useRef(Boolean(initial.touched.gym));
  const userTouchedStarterRef = useRef(Boolean(initial.touched.starterProgram));
  const savingRef = useRef(false);
  const unitsRef = useRef({ unitSystem, weightUnit });

  useEffect(() => {
    unitsRef.current = { unitSystem, weightUnit };
  }, [unitSystem, weightUnit]);

  const applyHydratedSnapshot = useCallback(
    ({ existingSettings, existingGym: hydratedGym, routineCount, latestWeight, hints }: HydrationSnapshot) => {
      const hintUnits = deriveUnitsFromHints(hints);
      const hasRoutines = routineCount > 0;

      setHasExistingRoutines(hasRoutines);
      setExistingGoalPreset(existingSettings?.goalPreset ?? null);
      setExistingGym(hydratedGym);
      if (!userTouchedGymRef.current && isRerun && hydratedGym) {
        setGymSelection({ mode: 'keep-existing' });
      }
      setSharedOpenCaloryHint(Boolean(hints?.sharedOpenCalory && hintUnits.fromHints));

      let effectiveWeightUnit = unitsRef.current.weightUnit;

      if (!userTouchedUnitsRef.current) {
        if (isRerun && existingSettings) {
          setUnitSystem(existingSettings.unitSystem);
          setWeightUnit(existingSettings.weightUnit);
          effectiveWeightUnit = existingSettings.weightUnit;
        } else if (hintUnits.fromHints) {
          setUnitSystem(hintUnits.unitSystem);
          setWeightUnit(hintUnits.weightUnit);
          effectiveWeightUnit = hintUnits.weightUnit;
        } else if (existingSettings && existingSettings.updatedAt > 0) {
          setUnitSystem(existingSettings.unitSystem);
          setWeightUnit(existingSettings.weightUnit);
          effectiveWeightUnit = existingSettings.weightUnit;
        }
      }

      if (!userTouchedGoalRef.current && existingSettings) {
        setGoalPreset(existingSettings.goalPreset);
      }

      if (
        !userTouchedWeeklyRef.current &&
        typeof existingSettings?.weeklyWorkoutGoal === 'number' &&
        existingSettings.weeklyWorkoutGoal >= 2 &&
        existingSettings.weeklyWorkoutGoal <= 7
      ) {
        setWeeklyWorkoutGoal(existingSettings.weeklyWorkoutGoal);
      }

      if (!userTouchedStarterRef.current && (isRerun || hasRoutines)) {
        setStarterProgramId(null);
      }

      if (!userTouchedWeightRef.current) {
        if (latestWeight && latestWeight.weightKg > 0) {
          setPrefillWeightKg(latestWeight.weightKg);
          setBodyweightInput(formatWeightInput(latestWeight.weightKg, effectiveWeightUnit));
          setBodyweightSource('weight-log');
        } else if (typeof hints?.profileWeightKg === 'number' && hints.profileWeightKg > 0) {
          setPrefillWeightKg(hints.profileWeightKg);
          setBodyweightInput(formatWeightInput(hints.profileWeightKg, effectiveWeightUnit));
          setBodyweightSource('suite-hint');
        }
      }
    },
    [isRerun],
  );

  const refreshFromDbAndHints = useCallback(() => {
    void readOnboardingHydrationSnapshot()
      .then((snapshot) => {
        applyHydratedSnapshot(snapshot);
      })
      .catch(() => {
        // Non-fatal if IndexedDB is temporarily unavailable
      });
  }, [applyHydratedSnapshot]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const syncHydration = () => {
      void readOnboardingHydrationSnapshot()
        .then((snapshot) => {
          if (active) {
            applyHydratedSnapshot(snapshot);
          }
        })
        .catch(() => {
          // Non-fatal if IndexedDB is temporarily unavailable
        });
    };
    syncHydration();
    const unsub = subscribeOpenSuiteHints(syncHydration);
    return () => {
      active = false;
      unsub();
    };
  }, [open, applyHydratedSnapshot]);

  // Persist draft state while open (first-run wizard)
  useEffect(() => {
    if (!open || isRerun) return;
    saveOnboardingDraft({
      step,
      unitSystem,
      weightUnit,
      goalPreset,
      weeklyWorkoutGoal,
      bodyweightInput,
      bodyweightSource,
      gymSelection,
      starterProgramId,
      touched,
    });
  }, [
    open,
    isRerun,
    step,
    unitSystem,
    weightUnit,
    goalPreset,
    weeklyWorkoutGoal,
    bodyweightInput,
    bodyweightSource,
    gymSelection,
    starterProgramId,
    touched,
  ]);

  // Open / close native <dialog> via showModal() with jsdom fallback
  useIsomorphicLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.hasAttribute('open')) {
        if (typeof dialog.showModal === 'function') {
          try {
            dialog.showModal();
          } catch {
            dialog.setAttribute('open', '');
          }
        } else {
          dialog.setAttribute('open', '');
        }
      }
    } else if (dialog.hasAttribute('open')) {
      if (typeof dialog.close === 'function') {
        try {
          dialog.close();
        } catch {
          dialog.removeAttribute('open');
        }
      } else {
        dialog.removeAttribute('open');
      }
    }

    return () => {
      if (dialog.hasAttribute('open')) {
        if (typeof dialog.close === 'function') {
          try {
            dialog.close();
          } catch {
            dialog.removeAttribute('open');
          }
        } else {
          dialog.removeAttribute('open');
        }
      }
    };
  }, [open]);

  const handleSkip = useCallback(async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    setIsSaving(true);
    triggerHaptic(8);
    try {
      await skipOnboarding({
        unitSystem: unitsRef.current.unitSystem,
        weightUnit: unitsRef.current.weightUnit,
      });
      onClose();
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  }, [onClose]);

  // Intercept native Escape / cancel event so skip persistence runs cleanly
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !open) return;

    const onCancel = (e: Event) => {
      e.preventDefault();
      void handleSkip();
    };

    dialog.addEventListener('cancel', onCancel);
    return () => {
      dialog.removeEventListener('cancel', onCancel);
    };
  }, [open, handleSkip]);

  const handleSelectUnits = useCallback(
    (nextSystem: UnitSystem, nextUnit: WeightUnit) => {
      userTouchedUnitsRef.current = true;
      setTouched((prev) => (prev.units ? prev : { ...prev, units: true }));
      const prevUnit = unitsRef.current.weightUnit;
      setUnitSystem(nextSystem);
      setWeightUnit(nextUnit);

      if (prevUnit !== nextUnit) {
        if (
          (bodyweightSource === 'suite-hint' || bodyweightSource === 'weight-log') &&
          prefillWeightKg !== null
        ) {
          setBodyweightInput(formatWeightInput(prefillWeightKg, nextUnit));
        } else if (bodyweightInput.trim() !== '') {
          const parsed = parseFloat(bodyweightInput.trim());
          if (Number.isFinite(parsed) && parsed > 0) {
            const kg = prevUnit === 'lb' ? lbToKg(parsed) : parsed;
            setBodyweightInput(formatWeightInput(kg, nextUnit));
          }
        }
      }
    },
    [bodyweightInput, bodyweightSource, prefillWeightKg],
  );

  const handleSelectGoalPreset = useCallback((nextPreset: GoalPresetId) => {
    userTouchedGoalRef.current = true;
    setTouched((prev) => (prev.goalPreset ? prev : { ...prev, goalPreset: true }));
    setGoalPreset(nextPreset);
  }, []);

  const handleSelectWeeklyGoal = useCallback((days: number) => {
    userTouchedWeeklyRef.current = true;
    setTouched((prev) =>
      prev.weeklyWorkoutGoal ? prev : { ...prev, weeklyWorkoutGoal: true },
    );
    setWeeklyWorkoutGoal(days);
  }, []);

  const handleChangeBodyweight = useCallback((value: string) => {
    userTouchedWeightRef.current = true;
    setTouched((prev) => (prev.bodyweight ? prev : { ...prev, bodyweight: true }));
    setBodyweightInput(value);
    setBodyweightSource(value.trim() ? 'user' : null);
  }, []);

  const handleSelectStarterProgram = useCallback((programId: string | null) => {
    userTouchedStarterRef.current = true;
    setTouched((prev) =>
      prev.starterProgram ? prev : { ...prev, starterProgram: true },
    );
    setStarterProgramId(programId);
  }, []);

  const handleReturningUserSynced = useCallback(() => {
    clearOnboardingDraft();
    onClose();
  }, [onClose]);

  const handleComplete = useCallback(async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    setIsSaving(true);
    triggerHaptic(10);

    try {
      const parsed = parseFloat(bodyweightInput.trim());
      const bodyweightKg =
        Number.isFinite(parsed) && parsed > 0
          ? weightUnit === 'lb'
            ? round2(lbToKg(parsed))
            : round2(parsed)
          : null;

      await completeOnboarding({
        unitSystem,
        weightUnit,
        goalPreset,
        weeklyWorkoutGoal,
        bodyweightKg,
        gymSelection,
        starterProgramId,
        isRerun,
      });
      onClose();
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  }, [
    bodyweightInput,
    goalPreset,
    gymSelection,
    isRerun,
    onClose,
    starterProgramId,
    unitSystem,
    weeklyWorkoutGoal,
    weightUnit,
  ]);

  if (!open) return null;

  const meta = STEP_META[step];

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      data-testid="onboarding-wizard"
      className="onboarding-dialog open:flex flex-col surface-elevated-sheet rounded-2xl w-[min(36rem,calc(100vw-1.5rem))] max-h-[92dvh] m-auto p-0 overflow-hidden text-foreground"
    >
      <header className="px-5 pt-5 pb-3.5 border-b border-border space-y-3 shrink-0">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 rounded-lg bg-surface-sub border border-border flex items-center justify-center text-cobalt shrink-0">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
            <span className="text-xs font-mono font-medium text-muted-foreground">
              Step {step} of 5
            </span>
          </div>

          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleSkip()}
            className="touch-target tactile-press h-8 px-3 rounded-lg liquid-pill-glass text-xs font-medium text-muted-foreground hover:text-foreground shrink-0 disabled:opacity-50"
          >
            Skip for now
          </button>
        </div>

        <div className="grid grid-cols-5 gap-1.5" aria-hidden="true">
          {([1, 2, 3, 4, 5] as const).map((segment) => (
            <div
              key={segment}
              className={`h-1.5 rounded-full transition-colors ${
                segment <= step ? 'bg-cobalt' : 'bg-[var(--surface-track)]'
              }`}
            />
          ))}
        </div>

        <div className="space-y-0.5">
          <h1
            id={titleId}
            className="text-lg sm:text-xl font-bold tracking-tight text-foreground"
          >
            {meta.title}
          </h1>
          <p className="text-xs text-muted-foreground">{meta.subtitle}</p>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-5 py-4">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={step}
            initial={isTestEnvironment() ? false : { opacity: 0, x: 14 }}
            animate={{ opacity: 1, x: 0 }}
            exit={isTestEnvironment() ? undefined : { opacity: 0, x: -14 }}
            transition={{ duration: isTestEnvironment() ? 0 : DURATION_UI, ease: EASE_EXPRESSIVE }}
          >
            {step === 1 && (
              <OnboardingStep1
                unitSystem={unitSystem}
                weightUnit={weightUnit}
                sharedOpenCaloryHint={sharedOpenCaloryHint}
                isRerun={isRerun}
                onSelectUnits={handleSelectUnits}
                onReturningUserSynced={handleReturningUserSynced}
                onHintsRefreshed={refreshFromDbAndHints}
              />
            )}
            {step === 2 && (
              <OnboardingStep2
                goalPreset={goalPreset}
                existingGoalPreset={existingGoalPreset}
                isRerun={isRerun}
                onSelectGoalPreset={handleSelectGoalPreset}
              />
            )}
            {step === 3 && (
              <OnboardingStep3
                weeklyWorkoutGoal={weeklyWorkoutGoal}
                weightUnit={weightUnit}
                bodyweightInput={bodyweightInput}
                bodyweightSource={bodyweightSource}
                onSelectWeeklyGoal={handleSelectWeeklyGoal}
                onChangeBodyweight={handleChangeBodyweight}
              />
            )}
            {step === 4 && (
              <OnboardingStepGym
                gymSelection={gymSelection}
                existingGym={existingGym}
                isRerun={isRerun}
                onChangeGymSelection={(next) => {
                  userTouchedGymRef.current = true;
                  setGymSelection(next);
                  setTouched((prev) => ({ ...prev, gym: true }));
                }}
              />
            )}
            {step === 5 && (
              <OnboardingStep4
                unitSystem={unitSystem}
                weightUnit={weightUnit}
                goalPreset={goalPreset}
                weeklyWorkoutGoal={weeklyWorkoutGoal}
                starterProgramId={starterProgramId}
                hasExistingRoutines={hasExistingRoutines}
                gymPresetId={gymSelection.mode === 'custom' ? gymSelection.presetId : null}
                onSelectStarterProgram={handleSelectStarterProgram}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      <footer className="px-5 py-4 border-t border-border flex items-center justify-between gap-3 shrink-0">
        {step > 1 ? (
          <button
            type="button"
            disabled={isSaving}
            onClick={() => {
              triggerHaptic(6);
              setStep((prev) => (prev > 1 ? ((prev - 1) as OnboardingStepNumber) : prev));
            }}
            className="touch-target tactile-press inline-flex items-center gap-1.5 rounded-lg liquid-pill-glass h-10 px-4 text-sm font-semibold text-foreground disabled:opacity-50"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back</span>
          </button>
        ) : (
          <span />
        )}

        {step < 5 ? (
          <button
            type="button"
            disabled={isSaving}
            onClick={() => {
              triggerHaptic(8);
              setStep((prev) => (prev < 5 ? ((prev + 1) as OnboardingStepNumber) : prev));
            }}
            className="touch-target inline-flex items-center gap-1.5 rounded-lg liquid-pill-primary h-10 px-5 text-sm font-semibold disabled:opacity-50"
          >
            <span>Continue</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleComplete()}
            className="touch-target rounded-lg liquid-pill-primary h-10 px-5 text-sm font-semibold disabled:opacity-50"
          >
            {isSaving ? 'Saving…' : 'Start Lifting'}
          </button>
        )}
      </footer>
    </dialog>
  );
}
