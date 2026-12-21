import * as React from 'react';
import Dexie, {
  type DBCore, type DBCoreMutateRequest, type DBCoreMutateResponse,
  type DBCoreTable, type Middleware,
} from 'dexie';
import {
  LOCAL_ONLY_STORAGE_KEY,
  isLocalOnlyMode,
  isServerLocalOnlyEnv,
  setUserLocalOnly,
} from '@/lib/config/local-only';
import type { OpenLyftDB } from './openlyft-db';
import type { CentralTableCounts, CentralTableName, CentralTablesPayload, ServerDbMode } from './server-db';
import type { OpenSuiteHints, SyncTableName } from '@/types/suite';

export { LOCAL_ONLY_STORAGE_KEY, isLocalOnlyMode, isServerLocalOnlyEnv };

export class SyncAuthError extends Error {
  constructor(message = 'Sync authentication required') {
    super(message);
    this.name = 'SyncAuthError';
  }
}

const SYNC_TABLE_LIST = [
  'workouts', 'routines', 'routineFolders', 'customExercises', 'exerciseConfigs', 'exerciseNotes',
  'gymProfiles', 'weightLogs', 'bodyMeasurements', 'userSettings', 'trainingDays', 'restDays',
] as const satisfies readonly SyncTableName[];

function getSyncRowId(table: SyncTableName, row: Record<string, unknown> | undefined): string | null {
  if (!row) return null;
  if (table === 'exerciseNotes') return typeof row.exerciseId === 'string' && row.exerciseId.length > 0 ? row.exerciseId : null;
  if (table === 'restDays') return typeof row.date === 'string' && row.date.length > 0 ? row.date : null;
  return typeof row.id === 'string' && row.id.length > 0 ? row.id : null;
}

const SYNC_TABLES = new Set<CentralTableName>(SYNC_TABLE_LIST);
const ALL_DEXIE_SYNC_TABLES = [...SYNC_TABLE_LIST, 'tombstones'] as const;
const DBCORE_RANGE_TYPE_ANY = 3; // DBCoreRangeType.Any (full-table clear)

const MIGRATED_KEY = 'openlyft_central_migrated_v1';
export const DIRTY_SYNC_KEY = 'openlyft_dirty_sync';
export const PENDING_REPLACE_SYNC_KEY = 'openlyft_pending_replace_sync';
const TOMBSTONE_TTL_MS = 90 * 86_400_000;

let defaultSyncDb: OpenLyftDB | null = null;
let forceEnableInTests = false;
let hydrationDepth = 0;
let syncEchoSuppressionDepth = 0;
let localMutationSeq = 0;
let syncAuthLocked = false;
const authLockListeners = new Set<(locked: boolean) => void>();
let tombstoneQueue: Promise<void> = Promise.resolve();
let mutationQueue: Promise<void> = Promise.resolve();
let inFlightSync: Promise<CentralSyncResult> | null = null;
let lastOpenSuiteHints: OpenSuiteHints | null = null;
const openSuiteHintsListeners = new Set<() => void>();
let lastCloudSyncedAt: number | null = null;

export interface CentralSyncResult {
  ok: boolean; configured: boolean; mode: ServerDbMode | 'local-only';
  label: string; counts: CentralTableCounts; syncedAt: number;
}

interface SyncApiResponse {
  ok: boolean; configured?: boolean; mode?: ServerDbMode; label?: string;
  tables?: Partial<CentralTablesPayload>; counts?: CentralTableCounts;
  suiteHints?: OpenSuiteHints; error?: string;
}

function areOpenSuiteHintsEqual(a: OpenSuiteHints | null, b: OpenSuiteHints | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.sharedOpenCalory === b.sharedOpenCalory &&
    a.weightUnit === b.weightUnit &&
    a.unitSystem === b.unitSystem &&
    a.profileWeightKg === b.profileWeightKg
  );
}

