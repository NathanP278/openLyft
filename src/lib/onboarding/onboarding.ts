import { db, generateId, type OpenLyftDB } from '@/lib/db/openlyft-db';
import {
  isCloudSyncEnabled,
  isLocalOnlyMode,
  isSyncAuthLocked,
  syncWithServer,
} from '@/lib/db/cloud-sync';
import {
  GOAL_PRESETS,
  createDefaultUserSettings,
  ensureDefaultSettings,
} from '@/lib/settings/modules';
import { installStarterProgram } from '@/lib/routines/starters';
import { maybeAutoSyncSuite } from '@/lib/suite/auto-sync';
import { getTodayIsoDate, round2, type WeightUnit } from '@/lib/units';
import { DEFAULT_KG_PLATE_PAIRS, DEFAULT_LB_PLATE_PAIRS } from '@/lib/training/plates';
import type { EquipmentKind, GymProfile } from '@/types/exercise';
import type { GoalPresetId, UserSettings } from '@/types/settings';
import type { WeightLogEntry } from '@/types/suite';

export const ONBOARDING_DISMISSED_KEY = 'openlyft_onboarding_dismissed_v1';
export const ONBOARDING_DRAFT_KEY = 'openlyft_onboarding_draft_v1';

export type UnitSystem = UserSettings['unitSystem'];
export type OnboardingStepNumber = 1 | 2 | 3 | 4 | 5;
export type BodyweightPrefillSource = 'suite-hint' | 'weight-log' | 'user' | null;

export interface OnboardingGymSelection {
  mode: 'keep-existing' | 'all-equipment' | 'custom';
  presetId?: string | null;
  name?: string;
  availableEquipment?: Partial<Record<EquipmentKind, boolean>>;
  hasPlates?: boolean;
  cableAttachments?: string[];
}

export interface OnboardingDraftTouched {
  units?: boolean;
  goalPreset?: boolean;
  weeklyWorkoutGoal?: boolean;
  bodyweight?: boolean;
  gym?: boolean;
  starterProgram?: boolean;
}

export interface OnboardingDraft {
  step: OnboardingStepNumber;
  unitSystem: UnitSystem;
  weightUnit: WeightUnit;
  goalPreset: GoalPresetId;
  weeklyWorkoutGoal: number;
  bodyweightInput: string;
  bodyweightSource: BodyweightPrefillSource;
  gymSelection?: OnboardingGymSelection;
  starterProgramId: string | null;
  touched?: OnboardingDraftTouched;
}

export interface CompleteOnboardingInput {
  unitSystem: UnitSystem;
  weightUnit: WeightUnit;
  goalPreset: GoalPresetId;
  weeklyWorkoutGoal: number;
  bodyweightKg?: number | null;
  gymSelection?: OnboardingGymSelection | null;
  starterProgramId?: string | null;
  isRerun?: boolean;
}

const openWizardListeners = new Set<() => void>();

export function openOnboardingWizard(): void {
  for (const listener of openWizardListeners) {
    listener();
  }
}

export function subscribeOpenOnboardingWizard(listener: () => void): () => void {
  openWizardListeners.add(listener);
  return () => {
    openWizardListeners.delete(listener);
  };
}

export function isOnboardingDismissed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage?.getItem(ONBOARDING_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function markOnboardingDismissed(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.setItem(ONBOARDING_DISMISSED_KEY, '1');
  } catch {
    // Ignore storage errors
  }
}

export function clearOnboardingDismissed(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.removeItem(ONBOARDING_DISMISSED_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function loadOnboardingDraft(): Partial<OnboardingDraft> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage?.getItem(ONBOARDING_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OnboardingDraft>;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveOnboardingDraft(draft: OnboardingDraft): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.setItem(ONBOARDING_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Ignore storage errors
  }
}

export function clearOnboardingDraft(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.removeItem(ONBOARDING_DRAFT_KEY);
  } catch {
    // Ignore storage errors
  }
}

export async function getLatestWeightLog(
  dbInstance: OpenLyftDB = db,
): Promise<WeightLogEntry | null> {
  const logs = await dbInstance.weightLogs.toArray();
  if (logs.length === 0) return null;
  logs.sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    if (a.recordedAt !== b.recordedAt) return (b.recordedAt ?? '').localeCompare(a.recordedAt ?? '');
    return (b.createdAt ?? 0) - (a.createdAt ?? 0);
  });
  return logs[0] ?? null;
}

export async function hasReturningUserData(
  dbInstance: OpenLyftDB = db,
): Promise<boolean> {
  const [settings, workoutCount, routineCount] = await Promise.all([
    dbInstance.userSettings.get('active'),
    dbInstance.workouts.count(),
    dbInstance.routines.count(),
  ]);

  return (
    Boolean(settings?.onboardingCompleted) ||
    workoutCount > 0 ||
    routineCount > 0
  );
}

export async function shouldAutoOpenOnboarding(
  dbInstance: OpenLyftDB = db,
): Promise<boolean> {
  if (isOnboardingDismissed()) {
    return false;
  }

  const [settings, workoutCount, routineCount] = await Promise.all([
    dbInstance.userSettings.get('active'),
    dbInstance.workouts.count(),
    dbInstance.routines.count(),
  ]);

  if (settings?.onboardingCompleted) {
    return false;
  }

  if (workoutCount > 0 || routineCount > 0) {
    const base = settings ?? createDefaultUserSettings();
    await dbInstance.userSettings.put({
      ...base,
      id: 'active',
      onboardingCompleted: true,
      updatedAt: Date.now(),
    });
    return false;
  }

  return true;
}

