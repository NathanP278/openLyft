import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { cacheDb } from '@/lib/db/openlyft-db';
import {
  inspectOfflineReadiness,
  initInstallPromptListener,
  promptPwaInstall,
  requestPersistentStorage,
  resetOfflineReadinessForTests,
} from '@/lib/pwa/offline-readiness';
import { OfflineArtPanel } from '@/components/settings/offline-art-panel';

describe('Offline Readiness engine & OfflineArtPanel', () => {
  beforeEach(async () => {
    resetOfflineReadinessForTests();
    await cacheDb.delete();
    await cacheDb.open();
  });

  afterEach(() => {
    resetOfflineReadinessForTests();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('requests persistent storage and captures beforeinstallprompt cleanly', async () => {
    const persistMock = vi.fn().mockResolvedValue(true);
    const persistedMock = vi.fn().mockResolvedValue(false);
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: { persist: persistMock, persisted: persistedMock },
    });

    expect(await requestPersistentStorage()).toBe(true);
    expect(persistMock).toHaveBeenCalledTimes(1);

    const cleanup = initInstallPromptListener();
    const promptFn = vi.fn().mockResolvedValue(undefined);
    const evt = new Event('beforeinstallprompt') as Event & {
      prompt: () => Promise<void>;
      userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
    };
    evt.prompt = promptFn;
    evt.userChoice = Promise.resolve({ outcome: 'accepted', platform: 'web' });
    window.dispatchEvent(evt);

    expect(await promptPwaInstall()).toBe('accepted');
    expect(promptFn).toHaveBeenCalledTimes(1);
    expect(await promptPwaInstall()).toBe('unavailable');
    cleanup();
  });

  it('reports 100% offline readiness in OfflineArtPanel when SW cache and catalog are present', async () => {
    await cacheDb.exercises.put({
      id: 'bench-press',
      name: 'Bench Press',
      aliases: [],
      artSlug: 'bench-press',
      instructions: ['Press bar'],
      primaryMuscle: 'chest',
      secondaryMuscles: ['triceps'],
      equipment: 'barbell',
    });

    const meta = {
      buildId: 'test-build-1',
      cachedAt: Date.now(),
      routes: ['/', '/sessions', '/routines', '/workout', '/stats', '/exercises', '/settings'],
      coreAssets: ['/manifest.webmanifest'],
      staticAssets: ['/_next/static/chunks/app.js'],
    };

    const shellEntries = new Map<string, Response>([
      [`${window.location.origin}/__openlyft_offline_meta`, new Response(JSON.stringify(meta))],
      [`${window.location.origin}/manifest.webmanifest`, new Response('{}')],
      [`${window.location.origin}/_next/static/chunks/app.js`, new Response('js')],
      ...meta.routes.map(
        (r) => [`${window.location.origin}${r}`, new Response('<html></html>')] as [string, Response]
      ),
    ]);

    vi.stubGlobal('caches', {
      open: vi.fn().mockResolvedValue({
        match: vi.fn(async (url: string) => shellEntries.get(url)?.clone()),
      }),
    });

    Object.defineProperty(window, 'isSecureContext', { configurable: true, value: true });
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        controller: null,
        getRegistration: vi.fn().mockResolvedValue({ active: {} }),
        ready: Promise.resolve({ active: null }),
      },
    });
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: {
        persisted: vi.fn().mockResolvedValue(true),
        estimate: vi.fn().mockResolvedValue({ usage: 4_500_000, quota: 500_000_000 }),
      },
    });

    const snap = await inspectOfflineReadiness();
    expect(snap.ready).toBe(true);
    expect(snap.cachedRoutes).toBe(7);
    expect(snap.cachedAssets).toBe(2);
    expect(snap.storagePersisted).toBe(true);

    render(React.createElement(OfflineArtPanel));
    await waitFor(() => {
      expect(screen.getByTestId('offline-readiness-badge')).toHaveTextContent('100% Offline Ready');
    });
    expect(screen.getByText(/7\/7 routes/i)).toBeInTheDocument();
    expect(screen.getByText(/Persistent \(Protected\)/i)).toBeInTheDocument();
  });

  it('shows HTTPS required guidance when running in an insecure HTTP context', async () => {
    Object.defineProperty(window, 'isSecureContext', { configurable: true, value: false });
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: undefined });

    render(React.createElement(OfflineArtPanel));
    await waitFor(() => {
      expect(screen.getByTestId('offline-readiness-badge')).toHaveTextContent('HTTPS required');
    });
    expect(screen.getByText(/Browsers disable offline Service Workers on plain HTTP/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Verify & Cache App/i }));
    await waitFor(() => {
      expect(screen.getByText(/HTTPS is required for offline caching/i)).toBeInTheDocument();
    });
  });
});
