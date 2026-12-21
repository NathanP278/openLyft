import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import type { CatalogExercise, ExerciseConfig } from '@/types/exercise';
import {
  BODYWEIGHT_APPARATUS_ALLOWLIST,
  CATALOG_BIOMECHANICS_MAP,
  classifyCatalogBodyweight,
} from '@/lib/training/bodyweight-biomechanics';
import {
  computeEffectiveLoadKg,
  formatBodyweightSetLabel,
  resolveExerciseBodyweightMeta,
} from '@/lib/training/bodyweight-load';

const catalogPath = path.join(process.cwd(), 'public', 'data', 'exercises-v1.json.gz');
const catalog: CatalogExercise[] = JSON.parse(
  zlib.gunzipSync(fs.readFileSync(catalogPath)).toString('utf8'),
) as CatalogExercise[];

describe('bodyweight biomechanics engine (Track 4 Task 1)', () => {
  it('explicitly classifies every single catalog bodyweight (228), assisted (14), and allowlisted apparatus (14) exercise with scientific rationale', () => {
    const targetExercises = catalog.filter(
      (ex) =>
        ex.equipment === 'bodyweight' ||
        ex.assisted === true ||
        BODYWEIGHT_APPARATUS_ALLOWLIST.has(ex.id),
    );
    expect(targetExercises.length).toBeGreaterThanOrEqual(256);

    const missingIds: string[] = [];
    for (const ex of targetExercises) {
      if (!(ex.id in CATALOG_BIOMECHANICS_MAP)) {
        missingIds.push(ex.id);
      }
      const res = classifyCatalogBodyweight(ex);
      expect(res.bodyweightLoadPct).toBeGreaterThanOrEqual(0);
      expect(res.bodyweightLoadPct).toBeLessThanOrEqual(1);
      expect(['bodyweight', 'assisted', 'none']).toContain(res.bodyweightMode);
      expect(res.biomechanicsNote.trim().length).toBeGreaterThan(10);
      if (res.bodyweightLoadPct === 0) {
        expect(res.bodyweightMode).toBe('none');
      } else {
        expect(res.bodyweightMode).not.toBe('none');
      }
    }
    expect(missingIds).toEqual([]);
  });

  it('matches peer-reviewed kinetic and anthropometric percentages across push-up angles, pulls, dips, squats, rows, and core', () => {
    const byId = new Map(catalog.map((e) => [e.id, e]));
    const check = (id: string, pct: number, mode: 'bodyweight' | 'assisted' | 'none') => {
      const ex = byId.get(id);
      expect(ex, `Missing catalog exercise ${id}`).toBeDefined();
      const res = classifyCatalogBodyweight(ex!);
      expect(res.bodyweightLoadPct, `${id} loadPct`).toBe(pct);
      expect(res.bodyweightMode, `${id} mode`).toBe(mode);
    };

    // Push-up progression (Suprak et al. 2011; Ebben et al. 2011)
    check('wall-push-up', 0.3, 'bodyweight');
    check('incline-push-up', 0.45, 'bodyweight');
    check('knee-push-up', 0.49, 'bodyweight');
    check('push-up', 0.64, 'bodyweight');
    check('pike-push-up', 0.7, 'bodyweight');
    check('decline-push-up', 0.74, 'bodyweight');
    check('feet-elevated-pike-push-up', 0.82, 'bodyweight');
    check('handstand-push-up', 0.92, 'bodyweight');

    // Vertical pulls & dips (de Leva 1996)
    check('pull-up', 0.95, 'bodyweight');
    check('chin-up', 0.95, 'bodyweight');
    check('chest-dip', 0.95, 'bodyweight');
    check('bench-dip-knees-bent', 0.62, 'bodyweight');
    check('assisted-pull-up', 0.95, 'assisted');
    check('assisted-chest-dip-kneeling', 0.95, 'assisted');
    check('lever-assisted-chin-up', 0.95, 'assisted');
    check('band-assisted-muscle-up', 0.95, 'assisted');

    // Rows, squats, posterior chain, calves, core
    check('incline-row', 0.45, 'bodyweight');
    check('inverted-row', 0.6, 'bodyweight');
    check('bodyweight-squat', 0.72, 'bodyweight');
    check('bulgarian-split-squat', 0.75, 'bodyweight');
    check('pistol-squat', 0.88, 'bodyweight');
    check('glute-bridge', 0.55, 'bodyweight');
    check('nordic-curl', 0.75, 'bodyweight');
    check('bodyweight-standing-calf-raise', 0.97, 'bodyweight');
    check('crunch-floor', 0.35, 'bodyweight');
    check('hanging-leg-raise', 0.33, 'bodyweight');
    check('hanging-knee-raise', 0.22, 'bodyweight');
  });

  it('assigns 0% / none to stretches, mobility drills, misclassified plate/leg-press exercises, and weighted machines/barbells', () => {
    const byId = new Map(catalog.map((e) => [e.id, e]));
    const zeroIds = [
      'plate-front-raise',
      'butterfly-stretch',
      'cat-cow-stretch',
      'childs-pose',
      'assisted-lying-adductors-stretch',
      'assisted-side-lying-adductor-stretch',
      'assisted-single-leg-press',
      'lever-assisted-leg-press',
      'barbell-bench-press',
    ];
    for (const id of zeroIds) {
      const ex = byId.get(id);
      expect(ex, `Missing ${id}`).toBeDefined();
      const res = classifyCatalogBodyweight(ex!);
      expect(res.bodyweightLoadPct, `${id} should be 0`).toBe(0);
      expect(res.bodyweightMode, `${id} should be none`).toBe('none');
    }

    // All non-allowlisted lever-*, smith-*, barbell-*, dumbbell-* exercises (except lever-assisted-chin-up) must be none
    for (const ex of catalog) {
      if (
        ex.id !== 'lever-assisted-chin-up' &&
        (ex.id.startsWith('lever-') ||
          ex.id.startsWith('smith-') ||
          ex.id.startsWith('barbell-') ||
          ex.id.startsWith('dumbbell-'))
      ) {
        const res = classifyCatalogBodyweight(ex);
        expect(res.bodyweightMode, `${ex.id} must remain none`).toBe('none');
        expect(res.bodyweightLoadPct, `${ex.id} must be 0`).toBe(0);
      }
    }
  });

  it('classifies all 14 allowlisted unpowered bodyweight-apparatus exercises (12 bodyweight + 2 band-assisted Nordic curls, 0.50–0.75)', () => {
    const byId = new Map(catalog.map((e) => [e.id, e]));
    expect(BODYWEIGHT_APPARATUS_ALLOWLIST.size).toBe(14);
    for (const id of BODYWEIGHT_APPARATUS_ALLOWLIST) {
      const ex = byId.get(id);
      expect(ex, `Allowlisted exercise ${id} missing from catalog`).toBeDefined();
      const res = classifyCatalogBodyweight(ex!);
      const expectedMode =
        id === 'banded-nordic-curl' || id === 'banded-nordic-curl-negative'
          ? 'assisted'
          : 'bodyweight';
      expect(res.bodyweightMode, `${id} mode`).toBe(expectedMode);
      expect(res.bodyweightLoadPct, `${id} pct`).toBeGreaterThanOrEqual(0.5);
      expect(res.bodyweightLoadPct, `${id} pct`).toBeLessThanOrEqual(0.75);
    }
  });

  it('computes effective load accurately for bodyweight, weighted BW, assisted, clamped zero, and null bodyweight', () => {
    // 80 kg BW Push-up (64%) = 51.2 kg
    expect(computeEffectiveLoadKg(null, { bodyweightKg: 80, loadPct: 0.64, mode: 'bodyweight' })).toBe(51.2);
    // 80 kg BW Pull-up (95%) + 10 kg = 86 kg
    expect(computeEffectiveLoadKg(10, { bodyweightKg: 80, loadPct: 0.95, mode: 'bodyweight' })).toBe(86);
    // 80 kg BW Assisted Pull-up (95%) - 20 kg assist = 56 kg
    expect(computeEffectiveLoadKg(20, { bodyweightKg: 80, loadPct: 0.95, mode: 'assisted' })).toBe(56);
    // 80 kg BW Assisted Pull-up (95%) - 90 kg assist clamps at 0 (never negative)
    expect(computeEffectiveLoadKg(90, { bodyweightKg: 80, loadPct: 0.95, mode: 'assisted' })).toBe(0);
    // Null bodyweight snapshot -> never invents fake BW; returns external load only
    expect(computeEffectiveLoadKg(null, { bodyweightKg: null, loadPct: 0.64, mode: 'bodyweight' })).toBe(0);
    expect(computeEffectiveLoadKg(10, { bodyweightKg: null, loadPct: 0.95, mode: 'bodyweight' })).toBe(10);
    expect(computeEffectiveLoadKg(20, { bodyweightKg: null, loadPct: 0.95, mode: 'assisted' })).toBe(0);
    // Mode 'none' returns external load only
    expect(computeEffectiveLoadKg(100, { bodyweightKg: 80, loadPct: 0, mode: 'none' })).toBe(100);
  });

  it('resolves exercise bodyweight metadata honoring config.assisted, bodyweightLoadPctOverride (including 0% opt-out), and custom BW default', () => {
    const pushUp: CatalogExercise = {
      id: 'push-up',
      name: 'Push-up',
      aliases: [],
      instructions: [],
      primaryMuscle: 'chest',
      secondaryMuscles: [],
      equipment: 'bodyweight',
      bodyweightLoadPct: 0.64,
      bodyweightMode: 'bodyweight',
    };
    expect(resolveExerciseBodyweightMeta(pushUp)).toEqual({ loadPct: 0.64, mode: 'bodyweight' });

    const override45: ExerciseConfig = { id: 'push-up', bodyweightLoadPctOverride: 0.45, updatedAt: 1 };
    expect(resolveExerciseBodyweightMeta(pushUp, override45)).toEqual({ loadPct: 0.45, mode: 'bodyweight' });

    // 0% opt-out normalizes mode to 'none'
    const optOut: ExerciseConfig = { id: 'push-up', bodyweightLoadPctOverride: 0, updatedAt: 1 };
    expect(resolveExerciseBodyweightMeta(pushUp, optOut)).toEqual({ loadPct: 0, mode: 'none' });

    // config.assisted flips to assisted mode
    const assistedCfg: ExerciseConfig = { id: 'push-up', assisted: true, updatedAt: 1 };
    expect(resolveExerciseBodyweightMeta(pushUp, assistedCfg)).toEqual({ loadPct: 0.64, mode: 'assisted' });

    // Custom BW exercise without explicit bodyweightMode defaults to 0.65
    const customBw: CatalogExercise = {
      id: 'custom-dip',
      name: 'Custom Dip',
      aliases: [],
      instructions: [],
      primaryMuscle: 'chest',
      secondaryMuscles: [],
      equipment: 'bodyweight',
    };
    expect(resolveExerciseBodyweightMeta(customBw)).toEqual({ loadPct: 0.65, mode: 'bodyweight' });
  });

  it('formats signed + effective labels for full history and compact PREV display', () => {
    expect(
      formatBodyweightSetLabel({
        externalWeightKg: null,
        effectiveWeightKg: 51.2,
        mode: 'bodyweight',
        hasBodyweightSnapshot: true,
        unit: 'kg',
      }),
    ).toBe('BW (~51.2 kg)');

    expect(
      formatBodyweightSetLabel({
        externalWeightKg: 10,
        effectiveWeightKg: 86,
        mode: 'bodyweight',
        hasBodyweightSnapshot: true,
        unit: 'kg',
      }),
    ).toBe('+10 kg (~86 kg)');

    expect(
      formatBodyweightSetLabel({
        externalWeightKg: 20,
        effectiveWeightKg: 56,
        mode: 'assisted',
        hasBodyweightSnapshot: true,
        unit: 'kg',
      }),
    ).toBe('-20 kg (~56 kg)');

    // Null BW snapshot omits (~0 kg)
    expect(
      formatBodyweightSetLabel({
        externalWeightKg: null,
        effectiveWeightKg: 0,
        mode: 'bodyweight',
        hasBodyweightSnapshot: false,
        unit: 'kg',
      }),
    ).toBe('BW');

    // Compact mode for narrow SetRow PREV column
    expect(
      formatBodyweightSetLabel({
        externalWeightKg: 10,
        effectiveWeightKg: 86,
        mode: 'bodyweight',
        hasBodyweightSnapshot: true,
        unit: 'kg',
        compact: true,
      }),
    ).toBe('+10 kg');
  });

  it('public/data/exercises-v1.json.gz ships baked bodyweightLoadPct, bodyweightMode, and biomechanicsNote on all bodyweight lifts', () => {
    const pushup = catalog.find((e) => e.id === 'push-up');
    expect(pushup?.bodyweightLoadPct).toBe(0.64);
    expect(pushup?.bodyweightMode).toBe('bodyweight');
    expect(pushup?.biomechanicsNote).toMatch(/Suprak/i);

    const assistedPullup = catalog.find((e) => e.id === 'assisted-pull-up');
    expect(assistedPullup?.bodyweightLoadPct).toBe(0.95);
    expect(assistedPullup?.bodyweightMode).toBe('assisted');

    const backExt = catalog.find((e) => e.id === 'back-extension');
    expect(backExt?.bodyweightLoadPct).toBe(0.6);
    expect(backExt?.bodyweightMode).toBe('bodyweight');

    const plateRaise = catalog.find((e) => e.id === 'plate-front-raise');
    expect(plateRaise?.bodyweightLoadPct).toBe(0);
    expect(plateRaise?.bodyweightMode).toBe('none');

    // Neck catalog coverage: bodyweight, isometric hold, bridge, and single-dumbbell total load
    const bwNeck = catalog.find((e) => e.id === 'lying-bodyweight-neck-flexion');
    expect(bwNeck?.primaryMuscle).toBe('neck');
    expect(bwNeck?.bodyweightLoadPct).toBe(0.08);
    expect(bwNeck?.bodyweightMode).toBe('bodyweight');

    const sideBwNeck = catalog.find((e) => e.id === 'side-lying-bodyweight-neck-flexion');
    expect(sideBwNeck?.eachSideDefault).toBe(true);
    expect(sideBwNeck?.bodyweightLoadPct).toBe(0.08);

    const neckBridge = catalog.find((e) => e.id === 'neck-bridge');
    expect(neckBridge?.hold).toBe(true);
    expect(neckBridge?.bodyweightLoadPct).toBe(0.55);

    const isoNeck = catalog.find((e) => e.id === 'isometric-neck-hold');
    expect(isoNeck?.hold).toBe(true);
    expect(isoNeck?.bodyweightLoadPct).toBe(0);
    expect(isoNeck?.bodyweightMode).toBe('none');

    const dbNeck = catalog.find((e) => e.id === 'lying-dumbbell-neck-flexion');
    expect(dbNeck?.dbLoadDefault).toBe('total');
    expect(dbNeck?.bodyweightMode).toBe('none');
  });
});
