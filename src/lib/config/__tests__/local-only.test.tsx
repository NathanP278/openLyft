import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LOCAL_ONLY_STORAGE_KEY,
  getUserLocalOnlyPreference,
  isLocalOnlyMode,
  isServerLocalOnlyLocked,
  resetLocalOnlyStateForTests,
  setUserLocalOnly,
  useLocalOnlyConfig,
} from '@/lib/config/local-only';
import { disableLocalOnlyWithSessionCheck } from '@/lib/config/local-only-client';
import { RuntimeConfigProvider } from '@/components/config/runtime-config-provider';
import * as cloudSync from '@/lib/db/cloud-sync';

function SiblingReader({ testId }: { testId: string }) {
  const { isLocalOnly, isLockedByServer, setLocalOnly } = useLocalOnlyConfig();
  return (
    <div>
      <span data-testid={`${testId}-local`}>{String(isLocalOnly)}</span>
      <span data-testid={`${testId}-locked`}>{String(isLockedByServer)}</span>
      <button type="button" data-testid={`${testId}-disable`} onClick={() => setLocalOnly(false)}>
        Disable
      </button>
      <button type="button" data-testid={`${testId}-enable`} onClick={() => setLocalOnly(true)}>
        Enable
      </button>
    </div>
  );
}

function AuthLockReader() {
  const locked = cloudSync.useSyncAuthLocked();
  return <span data-testid="auth-locked">{String(locked)}</span>;
}

