import { createClient, type Client, type InStatement } from '@libsql/client';
import {
  BodyMeasurementEntrySchema, CentralTablesSyncSchema, CustomExerciseSchema,
  ExerciseConfigSchema, ExercisePinnedNoteSchema, GymProfileSchema, RestDayEntrySchema,
  RoutineFolderSchema, RoutineSchema, SyncTombstoneSchema, TrainingDaySchema,
  UserSettingsSchema, WeightLogEntrySchema, WorkoutSessionSchema,
} from './backup';
import { SYNC_TABLE_NAMES } from './openlyft-db';
import type { ExercisePinnedNote, RestDayEntry, Routine, RoutineFolder, TrainingDaySummary, WorkoutSession } from '@/types/workout';
import type { CustomExercise, ExerciseConfig, GymProfile } from '@/types/exercise';
import type { BodyMeasurementEntry, UserSettings } from '@/types/settings';
import type { OpenSuiteHints, SyncTableName, SyncTombstone, WeightLogEntry } from '@/types/suite';

export type CentralTableName = SyncTableName;
export type ServerDbMode = 'turso-cloud' | 'local-sqlite' | 'vercel-ephemeral';
export const TOMBSTONE_RETENTION_MS = 90 * 86_400_000;

export interface ServerDbStatus { configured: boolean; mode: ServerDbMode; label: string; }
export interface CentralTablesPayload {
  workouts: WorkoutSession[];
  routines: Routine[];
  routineFolders: RoutineFolder[];
  customExercises: CustomExercise[];
  exerciseConfigs: ExerciseConfig[];
  exerciseNotes: ExercisePinnedNote[];
  gymProfiles: GymProfile[];
  weightLogs: WeightLogEntry[];
  bodyMeasurements: BodyMeasurementEntry[];
  userSettings: UserSettings[];
  trainingDays: TrainingDaySummary[];
  restDays: RestDayEntry[];
  tombstones: SyncTombstone[];
}
export type CentralTableCounts = Record<CentralTableName, number> & { tombstones?: number };
export interface AllCentralTablesResult { tables: CentralTablesPayload; counts: CentralTableCounts; }
export interface TableMutationInput {
  table: CentralTableName;
  op: 'put' | 'delete' | 'clear';
  values?: unknown[];
  keys?: string[];
  deletedAt?: number;
}

const SQL_TABLE_MAP: Record<CentralTableName, string> = {
  workouts: 'ol_workouts',
  routines: 'ol_routines',
  routineFolders: 'ol_routine_folders',
  customExercises: 'ol_custom_exercises',
  exerciseConfigs: 'ol_exercise_configs',
  exerciseNotes: 'ol_exercise_notes',
  gymProfiles: 'ol_gym_profiles',
  weightLogs: 'weight_logs',
  bodyMeasurements: 'ol_body_measurements',
  userSettings: 'ol_user_settings',
  trainingDays: 'training_days',
  restDays: 'ol_rest_days',
};

const DATA_TABLE_NAMES: readonly CentralTableName[] = SYNC_TABLE_NAMES;
export const OPENLYFT_PRIVATE_TABLES = [
  'workouts',
  'routines',
  'routineFolders',
  'customExercises',
  'exerciseConfigs',
  'exerciseNotes',
  'gymProfiles',
  'bodyMeasurements',
  'userSettings',
  'trainingDays',
  'restDays',
] as const satisfies readonly Exclude<CentralTableName, 'weightLogs'>[];
const PRIVATE_TOMBSTONE_PLACEHOLDERS = OPENLYFT_PRIVATE_TABLES.map(() => '?').join(', ');
const SQL_IN_CHUNK_SIZE = 400;

