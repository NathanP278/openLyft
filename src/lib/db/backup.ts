import type { Table } from 'dexie';
import { z } from 'zod';
import { db, SYNC_TABLE_NAMES } from './openlyft-db';
import {
  DIRTY_SYNC_KEY, PENDING_REPLACE_SYNC_KEY,
  isCloudSyncEnabled, isLocalOnlyMode, runWithoutCentralSyncEcho, syncWithServer,
} from './cloud-sync';
import { MUSCLES_22 } from '@/types/exercise';
import type { SyncTableName } from '@/types/suite';

export const MuscleSlugSchema = z.enum(MUSCLES_22);
export const EquipmentKindSchema = z.enum([
  'barbell', 'dumbbell', 'cable', 'machine', 'smith', 'kettlebell',
  'ez-bar', 'trap-bar', 'band', 'bodyweight', 'sled', 'cardio', 'other',
]);
export const DumbbellLoadModeSchema = z.enum(['each', 'total', 'as']);
export const LoadKindSchema = z.enum(['pairs', 'single', 'none']);
export const SetPhaseSchema = z.enum(['warmup', 'work']);
export const SetTypeSchema = z.enum(['normal', 'drop', 'failure', 'restPause', 'cluster']);
export const WeightOriginSchema = z.enum(['plan', 'last', 'manual']);
export const ProgressionPolicySchema = z.enum(['off', 'linear', 'greyskull', 'double', 'volume', 'wave']);
export const WeekdayKeySchema = z.enum(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);

const optNum = z.number().nullable().optional();
const optStr = z.string().nullable().optional();
const optBool = z.boolean().nullable().optional();

export const SideSetDataSchema = z.object({
  weightKg: optNum,
  reps: optNum,
  durationSec: optNum,
  done: z.boolean(),
  rir: optNum,
  weightOrigin: WeightOriginSchema.optional(),
});

export const WorkoutSetSchema = z.object({
  id: z.string(),
  phase: SetPhaseSchema,
  type: SetTypeSchema,
  weightKg: optNum,
  reps: optNum,
  partialReps: optNum,
  durationSec: optNum,
  distanceM: optNum,
  done: z.boolean(),
  completedAt: optNum,
  rir: optNum,
  sides: z.object({ L: SideSetDataSchema, R: SideSetDataSchema }).nullable().optional(),
  halfDone: z.boolean().optional(),
  drops: z.array(z.object({ weightKg: z.number(), reps: z.number() })).optional(),
  clusters: z.array(z.object({ reps: z.number(), restSec: z.number() })).optional(),
  restSecOverride: optNum,
  tempo: optStr,
  note: optStr,
  weightOrigin: WeightOriginSchema.optional(),
});

export const BodyweightModeSchema = z.enum(['bodyweight', 'assisted', 'none']);

export const WorkoutExerciseSchema = z.object({
  id: z.string(),
  exerciseId: z.string(),
  routineSlotId: optStr,
  nameSnapshot: z.string(),
  supersetGroupId: optStr,
  supersetMode: z.enum(['superset', 'jump']).nullable().optional(),
  swappedFrom: optStr,
  dbLoadSnapshot: DumbbellLoadModeSchema.optional(),
  unitSnapshot: z.enum(['kg', 'lb']).optional(),
  gymIdSnapshot: optStr,
  bodyweightLoadPctSnapshot: z.number().min(0).max(1).nullable().optional(),
  bodyweightModeSnapshot: BodyweightModeSchema.optional(),
  note: optStr,
  sets: z.array(WorkoutSetSchema),
});

export const WorkoutSessionSchema = z.object({
  id: z.string(),
  date: z.string(),
  startedAt: z.number(),
  finishedAt: z.number(),
  durationSec: z.number(),
  pausedSec: z.number(),
  name: z.string(),
  routineId: optStr,
  gymId: optStr,
  bodyWeightKgSnapshot: optNum,
  isDeload: z.boolean().optional(),
  note: optStr,
  rating: optNum,
  exercises: z.array(WorkoutExerciseSchema),
  createdAt: z.number(),
  updatedAt: z.number(),
});

export const RoutineSetTargetSchema = z.object({
  phase: z.enum(['warmup', 'work']),
  type: SetTypeSchema.optional(),
  targetWeightKg: optNum,
  repsMin: optNum,
  repsMax: optNum,
  targetDurationSec: optNum,
});