function setLastOpenSuiteHints(next: OpenSuiteHints | null): void {
  if (areOpenSuiteHintsEqual(lastOpenSuiteHints, next)) return;
  lastOpenSuiteHints = next;
  for (const listener of openSuiteHintsListeners) listener();
}

export const getLastOpenSuiteHints = (): OpenSuiteHints | null => lastOpenSuiteHints;
export function subscribeOpenSuiteHints(listener: () => void): () => void {
  openSuiteHintsListeners.add(listener);
  return () => {
    openSuiteHintsListeners.delete(listener);
  };
}
export function setLastOpenSuiteHintsForTests(hints: OpenSuiteHints | null): void {
  setLastOpenSuiteHints(hints);
}
export const getLastCloudSyncedAt = (): number | null => lastCloudSyncedAt;

const lsGet = (k: string): string | null => { try { return typeof window !== 'undefined' ? window.localStorage?.getItem(k) ?? null : null; } catch { return null; } };
const lsSet = (k: string, v: string): void => { try { if (typeof window !== 'undefined') window.localStorage?.setItem(k, v); } catch { /* ignore */ } };
const lsDel = (k: string): void => { try { if (typeof window !== 'undefined') window.localStorage?.removeItem(k); } catch { /* ignore */ } };

export function setSyncAuthLocked(locked: boolean): void {
  if (syncAuthLocked === locked) return;
  syncAuthLocked = locked;
  for (const listener of authLockListeners) listener(locked);
}

export const isSyncAuthLocked = (): boolean => syncAuthLocked;
export function subscribeSyncAuthLocked(listener: (locked: boolean) => void): () => void {
  authLockListeners.add(listener);
  return () => {
    authLockListeners.delete(listener);
  };
}

export function useSyncAuthLocked(): boolean {
  return React.useSyncExternalStore(
    subscribeSyncAuthLocked,
    isSyncAuthLocked,
    () => false
  );
}

export const registerDefaultSyncDb = (instance: OpenLyftDB): void => { defaultSyncDb = instance; };
export function setLocalOnlyMode(enabled: boolean): void {
  setUserLocalOnly(enabled);
}

function enqueueTombstoneWork(work: () => Promise<void>): Promise<void> {
  const run = async () => { try { await Dexie.ignoreTransaction(work); } catch { /* ignore teardown */ } };
  tombstoneQueue = tombstoneQueue.then(run, run);
  return tombstoneQueue;
}

const isSyncSuppressed = (): boolean => hydrationDepth > 0 || syncEchoSuppressionDepth > 0;
export const setCloudSyncEnabledForTests = (enabled: boolean): void => { forceEnableInTests = enabled; };
export const isCloudSyncEnabled = (): boolean =>
  !isLocalOnlyMode() && (forceEnableInTests || (typeof window !== 'undefined' && process.env.NODE_ENV !== 'test'));
export const isHydratingCentralDb = (): boolean => isSyncSuppressed();

export async function runWithoutCentralSyncEcho<T>(fn: () => Promise<T>): Promise<T> {
  localMutationSeq += 1;
  syncEchoSuppressionDepth += 1;
  try {
    return await fn();
  } finally {
    syncEchoSuppressionDepth -= 1;
    localMutationSeq += 1;
  }
}

async function sendMutationToCentralDb(payload: {
  table: CentralTableName; op: 'put' | 'delete' | 'clear';
  values?: unknown[]; keys?: string[]; deletedAt?: number;
}): Promise<void> {
  if (isLocalOnlyMode()) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    lsSet(DIRTY_SYNC_KEY, '1');
    return;
  }
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller ? setTimeout(() => controller.abort(), 10_000) : null;
  try {
    const res = await fetch('/api/db/sync', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'mutate', ...payload }),
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (res.status === 401) { lsSet(DIRTY_SYNC_KEY, '1'); setSyncAuthLocked(true); return; }
    if (!res.ok) { lsSet(DIRTY_SYNC_KEY, '1'); return; }
    setSyncAuthLocked(false);
  } catch { lsSet(DIRTY_SYNC_KEY, '1'); }
  finally {
    if (timeoutId !== null) clearTimeout(timeoutId);
  }
}

