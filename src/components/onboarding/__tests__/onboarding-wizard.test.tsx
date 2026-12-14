import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { db } from '@/lib/db/openlyft-db';
import {
  resetLocalOnlyStateForTests,
  setUserLocalOnly,
} from '@/lib/config/local-only';
import {
  setLastOpenSuiteHintsForTests,
  setSyncAuthLocked,
} from '@/lib/db/cloud-sync';
import {
  GOAL_PRESETS,
  createDefaultUserSettings,
} from '@/lib/settings/modules';
import { resetSuiteAutoSyncForTests } from '@/lib/suite/auto-sync';
import {
  ONBOARDING_DISMISSED_KEY,
  ONBOARDING_DRAFT_KEY,
  openOnboardingWizard,
  shouldAutoOpenOnboarding,
} from '@/lib/onboarding/onboarding';
import { OnboardingWizardGate } from '@/components/onboarding/onboarding-wizard-gate';
import { awaitInitialSyncWithTimeout } from '@/components/shell/app-shell';
import type { Routine, WorkoutSession } from '@/types/workout';

function makeSampleWorkout(id = 'wk_1'): WorkoutSession {
  const now = Date.now();
  return {
    id,
    name: 'Morning Lift',
    date: '2026-12-12',
    startedAt: now - 3600_000,
    finishedAt: now,
    durationSec: 3600,
    pausedSec: 0,
    exercises: [],
    createdAt: now,
    updatedAt: now,
  };
}

function makeSampleRoutine(id = 'rtn_custom_1', name = 'My Custom Split'): Routine {
  const now = Date.now();
  return {
    id,
    name,
    folderId: null,
    order: 0,
    note: null,
    slots: [],
    createdAt: now,
    updatedAt: now,
  };
}

