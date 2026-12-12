import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/lib/db/openlyft-db';
import { resetLocalOnlyStateForTests, setUserLocalOnly } from '@/lib/config/local-only';
import { setSyncAuthLocked } from '@/lib/db/cloud-sync';
import { createDefaultUserSettings, ensureDefaultSettings } from '@/lib/settings/modules';
import {
  getSuiteStatus,
  maybeAutoSyncSuite,
  resetSuiteAutoSyncForTests,
} from '@/lib/suite/auto-sync';

describe('openSuite automatic background sync orchestrator', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    resetLocalOnlyStateForTests();
    setSyncAuthLocked(false);
    resetSuiteAutoSyncForTests();
    await ensureDefaultSettings();
  });

  afterEach(() => {
    resetSuiteAutoSyncForTests();
    resetLocalOnlyStateForTests();
    setSyncAuthLocked(false);
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('caches GET /api/suite/status and invalidates on setUserLocalOnly changes or setSyncAuthLocked(false)', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/suite/status')) {
        return new Response(
          JSON.stringify({
            configured: true,
            mode: 'rest-bridge',
            peerHost: 'calory.example.com',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('unexpected', { status: 500 });
    });

    const first = await getSuiteStatus();
    expect(first).toEqual({
      configured: true,
      mode: 'rest-bridge',
      peerHost: 'calory.example.com',
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    // Second call uses cache
    const second = await getSuiteStatus();
    expect(second).toEqual(first);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    // Turning Local-Only ON invalidates cache and avoids network calls
    setUserLocalOnly(true);
    const localStatus = await getSuiteStatus();
    expect(localStatus).toEqual({ configured: false, mode: 'file-only' });
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    // Turning Local-Only OFF invalidates cache and triggers a fresh fetch
    setUserLocalOnly(false);
    const restored = await getSuiteStatus();
    expect(restored.mode).toBe('rest-bridge');
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    // Auth lock -> unlock invalidates cache and triggers a fresh fetch
    setSyncAuthLocked(true);
    setSyncAuthLocked(false);
    const afterUnlock = await getSuiteStatus();
    expect(afterUnlock.mode).toBe('rest-bridge');
    expect(fetchSpy).toHaveBeenCalledTimes(3);
  });

  it('runs boot sync in rest-bridge mode, passes lastSyncedAt, LWW-merges pulledWeights, persists lastSyncedAt, and enforces 60s cooldown', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.setSystemTime(new Date('2026-12-12T10:00:00.000Z'));

    await db.userSettings.put({
      ...createDefaultUserSettings(1000),
      suiteBridge: {
        enabled: true,
        syncWeight: true,
        pushTrainingDays: true,
        lastSyncedAt: 1234,
      },
      updatedAt: 1000,
    });
    await db.weightLogs.bulkPut([
      {
        id: 'w_shared',
        date: '2026-12-11',
        weightKg: 80.0,
        source: 'openlyft',
        recordedAt: '2026-12-11T07:00:00.000Z',
        createdAt: 1000,
        updatedAt: 1000,
      },
      {
        id: 'w_newer_local',
        date: '2026-12-12',
        weightKg: 79.5,
        source: 'openlyft',
        recordedAt: '2026-12-12T07:00:00.000Z',
        createdAt: 5000,
        updatedAt: 5000,
      },
    ]);

    const syncBodies: Array<Record<string, unknown>> = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/api/suite/status')) {
        return new Response(
          JSON.stringify({ configured: true, mode: 'rest-bridge', peerHost: 'calory.example.com' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/api/suite/sync')) {
        syncBodies.push(JSON.parse(String(init?.body ?? '{}')));
        return new Response(
          JSON.stringify({
            ok: true,
            pulledWeights: [
              {
                id: 'w_shared',
                date: '2026-12-11',
                weightKg: 79.2,
                source: 'manual',
                recordedAt: '2026-12-11T08:00:00.000Z',
                createdAt: 1000,
                updatedAt: 3000,
              },
              {
                id: 'w_newer_local',
                date: '2026-12-12',
                weightKg: 75.0,
                source: 'manual',
                recordedAt: '2026-12-12T06:00:00.000Z',
                createdAt: 2000,
                updatedAt: 2000,
              },
            ],
            pushedWeights: 1,
            pushedTrainingDays: 0,
            syncedAt: 999999,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('unexpected', { status: 500 });
    });

    const outcome = await maybeAutoSyncSuite('boot');
    expect(outcome).toMatchObject({
      ok: true,
      mergedWeights: 1,
      pushedWeights: 1,
      pushedTrainingDays: 0,
      syncedAt: 999999,
    });
    expect(syncBodies).toHaveLength(1);
    expect(syncBodies[0].lastSyncedAt).toBe(1234);

    // LWW check: newer pulled weight replaced older local; older pulled weight did not overwrite newer local
    expect((await db.weightLogs.get('w_shared'))?.weightKg).toBe(79.2);
    expect((await db.weightLogs.get('w_newer_local'))?.weightKg).toBe(79.5);
    expect((await db.userSettings.get('active'))?.suiteBridge.lastSyncedAt).toBe(999999);

    // Subsequent focus call within 60s cooldown is skipped
    vi.advanceTimersByTime(30_000);
    const duringCooldown = await maybeAutoSyncSuite('focus');
    expect(duringCooldown).toBeNull();
    expect(syncBodies).toHaveLength(1);

    // After 60s cooldown expires, focus call runs again with updated lastSyncedAt
    vi.advanceTimersByTime(30_000);
    const afterCooldown = await maybeAutoSyncSuite('focus');
    expect(afterCooldown?.ok).toBe(true);
    expect(syncBodies).toHaveLength(2);
    expect(syncBodies[1].lastSyncedAt).toBe(999999);
  });

  it('debounces rapid weight and workout triggers (2s) into a single POST /api/suite/sync', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });

    const syncCalls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/suite/status')) {
        return new Response(
          JSON.stringify({ configured: true, mode: 'rest-bridge', peerHost: 'calory.example.com' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/api/suite/sync')) {
        syncCalls.push(url);
        return new Response(
          JSON.stringify({
            ok: true,
            pulledWeights: [],
            pushedWeights: 1,
            pushedTrainingDays: 1,
            syncedAt: Date.now(),
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('unexpected', { status: 500 });
    });

    const p1 = maybeAutoSyncSuite('weight');
    await vi.advanceTimersByTimeAsync(500);
    const p2 = maybeAutoSyncSuite('weight');
    await vi.advanceTimersByTimeAsync(500);
    const p3 = maybeAutoSyncSuite('workout');

    await vi.advanceTimersByTimeAsync(1999);
    expect(syncCalls).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(1);
    const [r1, r2, r3] = await Promise.all([p1, p2, p3]);
    expect(syncCalls).toHaveLength(1);
    expect(r1?.ok).toBe(true);
    expect(r2?.ok).toBe(true);
    expect(r3?.ok).toBe(true);
  });

  it('is a no-op in shared-db, file-only, Local-Only, auth-locked, or when both toggles are false', async () => {
    let currentMode: 'shared-db' | 'file-only' | 'rest-bridge' = 'shared-db';
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/suite/status')) {
        return new Response(
          JSON.stringify({ configured: currentMode !== 'file-only', mode: currentMode }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('should not call sync', { status: 500 });
    });

    // 1. shared-db
    expect(await maybeAutoSyncSuite('boot')).toBeNull();

    // 2. file-only
    resetSuiteAutoSyncForTests();
    currentMode = 'file-only';
    expect(await maybeAutoSyncSuite('boot')).toBeNull();

    // 3. Local-Only
    resetSuiteAutoSyncForTests();
    currentMode = 'rest-bridge';
    setUserLocalOnly(true);
    expect(await maybeAutoSyncSuite('boot')).toBeNull();
    setUserLocalOnly(false);

    // 4. auth-locked
    resetSuiteAutoSyncForTests();
    setSyncAuthLocked(true);
    expect(await maybeAutoSyncSuite('boot')).toBeNull();
    setSyncAuthLocked(false);

    // 5. both syncWeight & pushTrainingDays false
    resetSuiteAutoSyncForTests();
    await db.userSettings.put({
      ...createDefaultUserSettings(2000),
      suiteBridge: {
        enabled: true,
        syncWeight: false,
        pushTrainingDays: false,
        lastSyncedAt: null,
      },
      updatedAt: 2000,
    });
    expect(await maybeAutoSyncSuite('boot')).toBeNull();

    const syncCalls = fetchSpy.mock.calls.filter(([u]) => String(u).includes('/api/suite/sync'));
    expect(syncCalls).toHaveLength(0);
  });
});