export function pushMutationToCentralDb(payload: {
  table: CentralTableName; op: 'put' | 'delete' | 'clear';
  values?: unknown[]; keys?: string[]; deletedAt?: number;
}): Promise<void> {
  const run = () => sendMutationToCentralDb(payload);
  mutationQueue = mutationQueue.then(run, run);
  return mutationQueue;
}

export async function flushPendingMutationsForTests(): Promise<void> {
  await tombstoneQueue; await mutationQueue; await tombstoneQueue; await mutationQueue;
}

export function createCentralSyncMiddleware(getDb: () => OpenLyftDB): Middleware<DBCore> {
  return {
    stack: 'dbcore',
    name: 'CentralSyncMiddleware',
    create(downlevelCore: DBCore): Partial<DBCore> {
      return {
        table(tableName: string): DBCoreTable {
          const downlevelTable = downlevelCore.table(tableName);
          if (!SYNC_TABLES.has(tableName as CentralTableName)) return downlevelTable;
          const typedTable = tableName as CentralTableName;

          return {
            ...downlevelTable,
            async mutate(req: DBCoreMutateRequest): Promise<DBCoreMutateResponse> {
              let boundedDeleteKeys: string[] | null = null;
              if (
                req.type === 'deleteRange' &&
                req.range?.type !== DBCORE_RANGE_TYPE_ANY &&
                isCloudSyncEnabled() &&
                !isSyncSuppressed()
              ) {
                try {
                  const matched = await downlevelTable.query({
                    trans: req.trans,
                    values: false,
                    query: { index: downlevelTable.schema.primaryKey, range: req.range },
                  });
                  boundedDeleteKeys = matched.result.map(String).filter(Boolean);
                } catch {
                  boundedDeleteKeys = null;
                }
              }

              const res = await downlevelTable.mutate(req);
              if (
                !isSyncSuppressed() &&
                (req.type === 'add' || req.type === 'put' || req.type === 'delete' || req.type === 'deleteRange')
              ) {
                localMutationSeq += 1;
              }
              if (!isCloudSyncEnabled() || isSyncSuppressed()) return res;

              if (req.type === 'add' || req.type === 'put') {
                const values = Array.isArray(req.values)
                  ? req.values.filter((_, idx) => !res.failures?.[idx])
                  : [];
                if (values.length > 0 && Array.isArray(req.values)) {
                  const tombIds: string[] = [];
                  for (let idx = 0; idx < req.values.length; idx++) {
                    if (res.failures?.[idx]) continue;
                    const rawVal = req.values[idx] as Record<string, unknown> | undefined;
                    const recordId =
                      getSyncRowId(typedTable, rawVal) ??
                      (res.results?.[idx] !== undefined ? String(res.results[idx]) : null);
                    if (recordId) tombIds.push(`${typedTable}:${recordId}`);
                  }
                  if (tombIds.length > 0) {
                    void enqueueTombstoneWork(async () => {
                      await getDb().tombstones.bulkDelete(tombIds);
                    });
                  }
                  void pushMutationToCentralDb({ table: typedTable, op: 'put', values });
                } else if (req.type === 'put' && req.updates?.keys?.length) {
                  const updateKeys = [...req.updates.keys];
                  void enqueueTombstoneWork(async () => {
                    await getDb().tombstones.bulkDelete(
                      updateKeys.map((k) => `${typedTable}:${String(k)}`)
                    );
                  });
                  const runUpdatePush = async () => {
                    if (isLocalOnlyMode()) return;
                    try {
                      const rows = (
                        await Dexie.ignoreTransaction(() =>
                          getDb().table(typedTable).bulkGet(updateKeys)
                        )
                      ).filter(Boolean);
                      if (rows.length > 0) {
                        await sendMutationToCentralDb({ table: typedTable, op: 'put', values: rows });
                      }
                    } catch {
                      lsSet(DIRTY_SYNC_KEY, '1');
                    }
                  };
                  mutationQueue = mutationQueue.then(runUpdatePush, runUpdatePush);
                }
              } else if (req.type === 'delete') {
                const keys = (req.keys ?? [])
                  .filter((_, idx) => !res.failures?.[idx])
                  .map(String)
                  .filter(Boolean);
                if (keys.length > 0) {
                  const deletedAt = Date.now();
                  void enqueueTombstoneWork(async () => {
                    await getDb().tombstones.bulkPut(
                      keys.map((recordId) => ({
                        id: `${typedTable}:${recordId}`,
                        tableName: typedTable,
                        recordId,
                        deletedAt,
                      }))
                    );
                  });
                  void pushMutationToCentralDb({ table: typedTable, op: 'delete', keys, deletedAt });
                }
              } else if (req.type === 'deleteRange') {
                if (req.range?.type === DBCORE_RANGE_TYPE_ANY) {
                  void enqueueTombstoneWork(async () => {
                    await getDb().tombstones.where('tableName').equals(typedTable).delete();
                  });
                  void pushMutationToCentralDb({ table: typedTable, op: 'clear' });
                } else if (boundedDeleteKeys && boundedDeleteKeys.length > 0) {
                  const deletedAt = Date.now();
                  const keys = boundedDeleteKeys;
                  void enqueueTombstoneWork(async () => {
                    await getDb().tombstones.bulkPut(
                      keys.map((recordId) => ({ id: `${typedTable}:${recordId}`, tableName: typedTable, recordId, deletedAt }))
                    );
                  });
                  void pushMutationToCentralDb({ table: typedTable, op: 'delete', keys, deletedAt });
                } else if (boundedDeleteKeys === null) {
                  lsSet(DIRTY_SYNC_KEY, '1');
                }
              }
              return res;
            },
          };
        },
      };
    },
  };
}