export async function completeOnboarding(
  input: CompleteOnboardingInput,
): Promise<UserSettings> {
  const existing = await db.userSettings.get('active');
  const base = existing ?? (await ensureDefaultSettings());
  const presetDef = GOAL_PRESETS[input.goalPreset];

  const preserveCustomModules =
    Boolean(input.isRerun || existing?.onboardingCompleted) &&
    existing !== undefined &&
    existing.goalPreset === input.goalPreset;

  const nextModules = preserveCustomModules
    ? { ...existing.modules }
    : { ...presetDef.modules };
  const nextEffortScale = preserveCustomModules
    ? (existing.effortScale ?? presetDef.effortScale)
    : presetDef.effortScale;

  const weeklyGoal = Math.min(7, Math.max(1, Math.round(input.weeklyWorkoutGoal)));
  const now = Date.now();
  const nextUpdatedAt = Math.max(now, (existing?.updatedAt ?? 0) + 1);

  let nextActiveGymId = base.activeGymId;
  if (input.gymSelection?.mode === 'all-equipment') {
    nextActiveGymId = null;
  } else if (input.gymSelection?.mode === 'custom' && input.gymSelection.availableEquipment) {
    const gymNow = Date.now();
    const plateUnit = input.weightUnit;
    const gymProfile: GymProfile = {
      id: generateId('gym'),
      name: (input.gymSelection.name?.trim() || 'My Gym'),
      plateUnit,
      platePairs: plateUnit === 'lb' ? { ...DEFAULT_LB_PLATE_PAIRS } : { ...DEFAULT_KG_PLATE_PAIRS },
      barDefaultsKg: {
        barbell: plateUnit === 'lb' ? 20.41 : 20,
        ezBar: plateUnit === 'lb' ? 11.34 : 10,
        trapBar: plateUnit === 'lb' ? 24.95 : 25,
        smith: plateUnit === 'lb' ? 15.88 : 15,
      },
      availableEquipment: { ...input.gymSelection.availableEquipment },
      hasPlates: input.gymSelection.hasPlates !== false,
      cableAttachments: input.gymSelection.cableAttachments ?? [],
      createdAt: gymNow,
      updatedAt: gymNow,
    };
    await db.gymProfiles.put(gymProfile);
    nextActiveGymId = gymProfile.id;
  }

  const nextSettings: UserSettings = {
    ...base,
    id: 'active',
    unitSystem: input.unitSystem,
    weightUnit: input.weightUnit,
    goalPreset: input.goalPreset,
    effortScale: nextEffortScale,
    modules: nextModules,
    activeGymId: nextActiveGymId,
    weeklyWorkoutGoal: weeklyGoal,
    onboardingCompleted: true,
    updatedAt: nextUpdatedAt,
  };

  // Write userSettings BEFORE installStarterProgram so starter rotation preserves these settings.
  await db.userSettings.put(nextSettings);

  let weightWritten = false;
  if (
    typeof input.bodyweightKg === 'number' &&
    Number.isFinite(input.bodyweightKg) &&
    input.bodyweightKg > 0 &&
    input.bodyweightKg <= 500
  ) {
    const roundedKg = round2(input.bodyweightKg);
    const latest = await getLatestWeightLog(db);
    const changed = !latest || Math.abs(latest.weightKg - roundedKg) >= 0.01;
    if (changed) {
      const wtNow = Date.now();
      await db.weightLogs.put({
        id: generateId('wt'),
        date: getTodayIsoDate(new Date(wtNow)),
        weightKg: roundedKg,
        source: 'openlyft',
        recordedAt: new Date(wtNow).toISOString(),
        createdAt: wtNow,
        updatedAt: wtNow,
      });
      weightWritten = true;
    }
  }

  let finalSettings = nextSettings;
  if (input.starterProgramId) {
    await installStarterProgram(input.starterProgramId);
    const refreshed = await db.userSettings.get('active');
    if (refreshed) {
      finalSettings = refreshed;
    }
  }

  clearOnboardingDraft();
  clearOnboardingDismissed();

  if (!isLocalOnlyMode() && !isSyncAuthLocked() && isCloudSyncEnabled()) {
    void syncWithServer().catch(() => {});
  }
  if (weightWritten) {
    void maybeAutoSyncSuite('weight').catch(() => {});
  }

  return finalSettings;
}

export async function skipOnboarding(input: {
  unitSystem: UnitSystem;
  weightUnit: WeightUnit;
}): Promise<UserSettings> {
  const existing = await db.userSettings.get('active');
  const base = existing ?? createDefaultUserSettings();

  const now = Date.now();
  const nextSettings: UserSettings = {
    ...base,
    id: 'active',
    unitSystem: input.unitSystem,
    weightUnit: input.weightUnit,
    onboardingCompleted: true,
    updatedAt: Math.max(now, (existing?.updatedAt ?? 0) + 1),
  };

  await db.userSettings.put(nextSettings);
  markOnboardingDismissed();
  clearOnboardingDraft();

  if (!isLocalOnlyMode() && !isSyncAuthLocked() && isCloudSyncEnabled()) {
    void syncWithServer().catch(() => {});
  }

  return nextSettings;
}
