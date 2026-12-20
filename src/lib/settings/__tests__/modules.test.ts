import { beforeEach, describe, it, expect } from 'vitest';
import { db } from '@/lib/db/openlyft-db';
import {
  DEFAULT_MODULES,
  GOAL_PRESETS,
  createDefaultUserSettings,
  ensureDefaultSettings,
  applyGoalPreset,
} from '@/lib/settings/modules';

describe('progressive disclosure goal presets', () => {
  beforeEach(async () => {
    await db.userSettings.clear();
  });

  it('keeps General Fitness calm by default while enabling unilateral/intensifiers everywhere and setting audioRespectSilentSwitch false', () => {
    expect(DEFAULT_MODULES).toEqual({
      progression: false,
      effort: false,
      equipmentMath: false,
      unilateral: true,
      intensifiers: true,
      recovery: false,
      calisthenics: true,
    });
    expect(GOAL_PRESETS.general.modules).toEqual(DEFAULT_MODULES);
    expect(GOAL_PRESETS.general.modules.progression).toBe(false);
    expect(GOAL_PRESETS.general.modules.unilateral).toBe(true);
    expect(GOAL_PRESETS.general.modules.intensifiers).toBe(true);
    expect(GOAL_PRESETS.general.modules.calisthenics).toBe(true);
    expect(createDefaultUserSettings().audioRespectSilentSwitch).toBe(false);

    expect(GOAL_PRESETS.hypertrophy.modules).toEqual({
      progression: true,
      effort: true,
      equipmentMath: true,
      unilateral: true,
      intensifiers: true,
      recovery: true,
      calisthenics: false,
    });

    expect(GOAL_PRESETS.powerlifting.modules).toEqual({
      progression: true,
      effort: true,
      equipmentMath: true,
      unilateral: true,
      intensifiers: true,
      recovery: true,
      calisthenics: false,
    });

    expect(GOAL_PRESETS.calisthenics.modules).toEqual({
      progression: true,
      effort: false,
      equipmentMath: false,
      unilateral: true,
      intensifiers: true,
      recovery: true,
      calisthenics: true,
    });

    expect(GOAL_PRESETS.power.modules).toEqual({
      progression: true,
      effort: true,
      equipmentMath: true,
      unilateral: true,
      intensifiers: true,
      recovery: true,
      calisthenics: true,
    });
  });

  it('seeds singleton active userSettings with updatedAt: 0 so real cloud settings win LWW', async () => {
    const first = await ensureDefaultSettings();
    expect(first.id).toBe('active');
    expect(first.goalPreset).toBe('general');
    expect(first.modules).toEqual(DEFAULT_MODULES);
    expect(first.onboardingCompleted).toBe(false);
    expect(first.updatedAt).toBe(0);

    await db.userSettings.update('active', { weightUnit: 'lb', unitSystem: 'imperial' });
    const second = await ensureDefaultSettings();
    expect(second.weightUnit).toBe('lb');
    expect(second.unitSystem).toBe('imperial');
  });

  it('applies a goal preset into db.userSettings with updatedAt > 0 while preserving existing user unit preferences', async () => {
    await ensureDefaultSettings();
    await db.userSettings.update('active', { weightUnit: 'lb', unitSystem: 'imperial' });

    const pl = await applyGoalPreset('powerlifting');
    expect(pl.id).toBe('active');
    expect(pl.goalPreset).toBe('powerlifting');
    expect(pl.modules).toEqual(GOAL_PRESETS.powerlifting.modules);
    expect(pl.effortScale).toBe('rpe');
    expect(pl.onboardingCompleted).toBe(true);
    expect(pl.updatedAt).toBeGreaterThan(0);
    expect(pl.weightUnit).toBe('lb');

    const stored = await db.userSettings.get('active');
    expect(stored?.goalPreset).toBe('powerlifting');
    expect(stored?.modules.equipmentMath).toBe(true);

    const hyp = await applyGoalPreset('hypertrophy');
    expect(hyp.effortScale).toBe('rir');
    expect(hyp.modules.intensifiers).toBe(true);
  });

  it('defaults suiteBridge to enabled with syncWeight and pushTrainingDays on (Review Focus #2)', () => {
    expect(createDefaultUserSettings().suiteBridge).toEqual({
      enabled: true,
      syncWeight: true,
      pushTrainingDays: true,
      lastSyncedAt: null,
    });
  });

  it('upgrades untouched legacy suiteBridge rows once while preserving explicit opt-outs and previously synced rows (Review Focus #2)', async () => {
    // 1. Untouched legacy synthetic row (updatedAt: 0) -> upgraded, keeping updatedAt: 0 so cloud LWW still wins
    await db.userSettings.put({
      ...createDefaultUserSettings(0),
      suiteBridge: {
        enabled: false,
        syncWeight: false,
        pushTrainingDays: false,
        lastSyncedAt: null,
      },
      updatedAt: 0,
    });
    const upgradedSynthetic = await ensureDefaultSettings();
    expect(upgradedSynthetic.suiteBridge).toEqual({
      enabled: true,
      syncWeight: true,
      pushTrainingDays: true,
      lastSyncedAt: null,
    });
    expect(upgradedSynthetic.updatedAt).toBe(0);
    expect((await db.userSettings.get('active'))?.suiteBridge).toEqual({
      enabled: true,
      syncWeight: true,
      pushTrainingDays: true,
      lastSyncedAt: null,
    });

    // 2. Untouched legacy persisted row (updatedAt > 0) -> upgraded with refreshed updatedAt
    await db.userSettings.put({
      ...createDefaultUserSettings(1700000000000),
      suiteBridge: {
        enabled: false,
        syncWeight: false,
        pushTrainingDays: false,
        lastSyncedAt: null,
      },
      updatedAt: 1700000000000,
    });
    const upgradedPersisted = await ensureDefaultSettings();
    expect(upgradedPersisted.suiteBridge).toEqual({
      enabled: true,
      syncWeight: true,
      pushTrainingDays: true,
      lastSyncedAt: null,
    });
    expect(upgradedPersisted.updatedAt).toBeGreaterThan(1700000000000);

    // 3. Explicit user opt-out row -> preserved unchanged
    await db.userSettings.put({
      ...createDefaultUserSettings(1700000000500),
      suiteBridge: {
        enabled: true,
        syncWeight: false,
        pushTrainingDays: true,
        lastSyncedAt: null,
      },
      updatedAt: 1700000000500,
    });
    const optOut = await ensureDefaultSettings();
    expect(optOut.suiteBridge).toEqual({
      enabled: true,
      syncWeight: false,
      pushTrainingDays: true,
      lastSyncedAt: null,
    });
    expect(optOut.updatedAt).toBe(1700000000500);

    // 4. Previously synced row with all flags false -> preserved unchanged
    await db.userSettings.put({
      ...createDefaultUserSettings(1700000001000),
      suiteBridge: {
        enabled: false,
        syncWeight: false,
        pushTrainingDays: false,
        lastSyncedAt: 1700000000000,
      },
      updatedAt: 1700000001000,
    });
    const prevSynced = await ensureDefaultSettings();
    expect(prevSynced.suiteBridge).toEqual({
      enabled: false,
      syncWeight: false,
      pushTrainingDays: false,
      lastSyncedAt: 1700000000000,
    });
    expect(prevSynced.updatedAt).toBe(1700000001000);
  });
});
