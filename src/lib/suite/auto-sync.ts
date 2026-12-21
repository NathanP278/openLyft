import { db } from '@/lib/db/openlyft-db';
import { isLocalOnlyMode, subscribeLocalOnly } from '@/lib/config/local-only';
import {
  isSyncAuthLocked,
  setSyncAuthLocked,
  subscribeSyncAuthLocked,
} from '@/lib/db/cloud-sync';
import { ensureDefaultSettings } from '@/lib/settings/modules';
import type { SuiteBridgeStatus, WeightLogEntry } from '@/types/suite';

export type SuiteAutoSyncTrigger = 'boot' | 'focus' | 'online' | 'weight' | 'workout';

export interface SuiteBridgeSyncOutcome {
  ok: boolean;
  skipped?: boolean;
  mergedWeights: number;
  pushedWeights: number;
  pushedTrainingDays: number;
  syncedAt?: number;
  error?: string;
}

const AUTO_SYNC_COOLDOWN_MS = 60_000;
const MUTATION_DEBOUNCE_MS = 2_000;
const FILE_ONLY_STATUS: SuiteBridgeStatus = { configured: false, mode: 'file-only' };

let cachedStatus: SuiteBridgeStatus | null = null;
let inFlightStatus: Promise<SuiteBridgeStatus> | null = null;
let statusCacheGeneration = 0;

let inFlightBridgeSync: Promise<SuiteBridgeSyncOutcome> | null = null;
let lastAutoSyncAt: number | null = null;

let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let pendingDebounceResolvers: Array<(outcome: SuiteBridgeSyncOutcome | null) => void> = [];

function isOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

export function invalidateSuiteStatusCache(): void {
  cachedStatus = null;
  inFlightStatus = null;
  statusCacheGeneration += 1;
}

subscribeLocalOnly(() => {
  invalidateSuiteStatusCache();
});

subscribeSyncAuthLocked((locked) => {
  if (!locked) {
    invalidateSuiteStatusCache();
  }
});

export async function getSuiteStatus(forceRefresh = false): Promise<SuiteBridgeStatus> {
  if (isLocalOnlyMode()) {
    return FILE_ONLY_STATUS;
  }

  if (isOffline()) {
    return cachedStatus ?? FILE_ONLY_STATUS;
  }

  if (!forceRefresh && cachedStatus !== null) {
    return cachedStatus;
  }

  if (!forceRefresh && inFlightStatus !== null) {
    return inFlightStatus;
  }

  if (forceRefresh) {
    cachedStatus = null;
    statusCacheGeneration += 1;
  }
  const generation = statusCacheGeneration;
  const promise: Promise<SuiteBridgeStatus> = (async (): Promise<SuiteBridgeStatus> => {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = controller ? setTimeout(() => controller.abort(), 5000) : null;
    try {
      const res = await fetch('/api/suite/status', {
        cache: 'no-store',
        ...(controller ? { signal: controller.signal } : {}),
      });
      if (!res.ok) {
        if (forceRefresh && generation === statusCacheGeneration) {
          cachedStatus = null;
        }
        return FILE_ONLY_STATUS;
      }
      const data = (await res.json()) as SuiteBridgeStatus;
      if (generation === statusCacheGeneration && !isLocalOnlyMode()) {
        cachedStatus = data;
      }
      return data;
    } catch {
      if (forceRefresh && generation === statusCacheGeneration) {
        cachedStatus = null;
      }
      return FILE_ONLY_STATUS;
    } finally {
      if (timeoutId !== null) clearTimeout(timeoutId);
    }
  })().finally(() => {
    if (inFlightStatus === promise) {
      inFlightStatus = null;
    }
  });

  inFlightStatus = promise;
  return promise;
}

