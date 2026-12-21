export const MUSCLES_22 = [
  'chest',
  'front-delts',
  'side-delts',
  'rear-delts',
  'lats',
  'upper-back',
  'trapezius',
  'neck',
  'lower-back',
  'biceps',
  'triceps',
  'forearm',
  'abs',
  'obliques',
  'serratus',
  'quadriceps',
  'hamstring',
  'gluteal',
  'adductors',
  'calves',
  'hip-flexors',
  'tibialis',
] as const;

export type MuscleSlug = (typeof MUSCLES_22)[number];

export type EquipmentKind =
  | 'barbell'
  | 'dumbbell'
  | 'cable'
  | 'machine'
  | 'smith'
  | 'kettlebell'
  | 'ez-bar'
  | 'trap-bar'
  | 'band'
  | 'bodyweight'
  | 'sled'
  | 'cardio'
  | 'other';

export type DumbbellLoadMode = 'each' | 'total' | 'as';
export type LoadKind = 'pairs' | 'single' | 'none';

export type BodyweightMode = 'bodyweight' | 'assisted' | 'none';

export interface CatalogExercise {
  id: string; // permanent lowercase kebab-case slug
  name: string;
  gymManeId?: string;
  openGymId?: string;
  aliases: string[];
  artSlug?: string;
  instructions: string[];
  primaryMuscle: MuscleSlug;
  secondaryMuscles: MuscleSlug[];
  equipment: EquipmentKind;
  machineKind?: string;
  hold?: boolean;
  assisted?: boolean;
  eachSideDefault?: boolean;
  dbLoadDefault?: DumbbellLoadMode;
  ladderId?: string;
  ladderStep?: number;
  bodyweightLoadPct?: number;
  bodyweightMode?: BodyweightMode;
  biomechanicsNote?: string;
}

export interface CustomExercise extends CatalogExercise {
  isCustom?: true;
  baseExerciseId?: string | null;
  notes?: string | null;
  photoDataUrl?: string | null;
  createdAt: number;
  updatedAt: number;
}

export type ProgressionPolicy =
  | 'off'
  | 'linear'
  | 'greyskull'
  | 'double'
  | 'volume'
  | 'wave';

export interface WaveWeek {
  label?: string;
  sets: Array<{ pctTm: number; reps: number; amrap?: boolean }>;
  isDeload?: boolean;
}

export interface WaveBlockConfig {
  name?: string;
  trainingMaxKg: number;
  tmBumpKg?: number;
  weeks: WaveWeek[];
  startSessionCount?: number;
}

export interface ProgressionRule {
  policy: ProgressionPolicy;
  stepKg?: number;
  repsMin?: number;
  repsMax?: number;
  setsMin?: number;
  setsMax?: number;
  deloadPct?: number;
  stallThreshold?: number;
  maxRpe?: number | null;
  minRir?: number | null;
  wave?: WaveBlockConfig | null;
}

export interface ExerciseConfig {
  id: string; // keyed by exerciseId
  unit?: 'kg' | 'lb' | null;
  barKg?: number | null;
  loadKind?: LoadKind | null;
  stackWeightsKg?: number[] | null;
  dbLoad?: DumbbellLoadMode | null;
  eachSide?: boolean | null;
  assisted?: boolean | null;
  hold?: boolean | null;
  bodyweightLoadPctOverride?: number | null;
  progression?: ProgressionRule | null;
  trainingMaxKg?: number | null;
  restSec?: number | null;
  switchSidesSec?: number | null;
  favourite?: boolean;
  mergedInto?: string | null;
  pinnedNote?: string | null;
  updatedAt: number;
}

export interface GymProfile {
  id: string;
  name: string;
  isDefault?: boolean;
  plateUnit: 'kg' | 'lb';
  platePairs: Record<string, number>;
  barDefaultsKg: {
    barbell: number;
    ezBar: number;
    trapBar: number;
    smith: number;
  };
  dumbbellRackKg?: number[];
  availableEquipment?: Partial<Record<EquipmentKind, boolean>>;
  hasPlates?: boolean;
  cableAttachments?: string[];
  machineStacksKg?: Record<string, number[]>;
  createdAt: number;
  updatedAt: number;
}
