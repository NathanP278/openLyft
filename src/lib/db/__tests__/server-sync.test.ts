import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { z } from 'zod';
import {
  ensureServerSchema,
  syncCentralTables,
  readAllCentralTables,
  applyCentralMutation,
  resetServerDbForTests,
  resetSchemaCacheForTests,
  getLibsqlClient,
  detectSharedOpenCaloryDb,
  readOpenSuiteHints,
  TOMBSTONE_RETENTION_MS,
} from '@/lib/db/server-db';
import {
  syncWithServer,
  isLocalOnlyMode,
  setLocalOnlyMode,
  setCloudSyncEnabledForTests,
  flushPendingMutationsForTests,
  getLastOpenSuiteHints,
  subscribeOpenSuiteHints,
  setLastOpenSuiteHintsForTests,
  getLastCloudSyncedAt,
  DIRTY_SYNC_KEY,
  PENDING_REPLACE_SYNC_KEY,
} from '@/lib/db/cloud-sync';
import { db, OpenLyftDB } from '@/lib/db/openlyft-db';
import {
  completeOnboarding,
  skipOnboarding,
  ONBOARDING_DISMISSED_KEY,
  ONBOARDING_DRAFT_KEY,
} from '@/lib/onboarding/onboarding';
import { GET as syncGet, POST as syncPost } from '@/app/api/db/sync/route';

