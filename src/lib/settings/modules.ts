import { db } from '@/lib/db/openlyft-db';
import type {
  EffortScale,
  FeatureModules,
  GoalPresetId,
  UserSettings,
} from '@/types/settings';

export const DEFAULT_MODULES: FeatureModules = {
  progression: false,
  effort: false,
  equipmentMath: false,
  unilateral: false,
  intensifiers: false,
  recovery: false,
  calisthenics: true,
};

export interface GoalPresetDefinition {
  id: GoalPresetId;
  label: string;
  description: string;
  effortScale: EffortScale;
  modules: FeatureModules;
}

export const GOAL_PRESETS: Record<GoalPresetId, GoalPresetDefinition> = {
  general: {
    id: 'general',
    label: 'Just Starting / General Fitness',
    description:
      'Simple workout logging with timed holds, monthly progress summaries, and live routine muscle maps.',
    effortScale: 'rir',
    modules: { ...DEFAULT_MODULES },
  },
  hypertrophy: {
    id: 'hypertrophy',
    label: 'Hypertrophy / Bodybuilding',
    description:
      'Automatic load suggestions, RIR effort logging, gym equipment math, left/right sets, advanced set types, and muscle recovery.',
    effortScale: 'rir',
    modules: {
      progression: true,
      effort: true,
      equipmentMath: true,
      unilateral: true,
      intensifiers: true,
      recovery: true,
      calisthenics: false,
    },
  },
  powerlifting: {
    id: 'powerlifting',
    label: 'Strength / Powerlifting',
    description:
      'Structured strength progression, RPE effort tracking, barbell plate calculator, and muscle recovery.',
    effortScale: 'rpe',
    modules: {
      progression: true,
      effort: true,
      equipmentMath: true,
      unilateral: false,
      intensifiers: false,
      recovery: true,
      calisthenics: false,
    },
  },
  calisthenics: {
    id: 'calisthenics',
    label: 'Calisthenics / Bodyweight',
    description:
      'Timed hold clock, assisted lifts, bodyweight skill progressions, left/right splits, and muscle recovery.',
    effortScale: 'rir',
    modules: {
      progression: true,
      effort: false,
      equipmentMath: false,
      unilateral: true,
      intensifiers: false,
      recovery: true,
      calisthenics: true,
    },
  },
  power: {
    id: 'power',
    label: 'Power User (All On)',
    description:
      'Turns on all 7 training modules — progression, effort tracking, plate math, unilateral sets, advanced sets, recovery, and calisthenics.',
    effortScale: 'rir',
    modules: {
      progression: true,
      effort: true,
      equipmentMath: true,
      unilateral: true,
      intensifiers: true,
      recovery: true,
      calisthenics: true,
    },
  },
};

export const GOAL_PRESET_ORDER: readonly GoalPresetId[] = [
  'general',
  'hypertrophy',
  'powerlifting',
  'calisthenics',
  'power',
];

export function createDefaultUserSettings(now: number = Date.now()): UserSettings {
  return {
    id: 'active',
    unitSystem: 'metric',
    weightUnit: 'kg',
    effortScale: 'rir',
    defaultRestSec: 90,
    defaultSwitchSidesSec: 15,
    weeklyWorkoutGoal: 4,
    modules: { ...DEFAULT_MODULES },
    goalPreset: 'general',
    activeGymId: null,
    scheduleMode: 'rotation',
    rotationIds: [],
    rotationIndex: 0,
    weeklyPlan: {},
    dayOverrides: {},
    muscleWeeklyGoals: {},
    bodyMapSex: 'male',
    audioRespectSilentSwitch: true,
    wakeLockEnabled: true,
    smartSupersetScroll: true,
    suiteBridge: {
      enabled: true,
      syncWeight: true,
      pushTrainingDays: true,
      lastSyncedAt: null,
    },
    onboardingCompleted: false,
    updatedAt: now,
  };
}

export async function ensureDefaultSettings(): Promise<UserSettings> {
  const existing = await db.userSettings.get('active');
  if (existing) {
    const sb = existing.suiteBridge;
    if (
      sb &&
      sb.enabled === false &&
      sb.syncWeight === false &&
      sb.pushTrainingDays === false &&
      sb.lastSyncedAt == null
    ) {
      const upgraded: UserSettings = {
        ...existing,
        suiteBridge: {
          enabled: true,
          syncWeight: true,
          pushTrainingDays: true,
          lastSyncedAt: null,
        },
        updatedAt: existing.updatedAt === 0 ? 0 : Date.now(),
      };
      await db.userSettings.put(upgraded);
      return upgraded;
    }
    return existing;
  }
  // Seed synthetic defaults with updatedAt = 0 so any real cloud userSettings (updatedAt > 0) always win LWW sync.
  const defaults = createDefaultUserSettings(0);
  await db.userSettings.put(defaults);
  return defaults;
}

export async function applyGoalPreset(preset: GoalPresetId): Promise<UserSettings> {
  const definition = GOAL_PRESETS[preset];
  const current = (await db.userSettings.get('active')) ?? createDefaultUserSettings();
  const next: UserSettings = {
    ...current,
    id: 'active',
    goalPreset: preset,
    effortScale: definition.effortScale,
    modules: { ...definition.modules },
    onboardingCompleted: true,
    updatedAt: Date.now(),
  };
  await db.userSettings.put(next);
  return next;
}
