import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { db, cacheDb, generateId } from '@/lib/db/openlyft-db';
import {
  exportBackupJson,
  importBackupJson,
  CentralTablesSyncSchema,
} from '@/lib/db/backup';
import {
  DIRTY_SYNC_KEY,
  PENDING_REPLACE_SYNC_KEY,
  flushPendingMutationsForTests,
  setCloudSyncEnabledForTests,
  setLocalOnlyMode,
} from '@/lib/db/cloud-sync';
import type {
  WorkoutSession,
  Routine,
  RoutineFolder,
  TrainingDaySummary,
} from '@/types/workout';
import type {
  CustomExercise,
  ExerciseConfig,
  GymProfile,
} from '@/types/exercise';
import type { UserSettings, BodyMeasurementEntry } from '@/types/settings';
import type { WeightLogEntry } from '@/types/suite';

const sampleWorkout: WorkoutSession = {
  id: 'wo_1',
  date: '2026-12-11',
  startedAt: 1796972400000,
  finishedAt: 1796976000000,
  durationSec: 3600,
  pausedSec: 120,
  name: 'Upper Push',
  routineId: 'rt_1',
  gymId: 'gym_1',
  bodyWeightKgSnapshot: 78.5,
  isDeload: false,
  note: 'Felt strong',
  rating: 5,
  exercises: [
    {
      id: 'we_1',
      exerciseId: 'barbell-bench-press',
      nameSnapshot: 'Barbell Bench Press',
      unitSnapshot: 'kg',
      gymIdSnapshot: 'gym_1',
      sets: [
        {
          id: 'ws_1',
          phase: 'work',
          type: 'normal',
          weightKg: 100,
          reps: 5,
          done: true,
          completedAt: 1796973000000,
          rir: 2,
        },
      ],
    },
  ],
  createdAt: 1000,
  updatedAt: 2000,
};

const sampleFolder: RoutineFolder = {
  id: 'rf_1',
  name: 'Hypertrophy Block',
  order: 0,
  collapsed: false,
  createdAt: 1000,
  updatedAt: 1000,
};

const sampleRoutine: Routine = {
  id: 'rt_1',
  name: 'Push A',
  folderId: 'rf_1',
  order: 0,
  slots: [
    {
      id: 'rs_1',
      exerciseId: 'barbell-bench-press',
      nameSnapshot: 'Barbell Bench Press',
      sets: 3,
      warmupSets: 2,
      repsMin: 6,
      repsMax: 8,
      targetWeightKg: 100,
      targetRir: 2,
      restSec: 180,
    },
  ],
  createdAt: 1000,
  updatedAt: 1500,
};

const sampleGym: GymProfile = {
  id: 'gym_1',
  name: 'Home Gym',
  isDefault: true,
  plateUnit: 'kg',
  platePairs: { '20': 4, '10': 2, '5': 2, '2.5': 2, '1.25': 2 },
  barDefaultsKg: { barbell: 20, ezBar: 10, trapBar: 25, smith: 15 },
  dumbbellRackKg: [5, 10, 15, 20, 25],
  availableEquipment: { barbell: true, dumbbell: true, machine: false },
  machineStacksKg: { cable: [5, 10, 15, 20] },
  createdAt: 1000,
  updatedAt: 1000,
};

const sampleCustomExercise: CustomExercise = {
  id: 'custom-belt-squat',
  name: 'Belt Squat',
  aliases: ['hip belt squat'],
  instructions: ['Attach belt', 'Squat to parallel'],
  primaryMuscle: 'quadriceps',
  secondaryMuscles: ['gluteal'],
  equipment: 'machine',
  isCustom: true,
  notes: 'Use 20kg plates',
  createdAt: 1000,
  updatedAt: 1000,
};

const sampleExerciseConfig: ExerciseConfig = {
  id: 'barbell-bench-press',
  unit: 'kg',
  barKg: 20,
  loadKind: 'pairs',
  progression: { policy: 'double', stepKg: 2.5, repsMin: 6, repsMax: 8 },
  restSec: 180,
  favourite: true,
  updatedAt: 1200,
};