export const RoutineSlotSchema = z.object({
  id: z.string(),
  exerciseId: z.string(),
  nameSnapshot: z.string(),
  sets: z.number(),
  warmupSets: z.number().optional(),
  repsMin: optNum,
  repsMax: optNum,
  targetWeightKg: optNum,
  targetDurationSec: optNum,
  targetRir: optNum,
  restSec: optNum,
  supersetGroupId: optStr,
  supersetMode: z.enum(['superset', 'jump']).nullable().optional(),
  note: optStr,
  setTargets: z.array(RoutineSetTargetSchema).optional(),
});

export const RoutineSchema = z.object({
  id: z.string(),
  name: z.string(),
  folderId: optStr,
  order: z.number(),
  note: optStr,
  slots: z.array(RoutineSlotSchema),
  createdAt: z.number(),
  updatedAt: z.number(),
});

export const RoutineFolderSchema = z.object({
  id: z.string(),
  name: z.string(),
  order: z.number(),
  collapsed: z.boolean().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
});

const PhotoDataUrlSchema = z
  .string()
  .max(62_000)
  .regex(/^data:image\/(webp|jpeg);base64,[A-Za-z0-9+/=]+$/)
  .nullable()
  .optional();

export const CustomExerciseSchema = z.object({
  id: z.string(),
  name: z.string(),
  gymManeId: z.string().optional(),
  openGymId: z.string().optional(),
  aliases: z.array(z.string()).default([]),
  artSlug: z.string().optional(),
  instructions: z.array(z.string()).default([]),
  primaryMuscle: MuscleSlugSchema,
  secondaryMuscles: z.array(MuscleSlugSchema).default([]),
  equipment: EquipmentKindSchema,
  machineKind: z.string().optional(),
  hold: z.boolean().optional(),
  assisted: z.boolean().optional(),
  eachSideDefault: z.boolean().optional(),
  dbLoadDefault: DumbbellLoadModeSchema.optional(),
  ladderId: z.string().optional(),
  ladderStep: z.number().optional(),
  bodyweightLoadPct: z.number().min(0).max(1).optional(),
  bodyweightMode: BodyweightModeSchema.optional(),
  biomechanicsNote: z.string().optional(),
  isCustom: z.literal(true).optional(),
  baseExerciseId: optStr,
  notes: optStr,
  photoDataUrl: PhotoDataUrlSchema,
  createdAt: z.number(),
  updatedAt: z.number(),
});

export const WaveWeekSchema = z.object({
  label: z.string().optional(),
  sets: z.array(z.object({ pctTm: z.number(), reps: z.number(), amrap: z.boolean().optional() })),
  isDeload: z.boolean().optional(),
});

export const WaveBlockConfigSchema = z.object({
  name: z.string().optional(),
  trainingMaxKg: z.number(),
  tmBumpKg: z.number().optional(),
  weeks: z.array(WaveWeekSchema),
  startSessionCount: z.number().optional(),
});

export const ProgressionRuleSchema = z.object({
  policy: ProgressionPolicySchema,
  stepKg: z.number().optional(),
  repsMin: z.number().optional(),
  repsMax: z.number().optional(),
  setsMin: z.number().optional(),
  setsMax: z.number().optional(),
  deloadPct: z.number().optional(),
  stallThreshold: z.number().optional(),
  maxRpe: optNum,
  minRir: optNum,
  wave: WaveBlockConfigSchema.nullable().optional(),
});

export const ExerciseConfigSchema = z.object({
  id: z.string(),
  unit: z.enum(['kg', 'lb']).nullable().optional(),
  barKg: optNum,
  loadKind: LoadKindSchema.nullable().optional(),
  stackWeightsKg: z.array(z.number()).nullable().optional(),
  dbLoad: DumbbellLoadModeSchema.nullable().optional(),
  eachSide: optBool,
  assisted: optBool,
  hold: optBool,
  bodyweightLoadPctOverride: z.number().min(0).max(1).nullable().optional(),
  progression: ProgressionRuleSchema.nullable().optional(),
  trainingMaxKg: optNum,
  restSec: optNum,
  switchSidesSec: optNum,
  favourite: z.boolean().optional(),
  mergedInto: optStr,
  pinnedNote: optStr,
  updatedAt: z.number(),
});

export const GymProfileSchema = z.object({
  id: z.string(),
  name: z.string(),
  isDefault: z.boolean().optional(),
  plateUnit: z.enum(['kg', 'lb']),
  platePairs: z.record(z.string(), z.number()),
  barDefaultsKg: z.object({ barbell: z.number(), ezBar: z.number(), trapBar: z.number(), smith: z.number() }),
  dumbbellRackKg: z.array(z.number()).optional(),
  availableEquipment: z.partialRecord(EquipmentKindSchema, z.boolean()).optional(),
  hasPlates: z.boolean().optional(),
  cableAttachments: z.array(z.string()).optional(),
  machineStacksKg: z.record(z.string(), z.array(z.number())).optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
});