describe('reactive Local-Only store, RuntimeConfigProvider, and session check', () => {
  const originalLocalOnly = process.env.LOCAL_ONLY;
  const originalPublicLocalOnly = process.env.NEXT_PUBLIC_LOCAL_ONLY;
  const originalOnLineDescriptor = Object.getOwnPropertyDescriptor(window.navigator, 'onLine');

  beforeEach(() => {
    delete process.env.LOCAL_ONLY;
    delete process.env.NEXT_PUBLIC_LOCAL_ONLY;
    resetLocalOnlyStateForTests();
    cloudSync.setSyncAuthLocked(false);
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    if (originalLocalOnly === undefined) {
      delete process.env.LOCAL_ONLY;
    } else {
      process.env.LOCAL_ONLY = originalLocalOnly;
    }
    if (originalPublicLocalOnly === undefined) {
      delete process.env.NEXT_PUBLIC_LOCAL_ONLY;
    } else {
      process.env.NEXT_PUBLIC_LOCAL_ONLY = originalPublicLocalOnly;
    }
    if (originalOnLineDescriptor) {
      Object.defineProperty(window.navigator, 'onLine', originalOnLineDescriptor);
    } else {
      Object.defineProperty(window.navigator, 'onLine', {
        configurable: true,
        value: true,
      });
    }
    resetLocalOnlyStateForTests();
    cloudSync.setSyncAuthLocked(false);
    vi.restoreAllMocks();
  });

  it('updates useLocalOnlyConfig() reactively across siblings, writes storage key, and reacts to cross-tab StorageEvent', () => {
    const snapshots: Array<ReturnType<typeof useLocalOnlyConfig>> = [];

    function SnapshotCapture() {
      const snap = useLocalOnlyConfig();
      snapshots.push(snap);
      return null;
    }

    render(
      <>
        <SiblingReader testId="a" />
        <SiblingReader testId="b" />
        <SnapshotCapture />
      </>
    );

    expect(screen.getByTestId('a-local')).toHaveTextContent('false');
    expect(screen.getByTestId('b-local')).toHaveTextContent('false');
    expect(window.localStorage.getItem(LOCAL_ONLY_STORAGE_KEY)).toBeNull();
    expect(LOCAL_ONLY_STORAGE_KEY).toBe('openlyft_local_only_v1');

    act(() => {
      setUserLocalOnly(true);
    });

    expect(screen.getByTestId('a-local')).toHaveTextContent('true');
    expect(screen.getByTestId('b-local')).toHaveTextContent('true');
    expect(window.localStorage.getItem('openlyft_local_only_v1')).toBe('1');
    expect(getUserLocalOnlyPreference()).toBe(true);
    expect(isLocalOnlyMode()).toBe(true);

    const enabledSnapshot = snapshots[snapshots.length - 1];

    // Cross-tab event for an unrelated key should not break or alter state
    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: 'unrelated_key',
          newValue: '0',
        })
      );
    });
    expect(screen.getByTestId('a-local')).toHaveTextContent('true');

    // Cross-tab removal of openlyft_local_only_v1 updates both siblings
    act(() => {
      window.localStorage.removeItem(LOCAL_ONLY_STORAGE_KEY);
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: LOCAL_ONLY_STORAGE_KEY,
          oldValue: '1',
          newValue: null,
        })
      );
    });

    expect(screen.getByTestId('a-local')).toHaveTextContent('false');
    expect(screen.getByTestId('b-local')).toHaveTextContent('false');

    // Re-enabling returns the same referentially stable cached snapshot object
    act(() => {
      window.localStorage.setItem(LOCAL_ONLY_STORAGE_KEY, '1');
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: LOCAL_ONLY_STORAGE_KEY,
          oldValue: null,
          newValue: '1',
        })
      );
    });
    expect(screen.getByTestId('a-local')).toHaveTextContent('true');
    expect(snapshots[snapshots.length - 1]).toBe(enabledSnapshot);

    // Cross-tab storage clear (key === null) also updates subscribers
    act(() => {
      window.localStorage.clear();
      window.dispatchEvent(new StorageEvent('storage', { key: null }));
    });
    expect(screen.getByTestId('a-local')).toHaveTextContent('false');
    expect(screen.getByTestId('b-local')).toHaveTextContent('false');
  });

  it('RuntimeConfigProvider with serverLocalOnly={true} forces isLocalOnly and isLockedByServer even when process.env.LOCAL_ONLY is unset', () => {
    expect(process.env.LOCAL_ONLY).toBeUndefined();
    expect(process.env.NEXT_PUBLIC_LOCAL_ONLY).toBeUndefined();

    render(
      <RuntimeConfigProvider serverLocalOnly={true}>
        <SiblingReader testId="srv" />
      </RuntimeConfigProvider>
    );

    expect(isServerLocalOnlyLocked()).toBe(true);
    expect(isLocalOnlyMode()).toBe(true);
    expect(screen.getByTestId('srv-local')).toHaveTextContent('true');
    expect(screen.getByTestId('srv-locked')).toHaveTextContent('true');

    fireEvent.click(screen.getByTestId('srv-disable'));

    expect(screen.getByTestId('srv-local')).toHaveTextContent('true');
    expect(screen.getByTestId('srv-locked')).toHaveTextContent('true');
    expect(isLocalOnlyMode()).toBe(true);
  });

  it('re-rendering RuntimeConfigProvider with changed serverLocalOnly updates mounted subscribers reactively without React render-phase errors', () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const { rerender } = render(
      <RuntimeConfigProvider serverLocalOnly={true}>
        <SiblingReader testId="dyn" />
      </RuntimeConfigProvider>
    );

    expect(screen.getByTestId('dyn-local')).toHaveTextContent('true');
    expect(screen.getByTestId('dyn-locked')).toHaveTextContent('true');

    rerender(
      <RuntimeConfigProvider serverLocalOnly={false}>
        <SiblingReader testId="dyn" />
      </RuntimeConfigProvider>
    );

    expect(screen.getByTestId('dyn-local')).toHaveTextContent('false');
    expect(screen.getByTestId('dyn-locked')).toHaveTextContent('false');
    expect(isServerLocalOnlyLocked()).toBe(false);

    rerender(
      <RuntimeConfigProvider serverLocalOnly={true}>
        <SiblingReader testId="dyn" />
      </RuntimeConfigProvider>
    );

    expect(screen.getByTestId('dyn-local')).toHaveTextContent('true');
    expect(screen.getByTestId('dyn-locked')).toHaveTextContent('true');
    expect(isServerLocalOnlyLocked()).toBe(true);

    expect(consoleErrorSpy).not.toHaveBeenCalled();
    expect(consoleWarnSpy).not.toHaveBeenCalled();
  });

  describe('disableLocalOnlyWithSessionCheck()', () => {
    it('clears storage key, probes /api/auth/sync-session, sets auth-locked when authRequired && !authenticated', async () => {
      setUserLocalOnly(true);
      expect(window.localStorage.getItem('openlyft_local_only_v1')).toBe('1');

      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(JSON.stringify({ authRequired: true, authenticated: false }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

      const result = await disableLocalOnlyWithSessionCheck();

      expect(result).toEqual({ status: 'auth-locked' });
      expect(window.localStorage.getItem('openlyft_local_only_v1')).toBeNull();
      expect(isLocalOnlyMode()).toBe(false);
      expect(cloudSync.isSyncAuthLocked()).toBe(true);
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/auth/sync-session',
        expect.objectContaining({
          cache: 'no-store',
        })
      );
    });

    it('clears auth lock, triggers syncWithServer(), and returns { status: "unlocked", synced: true } when awaitSync is true', async () => {
      setUserLocalOnly(true);
      cloudSync.setSyncAuthLocked(true);

      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(JSON.stringify({ authRequired: false, authenticated: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );
      const syncSpy = vi.spyOn(cloudSync, 'syncWithServer').mockResolvedValueOnce({
        ok: true,
        configured: true,
        mode: 'local-sqlite',
        label: 'Central Database',
        counts: {
          workouts: 0,
          routines: 0,
          routineFolders: 0,
          customExercises: 0,
          exerciseConfigs: 0,
          exerciseNotes: 0,
          gymProfiles: 0,
          weightLogs: 0,
          bodyMeasurements: 0,
          userSettings: 0,
          trainingDays: 0,
          restDays: 0,
          tombstones: 0,
        },
        syncedAt: Date.now(),
      });

      const result = await disableLocalOnlyWithSessionCheck({ awaitSync: true });

      expect(result).toEqual({ status: 'unlocked', synced: true });
      expect(window.localStorage.getItem('openlyft_local_only_v1')).toBeNull();
      expect(cloudSync.isSyncAuthLocked()).toBe(false);
      expect(syncSpy).toHaveBeenCalledTimes(1);
    });

    it('fires syncWithServer() in background and returns { status: "unlocked" } when awaitSync is omitted', async () => {
      setUserLocalOnly(true);
      cloudSync.setSyncAuthLocked(true);

      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(JSON.stringify({ authRequired: false, authenticated: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );
      const syncSpy = vi
        .spyOn(cloudSync, 'syncWithServer')
        .mockRejectedValueOnce(new Error('background sync error'));

      const result = await disableLocalOnlyWithSessionCheck();

      expect(result).toEqual({ status: 'unlocked' });
      expect(cloudSync.isSyncAuthLocked()).toBe(false);
      expect(syncSpy).toHaveBeenCalledTimes(1);
    });

    it('returns { status: "offline" } without throwing when session probe returns non-OK HTTP status', async () => {
      setUserLocalOnly(true);
      cloudSync.setSyncAuthLocked(true);

      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'Server error' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        })
      );

      const result = await disableLocalOnlyWithSessionCheck();

      expect(result).toEqual({ status: 'offline' });
      expect(cloudSync.isSyncAuthLocked()).toBe(false);
    });

    it('returns { status: "offline" } without throwing when fetch rejects', async () => {
      setUserLocalOnly(true);
      cloudSync.setSyncAuthLocked(true);

      vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('Failed to fetch'));

      const result = await disableLocalOnlyWithSessionCheck();

      expect(result).toEqual({ status: 'offline' });
      expect(window.localStorage.getItem('openlyft_local_only_v1')).toBeNull();
      expect(cloudSync.isSyncAuthLocked()).toBe(false);
    });

    it('returns { status: "offline" } when navigator.onLine is false without calling fetch', async () => {
      setUserLocalOnly(true);
      cloudSync.setSyncAuthLocked(true);
      Object.defineProperty(window.navigator, 'onLine', {
        configurable: true,
        value: false,
      });

      const fetchSpy = vi.spyOn(globalThis, 'fetch');

      const result = await disableLocalOnlyWithSessionCheck();

      expect(result).toEqual({ status: 'offline' });
      expect(window.localStorage.getItem('openlyft_local_only_v1')).toBeNull();
      expect(cloudSync.isSyncAuthLocked()).toBe(false);
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('aborts hanging session probe after 3s timeout and returns { status: "offline" }', async () => {
      vi.useFakeTimers();
      setUserLocalOnly(true);

      vi.spyOn(globalThis, 'fetch').mockImplementationOnce(
        (_input, init) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
              reject(new DOMException('The operation was aborted.', 'AbortError'));
            });
          })
      );

      const pending = disableLocalOnlyWithSessionCheck();
      await vi.advanceTimersByTimeAsync(3000);
      const result = await pending;

      expect(result).toEqual({ status: 'offline' });
      expect(cloudSync.isSyncAuthLocked()).toBe(false);
    });
  });

  it('useSyncAuthLocked() re-renders immediately on setSyncAuthLocked(true) and setSyncAuthLocked(false)', () => {
    render(<AuthLockReader />);

    expect(screen.getByTestId('auth-locked')).toHaveTextContent('false');

    act(() => {
      cloudSync.setSyncAuthLocked(true);
    });
    expect(screen.getByTestId('auth-locked')).toHaveTextContent('true');

    act(() => {
      cloudSync.setSyncAuthLocked(false);
    });
    expect(screen.getByTestId('auth-locked')).toHaveTextContent('false');
  });
});