const sampleWeight: WeightLogEntry = {
  id: 'w_1',
  date: '2026-12-11',
  weightKg: 78.5,
  source: 'manual',
  recordedAt: '2026-12-11T07:00:00.000Z',
  createdAt: 1000,
  updatedAt: 1000,
};

const sampleMeasurement: BodyMeasurementEntry = {
  id: 'bm_1',
  date: '2026-12-11',
  bodyFatPct: 14.5,
  waistCm: 81,
  chestCm: 104,
  createdAt: 1000,
  updatedAt: 1000,
};

const sampleSettings: UserSettings = {
  id: 'active',
  unitSystem: 'metric',
  weightUnit: 'kg',
  effortScale: 'rir',
  defaultRestSec: 120,
  defaultSwitchSidesSec: 20,
  weeklyWorkoutGoal: 4,
  modules: {
    progression: true,
    effort: true,
    equipmentMath: true,
    unilateral: true,
    intensifiers: false,
    recovery: true,
    calisthenics: false,
  },
  goalPreset: 'hypertrophy',
  activeGymId: 'gym_1',
  scheduleMode: 'weekly',
  rotationIds: ['rt_1'],
  rotationIndex: 0,
  weeklyPlan: { mon: 'rt_1', wed: null },
  dayOverrides: { '2026-12-11': 'rt_1' },
  muscleWeeklyGoals: { chest: 14, quadriceps: 12 },
  bodyMapSex: 'male',
  audioRespectSilentSwitch: true,
  wakeLockEnabled: true,
  suiteBridge: { enabled: false, syncWeight: true, pushTrainingDays: true, lastSyncedAt: null },
  onboardingCompleted: true,
  updatedAt: 1500,
};

const sampleTrainingDay: TrainingDaySummary = {
  id: '2026-12-11',
  date: '2026-12-11',
  sessionCount: 1,
  durationSec: 3600,
  workingSets: 1,
  volumeKg: 500,
  primaryMuscles: ['chest'],
  sessionNames: ['Upper Push'],
  updatedAt: 2000,
};