export const WeightLogEntrySchema = z.object({
  id: z.string(),
  date: z.string(),
  weightKg: z.number(),
  note: z.string().optional(),
  source: z.enum(['manual', 'apple_health', 'openlyft']),
  recordedAt: z.string(),
  createdAt: z.number(),
  updatedAt: z.number(),
});

export const BodyMeasurementEntrySchema = z.object({
  id: z.string(),
  date: z.string(),
  recordedAt: z.number().optional(),
  unit: z.enum(['cm', 'in']).optional(),
  values: z.record(z.string(), z.number()).optional(),
  bodyFatPct: optNum,
  neckCm: optNum,
  shouldersCm: optNum,
  chestCm: optNum,
  waistCm: optNum,
  abdomenCm: optNum,
  hipsCm: optNum,
  bicepLeftCm: optNum,
  bicepRightCm: optNum,
  forearmLeftCm: optNum,
  forearmRightCm: optNum,
  thighLeftCm: optNum,
  thighRightCm: optNum,
  calfLeftCm: optNum,
  calfRightCm: optNum,
  note: optStr,
  createdAt: z.number(),
  updatedAt: z.number(),
});

export const ExercisePinnedNoteSchema = z.object({
  exerciseId: z.string(),
  note: z.string(),
  updatedAt: z.number(),
});

export const RestDayEntrySchema = z.object({
  date: z.string(),
  note: z.string().optional(),
  updatedAt: z.number(),
});

export const FeatureModulesSchema = z.object({
  progression: z.boolean(),
  effort: z.boolean(),
  equipmentMath: z.boolean(),
  unilateral: z.boolean(),
  intensifiers: z.boolean(),
  recovery: z.boolean(),
  calisthenics: z.boolean(),
});

export const UserSettingsSchema = z.object({
  id: z.literal('active'),
  unitSystem: z.enum(['metric', 'imperial']),
  weightUnit: z.enum(['kg', 'lb']),
  effortScale: z.enum(['rir', 'rpe']).optional(),
  defaultRestSec: z.number().optional(),
  defaultSwitchSidesSec: z.number().optional(),
  weeklyWorkoutGoal: optNum,
  modules: FeatureModulesSchema,
  goalPreset: z.enum(['general', 'hypertrophy', 'powerlifting', 'calisthenics', 'power']),
  activeGymId: z.string().nullable(),
  scheduleMode: z.enum(['rotation', 'weekly']),
  rotationIds: z.array(z.string()),
  rotationIndex: z.number(),
  weeklyPlan: z.partialRecord(WeekdayKeySchema, z.string().nullable()),
  dayOverrides: z.record(z.string(), z.string().nullable()),
  muscleWeeklyGoals: z.partialRecord(MuscleSlugSchema, z.number()),
  bodyMapSex: z.enum(['male', 'female']),
  audioRespectSilentSwitch: z.boolean(),
  wakeLockEnabled: z.boolean(),
  smartSupersetScroll: z.boolean().optional(),
  suiteBridge: z.object({
    enabled: z.boolean(),
    syncWeight: z.boolean(),
    pushTrainingDays: z.boolean(),
    lastSyncedAt: optNum,
  }),
  onboardingCompleted: z.boolean(),
  updatedAt: z.number(),
});

export const TrainingDaySchema = z.object({
  id: z.string(),
  date: z.string(),
  sessionCount: z.number(),
  durationSec: z.number(),
  workingSets: z.number(),
  volumeKg: z.number(),
  primaryMuscles: z.array(MuscleSlugSchema),
  sessionNames: z.array(z.string()),
  updatedAt: z.number(),
});

export const SyncTableNameSchema = z.enum(SYNC_TABLE_NAMES);

export const SyncTombstoneSchema = z.object({
  id: z.string(),
  tableName: SyncTableNameSchema,
  recordId: z.string(),
  deletedAt: z.number(),
});

const SYNC_TABLES_SHAPE = {
  workouts: z.array(WorkoutSessionSchema).default([]),
  routines: z.array(RoutineSchema).default([]),
  routineFolders: z.array(RoutineFolderSchema).default([]),
  customExercises: z.array(CustomExerciseSchema).default([]),
  exerciseConfigs: z.array(ExerciseConfigSchema).default([]),
  exerciseNotes: z.array(ExercisePinnedNoteSchema).default([]),
  gymProfiles: z.array(GymProfileSchema).default([]),
  weightLogs: z.array(WeightLogEntrySchema).default([]),
  bodyMeasurements: z.array(BodyMeasurementEntrySchema).default([]),
  userSettings: z.array(UserSettingsSchema).default([]),
  trainingDays: z.array(TrainingDaySchema).default([]),
  restDays: z.array(RestDayEntrySchema).default([]),
};