async function executeSuiteBridgeSync(): Promise<SuiteBridgeSyncOutcome> {
  if (isLocalOnlyMode()) {
    return {
      ok: false,
      skipped: true,
      mergedWeights: 0,
      pushedWeights: 0,
      pushedTrainingDays: 0,
      error: 'Disabled in Local-Only Mode.',
    };
  }
  if (isSyncAuthLocked()) {
    return {
      ok: false,
      skipped: true,
      mergedWeights: 0,
      pushedWeights: 0,
      pushedTrainingDays: 0,
      error: 'Sync passphrase required.',
    };
  }
  if (isOffline()) {
    return {
      ok: false,
      skipped: true,
      mergedWeights: 0,
      pushedWeights: 0,
      pushedTrainingDays: 0,
      error: 'Offline.',
    };
  }

  try {
    const settings = (await db.userSettings.get('active')) ?? (await ensureDefaultSettings());
    const syncWeight = settings.suiteBridge.syncWeight;
    const pushTrainingDays = settings.suiteBridge.pushTrainingDays;

    if (!syncWeight && !pushTrainingDays) {
      return {
        ok: true,
        skipped: true,
        mergedWeights: 0,
        pushedWeights: 0,
        pushedTrainingDays: 0,
      };
    }

    const [weightLogs, trainingDays] = await Promise.all([
      syncWeight ? db.weightLogs.toArray() : Promise.resolve([]),
      pushTrainingDays ? db.trainingDays.toArray() : Promise.resolve([]),
    ]);

    const res = await fetch('/api/suite/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        syncWeight,
        pushTrainingDays,
        lastSyncedAt: settings.suiteBridge.lastSyncedAt ?? null,
        weightLogs,
        trainingDays,
      }),
    });

    if (res.status === 401) {
      setSyncAuthLocked(true);
    }

    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      pulledWeights?: WeightLogEntry[];
      pushedWeights?: number;
      pushedTrainingDays?: number;
      syncedAt?: number;
    };

    if (!res.ok || !data.ok) {
      return {
        ok: false,
        mergedWeights: 0,
        pushedWeights: 0,
        pushedTrainingDays: 0,
        error: data.error ?? `Bridge sync failed (HTTP ${res.status}).`,
      };
    }

    let mergedWeights = 0;
    if (Array.isArray(data.pulledWeights) && data.pulledWeights.length > 0) {
      await db.transaction('rw', [db.weightLogs], async () => {
        for (const entry of data.pulledWeights!) {
          const existing = await db.weightLogs.get(entry.id);
          if (!existing || entry.updatedAt > existing.updatedAt) {
            await db.weightLogs.put(entry);
            mergedWeights += 1;
          }
        }
      });
    }

    const syncedAt = typeof data.syncedAt === 'number' ? data.syncedAt : Date.now();
    const freshSettings = (await db.userSettings.get('active')) ?? settings;
    await db.userSettings.put({
      ...freshSettings,
      suiteBridge: {
        ...freshSettings.suiteBridge,
        lastSyncedAt: syncedAt,
      },
      updatedAt: Date.now(),
    });
    lastAutoSyncAt = Date.now();

    return {
      ok: true,
      mergedWeights,
      pushedWeights: data.pushedWeights ?? 0,
      pushedTrainingDays: data.pushedTrainingDays ?? 0,
      syncedAt,
    };
  } catch (err) {
    return {
      ok: false,
      mergedWeights: 0,
      pushedWeights: 0,
      pushedTrainingDays: 0,
      error: err instanceof Error ? err.message : 'openSuite bridge sync failed.',
    };
  }
}

export async function runSuiteBridgeSync(
  opts?: { force?: boolean },
): Promise<SuiteBridgeSyncOutcome> {
  if (inFlightBridgeSync && !opts?.force) {
    return inFlightBridgeSync;
  }
  if (inFlightBridgeSync && opts?.force) {
    await inFlightBridgeSync.catch(() => {});
  }
  const promise = executeSuiteBridgeSync().finally(() => {
    if (inFlightBridgeSync === promise) {
      inFlightBridgeSync = null;
    }
  });
  inFlightBridgeSync = promise;
  return promise;
}

async function runRestBridgeIfEligible(): Promise<SuiteBridgeSyncOutcome | null> {
  if (isLocalOnlyMode() || isSyncAuthLocked() || isOffline()) {
    return null;
  }
  const status = await getSuiteStatus();
  if (status.mode !== 'rest-bridge') {
    return null;
  }
  const settings = (await db.userSettings.get('active')) ?? (await ensureDefaultSettings());
  if (!settings.suiteBridge.syncWeight && !settings.suiteBridge.pushTrainingDays) {
    return null;
  }
  return runSuiteBridgeSync();
}

export function maybeAutoSyncSuite(
  trigger: SuiteAutoSyncTrigger,
): Promise<SuiteBridgeSyncOutcome | null> {
  if (isLocalOnlyMode() || isSyncAuthLocked() || isOffline()) {
    return Promise.resolve(null);
  }
  if (cachedStatus !== null && cachedStatus.mode !== 'rest-bridge') {
    return Promise.resolve(null);
  }

  if (trigger === 'weight' || trigger === 'workout') {
    return new Promise<SuiteBridgeSyncOutcome | null>((resolve) => {
      pendingDebounceResolvers.push(resolve);
      if (debounceTimer !== null) {
        clearTimeout(debounceTimer);
      }
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        const waiters = pendingDebounceResolvers;
        pendingDebounceResolvers = [];
        void runRestBridgeIfEligible()
          .then((outcome) => {
            for (const done of waiters) done(outcome);
          })
          .catch(() => {
            for (const done of waiters) done(null);
          });
      }, MUTATION_DEBOUNCE_MS);
      if (typeof debounceTimer === 'object' && debounceTimer !== null && 'unref' in debounceTimer) {
        (debounceTimer as { unref?: () => void }).unref?.();
      }
    });
  }

  if (lastAutoSyncAt !== null && Date.now() - lastAutoSyncAt < AUTO_SYNC_COOLDOWN_MS) {
    return Promise.resolve(null);
  }

  return runRestBridgeIfEligible();
}

export function resetSuiteAutoSyncForTests(): void {
  invalidateSuiteStatusCache();
  inFlightBridgeSync = null;
  lastAutoSyncAt = null;
  if (debounceTimer !== null) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  const waiters = pendingDebounceResolvers;
  pendingDebounceResolvers = [];
  for (const done of waiters) done(null);
}
