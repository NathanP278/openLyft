import { beforeEach, describe, it, expect } from 'vitest';
import { db } from '@/lib/db/openlift-db';
import {
  DEFAULT_MODULES,
  GOAL_PRESETS,
  ensureDefaultSettings,
  applyGoalPreset,
} from '@/lib/settings/modules';

describe('progressive disclosure goal presets', () => {
  beforeEach(async () => {
    await db.userSettings.clear();
  });

  it('keeps General Fitness calm by default while enabling powerlifting and hypertrophy modules accurately', () => {
    expect(DEFAULT_MODULES).toEqual({
      progression: false,
      effort: false,
      equipmentMath: false,
      unilateral: false,
      intensifiers: false,
      recovery: false,
      calisthenics: true,
    });
    expect(GOAL_PRESETS.general.modules).toEqual(DEFAULT_MODULES);
    expect(GOAL_PRESETS.general.modules.progression).toBe(false);
    expect(GOAL_PRESETS.general.modules.intensifiers).toBe(false);
    expect(GOAL_PRESETS.general.modules.calisthenics).toBe(true);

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
      unilateral: false,
      intensifiers: false,
      recovery: true,
      calisthenics: false,
    });

    expect(GOAL_PRESETS.calisthenics.modules).toEqual({
      progression: true,
      effort: false,
      equipmentMath: false,
      unilateral: true,
      intensifiers: false,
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
});
