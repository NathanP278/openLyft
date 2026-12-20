import type { BodyweightMode, DumbbellLoadMode, MuscleSlug } from './exercise';

export type SetPhase = 'warmup' | 'work';
export type SetType = 'normal' | 'drop' | 'failure' | 'restPause' | 'cluster';
export type WeightOrigin = 'plan' | 'last' | 'manual';

export interface SideSetData {
  weightKg?: number | null;
  reps?: number | null; // 0 allowed for failed PR / skill attempt
  durationSec?: number | null;
  done: boolean;
  rir?: number | null; // canonical internal effort: 0..5 (RPE = 10 - RIR)
  weightOrigin?: WeightOrigin;
}

export interface WorkoutSet {
  id: string;
  phase: SetPhase;
  type: SetType;
  weightKg?: number | null;
  reps?: number | null; // 0 is valid when done=true (failed attempt)
  partialReps?: number | null; // lengthened/integrated partials (logged as "10 + 3")
  durationSec?: number | null;
  distanceM?: number | null;
  done: boolean;
  completedAt?: number | null;
  rir?: number | null; // canonical effort (RPE UI displays 10 - rir)
  sides?: { L: SideSetData; R: SideSetData } | null;
  halfDone?: boolean; // side 1 complete, waiting on switch-sides timer
  drops?: Array<{ weightKg: number; reps: number }>;
  clusters?: Array<{ reps: number; restSec: number }>;
  restSecOverride?: number | null;
  tempo?: string | null; // e.g. "3-1-1-0"
  note?: string | null;
  weightOrigin?: WeightOrigin; // stripped on finish
}

export interface WorkoutExercise {
  id: string;
  exerciseId: string;
  routineSlotId?: string | null;
  nameSnapshot: string;
  supersetGroupId?: string | null;
  supersetMode?: 'superset' | 'jump' | null;
  swappedFrom?: string | null;
  dbLoadSnapshot?: DumbbellLoadMode;
  unitSnapshot?: 'kg' | 'lb';
  gymIdSnapshot?: string | null;
  bodyweightLoadPctSnapshot?: number | null;
  bodyweightModeSnapshot?: BodyweightMode;
  note?: string | null;
  sets: WorkoutSet[];
}

export interface WorkoutSession {
  id: string;
  date: string; // 'YYYY-MM-DD'
  startedAt: number;
  finishedAt: number;
  durationSec: number;
  pausedSec: number;
  name: string;
  routineId?: string | null;
  gymId?: string | null;
  bodyWeightKgSnapshot?: number | null;
  isDeload?: boolean;
  note?: string | null;
  rating?: number | null;
  exercises: WorkoutExercise[];
  createdAt: number;
  updatedAt: number;
}

export interface ActiveWorkoutDraft {
  id: 'current';
  date: string; // 'YYYY-MM-DD'
  startedAt: number;
  pausedAt?: number | null;
  pausedSec: number;
  pausedSecAtLastSet?: number;
  name: string;
  routineId?: string | null;
  gymId?: string | null;
  bodyWeightKgSnapshot?: number | null;
  isDeload?: boolean;
  note?: string | null;
  exercises: WorkoutExercise[];
  restEndsAt?: number | null;
  restTotalSec?: number | null;
  restIsSwitchSides?: boolean;
  holdEndsAt?: number | null;
  holdTotalSec?: number | null;
  reopenedFromWorkoutId?: string | null;
  originalFinishedAt?: number | null;
  originalDurationSec?: number | null;
  updatedAt: number;
}

export interface RoutineSetTarget {
  phase: 'warmup' | 'work';
  type?: SetType;
  targetWeightKg?: number | null;
  repsMin?: number | null;
  repsMax?: number | null;
  targetDurationSec?: number | null;
}

export interface RoutineSlot {
  id: string;
  exerciseId: string;
  nameSnapshot: string;
  sets: number;
  warmupSets?: number;
  repsMin?: number | null;
  repsMax?: number | null;
  targetWeightKg?: number | null;
  targetDurationSec?: number | null;
  targetRir?: number | null;
  restSec?: number | null;
  supersetGroupId?: string | null;
  supersetMode?: 'superset' | 'jump' | null;
  note?: string | null;
  setTargets?: RoutineSetTarget[];
}

export interface Routine {
  id: string;
  name: string;
  folderId?: string | null;
  order: number;
  note?: string | null;
  slots: RoutineSlot[];
  createdAt: number;
  updatedAt: number;
}

export interface RoutineFolder {
  id: string;
  name: string;
  order: number;
  collapsed?: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface TrainingDaySummary {
  id: string; // YYYY-MM-DD
  date: string;
  sessionCount: number;
  durationSec: number;
  workingSets: number;
  volumeKg: number;
  primaryMuscles: MuscleSlug[];
  sessionNames: string[];
  updatedAt: number;
}

export interface ExercisePinnedNote {
  exerciseId: string;
  note: string;
  updatedAt: number;
}

export type ProgressPhotoPose = 'front' | 'side' | 'back';

export interface ProgressPhotoRecord {
  id: string;
  date: string; // 'YYYY-MM-DD'
  pose: ProgressPhotoPose;
  blob: Blob;
  mimeType: 'image/webp' | 'image/jpeg';
  width: number;
  height: number;
  note?: string;
  createdAt: number;
}

export interface RestDayEntry {
  date: string; // 'YYYY-MM-DD'
  note?: string;
  updatedAt: number;
}
