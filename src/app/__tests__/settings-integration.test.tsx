import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import SettingsPage from '@/app/settings/page';
import { db } from '@/lib/db/openlift-db';
import { ensureDefaultSettings } from '@/lib/settings/modules';
import { isLocalOnlyMode, setLocalOnlyMode } from '@/lib/db/cloud-sync';

describe('/settings page integration', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    setLocalOnlyMode(false);
    await ensureDefaultSettings();

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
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
      if (url.includes('/api/push/status')) {
        return new Response(
          JSON.stringify({ supported: false, publicKey: null }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('toggles a Feature Module in Dexie immediately and hides Web Push when unsupported', async () => {
    render(<SettingsPage />);

    const progressionToggle = await screen.findByLabelText(/auto-progression/i);
    const before = (await db.userSettings.get('active'))?.modules.progression;
    expect(typeof before).toBe('boolean');

    fireEvent.click(progressionToggle);

    await waitFor(async () => {
      const updated = await db.userSettings.get('active');
      expect(updated?.modules.progression).toBe(!before);
    });

    // Web Push toggle must remain hidden when /api/push/status returns supported: false
    await waitFor(() => {
      expect(screen.queryByText(/background web push rest timer/i)).toBeNull();
    });
  });

  it('enables Local-Only Mode without issuing /api/db/sync requests and displays openSuite status without secret fields', async () => {
    const fetchSpy = vi.mocked(globalThis.fetch);
    render(<SettingsPage />);

    // openSuite panel displays peerHost cleanly with no bridge secret input
    const peerMatches = await screen.findAllByText(/calory\.example\.com/i);
    expect(peerMatches.length).toBeGreaterThan(0);
    expect(screen.queryByPlaceholderText(/bridge key/i)).toBeNull();
    expect(screen.queryByLabelText(/bridge key/i)).toBeNull();

    // Switch Local-Only Mode on
    const localToggle = await screen.findByLabelText(/local-only mode/i);
    fireEvent.click(localToggle);

    expect(isLocalOnlyMode()).toBe(true);
    const syncCalls = fetchSpy.mock.calls.filter(([url]) => String(url).includes('/api/db/sync'));
    expect(syncCalls).toHaveLength(0);
  });
});