describe('4-Step Native <dialog> Onboarding Wizard', () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    resetLocalOnlyStateForTests();
    resetSuiteAutoSyncForTests();
    setSyncAuthLocked(false);
    setLastOpenSuiteHintsForTests(null);
    window.localStorage.removeItem(ONBOARDING_DISMISSED_KEY);
    window.localStorage.removeItem(ONBOARDING_DRAFT_KEY);
    window.localStorage.removeItem('openlyft_central_migrated_v1');
    window.localStorage.removeItem('openlyft_dirty_sync');
    await Promise.all([
      db.userSettings.clear(),
      db.workouts.clear(),
      db.routines.clear(),
      db.routineFolders.clear(),
      db.weightLogs.clear(),
      db.tombstones.clear(),
    ]);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('shouldAutoOpenOnboarding(db)', () => {
    it('returns true on empty DB with no dismissal flag', async () => {
      await expect(shouldAutoOpenOnboarding(db)).resolves.toBe(true);
    });

    it('returns false when workouts has >= 1 row and auto-marks onboardingCompleted: true', async () => {
      await db.workouts.put(makeSampleWorkout());
      await expect(shouldAutoOpenOnboarding(db)).resolves.toBe(false);

      const saved = await db.userSettings.get('active');
      expect(saved?.onboardingCompleted).toBe(true);
    });

    it('returns false when routines has >= 1 row and auto-marks onboardingCompleted: true', async () => {
      await db.routines.put(makeSampleRoutine());
      await expect(shouldAutoOpenOnboarding(db)).resolves.toBe(false);

      const saved = await db.userSettings.get('active');
      expect(saved?.onboardingCompleted).toBe(true);
    });

    it('returns false when openlyft_onboarding_dismissed_v1 is set to "1"', async () => {
      window.localStorage.setItem(ONBOARDING_DISMISSED_KEY, '1');
      await expect(shouldAutoOpenOnboarding(db)).resolves.toBe(false);
    });
  });

  describe('OnboardingWizardGate sync gating & native <dialog> semantics', () => {
    it('stays closed while initialSyncDone is false and opens once initialSyncDone becomes true', async () => {
      const { rerender } = render(
        <OnboardingWizardGate initialSyncDone={false} forceAutoOpen />
      );

      expect(screen.queryByTestId('onboarding-wizard')).not.toBeInTheDocument();

      rerender(<OnboardingWizardGate initialSyncDone forceAutoOpen />);

      const dialog = await screen.findByTestId('onboarding-wizard');
      expect(dialog.tagName).toBe('DIALOG');
      expect(dialog).toHaveAttribute('open');
      expect(dialog).not.toHaveAttribute('role');
      expect(dialog).not.toHaveAttribute('aria-modal');
      expect(document.body.style.overflow).not.toBe('hidden');

      const labelledBy = dialog.getAttribute('aria-labelledby');
      expect(labelledBy).toBeTruthy();
      const heading = document.getElementById(labelledBy!);
      expect(heading?.tagName).toBe('H1');
    });
  });

  describe('Full 4-step walkthrough with openCalory suiteHints prefill', () => {
    it('prefills Imperial + bodyweight from suiteHints, completes all 4 steps, and persists settings, weight log, and starter routines', async () => {
      setLastOpenSuiteHintsForTests({
        sharedOpenCalory: true,
        weightUnit: 'lb',
        unitSystem: 'imperial',
        profileWeightKg: 80,
      });

      render(<OnboardingWizardGate initialSyncDone forceAutoOpen />);

      await screen.findByTestId('onboarding-wizard');
      expect(screen.getByText(/Step 1 of 5/i)).toBeInTheDocument();

      // Step 1 prefilled silently with Imperial (lb) — no openCalory / openSuite branding pills
      const imperialBtn = screen.getByRole('button', { name: /Imperial/i });
      const metricBtn = screen.getByRole('button', { name: /Metric/i });
      expect(imperialBtn).toHaveAttribute('aria-pressed', 'true');
      expect(metricBtn).toHaveAttribute('aria-pressed', 'false');
      expect(screen.queryByText(/Matched to openCalory/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/openSuite/i)).not.toBeInTheDocument();

      // Switch to Metric (kg) + Standard -> Continue
      fireEvent.click(metricBtn);
      expect(metricBtn).toHaveAttribute('aria-pressed', 'true');
      const standardBtn = screen.getByRole('button', { name: /Standard Mode/i });
      fireEvent.click(standardBtn);
      fireEvent.click(screen.getByRole('button', { name: /^Continue$/i }));

      // Step 2: Select Strength / Powerlifting -> Continue
      expect(await screen.findByText(/Step 2 of 5/i)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /Strength \/ Powerlifting/i }));
      fireEvent.click(screen.getByRole('button', { name: /^Continue$/i }));

      // Step 3: Silent bodyweight prefill (80 kg) with no openCalory / openSuite branding copy
      expect(await screen.findByText(/Step 3 of 5/i)).toBeInTheDocument();
      expect(screen.queryByText(/Prefilled from openCalory/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/openSuite/i)).not.toBeInTheDocument();

      const weightInput = screen.getByLabelText(/Bodyweight/i) as HTMLInputElement;
      expect(Number(weightInput.value)).toBeCloseTo(80, 1);

      // Pick 5 days/week and enter 81.5
      fireEvent.click(screen.getByRole('button', { name: /5 days per week/i }));
      fireEvent.change(weightInput, { target: { value: '81.5' } });
      fireEvent.click(screen.getByRole('button', { name: /^Continue$/i }));

      // Step 4: Pick Home Garage gym profile -> Continue
      expect(await screen.findByText(/Step 4 of 5/i)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /Home Garage/i }));
      fireEvent.click(screen.getByRole('button', { name: /^Continue$/i }));

      // Step 5: Select Full Body 3-Day -> Start Lifting
      expect(await screen.findByText(/Step 5 of 5/i)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /Full Body 3-Day/i }));
      fireEvent.click(screen.getByRole('button', { name: /^Start Lifting$/i }));

      await waitFor(() => {
        expect(screen.queryByTestId('onboarding-wizard')).not.toBeInTheDocument();
      });

      const savedSettings = await db.userSettings.get('active');
      expect(savedSettings?.onboardingCompleted).toBe(true);
      expect(savedSettings?.goalPreset).toBe('powerlifting');
      expect(savedSettings?.weeklyWorkoutGoal).toBe(5);
      expect(savedSettings?.weightUnit).toBe('kg');
      expect(savedSettings?.unitSystem).toBe('metric');
      expect(savedSettings?.rotationIds.length).toBeGreaterThan(0);

      const weightLogs = await db.weightLogs.toArray();
      expect(weightLogs.some((w) => Math.abs(w.weightKg - 81.5) < 0.01)).toBe(true);

      const routines = await db.routines.toArray();
      expect(routines.length).toBeGreaterThanOrEqual(2);
      expect(routines.map((r) => r.name)).toContain('Full Body A');
    });
  });

  describe('Step 1 Local-Only -> Standard transition for passphrase-locked returning user (Review Focus #4)', () => {
    it('shows inline SyncUnlockCard, unlocks, syncs cloud returning-user data, and auto-closes without overwriting cloud userSettings', async () => {
      setUserLocalOnly(true);

      const cloudSettings = {
        ...createDefaultUserSettings(Date.now()),
        goalPreset: 'hypertrophy' as const,
        modules: { ...GOAL_PRESETS.hypertrophy.modules },
        onboardingCompleted: true,
      };
      const cloudWorkout = makeSampleWorkout('wk_cloud_1');

      const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        const url = typeof input === 'string' ? input : input.toString();
        const method = init?.method ?? 'GET';

        if (url === '/api/auth/sync-session' && method === 'GET') {
          return new Response(
            JSON.stringify({ authRequired: true, authenticated: false }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }

        if (url === '/api/auth/sync-session' && method === 'POST') {
          return new Response(
            JSON.stringify({ ok: true, authenticated: true }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }

        if (url === '/api/db/sync') {
          return new Response(
            JSON.stringify({
              ok: true,
              configured: true,
              mode: 'turso',
              label: 'Turso Cloud',
              tables: {
                userSettings: [cloudSettings],
                workouts: [cloudWorkout],
                routines: [],
                routineFolders: [],
                customExercises: [],
                exerciseConfigs: [],
                gymProfiles: [],
                weightLogs: [],
                bodyMeasurements: [],
                trainingDays: [],
                tombstones: [],
              },
              counts: {
                userSettings: 1,
                workouts: 1,
                routines: 0,
                routineFolders: 0,
                customExercises: 0,
                exerciseConfigs: 0,
                gymProfiles: 0,
                weightLogs: 0,
                bodyMeasurements: 0,
                trainingDays: 0,
                tombstones: 0,
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }

        return new Response(JSON.stringify({ ok: false }), { status: 404 });
      });

      render(<OnboardingWizardGate initialSyncDone forceAutoOpen />);
      await screen.findByTestId('onboarding-wizard');

      // Click Standard Mode while currently in Local-Only Mode
      fireEvent.click(screen.getByRole('button', { name: /Standard Mode/i }));

      // Inline SyncUnlockCard renders inside Step 1
      const passphraseInput = await screen.findByLabelText(/Sync access passphrase/i);
      expect(passphraseInput).toBeInTheDocument();

      fireEvent.change(passphraseInput, { target: { value: 'my-secret-passphrase' } });
      fireEvent.click(screen.getByRole('button', { name: /^Unlock$/i }));

      // Wizard auto-closes after cloud returning-user data is hydrated
      await waitFor(() => {
        expect(screen.queryByTestId('onboarding-wizard')).not.toBeInTheDocument();
      });

      const savedSettings = await db.userSettings.get('active');
      expect(savedSettings?.goalPreset).toBe('hypertrophy');
      expect(savedSettings?.onboardingCompleted).toBe(true);

      const savedWorkouts = await db.workouts.toArray();
      expect(savedWorkouts).toHaveLength(1);
      expect(savedWorkouts[0]?.id).toBe('wk_cloud_1');
      expect(fetchMock).toHaveBeenCalled();
    });
  });

  describe('Settings re-run safety (Review Focus #5)', () => {
    it('preserves custom modules & existing routines when re-running with unchanged preset, and preserves preset/modules on Skip and native cancel', async () => {
      const customModules = {
        ...GOAL_PRESETS.powerlifting.modules,
        calisthenics: true,
      };
      await db.userSettings.put({
        ...createDefaultUserSettings(Date.now()),
        onboardingCompleted: true,
        goalPreset: 'powerlifting',
        effortScale: 'rpe',
        modules: customModules,
        unitSystem: 'metric',
        weightUnit: 'kg',
      });
      await db.routines.put(makeSampleRoutine('rtn_keep_1', 'Heavy Day'));

      render(<OnboardingWizardGate initialSyncDone />);
      expect(screen.queryByTestId('onboarding-wizard')).not.toBeInTheDocument();

      // Re-run #1: walk through leaving powerlifting selected and Keep my current routines default
      act(() => {
        openOnboardingWizard();
      });
      await screen.findByTestId('onboarding-wizard');

      fireEvent.click(screen.getByRole('button', { name: /^Continue$/i }));
      expect(await screen.findByText(/Step 2 of 5/i)).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /Strength \/ Powerlifting/i })
      ).toHaveAttribute('aria-pressed', 'true');

      fireEvent.click(screen.getByRole('button', { name: /^Continue$/i }));
      expect(await screen.findByText(/Step 3 of 5/i)).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /^Continue$/i }));
      expect(await screen.findByText(/Step 4 of 5/i)).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /^Continue$/i }));
      expect(await screen.findByText(/Step 5 of 5/i)).toBeInTheDocument();

      const keepRoutinesBtn = screen.getByRole('button', {
        name: /Keep my current routines/i,
      });
      expect(keepRoutinesBtn).toHaveAttribute('aria-pressed', 'true');

      fireEvent.click(screen.getByRole('button', { name: /^Start Lifting$/i }));

      await waitFor(() => {
        expect(screen.queryByTestId('onboarding-wizard')).not.toBeInTheDocument();
      });

      const afterRerun = await db.userSettings.get('active');
      expect(afterRerun?.goalPreset).toBe('powerlifting');
      expect(afterRerun?.modules.calisthenics).toBe(true);
      expect(afterRerun?.effortScale).toBe('rpe');

      const routinesAfter = await db.routines.toArray();
      expect(routinesAfter).toHaveLength(1);
      expect(routinesAfter[0]?.id).toBe('rtn_keep_1');

      // Re-run #2: switch Step 1 to Imperial (lb) and click "Skip for now"
      act(() => {
        openOnboardingWizard();
      });
      await screen.findByTestId('onboarding-wizard');

      fireEvent.click(screen.getByRole('button', { name: /Imperial/i }));
      fireEvent.click(screen.getByRole('button', { name: /Skip for now/i }));

      await waitFor(() => {
        expect(screen.queryByTestId('onboarding-wizard')).not.toBeInTheDocument();
      });

      const afterSkip = await db.userSettings.get('active');
      expect(afterSkip?.weightUnit).toBe('lb');
      expect(afterSkip?.unitSystem).toBe('imperial');
      expect(afterSkip?.goalPreset).toBe('powerlifting');
      expect(afterSkip?.modules.calisthenics).toBe(true);

      // Re-run #3: switch Step 1 back to Metric (kg) and trigger native dialog cancel (Escape)
      act(() => {
        openOnboardingWizard();
      });
      const dialog = await screen.findByTestId('onboarding-wizard');

      fireEvent.click(screen.getByRole('button', { name: /Metric/i }));
      const cancelEvent = new Event('cancel', { cancelable: true });
      fireEvent(dialog, cancelEvent);
      expect(cancelEvent.defaultPrevented).toBe(true);

      await waitFor(() => {
        expect(screen.queryByTestId('onboarding-wizard')).not.toBeInTheDocument();
      });

      const afterCancel = await db.userSettings.get('active');
      expect(afterCancel?.weightUnit).toBe('kg');
      expect(afterCancel?.unitSystem).toBe('metric');
      expect(afterCancel?.goalPreset).toBe('powerlifting');
      expect(afterCancel?.modules.calisthenics).toBe(true);
    });
  });

  describe('AppShell initial sync safety timeout (Review Focus #3)', () => {
    it('settles a never-resolving sync promise after timeoutMs so initialSyncDone cannot deadlock', async () => {
      vi.useFakeTimers();

      let settled = false;
      const neverResolvingSync = () => new Promise<void>(() => {});
      const pending = awaitInitialSyncWithTimeout(neverResolvingSync, 8000).then(() => {
        settled = true;
      });

      await vi.advanceTimersByTimeAsync(7999);
      expect(settled).toBe(false);

      await vi.advanceTimersByTimeAsync(1);
      await pending;
      expect(settled).toBe(true);
    });
  });

  describe('Round 1 review regressions', () => {
    it('keeps wizard open during Settings re-run when switching Local-Only -> Standard on Step 1', async () => {
      setUserLocalOnly(true);
      await db.userSettings.put({
        ...createDefaultUserSettings(Date.now()),
        onboardingCompleted: true,
        goalPreset: 'powerlifting',
      });
      await db.workouts.put(makeSampleWorkout('wk_existing_local'));

      let dbSyncCalls = 0;
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        const url = typeof input === 'string' ? input : input.toString();
        const method = init?.method ?? 'GET';
        if (url === '/api/auth/sync-session' && method === 'GET') {
          return new Response(
            JSON.stringify({ authRequired: true, authenticated: false }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (url === '/api/auth/sync-session' && method === 'POST') {
          return new Response(
            JSON.stringify({ ok: true, authenticated: true }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (url === '/api/db/sync') {
          dbSyncCalls += 1;
          return new Response(
            JSON.stringify({
              ok: true,
              configured: true,
              mode: 'turso',
              label: 'Turso Cloud',
              tables: {
                userSettings: [await db.userSettings.get('active')],
                workouts: [makeSampleWorkout('wk_existing_local')],
                routines: [],
                routineFolders: [],
                customExercises: [],
                exerciseConfigs: [],
                gymProfiles: [],
                weightLogs: [],
                bodyMeasurements: [],
                trainingDays: [],
                tombstones: [],
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(JSON.stringify({ ok: false }), { status: 404 });
      });

      render(<OnboardingWizardGate initialSyncDone />);

      act(() => {
        openOnboardingWizard();
      });
      await screen.findByTestId('onboarding-wizard');

      // Switch Local-Only -> Standard on Step 1 during Settings re-run (passphrase-locked path)
      fireEvent.click(screen.getByRole('button', { name: /Standard Mode/i }));
      const passphraseInput = await screen.findByLabelText(/Sync access passphrase/i);
      fireEvent.change(passphraseInput, { target: { value: 'valid-passphrase' } });
      fireEvent.click(screen.getByRole('button', { name: /^Unlock$/i }));

      await waitFor(() => {
        expect(dbSyncCalls).toBeGreaterThanOrEqual(1);
        expect(screen.getByText(/Cloud Sync unlocked\./i)).toBeInTheDocument();
      });

      // Wizard must remain open so user can finish Steps 2-4
      expect(screen.getByTestId('onboarding-wizard')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /^Continue$/i }));
      expect(await screen.findByText(/Step 2 of 5/i)).toBeInTheDocument();
    });

    it('keeps wizard open during Settings re-run when switching Local-Only -> Standard without passphrase lock', async () => {
      setUserLocalOnly(true);
      await db.userSettings.put({
        ...createDefaultUserSettings(Date.now()),
        onboardingCompleted: true,
        goalPreset: 'powerlifting',
      });
      await db.workouts.put(makeSampleWorkout('wk_existing_unlocked'));

      let dbSyncCalls = 0;
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        const url = typeof input === 'string' ? input : input.toString();
        const method = init?.method ?? 'GET';
        if (url === '/api/auth/sync-session' && method === 'GET') {
          return new Response(
            JSON.stringify({ authRequired: false, authenticated: true }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (url === '/api/db/sync') {
          dbSyncCalls += 1;
          return new Response(
            JSON.stringify({
              ok: true,
              configured: true,
              mode: 'turso',
              label: 'Turso Cloud',
              tables: {
                userSettings: [await db.userSettings.get('active')],
                workouts: [makeSampleWorkout('wk_existing_unlocked')],
                routines: [],
                routineFolders: [],
                customExercises: [],
                exerciseConfigs: [],
                gymProfiles: [],
                weightLogs: [],
                bodyMeasurements: [],
                trainingDays: [],
                tombstones: [],
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(JSON.stringify({ ok: false }), { status: 404 });
      });

      render(<OnboardingWizardGate initialSyncDone />);

      act(() => {
        openOnboardingWizard();
      });
      await screen.findByTestId('onboarding-wizard');

      const standardBtn = screen.getByRole('button', { name: /Standard Mode/i });
      fireEvent.click(standardBtn);

      await waitFor(() => {
        expect(dbSyncCalls).toBeGreaterThanOrEqual(1);
        expect(screen.queryByText(/Checking Cloud Sync session/i)).not.toBeInTheDocument();
      });
      // Give the async post-sync check a tick to settle
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
      });

      expect(screen.getByTestId('onboarding-wizard')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /^Continue$/i }));
      expect(await screen.findByText(/Step 2 of 5/i)).toBeInTheDocument();
    });

    it('preserves saved first-run draft edits across remount even when suiteHints and default userSettings exist', async () => {
      setLastOpenSuiteHintsForTests({
        sharedOpenCalory: true,
        unitSystem: 'imperial',
        weightUnit: 'lb',
        profileWeightKg: 80,
      });
      await db.userSettings.put(createDefaultUserSettings(0));

      const firstRender = render(
        <OnboardingWizardGate initialSyncDone forceAutoOpen />
      );
      await screen.findByTestId('onboarding-wizard');

      // Step 1: change prefilled Imperial -> Metric
      fireEvent.click(screen.getByRole('button', { name: /Metric/i }));
      fireEvent.click(screen.getByRole('button', { name: /^Continue$/i }));

      // Step 2: change default General -> Powerlifting
      expect(await screen.findByText(/Step 2 of 5/i)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /Strength \/ Powerlifting/i }));
      fireEvent.click(screen.getByRole('button', { name: /^Continue$/i }));

      // Step 3: pick 6 days/week and enter 84.5 kg
      expect(await screen.findByText(/Step 3 of 5/i)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /6 days per week/i }));
      fireEvent.change(screen.getByLabelText(/Bodyweight/i), {
        target: { value: '84.5' },
      });
      fireEvent.click(screen.getByRole('button', { name: /^Continue$/i }));

      // Step 4: pick Dumbbells & Bench preset
      expect(await screen.findByText(/Step 4 of 5/i)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /Dumbbells & Bench/i }));

      // Simulate reload (unmount + remount)
      firstRender.unmount();

      render(<OnboardingWizardGate initialSyncDone forceAutoOpen />);
      await screen.findByTestId('onboarding-wizard');

      // Wait for async hydration to finish and verify Step 4 gymSelection draft edit survived reload
      await waitFor(() => {
        expect(screen.getByText(/Step 4 of 5/i)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Dumbbells & Bench/i })).toHaveAttribute(
          'aria-pressed',
          'true'
        );
      });

      // Navigate back to verify Step 3, Step 2, & Step 1 draft edits survived hydration too
      fireEvent.click(screen.getByRole('button', { name: /^Back$/i }));
      await waitFor(() => {
        expect(screen.getByText(/Step 3 of 5/i)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /6 days per week/i })).toHaveAttribute(
          'aria-pressed',
          'true'
        );
        expect((screen.getByLabelText(/Bodyweight/i) as HTMLInputElement).value).toBe('84.5');
      });

      fireEvent.click(screen.getByRole('button', { name: /^Back$/i }));
      expect(await screen.findByText(/Step 2 of 5/i)).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /Strength \/ Powerlifting/i })
      ).toHaveAttribute('aria-pressed', 'true');

      fireEvent.click(screen.getByRole('button', { name: /^Back$/i }));
      expect(await screen.findByText(/Step 1 of 5/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Metric/i })).toHaveAttribute(
        'aria-pressed',
        'true'
      );
    });

    it('opens cleanly under React.StrictMode double-effect invocation', async () => {
      render(
        <React.StrictMode>
          <OnboardingWizardGate initialSyncDone forceAutoOpen />
        </React.StrictMode>
      );

      const dialog = await screen.findByTestId('onboarding-wizard');
      expect(dialog.tagName).toBe('DIALOG');
      expect(dialog).toHaveAttribute('open');
    });
  });
});