describe('openLyftDB & backup envelope', () => {
  beforeEach(async () => {
    setCloudSyncEnabledForTests(false);
    setLocalOnlyMode(false);
    window.localStorage.clear();
    await db.delete();
    await db.open();
    await cacheDb.delete();
    await cacheDb.open();
  });

  afterEach(() => {
    setCloudSyncEnabledForTests(false);
    setLocalOnlyMode(false);
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it('round-trips all 10 synced tables via merge & replace while excluding activeWorkout', async () => {
    await db.workouts.put(sampleWorkout);
    await db.routineFolders.put(sampleFolder);
    await db.routines.put(sampleRoutine);
    await db.gymProfiles.put(sampleGym);
    await db.customExercises.put(sampleCustomExercise);
    await db.exerciseConfigs.put(sampleExerciseConfig);
    await db.weightLogs.put(sampleWeight);
    await db.bodyMeasurements.put(sampleMeasurement);
    await db.userSettings.put(sampleSettings);
    await db.trainingDays.put(sampleTrainingDay);
    await db.activeWorkout.put({
      id: 'current',
      date: '2026-12-11',
      startedAt: 1796972400000,
      pausedSec: 0,
      name: 'In-Progress Draft',
      exercises: [],
      updatedAt: 3000,
    });

    const raw = await exportBackupJson();
    const parsed = JSON.parse(raw);
    expect(parsed.version).toBe(1);
    expect(parsed.tables.activeWorkout).toBeUndefined();

    // Clear all synced tables and restore via merge
    await Promise.all([
      db.workouts.clear(),
      db.routineFolders.clear(),
      db.routines.clear(),
      db.gymProfiles.clear(),
      db.customExercises.clear(),
      db.exerciseConfigs.clear(),
      db.weightLogs.clear(),
      db.bodyMeasurements.clear(),
      db.userSettings.clear(),
      db.trainingDays.clear(),
    ]);

    const mergeRes = await importBackupJson(raw, 'merge');
    expect(mergeRes.counts).toEqual({
      workouts: 1,
      routines: 1,
      routineFolders: 1,
      customExercises: 1,
      exerciseConfigs: 1,
      exerciseNotes: 0,
      gymProfiles: 1,
      weightLogs: 1,
      bodyMeasurements: 1,
      userSettings: 1,
      trainingDays: 1,
      restDays: 0,
    });
    expect((await db.workouts.get('wo_1'))?.name).toBe('Upper Push');
    expect((await db.routines.get('rt_1'))?.name).toBe('Push A');
    expect((await db.gymProfiles.get('gym_1'))?.plateUnit).toBe('kg');
    expect((await db.weightLogs.get('w_1'))?.weightKg).toBe(78.5);
    expect((await db.trainingDays.get('2026-12-11'))?.volumeKg).toBe(500);
    expect((await db.userSettings.get('active'))?.goalPreset).toBe('hypertrophy');

    // Add extra local record + tombstone, then replace should wipe them and restore backup cleanly
    await db.weightLogs.put({ ...sampleWeight, id: 'w_extra', weightKg: 99 });
    await db.tombstones.put({
      id: 'weightLogs:w_deleted',
      tableName: 'weightLogs',
      recordId: 'w_deleted',
      deletedAt: 5000,
    });

    const replaceRes = await importBackupJson(raw, 'replace');
    expect(replaceRes.counts.weightLogs).toBe(1);
    expect(await db.weightLogs.get('w_extra')).toBeUndefined();
    expect(await db.tombstones.count()).toBe(0);
    expect(await db.weightLogs.get('w_1')).toBeDefined();
    // Local crash-recovery draft is untouched by replace
    expect((await db.activeWorkout.get('current'))?.name).toBe('In-Progress Draft');
  });

  it('enforces LWW by updatedAt during merge without overwriting strictly newer local records', async () => {
    await db.weightLogs.put({ ...sampleWeight, id: 'w_1', weightKg: 81.2, updatedAt: 5000 });
    await db.weightLogs.put({ ...sampleWeight, id: 'w_2', weightKg: 79.0, updatedAt: 1000 });
    await db.workouts.put({ ...sampleWorkout, id: 'wo_1', name: 'Newer Local Name', updatedAt: 9000 });

    const backupPayload = JSON.stringify({
      version: 1,
      exportedAt: 6000,
      tables: {
        weightLogs: [
          { ...sampleWeight, id: 'w_1', weightKg: 75.0, updatedAt: 4000 }, // stale -> skip
          { ...sampleWeight, id: 'w_2', weightKg: 77.5, updatedAt: 2000 }, // newer -> apply
          { ...sampleWeight, id: 'w_3', weightKg: 76.0, updatedAt: 1500 }, // new -> apply
        ],
        workouts: [
          { ...sampleWorkout, id: 'wo_1', name: 'Older Backup Name', updatedAt: 2000 }, // stale -> skip
        ],
      },
    });

    const res = await importBackupJson(backupPayload, 'merge');
    expect(res.counts.weightLogs).toBe(2);
    expect(res.counts.workouts).toBe(0);

    expect((await db.weightLogs.get('w_1'))?.weightKg).toBe(81.2);
    expect((await db.weightLogs.get('w_2'))?.weightKg).toBe(77.5);
    expect((await db.weightLogs.get('w_3'))?.weightKg).toBe(76.0);
    expect((await db.workouts.get('wo_1'))?.name).toBe('Newer Local Name');
  });

  it('rejects malformed backup JSON without wiping existing records (Review Focus #1)', async () => {
    await db.weightLogs.put({
      id: 'w_keep',
      date: '2026-12-11',
      weightKg: 80,
      source: 'manual',
      recordedAt: '2026-12-11T07:00:00.000Z',
      createdAt: 1000,
      updatedAt: 1000,
    });

    await expect(
      importBackupJson('{"version":1,"tables":{"weightLogs":[{"bad":true}]}}', 'replace'),
    ).rejects.toThrow();
    expect(await db.weightLogs.get('w_keep')).toBeDefined();

    await expect(importBackupJson('{not valid json', 'replace')).rejects.toThrow();
    expect(await db.weightLogs.get('w_keep')).toBeDefined();

    await expect(
      importBackupJson(JSON.stringify({ version: 99, exportedAt: 1, tables: {} }), 'replace'),
    ).rejects.toThrow();
    expect(await db.weightLogs.get('w_keep')).toBeDefined();
  });

  it('validates partial sync payloads via CentralTablesSyncSchema with default empty arrays', () => {
    const partial = CentralTablesSyncSchema.parse({
      weightLogs: [sampleWeight],
      tombstones: [],
    });
    expect(partial.weightLogs).toHaveLength(1);
    expect(partial.workouts).toEqual([]);
    expect(partial.routines).toEqual([]);
    expect(partial.routineFolders).toEqual([]);
    expect(partial.customExercises).toEqual([]);
    expect(partial.exerciseConfigs).toEqual([]);
    expect(partial.gymProfiles).toEqual([]);
    expect(partial.bodyMeasurements).toEqual([]);
    expect(partial.userSettings).toEqual([]);
    expect(partial.trainingDays).toEqual([]);
    expect(partial.tombstones).toEqual([]);
  });

  it('supports OpenLyftCacheDB tables and generateId helper', async () => {
    const rawId = generateId();
    const prefixedId = generateId('wo');
    expect(rawId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(prefixedId).toMatch(/^wo_[0-9a-f-]{36}$/i);

    await cacheDb.catalogMeta.put({ key: 'version', value: '1.0.0', updatedAt: 1000 });
    await cacheDb.exercises.put({
      id: 'barbell-bench-press',
      name: 'Barbell Bench Press',
      aliases: ['flat bench'],
      instructions: ['Press bar from chest'],
      primaryMuscle: 'chest',
      secondaryMuscles: ['triceps', 'front-delts'],
      equipment: 'barbell',
    });
    await cacheDb.exerciseArtCache.put({
      slug: 'barbell-bench-press',
      frames: ['data:image/webp;base64,AAA='],
      updatedAt: 1000,
    });

    expect((await cacheDb.catalogMeta.get('version'))?.value).toBe('1.0.0');
    expect((await cacheDb.exercises.get('barbell-bench-press'))?.primaryMuscle).toBe('chest');
    expect((await cacheDb.exerciseArtCache.get('barbell-bench-press'))?.frames).toHaveLength(1);
  });

  it('suppresses per-row CentralSyncMiddleware echo during merge/replace and preserves PENDING_REPLACE_SYNC_KEY offline', async () => {
    const syncBodies: Array<{ action: string; mode?: string; op?: string }> = [];
    const fetchMock = vi.fn().mockImplementation(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}'));
      syncBodies.push(body);
      return new Response(
        JSON.stringify({
          ok: true,
          configured: true,
          mode: 'local-sqlite',
          label: 'Test',
          tables: body.tables ?? {},
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });
    vi.stubGlobal('fetch', fetchMock);
    setCloudSyncEnabledForTests(true);

    // Seed a local tombstone that merge must clear when restoring w_1
    await db.tombstones.put({
      id: 'weightLogs:w_1',
      tableName: 'weightLogs',
      recordId: 'w_1',
      deletedAt: 500,
    });

    const mergePayload = JSON.stringify({
      version: 1,
      exportedAt: 3000,
      tables: {
        weightLogs: [
          { ...sampleWeight, id: 'w_1', weightKg: 76, updatedAt: 1000 },
          { ...sampleWeight, id: 'w_1', weightKg: 79.5, updatedAt: 2000 }, // duplicate ID with higher updatedAt
          { ...sampleWeight, id: 'w_2', weightKg: 80, updatedAt: 1500 },
        ],
        workouts: [sampleWorkout],
      },
    });

    const mergeRes = await importBackupJson(mergePayload, 'merge');
    await flushPendingMutationsForTests();

    expect(mergeRes.counts.weightLogs).toBe(2);
    expect((await db.weightLogs.get('w_1'))?.weightKg).toBe(79.5);
    expect(await db.tombstones.get('weightLogs:w_1')).toBeUndefined();
    expect(syncBodies.filter((b) => b.action === 'mutate')).toHaveLength(0);
    expect(syncBodies.filter((b) => b.action === 'sync' && b.mode === 'merge')).toHaveLength(1);

    // Replace online: zero mutate/clear POSTs, single sync replace POST
    syncBodies.length = 0;
    const replaceRes = await importBackupJson(mergePayload, 'replace');
    await flushPendingMutationsForTests();
    expect(replaceRes.counts.weightLogs).toBe(2);
    expect(syncBodies.filter((b) => b.action === 'mutate')).toHaveLength(0);
    expect(syncBodies.filter((b) => b.action === 'sync' && b.mode === 'replace')).toHaveLength(1);
    expect(window.localStorage.getItem(PENDING_REPLACE_SYNC_KEY)).toBeNull();

    // Replace offline: does not throw, zero mutate POSTs, preserves PENDING_REPLACE_SYNC_KEY = '1'
    const offlineBodies: Array<{ action: string; mode?: string }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (_url: string, init?: RequestInit) => {
        offlineBodies.push(JSON.parse(String(init?.body ?? '{}')));
        throw new TypeError('Failed to fetch');
      })
    );
    await importBackupJson(mergePayload, 'replace');
    await flushPendingMutationsForTests();
    expect(offlineBodies.filter((b) => b.action === 'mutate')).toHaveLength(0);
    expect(window.localStorage.getItem(PENDING_REPLACE_SYNC_KEY)).toBe('1');

    // Merge offline: preserves DIRTY_SYNC_KEY = '1'
    window.localStorage.removeItem(PENDING_REPLACE_SYNC_KEY);
    window.localStorage.removeItem(DIRTY_SYNC_KEY);
    await importBackupJson(mergePayload, 'merge');
    await flushPendingMutationsForTests();
    expect(window.localStorage.getItem(DIRTY_SYNC_KEY)).toBe('1');
  });

  it('accepts routines with setTargets[].type and legacy backups omitting type', async () => {
    const backupPayload = JSON.stringify({
      version: 1,
      exportedAt: 4000,
      tables: {
        routines: [
          {
            ...sampleRoutine,
            id: 'rt_with_types',
            slots: [
              {
                ...sampleRoutine.slots[0],
                setTargets: [
                  { phase: 'warmup', targetWeightKg: 40, repsMin: 8, repsMax: 8 },
                  { phase: 'work', type: 'normal', targetWeightKg: 100, repsMin: 6, repsMax: 8 },
                  { phase: 'work', type: 'drop', targetWeightKg: 80, repsMin: 8, repsMax: 10 },
                  { phase: 'work', type: 'failure', targetWeightKg: 80, repsMin: 8, repsMax: 10 },
                  { phase: 'work', type: 'restPause', targetWeightKg: 80, repsMin: 8, repsMax: 10 },
                  { phase: 'work', type: 'cluster', targetWeightKg: 80, repsMin: 8, repsMax: 10 },
                ],
              },
            ],
          },
          {
            ...sampleRoutine,
            id: 'rt_legacy_no_type',
            slots: [
              {
                ...sampleRoutine.slots[0],
                setTargets: [
                  { phase: 'warmup', targetWeightKg: 40, repsMin: 8, repsMax: 8 },
                  { phase: 'work', targetWeightKg: 100, repsMin: 6, repsMax: 8 },
                ],
              },
            ],
          },
        ],
      },
    });

    const res = await importBackupJson(backupPayload, 'replace');
    expect(res.counts.routines).toBe(2);

    const typed = await db.routines.get('rt_with_types');
    expect(typed?.slots[0].setTargets?.map((t) => t.type)).toEqual([
      undefined,
      'normal',
      'drop',
      'failure',
      'restPause',
      'cluster',
    ]);

    const legacy = await db.routines.get('rt_legacy_no_type');
    expect(legacy?.slots[0].setTargets).toHaveLength(2);
    expect(legacy?.slots[0].setTargets?.[1].type).toBeUndefined();
  });
});
