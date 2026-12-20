import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import SettingsPage from '@/app/settings/page';
import { db } from '@/lib/db/openlyft-db';
import { ensureDefaultSettings } from '@/lib/settings/modules';
import { resetLocalOnlyStateForTests } from '@/lib/config/local-only';
import { isLocalOnlyMode, setLocalOnlyMode, setSyncAuthLocked } from '@/lib/db/cloud-sync';
import { resetSuiteAutoSyncForTests } from '@/lib/suite/auto-sync';

describe('/settings page integration', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    resetLocalOnlyStateForTests();
    setSyncAuthLocked(false);
    resetSuiteAutoSyncForTests();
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
    resetSuiteAutoSyncForTests();
    resetLocalOnlyStateForTests();
    setSyncAuthLocked(false);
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

  it('reactively switches SuiteBridgePanel to Tier 3 when Local-Only toggles ON and re-fetches status to restore Tier 2 when toggled OFF', async () => {
    const fetchSpy = vi.mocked(globalThis.fetch);
    render(<SettingsPage />);

    // Initially Tier 2 · REST Bridge
    await screen.findByText(/Tier 2 · REST Bridge \(calory\.example\.com\)/i);
    const initialStatusCalls = fetchSpy.mock.calls.filter(([url]) =>
      String(url).includes('/api/suite/status'),
    ).length;
    expect(initialStatusCalls).toBe(1);

    // Toggle Local-Only ON -> immediately switches to Tier 3
    const localToggle = await screen.findByLabelText(/local-only mode/i);
    fireEvent.click(localToggle);

    await screen.findByText(/Tier 3 · Local File Handoff/i);
    expect(screen.queryByText(/Tier 2 · REST Bridge/i)).toBeNull();

    // Toggle Local-Only OFF -> re-fetches /api/suite/status and restores Tier 2
    fireEvent.click(localToggle);

    await screen.findByText(/Tier 2 · REST Bridge \(calory\.example\.com\)/i);
    const afterRestoreStatusCalls = fetchSpy.mock.calls.filter(([url]) =>
      String(url).includes('/api/suite/status'),
    ).length;
    expect(afterRestoreStatusCalls).toBeGreaterThan(initialStatusCalls);
  });

  it('renders live synced weigh-in & training-day counts and a Sync Now button wired to syncWithServer() in shared-db mode', async () => {
    await db.weightLogs.bulkPut([
      {
        id: 'w_1',
        date: '2026-12-11',
        weightKg: 78.2,
        source: 'openlyft',
        recordedAt: '2026-12-11T07:00:00.000Z',
        createdAt: 1000,
        updatedAt: 1000,
      },
      {
        id: 'w_2',
        date: '2026-12-12',
        weightKg: 78.0,
        source: 'manual',
        recordedAt: '2026-12-12T07:00:00.000Z',
        createdAt: 2000,
        updatedAt: 2000,
      },
    ]);
    await db.trainingDays.put({
      id: '2026-12-12',
      date: '2026-12-12',
      sessionCount: 1,
      durationSec: 3000,
      workingSets: 12,
      volumeKg: 5400,
      primaryMuscles: ['chest'],
      sessionNames: ['Push'],
      updatedAt: 2000,
    });

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/suite/status')) {
        return new Response(
          JSON.stringify({ configured: true, mode: 'shared-db' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/api/push/status')) {
        return new Response(
          JSON.stringify({ supported: false, publicKey: null }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/api/db/sync')) {
        return new Response(
          JSON.stringify({
            ok: true,
            configured: true,
            mode: 'turso',
            label: 'Turso',
            tables: {
              workouts: [],
              routines: [],
              routineFolders: [],
              customExercises: [],
              exerciseConfigs: [],
              gymProfiles: [],
              weightLogs: await db.weightLogs.toArray(),
              bodyMeasurements: [],
              userSettings: await db.userSettings.toArray(),
              trainingDays: await db.trainingDays.toArray(),
              tombstones: [],
            },
            counts: {
              workouts: 0,
              routines: 0,
              routineFolders: 0,
              customExercises: 0,
              exerciseConfigs: 0,
              gymProfiles: 0,
              weightLogs: 2,
              bodyMeasurements: 0,
              userSettings: 1,
              trainingDays: 1,
              tombstones: 0,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    render(<SettingsPage />);

    const suiteRegion = await screen.findByRole('region', { name: /opensuite link/i });
    await within(suiteRegion).findByText(/Tier 1 · Shared Turso DB/i);
    await within(suiteRegion).findByText(/2 weigh-ins/i);
    await within(suiteRegion).findByText(/1 training day/i);

    const syncBtn = within(suiteRegion).getByRole('button', { name: /sync now/i });
    fireEvent.click(syncBtn);

    await waitFor(() => {
      const syncCalls = fetchSpy.mock.calls.filter(([url]) => String(url).includes('/api/db/sync'));
      expect(syncCalls.length).toBeGreaterThanOrEqual(1);
    });
  });

  it('keeps explicit suiteBridge opt-out persisted across ensureDefaultSettings() for legacy partial-opt-in rows', async () => {
    const existing = await ensureDefaultSettings();
    await db.userSettings.put({
      ...existing,
      suiteBridge: {
        enabled: false,
        syncWeight: true,
        pushTrainingDays: false,
        lastSyncedAt: null,
      },
      updatedAt: Date.now(),
    });

    render(<SettingsPage />);

    const syncWeightSwitch = await screen.findByLabelText(/sync bodyweight/i);
    expect(syncWeightSwitch).toHaveAttribute('aria-checked', 'true');

    fireEvent.click(syncWeightSwitch);

    await waitFor(async () => {
      const updated = await db.userSettings.get('active');
      expect(updated?.suiteBridge.syncWeight).toBe(false);
      expect(updated?.suiteBridge.pushTrainingDays).toBe(false);
      expect(updated?.suiteBridge.enabled).toBe(true);
    });

    const afterBoot = await ensureDefaultSettings();
    expect(afterBoot.suiteBridge.syncWeight).toBe(false);
    expect(afterBoot.suiteBridge.pushTrainingDays).toBe(false);
    expect(afterBoot.suiteBridge.enabled).toBe(true);

    const persisted = await db.userSettings.get('active');
    expect(persisted?.suiteBridge.syncWeight).toBe(false);
    expect(persisted?.suiteBridge.pushTrainingDays).toBe(false);
  });

  it('renders BackupPanel Export Workouts format selector, disables kg/lb toggle on JSON Backup, keeps Weigh-Ins CSV separate, and offers Export Routines', async () => {
    render(<SettingsPage />);

    const formatSelect = (await screen.findByLabelText(/export workout format/i)) as HTMLSelectElement;
    const optionLabels = Array.from(formatSelect.options).map((o) => o.textContent);
    expect(optionLabels).toEqual([
      'Hevy CSV',
      'Strong CSV',
      'FitNotes CSV',
      'OpenLyft CSV',
      'JSON Backup',
      'Garmin .FIT (Latest)',
    ]);

    const unitGroup = screen.getByRole('group', { name: /export weight unit/i });
    const kgBtn = within(unitGroup).getByRole('button', { name: /^kg$/i });
    const lbBtn = within(unitGroup).getByRole('button', { name: /^lb$/i });
    expect(kgBtn).not.toBeDisabled();
    expect(lbBtn).not.toBeDisabled();

    // Selecting JSON Backup disables kg/lb toggle
    fireEvent.change(formatSelect, { target: { value: 'json-backup' } });
    expect(kgBtn).toBeDisabled();
    expect(lbBtn).toBeDisabled();

    // Weigh-Ins CSV remains a separate button, and Export Routines offers JSON & Shareable Text
    expect(screen.getByRole('button', { name: /weigh-ins csv/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /routines json/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /shareable text/i })).toBeInTheDocument();
  });

  it('hides obsolete Unilateral L/R Sets, Advanced Set Types, and Respect Silent Switch toggles while keeping remaining module toggles', async () => {
    render(<SettingsPage />);

    await screen.findByLabelText(/auto-progression/i);
    expect(screen.getByLabelText(/keep screen awake/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/smart superset scrolling/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/unilateral l\/r sets/i)).toBeNull();
    expect(screen.queryByLabelText(/advanced set types/i)).toBeNull();
    expect(screen.queryByLabelText(/respect silent switch/i)).toBeNull();
  });
});
