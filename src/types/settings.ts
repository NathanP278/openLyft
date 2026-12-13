import type { MuscleSlug } from './exercise';

export interface FeatureModules {
  progression: boolean; // Auto-progression rules, %TM waves, "why" strip, deload triggers
  effort: boolean; // RIR or RPE column + effort-capped progression + RPE e1RM
  equipmentMath: boolean; // Gym profiles, DP plate deltas, machine pin stacks, dumbbell racks
  unilateral: boolean; // L/R split sets, switch-sides timer, paired-dumbbell 2x toggle
  intensifiers: boolean; // Dropsets, rest-pause/myo-reps, clusters, tempo, 0-rep fail sets
  recovery: boolean; // 21-muscle ACWR fatigue decay, readiness %, weekly hard-set targets
  calisthenics: boolean; // Timed holds clock, assisted exercises, 31-exercise progression ladders
}

export type GoalPresetId =
  | 'general'
  | 'hypertrophy'
  | 'powerlifting'
  | 'calisthenics'
  | 'power';

export type ScheduleMode = 'rotation' | 'weekly';
export type WeekdayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';
export type EffortScale = 'rir' | 'rpe';

export interface SuiteBridgeSettings {
  enabled: boolean;
  syncWeight: boolean;
  pushTrainingDays: boolean;
  lastSyncedAt?: number | null;
}

export interface UserSettings {
  id: 'active';
  unitSystem: 'metric' | 'imperial';
  weightUnit: 'kg' | 'lb';
  effortScale?: EffortScale;
  defaultRestSec?: number;
  defaultSwitchSidesSec?: number;
  weeklyWorkoutGoal?: number | null;
  modules: FeatureModules;
  goalPreset: GoalPresetId;
  activeGymId: string | null;
  scheduleMode: ScheduleMode;
  rotationIds: string[];
  rotationIndex: number;
  weeklyPlan: Partial<Record<WeekdayKey, string | null>>;
  dayOverrides: Record<string, string | null>;
  muscleWeeklyGoals: Partial<Record<MuscleSlug, number>>;
  bodyMapSex: 'male' | 'female';
  audioRespectSilentSwitch: boolean;
  wakeLockEnabled: boolean;
  smartSupersetScroll?: boolean;
  suiteBridge: SuiteBridgeSettings;
  onboardingCompleted: boolean;
  updatedAt: number;
}

export type MeasurementPoint =
  | 'neck'
  | 'shoulders'
  | 'chest'
  | 'leftBicep'
  | 'rightBicep'
  | 'leftForearm'
  | 'rightForearm'
  | 'waist'
  | 'abdomen'
  | 'hips'
  | 'leftThigh'
  | 'rightThigh'
  | 'leftCalf'
  | 'rightCalf';

export interface BodyMeasurementEntry {
  id: string;
  date: string; // 'YYYY-MM-DD'
  recordedAt?: number;
  unit?: 'cm' | 'in';
  values?: Partial<Record<MeasurementPoint, number>>;
  bodyFatPct?: number | null;
  neckCm?: number | null;
  shouldersCm?: number | null;
  chestCm?: number | null;
  waistCm?: number | null;
  abdomenCm?: number | null;
  hipsCm?: number | null;
  bicepLeftCm?: number | null;
  bicepRightCm?: number | null;
  forearmLeftCm?: number | null;
  forearmRightCm?: number | null;
  thighLeftCm?: number | null;
  thighRightCm?: number | null;
  calfLeftCm?: number | null;
  calfRightCm?: number | null;
  note?: string | null;
  createdAt: number;
  updatedAt: number;
}