async function readLocalCounts(dbInstance: OpenLyftDB): Promise<CentralTableCounts> {
  const counts = await Promise.all(ALL_DEXIE_SYNC_TABLES.map((t) => dbInstance[t].count()));
  return Object.fromEntries(ALL_DEXIE_SYNC_TABLES.map((t, idx) => [t, counts[idx]])) as CentralTableCounts;
}

const getRowTs = (row: { updatedAt?: number; createdAt?: number }): number =>
  Math.max(row.updatedAt ?? 0, row.createdAt ?? 0);

async function mergeServerSnapshotLocally(
  dbInstance: OpenLyftDB,
  incoming: Partial<CentralTablesPayload>
): Promise<void> {
  const cutoff = Date.now() - TOMBSTONE_TTL_MS;
  type RowShape = Record<string, unknown> & { updatedAt?: number; createdAt?: number };
  type SyncTableHandle = { toArray(): Promise<RowShape[]>; bulkPut(r: unknown[]): Promise<unknown>; bulkDelete(k: string[]): Promise<void>; };
  const handles = SYNC_TABLE_LIST.map((t) => dbInstance[t] as unknown as SyncTableHandle);
  const [localTombs, ...allLocalRows] = await Promise.all([dbInstance.tombstones.toArray(), ...handles.map((h) => h.toArray())]);
  const mergedTombs = new Map<string, { id: string; tableName: SyncTableName; recordId: string; deletedAt: number }>();
  for (const t of [...localTombs, ...(incoming.tombstones ?? [])]) {
    if (t.deletedAt < cutoff) continue;
    const key = `${t.tableName}:${t.recordId}`;
    const prev = mergedTombs.get(key);
    if (!prev || t.deletedAt > prev.deletedAt) mergedTombs.set(key, { ...t, id: key });
  }
  const writeOps: Promise<unknown>[] = [];
  SYNC_TABLE_LIST.forEach((t, idx) => {
    const tbl = handles[idx];
    const localTsById = new Map<string, number>();
    const deleteIds: string[] = [];
    for (const row of allLocalRows[idx]) {
      const rowId = getSyncRowId(t, row);
      if (!rowId) continue;
      const key = `${t}:${rowId}`;
      const tomb = mergedTombs.get(key);
      const ts = getRowTs(row);
      if (tomb && ts < tomb.deletedAt) { deleteIds.push(rowId); continue; }
      if (tomb && ts >= tomb.deletedAt) mergedTombs.delete(key);
      localTsById.set(rowId, ts);
    }
    const toPut: unknown[] = [];
    for (const raw of (incoming[t] ?? []) as unknown as RowShape[]) {
      const rowId = getSyncRowId(t, raw);
      if (!rowId) continue;
      const key = `${t}:${rowId}`;
      const tomb = mergedTombs.get(key);
      const ts = getRowTs(raw);
      if (tomb && ts < tomb.deletedAt) continue;
      if (tomb && ts >= tomb.deletedAt) mergedTombs.delete(key);
      const localTs = localTsById.get(rowId);
      if (localTs !== undefined && localTs >= ts) continue;
      localTsById.set(rowId, ts);
      toPut.push(raw);
    }
    if (deleteIds.length > 0) writeOps.push(tbl.bulkDelete(deleteIds));
    if (toPut.length > 0) writeOps.push(tbl.bulkPut(toPut));
  });
  const staleTombs = localTombs.map((t) => t.id).filter((id) => !mergedTombs.has(id));
  if (staleTombs.length > 0) writeOps.push(dbInstance.tombstones.bulkDelete(staleTombs));
  const surviving = Array.from(mergedTombs.values());
  if (surviving.length > 0) writeOps.push(dbInstance.tombstones.bulkPut(surviving));
  if (writeOps.length > 0) await Promise.all(writeOps);
}