export const CentralTablesSyncSchema = z.object({
  ...SYNC_TABLES_SHAPE,
  tombstones: z.array(SyncTombstoneSchema).default([]),
});

export const OpenLyftBackupSchema = z.object({
  version: z.literal(1),
  exportedAt: z.number(),
  tables: z.object({
    ...SYNC_TABLES_SHAPE,
  }),
});

export type OpenLyftBackup = z.infer<typeof OpenLyftBackupSchema>;
export type CentralTablesSyncPayload = z.infer<typeof CentralTablesSyncSchema>;
export interface ImportBackupResult {
  counts: Record<SyncTableName, number>;
}

function getRowPrimaryKey(tableName: SyncTableName, row: Record<string, unknown>): string {
  if (tableName === 'exerciseNotes') return String(row.exerciseId ?? '');
  if (tableName === 'restDays') return String(row.date ?? '');
  return String(row.id ?? '');
}

async function applyTable<T extends { updatedAt: number }>(
  tableName: SyncTableName,
  table: Table<T, string>,
  rows: T[],
  mode: 'merge' | 'replace',
): Promise<number> {
  const byId = new Map<string, T>();
  for (const row of rows) {
    const pk = getRowPrimaryKey(tableName, row as unknown as Record<string, unknown>);
    const prev = byId.get(pk);
    if (!prev || row.updatedAt >= prev.updatedAt) byId.set(pk, row);
  }
  const deduped = Array.from(byId.values());
  if (deduped.length === 0) return 0;
  if (mode === 'replace') {
    await table.bulkPut(deduped);
    return deduped.length;
  }
  const pks = deduped.map((r) => getRowPrimaryKey(tableName, r as unknown as Record<string, unknown>));
  const existing = await table.bulkGet(pks);
  const toPut: T[] = [];
  const toPutPks: string[] = [];
  for (let i = 0; i < deduped.length; i++) {
    const current = existing[i];
    if (!current || deduped[i].updatedAt >= current.updatedAt) {
      toPut.push(deduped[i]);
      toPutPks.push(pks[i]);
    }
  }
  if (toPut.length > 0) {
    await table.bulkPut(toPut);
    await db.tombstones.bulkDelete(toPutPks.map((pk) => `${tableName}:${pk}`));
  }
  return toPut.length;
}

export async function exportBackupJson(): Promise<string> {
  const syncTables = SYNC_TABLE_NAMES.map((k) => db[k]);
  const syncRows = await db.transaction('r', syncTables, async () =>
    Promise.all(syncTables.map((t) => t.toArray())),
  );
  const tables = Object.fromEntries(
    SYNC_TABLE_NAMES.map((k, idx) => [k, syncRows[idx]]),
  ) as unknown as OpenLyftBackup['tables'];
  const payload: OpenLyftBackup = { version: 1, exportedAt: Date.now(), tables };
  return JSON.stringify(payload, null, 2);
}

export async function importBackupJson(
  rawJson: string,
  mode: 'merge' | 'replace',
): Promise<ImportBackupResult> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch (err) {
    throw new Error(`Failed to parse backup JSON: ${err instanceof Error ? err.message : String(err)}`);
  }

  // Validate full backup envelope BEFORE opening any Dexie write transaction.
  const validated = OpenLyftBackupSchema.parse(parsed);
  const t = validated.tables;
  const counts = Object.fromEntries(SYNC_TABLE_NAMES.map((k) => [k, 0])) as Record<SyncTableName, number>;
  const allTables = [
    ...SYNC_TABLE_NAMES.map((k) => db[k]),
    db.tombstones,
  ];

  await runWithoutCentralSyncEcho(() =>
    db.transaction('rw', allTables, async () => {
      if (mode === 'replace') await Promise.all(allTables.map((table) => table.clear()));
      await Promise.all(
        SYNC_TABLE_NAMES
          .filter((name) => t[name].length > 0)
          .map(async (name) => {
            const tbl = db[name] as unknown as Table<{ updatedAt: number }, string>;
            counts[name] = await applyTable(name, tbl, t[name] as Array<{ updatedAt: number }>, mode);
          })
      );
    })
  );

  if (!isLocalOnlyMode() && isCloudSyncEnabled()) {
    try {
      if (typeof window !== 'undefined') {
        window.localStorage?.setItem(mode === 'replace' ? PENDING_REPLACE_SYNC_KEY : DIRTY_SYNC_KEY, '1');
      }
    } catch { /* ignore storage errors */ }
    await syncWithServer(mode, db).catch(() => {});
  }

  return { counts };
}
