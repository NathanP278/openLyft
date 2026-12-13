import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppBootGate } from '@/components/shell/app-boot-gate';
import { SyncPanel } from '@/components/settings/sync-panel';
import {
  isLocalOnlyMode,
  resetLocalOnlyStateForTests,
  setUserLocalOnly,
} from '@/lib/config/local-only';
import * as cloudSync from '@/lib/db/cloud-sync';

function mockReducedMotion(matches: boolean): void {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)' ? matches : false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

function makeMockSyncResult(): cloudSync.CentralSyncResult {
  return {
    ok: true,
    configured: true,
    mode: 'turso-cloud',
    label: 'Turso',
    counts: {
      workouts: 3,
      routines: 1,
      routineFolders: 0,
      customExercises: 0,
      exerciseConfigs: 0,
      exerciseNotes: 0,
      gymProfiles: 0,
      weightLogs: 2,
      bodyMeasurements: 0,
      userSettings: 1,
      trainingDays: 1,
      restDays: 0,
      tombstones: 0,
    },
    syncedAt: Date.now(),
  };
}

describe('AppBootGate & BootSplashOverlay', () => {
  const originalMatchMedia = Object.getOwnPropertyDescriptor(window, 'matchMedia');
  const originalOnLine = Object.getOwnPropertyDescriptor(window.navigator, 'onLine');

  beforeEach(() => {
    resetLocalOnlyStateForTests();
    cloudSync.setSyncAuthLocked(false);
    mockReducedMotion(true);
    Object.defineProperty(window.navigator, 'onLine', {
      configurable: true,
      value: true,
    });
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    resetLocalOnlyStateForTests();
    cloudSync.setSyncAuthLocked(false);
    if (originalMatchMedia) {
      Object.defineProperty(window, 'matchMedia', originalMatchMedia);
    } else {
      // @ts-expect-error cleanup test override
      delete window.matchMedia;
    }
    if (originalOnLine) {
      Object.defineProperty(window.navigator, 'onLine', originalOnLine);
    } else {
      Object.defineProperty(window.navigator, 'onLine', {
        configurable: true,
        value: true,
      });
    }
    vi.restoreAllMocks();
  });

  it('bypasses gating in test env by default when forceGate is omitted', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    render(
      <AppBootGate>
        <div data-testid="app-content">App Mounted</div>
      </AppBootGate>
    );

    expect(screen.getByTestId('app-content')).toBeInTheDocument();
    expect(screen.queryByTestId('boot-splash-overlay')).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('skips GET /api/auth/sync-session in Local-Only Mode, shows "Local-Only Mode", and reveals children', async () => {
    vi.useFakeTimers();
    setUserLocalOnly(true);
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    render(
      <AppBootGate forceGate>
        <div data-testid="app-content">App Mounted</div>
      </AppBootGate>
    );

    expect(screen.getByTestId('boot-splash-overlay')).toBeInTheDocument();
    expect(screen.queryByTestId('app-content')).toBeNull();

    // Advance past reduced-motion MIN_HOLD_MS (100ms) -> confirmed
    await act(async () => {
      await vi.advanceTimersByTimeAsync(120);
    });

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(screen.getByText('Local-Only Mode')).toBeInTheDocument();
    expect(screen.getByTestId('app-content')).toBeInTheDocument();

    // Advance past CONFIRM_MS (60ms) + EXIT_MS (130ms) -> ready
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });

    expect(screen.queryByTestId('boot-splash-overlay')).toBeNull();
    expect(screen.getByTestId('app-content')).toBeInTheDocument();
  });

  it('holds in locked state on authRequired && !authenticated, shows inline error on bad passphrase, and unlocks + syncs on valid passphrase', async () => {
    vi.useFakeTimers();
    const syncSpy = vi
      .spyOn(cloudSync, 'syncWithServer')
      .mockResolvedValue(makeMockSyncResult());

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async (input, init) => {
        const url = String(input);
        const method = init?.method ?? 'GET';
        if (url.includes('/api/auth/sync-session') && method === 'GET') {
          return new Response(
            JSON.stringify({ authRequired: true, authenticated: false }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (url.includes('/api/auth/sync-session') && method === 'POST') {
          const body = JSON.parse(String(init?.body ?? '{}')) as { passphrase?: string };
          if (body.passphrase === 'correct-passphrase') {
            return new Response(
              JSON.stringify({ ok: true, authRequired: true, authenticated: true }),
              { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
          }
          return new Response(
            JSON.stringify({ ok: false, error: 'Invalid passphrase' }),
            { status: 401, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      });

    render(
      <AppBootGate forceGate>
        <div data-testid="app-content">Protected App</div>
      </AppBootGate>
    );

    // Let initial GET resolve
    await act(async () => {
      await vi.advanceTimersByTimeAsync(120);
    });

    expect(screen.getByText('Passphrase Required')).toBeInTheDocument();
    expect(screen.queryByTestId('app-content')).toBeNull();
    expect(cloudSync.isSyncAuthLocked()).toBe(true);

    // Submit invalid passphrase
    const input = screen.getByLabelText('Sync access passphrase');
    fireEvent.change(input, { target: { value: 'wrong-passphrase' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /unlock/i }));
      await Promise.resolve();
    });

    expect(screen.getByRole('alert')).toHaveTextContent(/invalid passphrase/i);
    expect(screen.queryByTestId('app-content')).toBeNull();
    expect(cloudSync.isSyncAuthLocked()).toBe(true);
    expect(syncSpy).not.toHaveBeenCalled();

    // Submit valid passphrase
    fireEvent.change(input, { target: { value: 'correct-passphrase' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /unlock/i }));
      await Promise.resolve();
    });

    expect(cloudSync.isSyncAuthLocked()).toBe(false);
    expect(syncSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Cloud Sync Verified')).toBeInTheDocument();
    expect(screen.getByTestId('app-content')).toBeInTheDocument();

    // Finish confirm + exit transitions
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });

    expect(screen.queryByTestId('boot-splash-overlay')).toBeNull();
    expect(screen.getByTestId('app-content')).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/auth/sync-session',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('Continue in Local-Only Mode sets user local-only, clears auth lock, and reveals children without /api/db/sync', async () => {
    vi.useFakeTimers();
    const syncSpy = vi.spyOn(cloudSync, 'syncWithServer');

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ authRequired: true, authenticated: false }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    render(
      <AppBootGate forceGate>
        <div data-testid="app-content">Local Fallback App</div>
      </AppBootGate>
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(120);
    });

    expect(screen.getByText('Passphrase Required')).toBeInTheDocument();
    expect(screen.queryByTestId('app-content')).toBeNull();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /continue in local-only mode/i }));
    });

    expect(isLocalOnlyMode()).toBe(true);
    expect(cloudSync.isSyncAuthLocked()).toBe(false);
    expect(screen.getByText('Local-Only Mode')).toBeInTheDocument();
    expect(screen.getByTestId('app-content')).toBeInTheDocument();
    expect(syncSpy).not.toHaveBeenCalled();

    const dbSyncCalls = fetchSpy.mock.calls.filter(([url]) =>
      String(url).includes('/api/db/sync')
    );
    expect(dbSyncCalls).toHaveLength(0);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });

    expect(screen.queryByTestId('boot-splash-overlay')).toBeNull();
  });

  it('aborts hanging GET /api/auth/sync-session after 3s timeout, shows "Offline · Local Mode", and reveals children', async () => {
    vi.useFakeTimers();
    let aborted = false;

    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(
      (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            aborted = true;
            reject(new DOMException('The operation was aborted.', 'AbortError'));
          });
        })
    );

    render(
      <AppBootGate forceGate>
        <div data-testid="app-content">Offline App</div>
      </AppBootGate>
    );

    expect(screen.getByTestId('boot-splash-overlay')).toBeInTheDocument();
    expect(screen.queryByTestId('app-content')).toBeNull();

    // Still pending at 2.9s
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2900);
    });
    expect(aborted).toBe(false);
    expect(screen.queryByTestId('app-content')).toBeNull();

    // Crosses 3000ms abort timeout -> enters confirmed with "Offline · Local Mode"
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });

    expect(aborted).toBe(true);
    expect(cloudSync.isSyncAuthLocked()).toBe(false);
    expect(screen.getByText('Offline · Local Mode')).toBeInTheDocument();
    expect(screen.getByTestId('app-content')).toBeInTheDocument();

    // Finishes dissolve into ready
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });

    expect(screen.queryByTestId('boot-splash-overlay')).toBeNull();
  });

  it('falls back to "Offline · Local Mode" and reveals children when GET /api/auth/sync-session rejects', async () => {
    vi.useFakeTimers();
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('Failed to fetch'));

    render(
      <AppBootGate forceGate>
        <div data-testid="app-content">Network Error App</div>
      </AppBootGate>
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(120);
    });

    expect(screen.getByText('Offline · Local Mode')).toBeInTheDocument();
    expect(screen.getByTestId('app-content')).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });

    expect(screen.queryByTestId('boot-splash-overlay')).toBeNull();
  });

  it('enforces one-shot guarantee: toggling setUserLocalOnly(false) after ready does not re-mount boot splash', async () => {
    vi.useFakeTimers();
    setUserLocalOnly(true);

    render(
      <AppBootGate forceGate>
        <div data-testid="app-content">One-Shot App</div>
      </AppBootGate>
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });

    expect(screen.queryByTestId('boot-splash-overlay')).toBeNull();
    expect(screen.getByTestId('app-content')).toBeInTheDocument();

    // Toggle Local-Only OFF after boot is ready
    act(() => {
      setUserLocalOnly(false);
    });

    expect(screen.queryByTestId('boot-splash-overlay')).toBeNull();
    expect(screen.getByTestId('app-content')).toBeInTheDocument();
  });

  it('SyncPanel toggles Local-Only OFF via disableLocalOnlyWithSessionCheck and shows compact SyncUnlockCard when auth-locked', async () => {
    setUserLocalOnly(true);
    const syncSpy = vi
      .spyOn(cloudSync, 'syncWithServer')
      .mockResolvedValue(makeMockSyncResult());

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url.includes('/api/auth/sync-session') && method === 'GET') {
        return new Response(
          JSON.stringify({ authRequired: true, authenticated: false }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/api/auth/sync-session') && method === 'POST') {
        return new Response(
          JSON.stringify({ ok: true, authRequired: true, authenticated: true }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    render(<SyncPanel />);

    const toggle = screen.getByLabelText('Local-Only Mode');
    expect(toggle).toHaveAttribute('aria-checked', 'true');

    fireEvent.click(toggle);

    const passphraseInput = await screen.findByLabelText('Sync access passphrase');
    expect(cloudSync.isSyncAuthLocked()).toBe(true);

    fireEvent.change(passphraseInput, { target: { value: 'valid-secret' } });
    fireEvent.click(screen.getByRole('button', { name: /^unlock$/i }));

    await waitFor(() => {
      expect(cloudSync.isSyncAuthLocked()).toBe(false);
      expect(syncSpy).toHaveBeenCalledTimes(1);
    });
  });

  it('keeps src/app/boot-splash.css free of backdrop-filter and defines required animation classes', () => {
    const cssPath = path.join(process.cwd(), 'src', 'app', 'boot-splash.css');
    const css = fs.readFileSync(cssPath, 'utf8');

    expect(css).not.toMatch(/backdrop-filter\s*:/i);
    for (const token of [
      'boot-splash-enter',
      'boot-splash-exit',
      'boot-page-reveal',
      'boot-emblem-enter',
      'boot-arc-sweep',
      'boot-glass-sheen',
      'boot-dot',
      'boot-pulse-dot',
      'boot-copy-enter',
      'animate-check-pop',
      'prefers-reduced-motion: reduce',
    ]) {
      expect(css).toContain(token);
    }
  });
});