describe('server-db tombstoned sync & openCalory shared-DB compatibility', () => {
  const originalEnv = { ...process.env };

  beforeEach(async () => {
    process.env = { ...originalEnv, NODE_ENV: 'test' };
    delete process.env.OPENSUITE_WEIGHT_SOURCE_OPENLYFT;
    delete process.env.LOCAL_ONLY;
    delete process.env.NEXT_PUBLIC_LOCAL_ONLY;
    delete process.env.SYNC_ACCESS_KEY;
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.DATABASE_URL;
    resetServerDbForTests();
    await ensureServerSchema();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    setCloudSyncEnabledForTests(false);
    setLocalOnlyMode(false);
    vi.restoreAllMocks();
  });

  it('creates exact Spec 6.3 shared and ol_* tables without unprefixed server_metadata', async () => {
    const res = await getLibsqlClient().execute(
      "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name ASC"
    );
    const names = res.rows.map((r) => String((r as Record<string, unknown>).name));

    const expectedTables = [
      'ol_body_measurements',
      'ol_custom_exercises',
      'ol_exercise_configs',
      'ol_gym_profiles',
      'ol_push_subscriptions',
      'ol_routine_folders',
      'ol_routines',
      'ol_server_metadata',
      'ol_tombstones',
      'ol_user_settings',
      'ol_workouts',
      'tombstones',
      'training_days',
      'weight_logs',
    ];
    for (const table of expectedTables) {
      expect(names).toContain(table);
    }
    expect(names).not.toContain('server_metadata');
    expect(TOMBSTONE_RETENTION_MS).toBe(90 * 86_400_000);
  });

  it('prevents zombie deletes via 90-day tombstones and allows newer writes to resurrect (Review Focus #2)', async () => {
    const now = Date.now();
    const tCreate = now - 10_000;
    const tStale = now - 8_000;
    const tDelete = now - 6_000;
    const tResurrect = now - 2_000;

    const base = {
      id: 'w_1',
      date: '2026-12-11',
      weightKg: 78,
      source: 'manual' as const,
      recordedAt: '2026-12-11T07:00:00.000Z',
      createdAt: tCreate,
      updatedAt: tCreate,
    };

    await syncCentralTables({ weightLogs: [base], tombstones: [] }, 'merge');
    await syncCentralTables(
      {
        weightLogs: [],
        tombstones: [
          { id: 'weightLogs:w_1', tableName: 'weightLogs', recordId: 'w_1', deletedAt: tDelete },
        ],
      },
      'merge'
    );
    expect((await readAllCentralTables()).tables.weightLogs).toHaveLength(0);

    // Stale client pushes old record (updatedAt < deletedAt) -> stays deleted
    await syncCentralTables({ weightLogs: [{ ...base, updatedAt: tStale }], tombstones: [] }, 'merge');
    expect((await readAllCentralTables()).tables.weightLogs).toHaveLength(0);

    // Newer write (updatedAt > deletedAt) -> resurrects and clears tombstone
    await syncCentralTables(
      { weightLogs: [{ ...base, weightKg: 79, updatedAt: tResurrect }], tombstones: [] },
      'merge'
    );
    const afterResurrect = await readAllCentralTables();
    expect(afterResurrect.tables.weightLogs).toHaveLength(1);
    expect(afterResurrect.tables.weightLogs[0].weightKg).toBe(79);
    expect(afterResurrect.tables.tombstones).toHaveLength(0);
  });

  it('prunes tombstones older than 90 days (TOMBSTONE_RETENTION_MS)', async () => {
    const expiredAt = Date.now() - TOMBSTONE_RETENTION_MS - 60_000;
    const freshAt = Date.now() - 10_000;

    await syncCentralTables(
      {
        tombstones: [
          { id: 'weightLogs:old', tableName: 'weightLogs', recordId: 'old', deletedAt: expiredAt },
          { id: 'weightLogs:fresh', tableName: 'weightLogs', recordId: 'fresh', deletedAt: freshAt },
        ],
      },
      'merge'
    );

    const { tables } = await readAllCentralTables();
    expect(tables.tombstones.map((t) => t.recordId)).toEqual(['fresh']);
  });

  it('coerces weight_logs.source to manual when openCalory capability flag is absent (Review Focus #3)', async () => {
    const now = Date.now();
    const entry = {
      id: 'w_ol',
      date: '2026-12-11',
      weightKg: 77,
      source: 'openlyft' as const,
      recordedAt: '2026-12-11T07:00:00.000Z',
      createdAt: now,
      updatedAt: now,
    };

    await syncCentralTables({ weightLogs: [entry], tombstones: [] }, 'merge');
    const row = await getLibsqlClient().execute({
      sql: 'SELECT data FROM weight_logs WHERE id = ?',
      args: ['w_ol'],
    });
    expect(JSON.parse(String(row.rows[0].data)).source).toBe('manual');

    // Also verify applyCentralMutation coerces source: 'openlyft' -> 'manual'
    await applyCentralMutation({
      table: 'weightLogs',
      op: 'put',
      values: [{ ...entry, id: 'w_ol_mut' }],
    });
    const mutRow = await getLibsqlClient().execute({
      sql: 'SELECT data FROM weight_logs WHERE id = ?',
      args: ['w_ol_mut'],
    });
    expect(JSON.parse(String(mutRow.rows[0].data)).source).toBe('manual');
  });

  it('preserves weight_logs.source = openlyft when openCalory server_metadata or env flag is enabled', async () => {
    const now = Date.now();
    const entry = {
      id: 'w_ol_flag',
      date: '2026-12-11',
      weightKg: 77.5,
      source: 'openlyft' as const,
      recordedAt: '2026-12-11T07:00:00.000Z',
      createdAt: now,
      updatedAt: now,
    };

    // Enable via openCalory's shared server_metadata table
    const client = getLibsqlClient();
    await client.execute(
      'CREATE TABLE IF NOT EXISTS server_metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL)'
    );
    await client.execute({
      sql: 'INSERT OR REPLACE INTO server_metadata (key, value, updated_at) VALUES (?, ?, ?)',
      args: ['opensuite_weight_source_openlyft', '1', now],
    });

    await syncCentralTables({ weightLogs: [entry], tombstones: [] }, 'merge');
    const row = await client.execute({
      sql: 'SELECT data FROM weight_logs WHERE id = ?',
      args: ['w_ol_flag'],
    });
    expect(JSON.parse(String(row.rows[0].data)).source).toBe('openlyft');

    // Also works via env var OPENSUITE_WEIGHT_SOURCE_OPENLYFT=1 without server_metadata
    resetServerDbForTests();
    await ensureServerSchema();
    process.env.OPENSUITE_WEIGHT_SOURCE_OPENLYFT = '1';
    await applyCentralMutation({
      table: 'weightLogs',
      op: 'put',
      values: [{ ...entry, id: 'w_ol_env' }],
    });
    const envRow = await getLibsqlClient().execute({
      sql: 'SELECT data FROM weight_logs WHERE id = ?',
      args: ['w_ol_env'],
    });
    expect(JSON.parse(String(envRow.rows[0].data)).source).toBe('openlyft');
  });

  it('preserves openCalory tombstones in the shared tombstones table across merge and replace syncs', async () => {
    const now = Date.now();
    const client = getLibsqlClient();
    await client.execute({
      sql: 'INSERT INTO tombstones (id, table_name, record_id, deleted_at) VALUES (?, ?, ?, ?)',
      args: ['foodLogs:fl_1', 'foodLogs', 'fl_1', now],
    });

    // readAllCentralTables should ignore openCalory's foodLogs tombstone without Zod errors
    const readRes = await readAllCentralTables();
    expect(readRes.tables.tombstones).toHaveLength(0);

    // merge and replace should NOT delete openCalory's tombstones
    await syncCentralTables({ tombstones: [] }, 'merge');
    await syncCentralTables({ tombstones: [] }, 'replace');
    const remaining = await client.execute({
      sql: "SELECT id FROM tombstones WHERE table_name = 'foodLogs'",
      args: [],
    });
    expect(remaining.rows).toHaveLength(1);
    expect(String(remaining.rows[0].id)).toBe('foodLogs:fl_1');
  });

  it('syncs trainingDays and ol_* tables with LWW and handles applyCentralMutation delete/clear', async () => {
    const now = Date.now();
    await syncCentralTables(
      {
        trainingDays: [
          {
            id: '2026-12-11',
            date: '2026-12-11',
            sessionCount: 1,
            durationSec: 3600,
            workingSets: 18,
            volumeKg: 12450,
            primaryMuscles: ['chest', 'triceps'],
            sessionNames: ['Push A'],
            updatedAt: now,
          },
        ],
        routineFolders: [
          { id: 'f_1', name: 'PPL', order: 0, createdAt: now, updatedAt: now },
        ],
      },
      'merge'
    );

    // Stale update should not overwrite newer row
    await syncCentralTables(
      {
        routineFolders: [
          { id: 'f_1', name: 'Stale', order: 9, createdAt: now - 5000, updatedAt: now - 5000 },
        ],
      },
      'merge'
    );
    const res1 = await readAllCentralTables();
    expect(res1.tables.routineFolders[0].name).toBe('PPL');
    expect(res1.tables.trainingDays[0].volumeKg).toBe(12450);

    // Delete via applyCentralMutation writes a tombstone and deletes the row
    await applyCentralMutation({
      table: 'routineFolders',
      op: 'delete',
      keys: ['f_1'],
      deletedAt: now + 1000,
    });
    const res2 = await readAllCentralTables();
    expect(res2.tables.routineFolders).toHaveLength(0);
    expect(res2.tables.tombstones.some((t) => t.id === 'routineFolders:f_1')).toBe(true);
  });

  it('enforces tombstone and LWW timestamp guards inside applyCentralMutation', async () => {
    const now = Date.now();
    const base = {
      id: 'w_mut_lww',
      date: '2026-12-11',
      weightKg: 80,
      source: 'manual' as const,
      recordedAt: '2026-12-11T07:00:00.000Z',
      createdAt: now - 10_000,
      updatedAt: now - 10_000,
    };

    await applyCentralMutation({ table: 'weightLogs', op: 'put', values: [base] });

    // Newer write wins, then stale put (updatedAt < existing.updatedAt) is ignored
    await applyCentralMutation({
      table: 'weightLogs',
      op: 'put',
      values: [{ ...base, weightKg: 82, updatedAt: now - 5_000 }],
    });
    await applyCentralMutation({
      table: 'weightLogs',
      op: 'put',
      values: [{ ...base, weightKg: 75, updatedAt: now - 8_000 }],
    });
    expect((await readAllCentralTables()).tables.weightLogs[0].weightKg).toBe(82);

    // Stale delete (deletedAt <= existing.updatedAt) does NOT delete the newer row
    await applyCentralMutation({
      table: 'weightLogs',
      op: 'delete',
      keys: ['w_mut_lww'],
      deletedAt: now - 6_000,
    });
    expect((await readAllCentralTables()).tables.weightLogs).toHaveLength(1);
    expect((await readAllCentralTables()).tables.tombstones).toHaveLength(0);

    // Newer delete (deletedAt > existing.updatedAt) deletes row and writes tombstone
    await applyCentralMutation({
      table: 'weightLogs',
      op: 'delete',
      keys: ['w_mut_lww'],
      deletedAt: now - 3_000,
    });
    expect((await readAllCentralTables()).tables.weightLogs).toHaveLength(0);

    // Stale put (updatedAt < tombstone.deletedAt) must NOT resurrect or clear tombstone
    await applyCentralMutation({
      table: 'weightLogs',
      op: 'put',
      values: [{ ...base, weightKg: 79, updatedAt: now - 4_000 }],
    });
    const afterStalePut = await readAllCentralTables();
    expect(afterStalePut.tables.weightLogs).toHaveLength(0);
    expect(afterStalePut.tables.tombstones.some((t) => t.id === 'weightLogs:w_mut_lww')).toBe(true);

    // Newer put (updatedAt > tombstone.deletedAt) resurrects and clears tombstone
    await applyCentralMutation({
      table: 'weightLogs',
      op: 'put',
      values: [{ ...base, weightKg: 83, updatedAt: now - 1_000 }],
    });
    const afterResurrect = await readAllCentralTables();
    expect(afterResurrect.tables.weightLogs[0].weightKg).toBe(83);
    expect(afterResurrect.tables.tombstones).toHaveLength(0);
  });

  it('isolates openLyft-private tombstones into ol_tombstones while keeping only weightLogs tombstones in shared tombstones (openCalory Zod contract)', async () => {
    const OpenCaloryTombstoneSchema = z.object({
      id: z.string(),
      tableName: z.enum([
        'foodLogs',
        'foodsCache',
        'customRecipes',
        'userGoals',
        'weightLogs',
        'pinnedFoods',
      ]),
      recordId: z.string(),
      deletedAt: z.number(),
    });
    const OpenCaloryWeightLogSchema = z.object({
      id: z.string(),
      date: z.string(),
      weightKg: z.number(),
      note: z.string().optional(),
      source: z.enum(['manual', 'apple_health']),
      recordedAt: z.string(),
      createdAt: z.number(),
      updatedAt: z.number(),
    });

    const now = Date.now();
    const client = getLibsqlClient();

    // Seed openCalory foodLogs tombstone directly in shared tombstones
    await client.execute({
      sql: 'INSERT INTO tombstones (id, table_name, record_id, deleted_at) VALUES (?, ?, ?, ?)',
      args: ['foodLogs:fl_keep', 'foodLogs', 'fl_keep', now - 10_000],
    });

    // Write across workouts, routines, routineFolders, userSettings, trainingDays, weightLogs (source: 'openlyft')
    await syncCentralTables(
      {
        workouts: [
          {
            id: 'wo_1',
            date: '2026-12-11',
            startedAt: now - 5000,
            finishedAt: now - 1000,
            durationSec: 2400,
            pausedSec: 0,
            name: 'Upper A',
            exercises: [],
            createdAt: now - 5000,
            updatedAt: now - 1000,
          },
        ],
        routines: [
          {
            id: 'rt_1',
            name: 'Push',
            order: 0,
            slots: [],
            createdAt: now - 5000,
            updatedAt: now - 1000,
          },
        ],
        routineFolders: [
          {
            id: 'rf_1',
            name: 'PPL',
            order: 0,
            createdAt: now - 5000,
            updatedAt: now - 1000,
          },
        ],
        userSettings: [
          {
            id: 'active',
            unitSystem: 'metric',
            weightUnit: 'kg',
            modules: {
              progression: true,
              effort: true,
              equipmentMath: true,
              unilateral: true,
              intensifiers: true,
              recovery: true,
              calisthenics: true,
            },
            goalPreset: 'hypertrophy',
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
            suiteBridge: {
              enabled: false,
              syncWeight: true,
              pushTrainingDays: true,
            },
            onboardingCompleted: true,
            updatedAt: now - 1000,
          },
        ],
        trainingDays: [
          {
            id: '2026-12-11',
            date: '2026-12-11',
            sessionCount: 1,
            durationSec: 2400,
            workingSets: 12,
            volumeKg: 8000,
            primaryMuscles: ['chest'],
            sessionNames: ['Upper A'],
            updatedAt: now - 1000,
          },
        ],
        weightLogs: [
          {
            id: 'wl_keep',
            date: '2026-12-11',
            weightKg: 80.5,
            source: 'openlyft',
            recordedAt: '2026-12-11T07:00:00.000Z',
            createdAt: now - 5000,
            updatedAt: now - 1000,
          },
          {
            id: 'wl_del',
            date: '2026-12-10',
            weightKg: 81.0,
            source: 'openlyft',
            recordedAt: '2026-12-10T07:00:00.000Z',
            createdAt: now - 6000,
            updatedAt: now - 2000,
          },
        ],
        tombstones: [],
      },
      'merge'
    );

    // Delete records across private tables and weightLogs via applyCentralMutation
    await applyCentralMutation({ table: 'workouts', op: 'delete', keys: ['wo_1'], deletedAt: now });
    await applyCentralMutation({ table: 'routines', op: 'delete', keys: ['rt_1'], deletedAt: now });
    await applyCentralMutation({ table: 'routineFolders', op: 'delete', keys: ['rf_1'], deletedAt: now });
    await applyCentralMutation({ table: 'userSettings', op: 'delete', keys: ['active'], deletedAt: now });
    await applyCentralMutation({ table: 'trainingDays', op: 'delete', keys: ['2026-12-11'], deletedAt: now });
    await applyCentralMutation({ table: 'weightLogs', op: 'delete', keys: ['wl_del'], deletedAt: now });

    // Merge sync with additional private + weightLogs tombstones
    await syncCentralTables(
      {
        tombstones: [
          { id: 'workouts:wo_merge', tableName: 'workouts', recordId: 'wo_merge', deletedAt: now + 100 },
          { id: 'weightLogs:wl_merge', tableName: 'weightLogs', recordId: 'wl_merge', deletedAt: now + 100 },
        ],
      },
      'merge'
    );

    const assertSharedContract = async () => {
      const sharedRes = await client.execute(
        'SELECT id, table_name, record_id, deleted_at FROM tombstones'
      );
      const parsedShared = sharedRes.rows.map((r) => {
        const row = r as Record<string, unknown>;
        return OpenCaloryTombstoneSchema.parse({
          id: row.id,
          tableName: row.table_name,
          recordId: row.record_id,
          deletedAt: Number(row.deleted_at),
        });
      });
      expect(parsedShared.some((t) => t.id === 'foodLogs:fl_keep')).toBe(true);

      const weightRows = await client.execute('SELECT data FROM weight_logs');
      for (const r of weightRows.rows) {
        OpenCaloryWeightLogSchema.parse(JSON.parse(String((r as Record<string, unknown>).data)));
      }
      return parsedShared;
    };

    const sharedAfterMerge = await assertSharedContract();
    expect(sharedAfterMerge.map((t) => t.id).sort()).toEqual([
      'foodLogs:fl_keep',
      'weightLogs:wl_del',
      'weightLogs:wl_merge',
    ]);

    const privateAfterMerge = await client.execute(
      'SELECT id, table_name, record_id, deleted_at FROM ol_tombstones'
    );
    const privateIds = privateAfterMerge.rows.map((r) => String((r as Record<string, unknown>).id)).sort();
    expect(privateIds).toEqual([
      'routineFolders:rf_1',
      'routines:rt_1',
      'trainingDays:2026-12-11',
      'userSettings:active',
      'workouts:wo_1',
      'workouts:wo_merge',
    ]);

    const unionAfterMerge = (await readAllCentralTables()).tables.tombstones.map((t) => t.id).sort();
    expect(unionAfterMerge).toEqual([
      'routineFolders:rf_1',
      'routines:rt_1',
      'trainingDays:2026-12-11',
      'userSettings:active',
      'weightLogs:wl_del',
      'weightLogs:wl_merge',
      'workouts:wo_1',
      'workouts:wo_merge',
    ]);

    // Replace sync also preserves openCalory foodLogs tombstone and maintains isolation
    await syncCentralTables(
      {
        weightLogs: [
          {
            id: 'wl_replace',
            date: '2026-12-12',
            weightKg: 79.8,
            source: 'openlyft',
            recordedAt: '2026-12-12T07:00:00.000Z',
            createdAt: now + 200,
            updatedAt: now + 200,
          },
        ],
        tombstones: [
          { id: 'routines:rt_replace', tableName: 'routines', recordId: 'rt_replace', deletedAt: now + 200 },
          { id: 'weightLogs:wl_rep_del', tableName: 'weightLogs', recordId: 'wl_rep_del', deletedAt: now + 200 },
        ],
      },
      'replace'
    );

    const sharedAfterReplace = await assertSharedContract();
    expect(sharedAfterReplace.map((t) => t.id).sort()).toEqual([
      'foodLogs:fl_keep',
      'weightLogs:wl_rep_del',
    ]);

    const privateAfterReplace = await client.execute('SELECT id FROM ol_tombstones');
    expect(privateAfterReplace.rows.map((r) => String((r as Record<string, unknown>).id))).toEqual([
      'routines:rt_replace',
    ]);

    const unionAfterReplace = (await readAllCentralTables()).tables.tombstones.map((t) => t.id).sort();
    expect(unionAfterReplace).toEqual(['routines:rt_replace', 'weightLogs:wl_rep_del']);
  });

  it('migrates legacy openLyft-private rows out of shared tombstones into ol_tombstones during ensureServerSchema()', async () => {
    const now = Date.now();
    const client = getLibsqlClient();

    await client.batch(
      [
        {
          sql: 'INSERT INTO tombstones (id, table_name, record_id, deleted_at) VALUES (?, ?, ?, ?)',
          args: ['workouts:w_legacy', 'workouts', 'w_legacy', now - 1000],
        },
        {
          sql: 'INSERT INTO tombstones (id, table_name, record_id, deleted_at) VALUES (?, ?, ?, ?)',
          args: ['foodLogs:f_1', 'foodLogs', 'f_1', now - 2000],
        },
        {
          sql: 'INSERT INTO tombstones (id, table_name, record_id, deleted_at) VALUES (?, ?, ?, ?)',
          args: ['weightLogs:w_1', 'weightLogs', 'w_1', now - 3000],
        },
      ],
      'write'
    );

    resetSchemaCacheForTests();
    await ensureServerSchema();

    const sharedRes = await client.execute('SELECT id FROM tombstones ORDER BY id ASC');
    expect(sharedRes.rows.map((r) => String((r as Record<string, unknown>).id))).toEqual([
      'foodLogs:f_1',
      'weightLogs:w_1',
    ]);

    const privateRes = await client.execute('SELECT id FROM ol_tombstones ORDER BY id ASC');
    expect(privateRes.rows.map((r) => String((r as Record<string, unknown>).id))).toEqual([
      'workouts:w_legacy',
    ]);
  });

  it('detects shared openCalory DB from user_goals alone and returns sanitized suiteHints on GET/POST /api/db/sync (Review Focus #1)', async () => {
    const client = getLibsqlClient();
    const now = Date.now();

    // Create user_goals with NO food_logs table
    await client.execute(
      'CREATE TABLE user_goals (id TEXT PRIMARY KEY, updated_at INTEGER, data TEXT)'
    );
    await client.execute({
      sql: 'INSERT INTO user_goals (id, updated_at, data) VALUES (?, ?, ?)',
      args: [
        'active',
        now,
        JSON.stringify({ weightUnit: 'lb', unitSystem: 'imperial', profile: { weightKg: 82.5 } }),
      ],
    });

    expect(await detectSharedOpenCaloryDb()).toBe(true);

    const getRes = await syncGet(new Request('http://localhost:3000/api/db/sync'));
    expect(getRes.status).toBe(200);
    const getBody = (await getRes.json()) as { ok: boolean; suiteHints?: unknown };
    expect(getBody.suiteHints).toEqual({
      sharedOpenCalory: true,
      weightUnit: 'lb',
      unitSystem: 'imperial',
      profileWeightKg: 82.5,
    });

    const postRes = await syncPost(
      new Request('http://localhost:3000/api/db/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync', mode: 'merge', tables: {} }),
      })
    );
    expect(postRes.status).toBe(200);
    const postBody = (await postRes.json()) as { ok: boolean; suiteHints?: unknown };
    expect(postBody.suiteHints).toEqual({
      sharedOpenCalory: true,
      weightUnit: 'lb',
      unitSystem: 'imperial',
      profileWeightKg: 82.5,
    });

    // Malformed JSON -> HTTP 200 with minimal suiteHints
    await client.execute({
      sql: 'UPDATE user_goals SET data = ? WHERE id = ?',
      args: ['{bad json', 'active'],
    });
    const malformedRes = await syncGet(new Request('http://localhost:3000/api/db/sync'));
    expect(malformedRes.status).toBe(200);
    const malformedBody = (await malformedRes.json()) as { ok: boolean; suiteHints?: unknown };
    expect(malformedBody.suiteHints).toEqual({ sharedOpenCalory: true });

    // Invalid unit & out-of-range weight -> omitted
    await client.execute({
      sql: 'UPDATE user_goals SET data = ? WHERE id = ?',
      args: [JSON.stringify({ weightUnit: 'stone', profile: { weightKg: 999 } }), 'active'],
    });
    const invalidRes = await syncGet(new Request('http://localhost:3000/api/db/sync'));
    expect(invalidRes.status).toBe(200);
    const invalidBody = (await invalidRes.json()) as { ok: boolean; suiteHints?: unknown };
    expect(invalidBody.suiteHints).toEqual({ sharedOpenCalory: true });

    // Drop user_goals -> readOpenSuiteHints() returns undefined
    await client.execute('DROP TABLE user_goals');
    expect(await detectSharedOpenCaloryDb()).toBe(false);
    expect(await readOpenSuiteHints()).toBeUndefined();
  });
});

