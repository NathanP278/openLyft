import Dexie, { type Table } from 'dexie';
import type {
  WorkoutSession,
  ActiveWorkoutDraft,
  Routine,
  RoutineFolder,
  TrainingDaySummary,
  ExercisePinnedNote,
  ProgressPhotoRecord,
  RestDayEntry,
} from '@/types/workout';
import type {
  CatalogExercise,
  CustomExercise,
  ExerciseConfig,
  GymProfile,
} from '@/types/exercise';
import type { UserSettings, BodyMeasurementEntry } from '@/types/settings';
import type {
  WeightLogEntry,
  SyncTableName,
  SyncTombstone,
} from '@/types/suite';
import { createCentralSyncMiddleware, registerDefaultSyncDb } from './cloud-sync';

export const SYNC_TABLE_NAMES = [
  'workouts',
  'routines',
  'routineFolders',
  'customExercises',
  'exerciseConfigs',
  'exerciseNotes',
  'gymProfiles',
  'weightLogs',
  'bodyMeasurements',
  'userSettings',
  'trainingDays',
  'restDays',
] as const satisfies readonly SyncTableName[];

export interface CatalogMetaRecord {
  key: string;
  value: unknown;
  updatedAt: number;
}

export interface ExerciseArtCacheRecord {
  slug: string;
  frames: string[];
  updatedAt: number;
}

export class OpenLyftDB extends Dexie {
  workouts!: Table<WorkoutSession, string>;
  activeWorkout!: Table<ActiveWorkoutDraft, string>;
  routines!: Table<Routine, string>;
  routineFolders!: Table<RoutineFolder, string>;
  customExercises!: Table<CustomExercise, string>;
  exerciseConfigs!: Table<ExerciseConfig, string>;
  gymProfiles!: Table<GymProfile, string>;
  weightLogs!: Table<WeightLogEntry, string>;
  bodyMeasurements!: Table<BodyMeasurementEntry, string>;
  userSettings!: Table<UserSettings, string>;
  trainingDays!: Table<TrainingDaySummary, string>;
  tombstones!: Table<SyncTombstone, string>;
  exerciseNotes!: Table<ExercisePinnedNote, string>;
  progressPhotos!: Table<ProgressPhotoRecord, string>;
  restDays!: Table<RestDayEntry, string>;

  constructor() {
    super('openLyftDB');
    const v1Stores = {
      workouts: 'id, date, startedAt, routineId, updatedAt',
      activeWorkout: 'id',
      routines: 'id, folderId, order, updatedAt',
      routineFolders: 'id, order, updatedAt',
      customExercises: 'id, name, primaryMuscle, updatedAt',
      exerciseConfigs: 'id, updatedAt',
      gymProfiles: 'id, name, updatedAt',
      weightLogs: 'id, date, createdAt, updatedAt',
      bodyMeasurements: 'id, date, updatedAt',
      userSettings: 'id, updatedAt',
      trainingDays: 'id, date, updatedAt',
      tombstones: 'id, tableName, deletedAt',
    };
    this.version(1).stores(v1Stores);
    this.version(2).stores({
      ...v1Stores,
      bodyMeasurements: 'id, date, recordedAt, updatedAt',
      exerciseNotes: 'exerciseId, updatedAt',
      progressPhotos: 'id, date, pose, createdAt',
      restDays: 'date, updatedAt',
    });
    this.use(createCentralSyncMiddleware(() => this));
  }
}

export class OpenLyftCacheDB extends Dexie {
  catalogMeta!: Table<CatalogMetaRecord, string>;
  exercises!: Table<CatalogExercise, string>;
  exerciseArtCache!: Table<ExerciseArtCacheRecord, string>;

  constructor() {
    super('openLyftCacheDB');
    this.version(1).stores({
      catalogMeta: 'key',
      exercises: 'id, primaryMuscle, equipment',
      exerciseArtCache: 'slug',
    });
  }
}

export const generateId = (prefix?: string): string =>
  prefix ? `${prefix}_${crypto.randomUUID()}` : crypto.randomUUID();

export const db = new OpenLyftDB();
registerDefaultSyncDb(db);
export const cacheDb = new OpenLyftCacheDB();