function tombstoneSqlTable(table: CentralTableName): 'tombstones' | 'ol_tombstones' {
  return table === 'weightLogs' ? 'tombstones' : 'ol_tombstones';
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS weight_logs (id TEXT PRIMARY KEY, date TEXT NOT NULL, recorded_at TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_weight_logs_date_recorded ON weight_logs(date DESC, recorded_at DESC, created_at DESC);
CREATE TABLE IF NOT EXISTS tombstones (id TEXT PRIMARY KEY, table_name TEXT NOT NULL, record_id TEXT NOT NULL, deleted_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_tombstones_table_record ON tombstones(table_name, record_id);
CREATE INDEX IF NOT EXISTS idx_tombstones_deleted_at ON tombstones(deleted_at);
CREATE TABLE IF NOT EXISTS ol_tombstones (id TEXT PRIMARY KEY, table_name TEXT NOT NULL, record_id TEXT NOT NULL, deleted_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_ol_tombstones_table_record ON ol_tombstones(table_name, record_id);
CREATE INDEX IF NOT EXISTS idx_ol_tombstones_deleted_at ON ol_tombstones(deleted_at);
CREATE TABLE IF NOT EXISTS training_days (id TEXT PRIMARY KEY, date TEXT NOT NULL, session_count INTEGER NOT NULL, duration_sec INTEGER NOT NULL, working_sets INTEGER NOT NULL, volume_kg REAL NOT NULL, updated_at INTEGER NOT NULL, data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_training_days_date ON training_days(date DESC);
CREATE TABLE IF NOT EXISTS ol_workouts (id TEXT PRIMARY KEY, date TEXT NOT NULL, started_at INTEGER NOT NULL, routine_id TEXT, updated_at INTEGER NOT NULL, data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_ol_workouts_date ON ol_workouts(date DESC, started_at DESC);
CREATE TABLE IF NOT EXISTS ol_routines (id TEXT PRIMARY KEY, folder_id TEXT, sort_order INTEGER NOT NULL, updated_at INTEGER NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS ol_routine_folders (id TEXT PRIMARY KEY, sort_order INTEGER NOT NULL, updated_at INTEGER NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS ol_custom_exercises (id TEXT PRIMARY KEY, name TEXT NOT NULL, primary_muscle TEXT NOT NULL, updated_at INTEGER NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS ol_exercise_configs (id TEXT PRIMARY KEY, updated_at INTEGER NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS ol_exercise_notes (id TEXT PRIMARY KEY, updated_at INTEGER NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS ol_gym_profiles (id TEXT PRIMARY KEY, name TEXT NOT NULL, updated_at INTEGER NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS ol_body_measurements (id TEXT PRIMARY KEY, date TEXT NOT NULL, updated_at INTEGER NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS ol_user_settings (id TEXT PRIMARY KEY, updated_at INTEGER NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS ol_rest_days (id TEXT PRIMARY KEY, updated_at INTEGER NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS ol_push_subscriptions (device_id TEXT PRIMARY KEY, endpoint TEXT NOT NULL, updated_at INTEGER NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS ol_server_metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL);
`;

let cachedClient: Client | null = null;
let cachedConfigKey: string | null = null;
let schemaReadyPromise: Promise<void> | null = null;

function resolveConnectionConfig(): { url: string; authToken?: string; status: ServerDbStatus } {
  const rawUrl = process.env.TURSO_DATABASE_URL?.trim() || process.env.DATABASE_URL?.trim();
  const authToken = process.env.TURSO_AUTH_TOKEN?.trim() || process.env.DATABASE_AUTH_TOKEN?.trim();
  if (rawUrl) {
    const isLocal = rawUrl.startsWith('file:') || rawUrl === ':memory:';
    return {
      url: rawUrl,
      authToken: authToken || undefined,
      status: isLocal
        ? { configured: true, mode: 'local-sqlite', label: 'Local SQLite' }
        : { configured: true, mode: 'turso-cloud', label: 'Turso Cloud (libSQL)' },
    };
  }
  if (process.env.NODE_ENV === 'test') {
    return { url: ':memory:', status: { configured: true, mode: 'local-sqlite', label: 'Local SQLite (Test Memory)' } };
  }
  if (process.env.VERCEL === '1') {
    return { url: 'file:/tmp/openlyft.db', status: { configured: false, mode: 'vercel-ephemeral', label: 'Ephemeral (/tmp) — Set TURSO_DATABASE_URL' } };
  }
  return { url: 'file:./openlyft.db', status: { configured: true, mode: 'local-sqlite', label: 'Local SQLite (openlyft.db)' } };
}

export function getLibsqlClient(): Client {
  const config = resolveConnectionConfig();
  const key = `${config.url}|${config.authToken ?? ''}`;
  if (!cachedClient || cachedConfigKey !== key) {
    cachedClient?.close();
    cachedClient = createClient({ url: config.url, authToken: config.authToken });
    cachedConfigKey = key;
    schemaReadyPromise = null;
  }
  return cachedClient;
}

export function resetServerDbForTests(): void {
  cachedClient?.close();
  cachedClient = null;
  cachedConfigKey = null;
  schemaReadyPromise = null;
}

export function resetSchemaCacheForTests(): void {
  schemaReadyPromise = null;
}

export const getServerDbStatus = (): ServerDbStatus => resolveConnectionConfig().status;

export async function ensureServerSchema(): Promise<void> {
  const client = getLibsqlClient();
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      await client.executeMultiple(SCHEMA_SQL);
      await client.batch(
        [
          {
            sql: `INSERT OR IGNORE INTO ol_tombstones (id, table_name, record_id, deleted_at) SELECT id, table_name, record_id, deleted_at FROM tombstones WHERE table_name IN (${PRIVATE_TOMBSTONE_PLACEHOLDERS})`,
            args: [...OPENLYFT_PRIVATE_TABLES],
          },
          {
            sql: `DELETE FROM tombstones WHERE table_name IN (${PRIVATE_TOMBSTONE_PLACEHOLDERS})`,
            args: [...OPENLYFT_PRIVATE_TABLES],
          },
        ],
        'write'
      );
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  await schemaReadyPromise;
}

export async function detectSharedOpenCaloryDb(): Promise<boolean> {
  const status = getServerDbStatus();
  if (!status.configured) return false;
  try {
    await ensureServerSchema();
    const client = getLibsqlClient();
    const res = await client.execute(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('food_logs', 'user_goals') LIMIT 1"
    );
    return res.rows.length > 0;
  } catch {
    return false;
  }
}

export async function readOpenSuiteHints(): Promise<OpenSuiteHints | undefined> {
  if (!(await detectSharedOpenCaloryDb())) return undefined;
  const hints: OpenSuiteHints = { sharedOpenCalory: true };
  try {
    const client = getLibsqlClient();
    const res = await client.execute(
      "SELECT data FROM user_goals WHERE id = 'active' LIMIT 1"
    );
    const row = res.rows[0] as Record<string, unknown> | undefined;
    if (typeof row?.data === 'string') {
      const parsed = JSON.parse(row.data) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const record = parsed as Record<string, unknown>;
        if (record.weightUnit === 'kg' || record.weightUnit === 'lb') {
          hints.weightUnit = record.weightUnit;
        }
        if (record.unitSystem === 'metric' || record.unitSystem === 'imperial') {
          hints.unitSystem = record.unitSystem;
        }
        const profile = record.profile;
        if (profile && typeof profile === 'object' && !Array.isArray(profile)) {
          const weightKg = (profile as Record<string, unknown>).weightKg;
          if (typeof weightKg === 'number' && Number.isFinite(weightKg) && weightKg >= 20 && weightKg <= 400) {
            hints.profileWeightKg = weightKg;
          }
        }
      }
    }
  } catch {
    // Return minimal sharedOpenCalory hint if user_goals is absent or malformed
  }
  return hints;
}

async function canPersistOpenLyftWeightSource(client: Client): Promise<boolean> {
  if (process.env.OPENSUITE_WEIGHT_SOURCE_OPENLYFT?.trim() === '1') return true;
  try {
    const res = await client.execute({
      sql: "SELECT value FROM server_metadata WHERE key = 'opensuite_weight_source_openlyft' LIMIT 1",
      args: [],
    });
    const row = res.rows[0] as Record<string, unknown> | undefined;
    return typeof row?.value === 'string' && row.value.trim() === '1';
  } catch {
    return false;
  }
}

const getRecordTimestamp = (item: { updatedAt?: number; createdAt?: number }): number =>
  Math.max(item.updatedAt ?? 0, item.createdAt ?? 0);

function buildPreparedPut(
  table: CentralTableName,
  rawItem: unknown,
  allowOpenLyftWeightSource: boolean
): { id: string; ts: number; stmt: InStatement } {
  switch (table) {
    case 'workouts': {
      const i = WorkoutSessionSchema.parse(rawItem);
      return { id: i.id, ts: getRecordTimestamp(i), stmt: { sql: 'INSERT OR REPLACE INTO ol_workouts (id, date, started_at, routine_id, updated_at, data) VALUES (?, ?, ?, ?, ?, ?)', args: [i.id, i.date, i.startedAt, i.routineId ?? null, i.updatedAt, JSON.stringify(i)] } };
    }
    case 'routines': {
      const i = RoutineSchema.parse(rawItem);
      return { id: i.id, ts: getRecordTimestamp(i), stmt: { sql: 'INSERT OR REPLACE INTO ol_routines (id, folder_id, sort_order, updated_at, data) VALUES (?, ?, ?, ?, ?)', args: [i.id, i.folderId ?? null, i.order, i.updatedAt, JSON.stringify(i)] } };
    }
    case 'routineFolders': {
      const i = RoutineFolderSchema.parse(rawItem);
      return { id: i.id, ts: getRecordTimestamp(i), stmt: { sql: 'INSERT OR REPLACE INTO ol_routine_folders (id, sort_order, updated_at, data) VALUES (?, ?, ?, ?)', args: [i.id, i.order, i.updatedAt, JSON.stringify(i)] } };
    }
    case 'customExercises': {
      const i = CustomExerciseSchema.parse(rawItem);
      return { id: i.id, ts: getRecordTimestamp(i), stmt: { sql: 'INSERT OR REPLACE INTO ol_custom_exercises (id, name, primary_muscle, updated_at, data) VALUES (?, ?, ?, ?, ?)', args: [i.id, i.name, i.primaryMuscle, i.updatedAt, JSON.stringify(i)] } };
    }
    case 'exerciseConfigs': {
      const i = ExerciseConfigSchema.parse(rawItem);
      return { id: i.id, ts: getRecordTimestamp(i), stmt: { sql: 'INSERT OR REPLACE INTO ol_exercise_configs (id, updated_at, data) VALUES (?, ?, ?)', args: [i.id, i.updatedAt, JSON.stringify(i)] } };
    }
    case 'exerciseNotes': {
      const i = ExercisePinnedNoteSchema.parse(rawItem);
      return { id: i.exerciseId, ts: getRecordTimestamp(i), stmt: { sql: 'INSERT OR REPLACE INTO ol_exercise_notes (id, updated_at, data) VALUES (?, ?, ?)', args: [i.exerciseId, i.updatedAt, JSON.stringify(i)] } };
    }
    case 'gymProfiles': {
      const i = GymProfileSchema.parse(rawItem);
      return { id: i.id, ts: getRecordTimestamp(i), stmt: { sql: 'INSERT OR REPLACE INTO ol_gym_profiles (id, name, updated_at, data) VALUES (?, ?, ?, ?)', args: [i.id, i.name, i.updatedAt, JSON.stringify(i)] } };
    }
    case 'weightLogs': {
      const parsed = WeightLogEntrySchema.parse(rawItem);
      const i = parsed.source === 'openlyft' && !allowOpenLyftWeightSource
        ? { ...parsed, source: 'manual' as const }
        : parsed;
      return { id: i.id, ts: getRecordTimestamp(i), stmt: { sql: 'INSERT OR REPLACE INTO weight_logs (id, date, recorded_at, created_at, updated_at, data) VALUES (?, ?, ?, ?, ?, ?)', args: [i.id, i.date, i.recordedAt, i.createdAt, i.updatedAt, JSON.stringify(i)] } };
    }
    case 'bodyMeasurements': {
      const i = BodyMeasurementEntrySchema.parse(rawItem);
      return { id: i.id, ts: getRecordTimestamp(i), stmt: { sql: 'INSERT OR REPLACE INTO ol_body_measurements (id, date, updated_at, data) VALUES (?, ?, ?, ?)', args: [i.id, i.date, i.updatedAt, JSON.stringify(i)] } };
    }
    case 'userSettings': {
      const i = UserSettingsSchema.parse(rawItem);
      return { id: i.id, ts: getRecordTimestamp(i), stmt: { sql: 'INSERT OR REPLACE INTO ol_user_settings (id, updated_at, data) VALUES (?, ?, ?)', args: [i.id, i.updatedAt, JSON.stringify(i)] } };
    }
    case 'trainingDays': {
      const i = TrainingDaySchema.parse(rawItem);
      return { id: i.id, ts: getRecordTimestamp(i), stmt: { sql: 'INSERT OR REPLACE INTO training_days (id, date, session_count, duration_sec, working_sets, volume_kg, updated_at, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', args: [i.id, i.date, i.sessionCount, i.durationSec, i.workingSets, i.volumeKg, i.updatedAt, JSON.stringify(i)] } };
    }
    case 'restDays': {
      const i = RestDayEntrySchema.parse(rawItem);
      return { id: i.date, ts: getRecordTimestamp(i), stmt: { sql: 'INSERT OR REPLACE INTO ol_rest_days (id, updated_at, data) VALUES (?, ?, ?)', args: [i.date, i.updatedAt, JSON.stringify(i)] } };
    }
  }
}

const buildTombstoneUpsertStatement = (t: SyncTombstone): InStatement => {
  const tombTable = tombstoneSqlTable(t.tableName);
  return {
    sql: `INSERT INTO ${tombTable} (id, table_name, record_id, deleted_at) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET deleted_at = MAX(${tombTable}.deleted_at, excluded.deleted_at)`,
    args: [`${t.tableName}:${t.recordId}`, t.tableName, t.recordId, t.deletedAt],
  };
};

function parseJsonRows<T>(rows: Array<Record<string, unknown>>, schema: { parse: (v: unknown) => T }): T[] {
  const out: T[] = [];
  for (const row of rows) if (typeof row.data === 'string') out.push(schema.parse(JSON.parse(row.data)));
  return out;
}

function collectTombstones(target: Map<string, SyncTombstone>, list: SyncTombstone[], cutoff: number): void {
  for (const t of list) {
    if (t.deletedAt < cutoff) continue;
    const key = `${t.tableName}:${t.recordId}`;
    const prev = target.get(key);
    if (!prev || t.deletedAt > prev.deletedAt) target.set(key, { ...t, id: key });
  }
}

export async function readAllCentralTables(): Promise<AllCentralTablesResult> {
  await ensureServerSchema();
  const client = getLibsqlClient();
  const cutoff = Date.now() - TOMBSTONE_RETENTION_MS;

  const [
    workoutsRes, routinesRes, routineFoldersRes, customExercisesRes, exerciseConfigsRes, exerciseNotesRes,
    gymProfilesRes, weightLogsRes, bodyMeasurementsRes, userSettingsRes, trainingDaysRes, restDaysRes,
    sharedTombstonesRes, privateTombstonesRes,
  ] = await Promise.all([
    client.execute('SELECT data FROM ol_workouts ORDER BY date DESC, started_at DESC'),
    client.execute('SELECT data FROM ol_routines ORDER BY sort_order ASC, updated_at DESC'),
    client.execute('SELECT data FROM ol_routine_folders ORDER BY sort_order ASC'),
    client.execute('SELECT data FROM ol_custom_exercises ORDER BY name ASC'),
    client.execute('SELECT data FROM ol_exercise_configs ORDER BY updated_at DESC'),
    client.execute('SELECT data FROM ol_exercise_notes ORDER BY updated_at DESC'),
    client.execute('SELECT data FROM ol_gym_profiles ORDER BY name ASC'),
    client.execute('SELECT data FROM weight_logs ORDER BY date DESC, recorded_at DESC, created_at DESC'),
    client.execute('SELECT data FROM ol_body_measurements ORDER BY date DESC, updated_at DESC'),
    client.execute('SELECT data FROM ol_user_settings ORDER BY updated_at DESC'),
    client.execute('SELECT data FROM training_days ORDER BY date DESC'),
    client.execute('SELECT data FROM ol_rest_days ORDER BY id DESC'),
    client.execute({
      sql: "SELECT id, table_name, record_id, deleted_at FROM tombstones WHERE deleted_at >= ? AND table_name = 'weightLogs' ORDER BY deleted_at DESC",
      args: [cutoff],
    }),
    client.execute({
      sql: `SELECT id, table_name, record_id, deleted_at FROM ol_tombstones WHERE deleted_at >= ? AND table_name IN (${PRIVATE_TOMBSTONE_PLACEHOLDERS}) ORDER BY deleted_at DESC`,
      args: [cutoff, ...OPENLYFT_PRIVATE_TABLES],
    }),
  ]);

  const workouts = parseJsonRows(workoutsRes.rows as Array<Record<string, unknown>>, WorkoutSessionSchema) as WorkoutSession[];
  const routines = parseJsonRows(routinesRes.rows as Array<Record<string, unknown>>, RoutineSchema) as Routine[];
  const routineFolders = parseJsonRows(routineFoldersRes.rows as Array<Record<string, unknown>>, RoutineFolderSchema) as RoutineFolder[];
  const customExercises = parseJsonRows(customExercisesRes.rows as Array<Record<string, unknown>>, CustomExerciseSchema) as CustomExercise[];
  const exerciseConfigs = parseJsonRows(exerciseConfigsRes.rows as Array<Record<string, unknown>>, ExerciseConfigSchema) as ExerciseConfig[];
  const exerciseNotes = parseJsonRows(exerciseNotesRes.rows as Array<Record<string, unknown>>, ExercisePinnedNoteSchema) as ExercisePinnedNote[];
  const gymProfiles = parseJsonRows(gymProfilesRes.rows as Array<Record<string, unknown>>, GymProfileSchema) as GymProfile[];
  const weightLogs = parseJsonRows(weightLogsRes.rows as Array<Record<string, unknown>>, WeightLogEntrySchema) as WeightLogEntry[];
  const bodyMeasurements = parseJsonRows(bodyMeasurementsRes.rows as Array<Record<string, unknown>>, BodyMeasurementEntrySchema) as BodyMeasurementEntry[];
  const userSettings = parseJsonRows(userSettingsRes.rows as Array<Record<string, unknown>>, UserSettingsSchema) as UserSettings[];
  const trainingDays = parseJsonRows(trainingDaysRes.rows as Array<Record<string, unknown>>, TrainingDaySchema) as TrainingDaySummary[];
  const restDays = parseJsonRows(restDaysRes.rows as Array<Record<string, unknown>>, RestDayEntrySchema) as RestDayEntry[];

  const tombstones: SyncTombstone[] = [];
  for (const r of [
    ...(sharedTombstonesRes.rows as Array<Record<string, unknown>>),
    ...(privateTombstonesRes.rows as Array<Record<string, unknown>>),
  ]) {
    if (typeof r.id === 'string' && typeof r.table_name === 'string' && typeof r.record_id === 'string') {
      tombstones.push(SyncTombstoneSchema.parse({ id: r.id, tableName: r.table_name, recordId: r.record_id, deletedAt: Number(r.deleted_at) }));
    }
  }
  tombstones.sort((a, b) => b.deletedAt - a.deletedAt);

  return {
    tables: {
      workouts, routines, routineFolders, customExercises, exerciseConfigs, exerciseNotes,
      gymProfiles, weightLogs, bodyMeasurements, userSettings, trainingDays, restDays, tombstones,
    },
    counts: {
      workouts: workouts.length, routines: routines.length, routineFolders: routineFolders.length,
      customExercises: customExercises.length, exerciseConfigs: exerciseConfigs.length,
      exerciseNotes: exerciseNotes.length, gymProfiles: gymProfiles.length, weightLogs: weightLogs.length,
      bodyMeasurements: bodyMeasurements.length, userSettings: userSettings.length,
      trainingDays: trainingDays.length, restDays: restDays.length, tombstones: tombstones.length,
    },
  };
}

async function fetchExistingTimestamps(
  client: Client,
  sqlTable: string,
  ids: string[]
): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  for (let i = 0; i < ids.length; i += SQL_IN_CHUNK_SIZE) {
    const chunk = ids.slice(i, i + SQL_IN_CHUNK_SIZE);
    const placeholders = chunk.map(() => '?').join(', ');
    const res = await client.execute({ sql: `SELECT id, updated_at, data FROM ${sqlTable} WHERE id IN (${placeholders})`, args: chunk });
    for (const r of res.rows as Array<Record<string, unknown>>) {
      if (typeof r.id !== 'string') continue;
      let ts = Number(r.updated_at ?? 0);
      if (typeof r.data === 'string') {
        try { ts = Math.max(ts, getRecordTimestamp(JSON.parse(r.data) as { updatedAt?: number; createdAt?: number })); } catch { /* fallback to column */ }
      }
      map.set(r.id, ts);
    }
  }
  return map;
}

async function fetchActiveTombstones(
  client: Client,
  table: CentralTableName,
  cutoff: number,
  ids: string[]
): Promise<Map<string, number>> {
  const activeTombs = new Map<string, number>();
  const tombTable = tombstoneSqlTable(table);
  for (let i = 0; i < ids.length; i += SQL_IN_CHUNK_SIZE) {
    const chunk = ids.slice(i, i + SQL_IN_CHUNK_SIZE);
    const placeholders = chunk.map(() => '?').join(', ');
    const res = await client.execute({
      sql: `SELECT record_id, deleted_at FROM ${tombTable} WHERE table_name = ? AND deleted_at >= ? AND record_id IN (${placeholders})`,
      args: [table, cutoff, ...chunk],
    });
    for (const r of res.rows as Array<Record<string, unknown>>) {
      if (typeof r.record_id === 'string') activeTombs.set(r.record_id, Number(r.deleted_at ?? 0));
    }
  }
  return activeTombs;
}

export async function applyCentralMutation(input: TableMutationInput): Promise<void> {
  await ensureServerSchema();
  const client = getLibsqlClient();
  const sqlTable = SQL_TABLE_MAP[input.table];
  if (!sqlTable) throw new Error(`Unsupported table: ${String(input.table)}`);
  const tombTable = tombstoneSqlTable(input.table);
  const cutoff = Date.now() - TOMBSTONE_RETENTION_MS;

  if (input.op === 'clear') {
    await client.batch([`DELETE FROM ${sqlTable}`, { sql: `DELETE FROM ${tombTable} WHERE table_name = ?`, args: [input.table] }], 'write');
    return;
  }
  if (input.op === 'delete') {
    const keys = Array.from(new Set((input.keys ?? []).filter((k) => typeof k === 'string' && k.length > 0)));
    if (keys.length === 0) return;
    const deletedAt = typeof input.deletedAt === 'number' && Number.isFinite(input.deletedAt) ? input.deletedAt : Date.now();
    if (deletedAt < cutoff) return;
    const existingTs = await fetchExistingTimestamps(client, sqlTable, keys);
    const stmts: InStatement[] = [];
    for (const key of keys) {
      const prevTs = existingTs.get(key);
      if (prevTs !== undefined && prevTs >= deletedAt) continue;
      stmts.push({ sql: `DELETE FROM ${sqlTable} WHERE id = ?`, args: [key] });
      stmts.push(buildTombstoneUpsertStatement({ id: `${input.table}:${key}`, tableName: input.table, recordId: key, deletedAt }));
    }
    if (stmts.length > 0) await client.batch(stmts, 'write');
    return;
  }
  if (input.op === 'put') {
    const values = input.values ?? [];
    if (values.length === 0) return;
    const allowOpenLyftWeightSource = input.table === 'weightLogs' ? await canPersistOpenLyftWeightSource(client) : false;
    const prepared = values.map((raw) => buildPreparedPut(input.table, raw, allowOpenLyftWeightSource));
    const uniqueIds = Array.from(new Set(prepared.map((p) => p.id)));
    const [existingTs, activeTombs] = await Promise.all([
      fetchExistingTimestamps(client, sqlTable, uniqueIds),
      fetchActiveTombstones(client, input.table, cutoff, uniqueIds),
    ]);
    const stmts: InStatement[] = [];
    for (const p of prepared) {
      const tombAt = activeTombs.get(p.id);
      if (tombAt !== undefined && p.ts < tombAt) continue;
      const prevTs = existingTs.get(p.id);
      if (prevTs !== undefined && (input.table === 'userSettings' ? p.ts <= prevTs : p.ts < prevTs)) continue;
      existingTs.set(p.id, p.ts);
      activeTombs.delete(p.id);
      stmts.push(p.stmt, { sql: `DELETE FROM ${tombTable} WHERE id = ?`, args: [`${input.table}:${p.id}`] });
    }
    if (stmts.length > 0) await client.batch(stmts, 'write');
    return;
  }
  throw new Error(`Unsupported operation: ${String(input.op)}`);
}

export async function syncCentralTables(incomingTables: unknown, mode: 'merge' | 'replace'): Promise<AllCentralTablesResult> {
  await ensureServerSchema();
  const client = getLibsqlClient();
  const tables = CentralTablesSyncSchema.parse(incomingTables ?? {});
  const cutoff = Date.now() - TOMBSTONE_RETENTION_MS;
  const allowOpenLyftWeightSource = tables.weightLogs.some((w) => w.source === 'openlyft')
    ? await canPersistOpenLyftWeightSource(client)
    : false;
  const stmts: InStatement[] = [];
  const deleteOpenLyftTombstonesStmts: InStatement[] = [
    "DELETE FROM tombstones WHERE table_name = 'weightLogs'",
    'DELETE FROM ol_tombstones',
  ];

  if (mode === 'replace') {
    stmts.push(...DATA_TABLE_NAMES.map((t) => `DELETE FROM ${SQL_TABLE_MAP[t]}`), ...deleteOpenLyftTombstonesStmts);
    for (const t of DATA_TABLE_NAMES) {
      for (const item of tables[t]) stmts.push(buildPreparedPut(t, item, allowOpenLyftWeightSource).stmt);
    }
    const active = new Map<string, SyncTombstone>();
    collectTombstones(active, tables.tombstones, cutoff);
    for (const tomb of active.values()) stmts.push(buildTombstoneUpsertStatement(tomb));
  } else {
    const existing = await readAllCentralTables();
    const mergedTombstones = new Map<string, SyncTombstone>();
    collectTombstones(mergedTombstones, existing.tables.tombstones, cutoff);
    collectTombstones(mergedTombstones, tables.tombstones, cutoff);

    const survivingUpdatedAt = Object.fromEntries(
      DATA_TABLE_NAMES.map((t) => [t, new Map<string, number>()])
    ) as Record<CentralTableName, Map<string, number>>;

    const getCentralRowId = (table: CentralTableName, row: Record<string, unknown>): string => {
      if (table === 'exerciseNotes') return String(row.exerciseId ?? '');
      if (table === 'restDays') return String(row.date ?? '');
      return String(row.id ?? '');
    };

    for (const t of DATA_TABLE_NAMES) {
      for (const row of existing.tables[t]) {
        const rowId = getCentralRowId(t, row as unknown as Record<string, unknown>);
        const key = `${t}:${rowId}`;
        const tomb = mergedTombstones.get(key);
        const ts = getRecordTimestamp(row);
        if (tomb && ts < tomb.deletedAt) {
          stmts.push({ sql: `DELETE FROM ${SQL_TABLE_MAP[t]} WHERE id = ?`, args: [rowId] });
          continue;
        }
        if (tomb && ts >= tomb.deletedAt) mergedTombstones.delete(key);
        survivingUpdatedAt[t].set(rowId, ts);
      }
    }

    for (const t of DATA_TABLE_NAMES) {
      for (const row of tables[t]) {
        const rowId = getCentralRowId(t, row as unknown as Record<string, unknown>);
        const key = `${t}:${rowId}`;
        const tomb = mergedTombstones.get(key);
        const ts = getRecordTimestamp(row);
        if (tomb && ts < tomb.deletedAt) continue;
        if (tomb && ts >= tomb.deletedAt) mergedTombstones.delete(key);
        const prev = survivingUpdatedAt[t].get(rowId);
        if (prev !== undefined && (t === 'userSettings' ? ts <= prev : ts < prev)) continue;
        survivingUpdatedAt[t].set(rowId, ts);
        stmts.push(buildPreparedPut(t, row, allowOpenLyftWeightSource).stmt);
      }
    }

    stmts.push(...deleteOpenLyftTombstonesStmts);
    for (const tomb of mergedTombstones.values()) stmts.push(buildTombstoneUpsertStatement(tomb));
  }

  if (stmts.length > 0) await client.batch(stmts, 'write');
  return readAllCentralTables();
}