describe('cloud-sync Dexie middleware & /api/db/sync route', () => {
  const originalEnv = { ...process.env };

  beforeEach(async () => {
    process.env = { ...originalEnv, NODE_ENV: 'test' };
    delete process.env.LOCAL_ONLY;
    delete process.env.NEXT_PUBLIC_LOCAL_ONLY;
    delete process.env.SYNC_ACCESS_KEY;
    resetServerDbForTests();
    await ensureServerSchema();
    setLocalOnlyMode(false);
    setCloudSyncEnabledForTests(false);
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    setCloudSyncEnabledForTests(false);
    setLocalOnlyMode(false);
    vi.restoreAllMocks();
  });

  it('never intercepts activeWorkout, clears local tombstone on re-put, and suppresses echo on hydration', async () => {
    const testDb = new OpenLyftDB();
    await testDb.open();
    await Promise.all(testDb.tables.map((t) => t.clear()));

    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        if (body.action === 'sync') {
          const result = await syncCentralTables(body.tables, body.mode);
          return new Response(
            JSON.stringify({ ok: true, configured: true, mode: 'local-sqlite', label: 'Test', ...result }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (body.action === 'mutate') {
          await applyCentralMutation(body);
          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        }
      }
      const data = await readAllCentralTables();
      return new Response(
        JSON.stringify({ ok: true, configured: true, mode: 'local-sqlite', label: 'Test', ...data }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });
    vi.stubGlobal('fetch', fetchMock);
    setCloudSyncEnabledForTests(true);

    const now = Date.now();
    // 1. activeWorkout MUST NOT trigger sync mutation
    await testDb.activeWorkout.put({
      id: 'current',
      date: '2026-12-11',
      startedAt: now,
      pausedSec: 0,
      name: 'In Progress',
      exercises: [],
      updatedAt: now,
    });
    await flushPendingMutationsForTests();
    expect(fetchMock).not.toHaveBeenCalled();

    // 2. Put + Delete + Re-put on weightLogs manages tombstones and pushes mutations
    const entry = {
      id: 'w_mid',
      date: '2026-12-11',
      weightKg: 80,
      source: 'manual' as const,
      recordedAt: '2026-12-11T08:00:00.000Z',
      createdAt: now,
      updatedAt: now,
    };
    await testDb.weightLogs.put(entry);
    await testDb.weightLogs.delete('w_mid');
    await flushPendingMutationsForTests();
    expect(await testDb.tombstones.get('weightLogs:w_mid')).toBeDefined();

    await testDb.weightLogs.put({ ...entry, weightKg: 80.5, updatedAt: now + 5000 });
    await flushPendingMutationsForTests();
    expect(await testDb.tombstones.get('weightLogs:w_mid')).toBeUndefined();

    // 3. Server hydration via syncWithServer does not echo mutate calls and preserves activeWorkout
    fetchMock.mockClear();
    await syncWithServer('merge', testDb);
    await flushPendingMutationsForTests();
    const mutateCalls = fetchMock.mock.calls.filter(([, init]) => {
      if (!init?.body) return false;
      return JSON.parse(String(init.body)).action === 'mutate';
    });
    expect(mutateCalls).toHaveLength(0);
    expect(await testDb.activeWorkout.get('current')).toBeDefined();

    testDb.close();
  });

  it('respects local-only mode without making network requests', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    setLocalOnlyMode(true);
    expect(isLocalOnlyMode()).toBe(true);

    const result = await syncWithServer();
    expect(result.configured).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('enforces LOCAL_ONLY and auth on /api/db/sync GET and POST routes', async () => {
    const okGet = await syncGet(new Request('http://localhost:3000/api/db/sync'));
    expect(okGet.status).toBe(200);

    const badPost = await syncPost(
      new Request('http://localhost:3000/api/db/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'unknown' }),
      })
    );
    expect(badPost.status).toBe(400);

    process.env.SYNC_ACCESS_KEY = 'super-secret-pass';
    const unauthGet = await syncGet(new Request('http://localhost:3000/api/db/sync'));
    expect(unauthGet.status).toBe(401);

    process.env.LOCAL_ONLY = '1';
    const localOnlyGet = await syncGet(new Request('http://localhost:3000/api/db/sync'));
    expect(localOnlyGet.status).toBe(403);
  });

  it('sanitizes secret URLs and tokens in /api/db/sync HTTP 500 error responses', async () => {
    const client = getLibsqlClient();
    const secretErr = new Error(
      'Connection failed for libsql://admin:super_secret_pw@db.turso.io?auth_token=tok_secret_999 with Bearer jwt_secret_888'
    );
    const executeSpy = vi.spyOn(client, 'execute').mockRejectedValue(secretErr);
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const getRes = await syncGet(new Request('http://localhost:3000/api/db/sync'));
    expect(getRes.status).toBe(500);
    const getBody = (await getRes.json()) as { ok: boolean; error: string };
    expect(getBody.ok).toBe(false);
    expect(getBody.error).not.toContain('super_secret_pw');
    expect(getBody.error).not.toContain('tok_secret_999');
    expect(getBody.error).not.toContain('jwt_secret_888');
    expect(getBody.error).toContain('[redacted]');

    const postRes = await syncPost(
      new Request('http://localhost:3000/api/db/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync', mode: 'merge', tables: {} }),
      })
    );
    expect(postRes.status).toBe(500);
    const postBody = (await postRes.json()) as { ok: boolean; error: string };
    expect(postBody.error).not.toContain('super_secret_pw');
    expect(postBody.error).not.toContain('tok_secret_999');
    expect(postBody.error).not.toContain('jwt_secret_888');
    expect(postBody.error).toContain('[redacted]');

    executeSpy.mockRestore();
    consoleSpy.mockRestore();
  });

  it('does not treat bounded deleteRange as full-table clear in Dexie middleware', async () => {
    const testDb = new OpenLyftDB();
    await testDb.open();
    await Promise.all(testDb.tables.map((t) => t.clear()));

    const fetchMock = vi.fn().mockImplementation(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        if (body.action === 'mutate') {
          await applyCentralMutation(body);
          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        }
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    setCloudSyncEnabledForTests(true);

    const now = Date.now();
    await testDb.weightLogs.bulkPut([
      { id: 'w_a', date: '2026-12-10', weightKg: 78, source: 'manual', recordedAt: '2026-12-10T07:00:00.000Z', createdAt: now, updatedAt: now },
      { id: 'w_b', date: '2026-12-11', weightKg: 79, source: 'manual', recordedAt: '2026-12-11T07:00:00.000Z', createdAt: now, updatedAt: now },
      { id: 'w_c', date: '2026-12-12', weightKg: 80, source: 'manual', recordedAt: '2026-12-12T07:00:00.000Z', createdAt: now, updatedAt: now },
    ]);
    await flushPendingMutationsForTests();
    fetchMock.mockClear();

    // Bounded primary-key range delete (must NOT emit op: 'clear')
    await testDb.weightLogs.where('id').between('w_a', 'w_b', true, true).delete();
    await flushPendingMutationsForTests();

    const payloads = fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
    expect(payloads.some((p) => p.op === 'clear')).toBe(false);
    expect(payloads.some((p) => p.op === 'delete' && p.keys?.includes('w_a') && p.keys?.includes('w_b'))).toBe(true);
    expect((await readAllCentralTables()).tables.weightLogs.map((w) => w.id)).toEqual(['w_c']);
    expect(await testDb.tombstones.get('weightLogs:w_a')).toBeDefined();
    expect(await testDb.tombstones.get('weightLogs:w_b')).toBeDefined();

    // Full table clear STILL emits op: 'clear'
    fetchMock.mockClear();
    await testDb.weightLogs.clear();
    await flushPendingMutationsForTests();
    const clearPayloads = fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
    expect(clearPayloads.some((p) => p.op === 'clear')).toBe(true);

    testDb.close();
  });

  it('does not poison PENDING_REPLACE_SYNC_KEY when syncWithServer(replace) runs in Local-Only mode', async () => {
    const testDb = new OpenLyftDB();
    await testDb.open();
    const fetchMock = vi.fn().mockImplementation(async () => {
      const data = await readAllCentralTables();
      return new Response(
        JSON.stringify({ ok: true, configured: true, mode: 'local-sqlite', label: 'Test', ...data }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    window.localStorage.setItem('openlyft_central_migrated_v1', '1');
    setLocalOnlyMode(true);
    await syncWithServer('replace', testDb);
    expect(window.localStorage.getItem(PENDING_REPLACE_SYNC_KEY)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();

    // After leaving Local-Only mode, normal sync must NOT run a destructive replace sync
    setLocalOnlyMode(false);
    await syncWithServer(undefined, testDb);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0];
    expect(init?.method).toBe('GET');

    testDb.close();
  });

  it('preserves concurrent local Dexie writes and tombstones made while syncWithServer() is in flight', async () => {
    const testDb = new OpenLyftDB();
    await testDb.open();
    await Promise.all(testDb.tables.map((t) => t.clear()));

    const now = Date.now();
    const serverRow = {
      id: 'w_server',
      date: '2026-12-10',
      weightKg: 78,
      source: 'manual' as const,
      recordedAt: '2026-12-10T07:00:00.000Z',
      createdAt: now - 10_000,
      updatedAt: now - 10_000,
    };
    const deletedRow = {
      id: 'w_del_midflight',
      date: '2026-12-09',
      weightKg: 77,
      source: 'manual' as const,
      recordedAt: '2026-12-09T07:00:00.000Z',
      createdAt: now - 20_000,
      updatedAt: now - 20_000,
    };
    await syncCentralTables({ weightLogs: [serverRow, deletedRow], tombstones: [] }, 'replace');
    await testDb.weightLogs.put(deletedRow);

    window.localStorage.setItem('openlyft_central_migrated_v1', '1');
    window.localStorage.removeItem(DIRTY_SYNC_KEY);

    let releaseFetch!: () => void;
    const fetchStarted = new Promise<void>((resolve) => {
      const fetchMock = vi.fn().mockImplementation(async (_url: string, init?: RequestInit) => {
        if (!init?.method || init.method === 'GET') {
          const snapshot = await readAllCentralTables();
          resolve();
          await new Promise<void>((r) => {
            releaseFetch = r;
          });
          return new Response(
            JSON.stringify({ ok: true, configured: true, mode: 'local-sqlite', label: 'Test', ...snapshot }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      });
      vi.stubGlobal('fetch', fetchMock);
    });

    setCloudSyncEnabledForTests(true);
    const syncPromise = syncWithServer(undefined, testDb);
    await fetchStarted;

    // Concurrent local writes while syncWithServer() GET is still in flight
    await testDb.weightLogs.put({
      id: 'w_local_concurrent',
      date: '2026-12-11',
      weightKg: 81.5,
      source: 'manual',
      recordedAt: '2026-12-11T08:00:00.000Z',
      createdAt: now + 1000,
      updatedAt: now + 1000,
    });
    await testDb.weightLogs.delete('w_del_midflight');

    releaseFetch();
    await syncPromise;
    await flushPendingMutationsForTests();

    // Concurrent local write preserved, server row merged, local delete tombstone preserved, dirty flag kept
    expect((await testDb.weightLogs.get('w_local_concurrent'))?.weightKg).toBe(81.5);
    expect((await testDb.weightLogs.get('w_server'))?.weightKg).toBe(78);
    expect(await testDb.weightLogs.get('w_del_midflight')).toBeUndefined();
    expect(await testDb.tombstones.get('weightLogs:w_del_midflight')).toBeDefined();
    expect(window.localStorage.getItem(DIRTY_SYNC_KEY)).toBe('1');

    testDb.close();
  });

  it('queues .update() synchronously onto mutationQueue and chunks >400 SQLite IN params & filters delete keys', async () => {
    // 1. >400 rows in applyCentralMutation put & delete must chunk IN (?, ...) safely
    const now = Date.now();
    const bulkRows = Array.from({ length: 450 }, (_, idx) => ({
      id: `w_bulk_${idx}`,
      date: '2026-12-11',
      weightKg: 75 + (idx % 10),
      source: 'manual' as const,
      recordedAt: '2026-12-11T07:00:00.000Z',
      createdAt: now,
      updatedAt: now,
    }));
    await applyCentralMutation({ table: 'weightLogs', op: 'put', values: bulkRows });
    expect((await readAllCentralTables()).tables.weightLogs).toHaveLength(450);

    await applyCentralMutation({
      table: 'weightLogs',
      op: 'delete',
      keys: bulkRows.map((r) => r.id),
      deletedAt: now + 5000,
    });
    expect((await readAllCentralTables()).tables.weightLogs).toHaveLength(0);

    // 2. Non-string keys sent to /api/db/sync mutate delete are filtered out (not stringified)
    await applyCentralMutation({
      table: 'weightLogs',
      op: 'put',
      values: [{ ...bulkRows[0], id: '123', updatedAt: now + 6000 }],
    });
    const postRes = await syncPost(
      new Request('http://localhost:3000/api/db/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'mutate',
          table: 'weightLogs',
          op: 'delete',
          keys: [123, null, '', { bad: true }],
          deletedAt: now + 9000,
        }),
      })
    );
    expect(postRes.status).toBe(200);
    expect((await readAllCentralTables()).tables.weightLogs.map((w) => w.id)).toEqual(['123']);

    // 3. Dexie .update() chains onto mutationQueue synchronously before subsequent .delete()
    const testDb = new OpenLyftDB();
    await testDb.open();
    await Promise.all(testDb.tables.map((t) => t.clear()));
    const opsOrder: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (_url: string, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? '{}'));
        if (body.action === 'mutate') opsOrder.push(`${body.op}:${body.keys?.[0] ?? body.values?.[0]?.id}`);
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      })
    );
    setCloudSyncEnabledForTests(true);

    await testDb.weightLogs.put({ ...bulkRows[0], id: 'w_upd', updatedAt: now });
    await testDb.weightLogs.update('w_upd', { weightKg: 88, updatedAt: now + 100 });
    await testDb.weightLogs.delete('w_upd');
    await flushPendingMutationsForTests();

    expect(opsOrder[0]).toBe('put:w_upd');
    expect(opsOrder[opsOrder.length - 1]).toBe('delete:w_upd');
    testDb.close();
  });

  it('captures suiteHints and lastCloudSyncedAt in cloud-sync and notifies subscribers', async () => {
    const testDb = new OpenLyftDB();
    await testDb.open();
    await Promise.all(testDb.tables.map((t) => t.clear()));

    setLastOpenSuiteHintsForTests(null);
    expect(getLastOpenSuiteHints()).toBeNull();

    const listener = vi.fn();
    const unsub = subscribeOpenSuiteHints(listener);

    const mockHints = {
      sharedOpenCalory: true,
      weightUnit: 'lb' as const,
      unitSystem: 'imperial' as const,
      profileWeightKg: 81.2,
    };

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async () => {
        const snapshot = await readAllCentralTables();
        return new Response(
          JSON.stringify({
            ok: true,
            configured: true,
            mode: 'local-sqlite',
            label: 'Test',
            ...snapshot,
            suiteHints: mockHints,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      })
    );

    const beforeSync = Date.now();
    await syncWithServer('merge', testDb);
    const afterSync = Date.now();

    expect(getLastOpenSuiteHints()).toEqual(mockHints);
    expect(listener).toHaveBeenCalledTimes(1);
    const syncedAt = getLastCloudSyncedAt();
    expect(syncedAt).not.toBeNull();
    expect(syncedAt!).toBeGreaterThanOrEqual(beforeSync);
    expect(syncedAt!).toBeLessThanOrEqual(afterSync);

    unsub();
    setLastOpenSuiteHintsForTests(null);
    expect(listener).toHaveBeenCalledTimes(1);
    testDb.close();
  });

  it('preserves starter rotationIds across server LWW sync when completeOnboarding and installStarterProgram run in the same millisecond', async () => {
    const FIXED_NOW = 1_765_000_000_000;
    await db.open();
    await Promise.all(db.tables.map((t) => t.clear()));
    window.localStorage.removeItem(ONBOARDING_DISMISSED_KEY);
    window.localStorage.removeItem(ONBOARDING_DRAFT_KEY);
    window.localStorage.removeItem(DIRTY_SYNC_KEY);
    window.localStorage.removeItem(PENDING_REPLACE_SYNC_KEY);

    vi.spyOn(Date, 'now').mockReturnValue(FIXED_NOW);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: string | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes('/api/db/sync')) {
          if (init?.method === 'POST') {
            const body = JSON.parse(String(init.body ?? '{}'));
            if (body.action === 'mutate') {
              await applyCentralMutation(body);
              return new Response(JSON.stringify({ ok: true }), {
                status: 200,
                headers: { 'Content-Type': 'application/json' },
              });
            }
            const synced = await syncCentralTables(body.tables ?? {}, body.mode ?? 'merge');
            return new Response(
              JSON.stringify({
                ok: true,
                configured: true,
                mode: 'local-sqlite',
                label: 'Test',
                ...synced,
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
          }
          const snapshot = await readAllCentralTables();
          return new Response(
            JSON.stringify({
              ok: true,
              configured: true,
              mode: 'local-sqlite',
              label: 'Test',
              ...snapshot,
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(JSON.stringify({ configured: false, mode: 'file-only' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      })
    );

    setCloudSyncEnabledForTests(true);
    try {
      const result = await completeOnboarding({
        unitSystem: 'metric',
        weightUnit: 'kg',
        goalPreset: 'hypertrophy',
        weeklyWorkoutGoal: 3,
        bodyweightKg: null,
        starterProgramId: 'full-body-3d',
      });

      await flushPendingMutationsForTests();
      await syncWithServer('merge', db);

      const installedRoutines = await db.routines.toArray();
      const expectedRotationIds = installedRoutines
        .sort((a, b) => a.order - b.order)
        .map((r) => r.id);
      expect(expectedRotationIds.length).toBeGreaterThanOrEqual(2);
      expect(result.rotationIds).toEqual(expectedRotationIds);
      expect(result.updatedAt).toBe(FIXED_NOW + 1);

      const serverSnapshot = await readAllCentralTables();
      expect(serverSnapshot.tables.userSettings).toHaveLength(1);
      expect(serverSnapshot.tables.userSettings[0]?.rotationIds).toEqual(expectedRotationIds);
      expect(serverSnapshot.tables.userSettings[0]?.updatedAt).toBe(FIXED_NOW + 1);

      const localAfterSync = await db.userSettings.get('active');
      expect(localAfterSync?.rotationIds).toEqual(expectedRotationIds);
      expect(localAfterSync?.updatedAt).toBe(FIXED_NOW + 1);

      // Verify skipOnboarding also advances updatedAt monotonically under the same Date.now()
      const skipped = await skipOnboarding({ unitSystem: 'imperial', weightUnit: 'lb' });
      expect(skipped.updatedAt).toBe(FIXED_NOW + 2);
      await flushPendingMutationsForTests();
      await syncWithServer('merge', db);
      const serverAfterSkip = await readAllCentralTables();
      expect(serverAfterSkip.tables.userSettings[0]?.unitSystem).toBe('imperial');
      expect(serverAfterSkip.tables.userSettings[0]?.updatedAt).toBe(FIXED_NOW + 2);
    } finally {
      setCloudSyncEnabledForTests(false);
      await Promise.all(db.tables.map((t) => t.clear()));
      window.localStorage.removeItem(ONBOARDING_DISMISSED_KEY);
      window.localStorage.removeItem(ONBOARDING_DRAFT_KEY);
      window.localStorage.removeItem(DIRTY_SYNC_KEY);
      window.localStorage.removeItem(PENDING_REPLACE_SYNC_KEY);
    }
  });
});