async function runSyncWithServer(
  dbInstance: OpenLyftDB,
  mode?: 'merge' | 'replace'
): Promise<CentralSyncResult> {
  if (isLocalOnlyMode()) {
    return {
      ok: true, configured: false, mode: 'local-only', label: 'Local-Only Mode',
      counts: await readLocalCounts(dbInstance), syncedAt: Date.now(),
    };
  }

  if (mode === 'replace' && !isLocalOnlyMode()) lsSet(PENDING_REPLACE_SYNC_KEY, '1');
  await tombstoneQueue;
  await mutationQueue;

  const seqBeforeFetch = localMutationSeq;
  const hasPendingReplace = lsGet(PENDING_REPLACE_SYNC_KEY) === '1';
  const effectivePushMode: 'merge' | 'replace' =
    mode === 'replace' || hasPendingReplace ? 'replace' : 'merge';
  const needsPush =
    Boolean(mode) || hasPendingReplace || lsGet(MIGRATED_KEY) !== '1' || lsGet(DIRTY_SYNC_KEY) === '1';

  let data: SyncApiResponse;
  if (needsPush) {
    const entries = await Promise.all(ALL_DEXIE_SYNC_TABLES.map((t) => dbInstance[t].toArray()));
    const tables = Object.fromEntries(ALL_DEXIE_SYNC_TABLES.map((t, i) => [t, entries[i]]));
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = controller ? setTimeout(() => controller.abort(), 15_000) : null;
    let res: Response;
    try {
      res = await fetch('/api/db/sync', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync', mode: effectivePushMode, tables }),
        ...(controller ? { signal: controller.signal } : {}),
      });
    } catch (err) {
      lsSet(DIRTY_SYNC_KEY, '1');
      throw err;
    } finally {
      if (timeoutId !== null) clearTimeout(timeoutId);
    }
    if (res.status === 401) { lsSet(DIRTY_SYNC_KEY, '1'); setSyncAuthLocked(true); throw new SyncAuthError(); }
    if (!res.ok) { lsSet(DIRTY_SYNC_KEY, '1'); throw new Error(`Central DB sync failed (${res.status})`); }
    data = (await res.json()) as SyncApiResponse;
    if (!data.ok) { lsSet(DIRTY_SYNC_KEY, '1'); throw new Error(data.error || 'Central DB sync returned an error'); }
    if (data.configured) {
      lsSet(MIGRATED_KEY, '1');
      lsDel(DIRTY_SYNC_KEY);
      if (effectivePushMode === 'replace') lsDel(PENDING_REPLACE_SYNC_KEY);
    }
  } else {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = controller ? setTimeout(() => controller.abort(), 15_000) : null;
    let res: Response;
    try {
      res = await fetch('/api/db/sync', {
        method: 'GET',
        headers: { 'Cache-Control': 'no-cache' },
        ...(controller ? { signal: controller.signal } : {}),
      });
    } finally {
      if (timeoutId !== null) clearTimeout(timeoutId);
    }
    if (res.status === 401) { setSyncAuthLocked(true); throw new SyncAuthError(); }
    if (!res.ok) throw new Error(`Central DB fetch failed (${res.status})`);
    data = (await res.json()) as SyncApiResponse;
    if (!data.ok) throw new Error(data.error || 'Central DB fetch returned an error');
  }

  setSyncAuthLocked(false);
  setLastOpenSuiteHints(data.suiteHints ?? null);

  if (!data.configured) {
    lsSet(DIRTY_SYNC_KEY, '1');
    return {
      ok: true, configured: false, mode: data.mode ?? 'vercel-ephemeral',
      label: data.label ?? 'Ephemeral (/tmp)', counts: await readLocalCounts(dbInstance), syncedAt: Date.now(),
    };
  }

  const incoming = data.tables ?? {};
  const dexieTables = ALL_DEXIE_SYNC_TABLES.map((t) => dbInstance[t]);
  if (localMutationSeq !== seqBeforeFetch) await tombstoneQueue;
  let mergedConcurrentWrites = false;
  hydrationDepth += 1;
  try {
    await dbInstance.transaction('rw', dexieTables, async () => {
      if (localMutationSeq === seqBeforeFetch) {
        await Promise.all(dexieTables.map((t) => t.clear()));
        await Promise.all(
          ALL_DEXIE_SYNC_TABLES.flatMap((t) => {
            const rows = incoming[t];
            return rows && rows.length > 0
              ? [(dbInstance[t] as unknown as { bulkPut(r: unknown[]): Promise<unknown> }).bulkPut(rows)]
              : [];
          })
        );
      } else {
        mergedConcurrentWrites = true;
        await mergeServerSnapshotLocally(dbInstance, incoming);
      }
    });
  } finally {
    hydrationDepth -= 1;
  }
  if (mergedConcurrentWrites) lsSet(DIRTY_SYNC_KEY, '1');

  const fallbackCounts = Object.fromEntries(
    ALL_DEXIE_SYNC_TABLES.map((t) => [t, incoming[t]?.length ?? 0])
  ) as CentralTableCounts;

  const syncedAt = Date.now();
  lastCloudSyncedAt = syncedAt;

  return {
    ok: true, configured: Boolean(data.configured),
    mode: data.mode ?? 'local-sqlite', label: data.label ?? 'Central Database',
    counts: mergedConcurrentWrites ? await readLocalCounts(dbInstance) : (data.counts ?? fallbackCounts),
    syncedAt,
  };
}

export async function syncWithServer(mode?: 'merge' | 'replace', dbInstance?: OpenLyftDB): Promise<CentralSyncResult> {
  const targetDb = dbInstance ?? defaultSyncDb;
  if (!targetDb) throw new Error('OpenLyftDB instance is not initialized for cloud sync');
  if (mode === 'replace' && !isLocalOnlyMode()) lsSet(PENDING_REPLACE_SYNC_KEY, '1');
  if (inFlightSync && !mode && !dbInstance) return inFlightSync;
  if (inFlightSync && mode) await inFlightSync.catch(() => {});
  const promise = runSyncWithServer(targetDb, mode).finally(() => { if (inFlightSync === promise) inFlightSync = null; });
  inFlightSync = promise;
  return promise;
}
