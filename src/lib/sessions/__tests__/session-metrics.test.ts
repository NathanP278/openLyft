import { describe, expect, it } from 'vitest';
import {
  buildExercisePreviewRows,
  buildRoutineFromSession,
  buildSessionPrMaps,
  computeSessionVolumeDelta,
} from '@/lib/sessions/session-metrics';
import type { CatalogExercise } from '@/types/exercise';
import type { WorkoutSession } from '@/types/workout';

function makeSession(overrides: Partial<WorkoutSession> = {}): WorkoutSession {
  return {
    id: 'w1',
    date: '2026-12-01',
    name: 'Upper A',
    startedAt: 1_700_000_000_000,
    finishedAt: 1_700_000_003_600,
    durationSec: 3600,
    pausedSec: 0,
    exercises: [],
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_003_600,
    ...overrides,
  };
}

describe('computeSessionVolumeDelta', () => {
  it('compares against the most recent earlier session matching routineId and computes rounded percentage delta', () => {
    const prevOlder = makeSession({
      id: 'w-old',
      date: '2026-11-20',
      finishedAt: 100,
      routineId: 'rtn-push',
      name: 'Push Day (Old Name)',
      exercises: [
        {
          id: 'e0',
          exerciseId: 'bench',
          nameSnapshot: 'Bench',
          sets: [{ id: 's0', phase: 'work', type: 'normal', weightKg: 50, reps: 10, done: true }], // 500 kg
        },
      ],
    });
    const prevRecent = makeSession({
      id: 'w-prev',
      date: '2026-12-01',
      finishedAt: 200,
      routineId: 'rtn-push',
      name: 'Push Day Renamed',
      exercises: [
        {
          id: 'e1',
          exerciseId: 'bench',
          nameSnapshot: 'Bench',
          sets: [{ id: 's1', phase: 'work', type: 'normal', weightKg: 100, reps: 10, done: true }], // 1000 kg
        },
      ],
    });
    const current = makeSession({
      id: 'w-cur',
      date: '2026-12-08',
      finishedAt: 300,
      routineId: 'rtn-push',
      name: 'Push Day',
      exercises: [
        {
          id: 'e2',
          exerciseId: 'bench',
          nameSnapshot: 'Bench',
          sets: [{ id: 's2', phase: 'work', type: 'normal', weightKg: 110, reps: 10, done: true }], // 1100 kg
        },
      ],
    });
    const future = makeSession({
      id: 'w-future',
      date: '2026-12-15',
      finishedAt: 400,
      routineId: 'rtn-push',
      name: 'Push Day',
      exercises: [
        {
          id: 'e3',
          exerciseId: 'bench',
          nameSnapshot: 'Bench',
          sets: [{ id: 's3', phase: 'work', type: 'normal', weightKg: 200, reps: 10, done: true }],
        },
      ],
    });

    const delta = computeSessionVolumeDelta(current, [prevOlder, future, prevRecent, current]);
    expect(delta).toEqual({ pct: 10, previousDate: '2026-12-01' });
  });

  it('matches normalized name when routineId is null or empty', () => {
    const prev = makeSession({
      id: 'w-free-1',
      date: '2026-12-02',
      finishedAt: 100,
      routineId: null,
      name: '  Pull   Day ',
      exercises: [
        {
          id: 'e1',
          exerciseId: 'row',
          nameSnapshot: 'Row',
          sets: [{ id: 's1', phase: 'work', type: 'normal', weightKg: 100, reps: 10, done: true }], // 1000
        },
      ],
    });
    const cur = makeSession({
      id: 'w-free-2',
      date: '2026-12-09',
      finishedAt: 200,
      routineId: null,
      name: 'pull   day',
      exercises: [
        {
          id: 'e2',
          exerciseId: 'row',
          nameSnapshot: 'Row',
          sets: [{ id: 's2', phase: 'work', type: 'normal', weightKg: 90, reps: 10, done: true }], // 900
        },
      ],
    });

    expect(computeSessionVolumeDelta(cur, [prev, cur])).toEqual({
      pct: -10,
      previousDate: '2026-12-02',
    });
  });

  it('returns null when prior comparable session has 0 kg working volume (never Infinity or NaN)', () => {
    const prevZero = makeSession({
      id: 'w-zero',
      date: '2026-12-01',
      finishedAt: 100,
      routineId: 'rtn-core',
      name: 'Core',
      exercises: [
        {
          id: 'e1',
          exerciseId: 'plank',
          nameSnapshot: 'Plank',
          sets: [{ id: 's1', phase: 'work', type: 'normal', durationSec: 60, done: true }], // 0 kg volume
        },
      ],
    });
    const cur = makeSession({
      id: 'w-weighted',
      date: '2026-12-05',
      finishedAt: 200,
      routineId: 'rtn-core',
      name: 'Core',
      exercises: [
        {
          id: 'e2',
          exerciseId: 'cable-crunch',
          nameSnapshot: 'Cable Crunch',
          sets: [{ id: 's2', phase: 'work', type: 'normal', weightKg: 40, reps: 15, done: true }],
        },
      ],
    });

    expect(computeSessionVolumeDelta(cur, [prevZero, cur])).toBeNull();
    expect(computeSessionVolumeDelta(prevZero, [prevZero])).toBeNull();
  });
});

describe('buildSessionPrMaps', () => {
  it('records weight, volume, and e1rm PR flags per set across all sessions', () => {
    const s1 = makeSession({
      id: 'w1',
      date: '2026-12-01',
      finishedAt: 100,
      exercises: [
        {
          id: 'e1',
          exerciseId: 'bench',
          nameSnapshot: 'Bench',
          sets: [{ id: 's1-1', phase: 'work', type: 'normal', weightKg: 100, reps: 5, done: true }], // w=100, vol=500, e1rm=116.67
        },
      ],
    });
    const s2 = makeSession({
      id: 'w2',
      date: '2026-12-05',
      finishedAt: 200,
      exercises: [
        {
          id: 'e2',
          exerciseId: 'bench',
          nameSnapshot: 'Bench',
          sets: [
            { id: 's2-heavy', phase: 'work', type: 'normal', weightKg: 105, reps: 5, done: true }, // w=105 (W PR), vol=525, e1rm=122.5 (1RM PR)
            { id: 's2-vol', phase: 'work', type: 'normal', weightKg: 80, reps: 10, done: true }, // w=80, vol=800 (Vol PR), e1rm=106.67
          ],
        },
      ],
    });

    const maps = buildSessionPrMaps([s1, s2]);
    const sum1 = maps.get('w1');
    expect(sum1?.count ?? 0).toBe(0);

    const sum2 = maps.get('w2');
    expect(sum2).toBeDefined();
    expect(sum2!.count).toBe(2);
    expect(sum2!.exerciseIdsWithPr.has('bench')).toBe(true);
    expect(sum2!.bySetId.get('s2-heavy')).toEqual({ weight: true, volume: false, e1rm: true });
    expect(sum2!.bySetId.get('s2-vol')).toEqual({ weight: false, volume: true, e1rm: false });
  });
});

describe('buildExercisePreviewRows', () => {
  it('returns artSlug, workingSets, bestSetLabel, superset metadata, and hasPr', () => {
    const catalogById = new Map<string, CatalogExercise>([
      [
        'bench',
        {
          id: 'bench',
          name: 'Barbell Bench Press',
          aliases: [],
          artSlug: 'barbell-bench-press',
          instructions: [],
          primaryMuscle: 'chest',
          secondaryMuscles: ['triceps'],
          equipment: 'barbell',
        },
      ],
      [
        'plank',
        {
          id: 'plank',
          name: 'Plank',
          aliases: [],
          artSlug: 'plank',
          instructions: [],
          primaryMuscle: 'abs',
          secondaryMuscles: [],
          equipment: 'bodyweight',
          hold: true,
        },
      ],
    ]);

    const session = makeSession({
      id: 'w-prev-test',
      exercises: [
        {
          id: 'ex-1',
          exerciseId: 'bench',
          nameSnapshot: 'Barbell Bench Press',
          supersetGroupId: 'ss-1',
          supersetMode: 'superset',
          sets: [
            { id: 'w-warm', phase: 'warmup', type: 'normal', weightKg: 40, reps: 10, done: true },
            { id: 'w-1', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: true },
            { id: 'w-2', phase: 'work', type: 'normal', weightKg: 90, reps: 8, done: true },
            { id: 'w-3', phase: 'work', type: 'normal', weightKg: 90, reps: 6, done: false },
          ],
        },
        {
          id: 'ex-2',
          exerciseId: 'plank',
          nameSnapshot: 'Plank',
          sets: [{ id: 'p-1', phase: 'work', type: 'normal', durationSec: 75, done: true }],
        },
      ],
    });

    const prSummary = {
      bySetId: new Map([['w-2', { weight: true, volume: false, e1rm: true }]]),
      count: 1,
      exerciseIdsWithPr: new Set(['bench']),
    };

    const rows = buildExercisePreviewRows(session, catalogById, 'kg', prSummary);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({
      exerciseId: 'bench',
      name: 'Barbell Bench Press',
      artSlug: 'barbell-bench-press',
      workingSets: 2,
      bestSetLabel: '90 kg × 8',
      supersetGroupId: 'ss-1',
      supersetMode: 'superset',
      hasPr: true,
    });
    expect(rows[1]).toEqual({
      exerciseId: 'plank',
      name: 'Plank',
      artSlug: 'plank',
      workingSets: 1,
      bestSetLabel: '75s',
      supersetGroupId: null,
      supersetMode: null,
      hasPr: false,
    });
  });

  it('formats dbLoadSnapshot=each with ea suffix, weighted timed holds with load, and empty unilateral sets as —', () => {
    const catalogById = new Map<string, CatalogExercise>([
      [
        'db-press',
        {
          id: 'db-press',
          name: 'Dumbbell Press',
          aliases: [],
          instructions: [],
          primaryMuscle: 'chest',
          secondaryMuscles: [],
          equipment: 'dumbbell',
        },
      ],
      [
        'farmers-carry',
        {
          id: 'farmers-carry',
          name: 'Farmers Carry',
          aliases: [],
          instructions: [],
          primaryMuscle: 'forearm',
          secondaryMuscles: [],
          equipment: 'dumbbell',
          hold: true,
        },
      ],
    ]);

    const session = makeSession({
      id: 'w-fmt-edge',
      bodyWeightKgSnapshot: 80,
      exercises: [
        {
          id: 'ex-db',
          exerciseId: 'db-press',
          nameSnapshot: 'Dumbbell Press',
          dbLoadSnapshot: 'each',
          sets: [
            { id: 'db-1', phase: 'work', type: 'normal', weightKg: 17.5, reps: 10, done: true },
            { id: 'db-2', phase: 'work', type: 'normal', weightKg: 20, reps: 10, done: true },
          ],
        },
        {
          id: 'ex-carry',
          exerciseId: 'farmers-carry',
          nameSnapshot: 'Farmers Carry',
          dbLoadSnapshot: 'each',
          sets: [
            { id: 'fc-1', phase: 'work', type: 'normal', weightKg: 25, reps: null, durationSec: 45, done: true },
          ],
        },
        {
          id: 'ex-plate-hold',
          exerciseId: 'plate-hold',
          nameSnapshot: 'Plate Hold',
          sets: [
            { id: 'ph-1', phase: 'work', type: 'normal', weightKg: 40, reps: null, durationSec: 60, done: true },
          ],
        },
        {
          id: 'ex-bw-hold',
          exerciseId: 'weighted-plank',
          nameSnapshot: 'Weighted Plank',
          bodyweightModeSnapshot: 'bodyweight',
          bodyweightLoadPctSnapshot: 0.65,
          sets: [
            { id: 'bwh-1', phase: 'work', type: 'normal', weightKg: 10, reps: null, durationSec: 60, done: true },
          ],
        },
        {
          id: 'ex-uni-empty',
          exerciseId: 'uni-row',
          nameSnapshot: 'Single-Arm Row',
          sets: [
            {
              id: 'ue-1',
              phase: 'work',
              type: 'normal',
              done: true,
              sides: {
                L: { weightKg: null, reps: null, done: false },
                R: { weightKg: null, reps: null, done: false },
              },
            },
          ],
        },
      ],
    });

    const rows = buildExercisePreviewRows(session, catalogById, 'kg');
    expect(rows[0].bestSetLabel).toBe('20 kg ea × 10');
    expect(rows[1].bestSetLabel).toBe('25 kg ea × 45s');
    expect(rows[2].bestSetLabel).toBe('40 kg × 60s');
    expect(rows[3].bestSetLabel).toBe('+10 kg (~62 kg) × 60s');
    expect(rows[4].bestSetLabel).toBe('—');
  });
});

describe('buildRoutineFromSession', () => {
  it('preserves per-set phase and type in slot.setTargets and coalesces swapped exercises', () => {
    const session = makeSession({
      id: 'w-save',
      name: 'Pull Hypertrophy',
      note: 'Controlled eccentric',
      exercises: [
        {
          id: 'ex-1',
          exerciseId: 'lat-pulldown',
          nameSnapshot: 'Lat Pulldown',
          supersetGroupId: 'ss-a',
          supersetMode: 'superset',
          note: 'Wide grip',
          sets: [
            { id: 's1', phase: 'warmup', type: 'failure', weightKg: 35, reps: 12, done: true },
            { id: 's2', phase: 'work', type: 'normal', weightKg: 60, reps: 10, done: true, restSecOverride: 120 },
            { id: 's3', phase: 'work', type: 'drop', weightKg: 60, reps: 8, done: true },
            { id: 's4', phase: 'work', type: 'restPause', weightKg: 55, reps: 12, done: true },
          ],
        },
        {
          id: 'ex-2a',
          exerciseId: 'old-curl',
          nameSnapshot: 'Old Curl',
          sets: [{ id: 's5', phase: 'work', type: 'normal', weightKg: 14, reps: 10, done: true }],
        },
        {
          id: 'ex-2b',
          exerciseId: 'hammer-curl',
          nameSnapshot: 'Hammer Curl',
          swappedFrom: 'old-curl',
          sets: [{ id: 's6', phase: 'work', type: 'failure', weightKg: 16, reps: 9, done: true }],
        },
      ],
    });

    const routine = buildRoutineFromSession(session, { order: 3, defaultRestSec: 90, now: 123456 });
    expect(routine.name).toBe('Pull Hypertrophy');
    expect(routine.order).toBe(3);
    expect(routine.note).toBe('Controlled eccentric');
    expect(routine.createdAt).toBe(123456);
    expect(routine.slots).toHaveLength(2);

    const slot0 = routine.slots[0];
    expect(slot0.exerciseId).toBe('lat-pulldown');
    expect(slot0.warmupSets).toBe(1);
    expect(slot0.sets).toBe(3);
    expect(slot0.restSec).toBe(120);
    expect(slot0.supersetGroupId).toBe('ss-a');
    expect(slot0.supersetMode).toBe('superset');
    expect(slot0.setTargets).toEqual([
      { phase: 'warmup', type: 'normal', targetWeightKg: 35, repsMin: 12, repsMax: 12, targetDurationSec: null },
      { phase: 'work', type: 'normal', targetWeightKg: 60, repsMin: 10, repsMax: 10, targetDurationSec: null },
      { phase: 'work', type: 'drop', targetWeightKg: 60, repsMin: 8, repsMax: 8, targetDurationSec: null },
      { phase: 'work', type: 'restPause', targetWeightKg: 55, repsMin: 12, repsMax: 12, targetDurationSec: null },
    ]);

    const slot1 = routine.slots[1];
    expect(slot1.exerciseId).toBe('hammer-curl');
    expect(slot1.sets).toBe(2);
    expect(slot1.targetWeightKg).toBe(16);
    expect(slot1.setTargets).toHaveLength(2);
    expect(slot1.setTargets?.[0]).toMatchObject({ type: 'normal', targetWeightKg: null });
    expect(slot1.setTargets?.[1]).toMatchObject({ type: 'failure', targetWeightKg: 16 });
  });

  it('nulls swapped-out unilateral weights and guarantees at least 1 working setTarget for warmup-only exercises', () => {
    const session = makeSession({
      id: 'w-swap-warmup',
      name: 'Swap & Warmup Guard',
      exercises: [
        {
          id: 'ex-swap-a',
          exerciseId: 'barbell-row',
          nameSnapshot: 'Barbell Row',
          sets: [{ id: 'sw-1', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: true }],
        },
        {
          id: 'ex-swap-b',
          exerciseId: 'cable-row',
          nameSnapshot: 'Cable Row',
          swappedFrom: 'barbell-row',
          sets: [{ id: 'sw-2', phase: 'work', type: 'normal', weightKg: null, reps: 10, done: false }],
        },
        {
          id: 'ex-warmup-only',
          exerciseId: 'bench',
          nameSnapshot: 'Bench Press',
          sets: [
            { id: 'wu-1', phase: 'warmup', type: 'normal', weightKg: 40, reps: 10, done: true },
          ],
        },
      ],
    });

    const routine = buildRoutineFromSession(session, { order: 0, defaultRestSec: 90, now: 555 });
    expect(routine.slots).toHaveLength(2);

    // Swapped slot must never inherit barbell-row's 80 kg
    expect(routine.slots[0].exerciseId).toBe('cable-row');
    expect(routine.slots[0].targetWeightKg).toBeNull();
    expect(routine.slots[0].setTargets?.every((t) => t.targetWeightKg === null)).toBe(true);

    // Warmup-only slot must have sets: 1 AND a working target in setTargets
    const warmupSlot = routine.slots[1];
    expect(warmupSlot.warmupSets).toBe(1);
    expect(warmupSlot.sets).toBe(1);
    expect(warmupSlot.setTargets).toEqual([
      { phase: 'warmup', type: 'normal', targetWeightKg: 40, repsMin: 10, repsMax: 10, targetDurationSec: null },
      { phase: 'work', type: 'normal', targetWeightKg: null, repsMin: 8, repsMax: 12, targetDurationSec: null },
    ]);
  });

  it('never labels non-bodyweight equipment (band/other) as BW when logged without external weight', () => {
    const neckCatalog = new Map<string, CatalogExercise>([
      [
        'band-neck-extension',
        {
          id: 'band-neck-extension',
          name: 'Band Neck Extension',
          aliases: [],
          instructions: [],
          primaryMuscle: 'neck',
          secondaryMuscles: ['trapezius'],
          equipment: 'band',
        },
      ],
      [
        'lying-plate-neck-flexion',
        {
          id: 'lying-plate-neck-flexion',
          name: 'Lying Plate Neck Flexion',
          aliases: [],
          instructions: [],
          primaryMuscle: 'neck',
          secondaryMuscles: [],
          equipment: 'other',
        },
      ],
      [
        'lying-bodyweight-neck-flexion',
        {
          id: 'lying-bodyweight-neck-flexion',
          name: 'Lying Bodyweight Neck Flexion',
          aliases: [],
          instructions: [],
          primaryMuscle: 'neck',
          secondaryMuscles: [],
          equipment: 'bodyweight',
        },
      ],
    ]);

    const session = makeSession({
      id: 's-neck-fmt',
      exercises: [
        {
          id: 'e-band',
          exerciseId: 'band-neck-extension',
          nameSnapshot: 'Band Neck Extension',
          sets: [{ id: 'sb1', phase: 'work', type: 'normal', weightKg: null, reps: 15, done: true }],
        },
        {
          id: 'e-plate',
          exerciseId: 'lying-plate-neck-flexion',
          nameSnapshot: 'Lying Plate Neck Flexion',
          sets: [{ id: 'sp1', phase: 'work', type: 'normal', weightKg: 0, reps: 12, done: true }],
        },
        {
          id: 'e-bw',
          exerciseId: 'lying-bodyweight-neck-flexion',
          nameSnapshot: 'Lying Bodyweight Neck Flexion',
          sets: [{ id: 'sbw1', phase: 'work', type: 'normal', weightKg: null, reps: 20, done: true }],
        },
      ],
    });

    const rows = buildExercisePreviewRows(session, neckCatalog, 'kg');
    expect(rows[0].bestSetLabel).toBe('15 reps');
    expect(rows[1].bestSetLabel).toBe('12 reps');
    expect(rows[2].bestSetLabel).toBe('BW × 20');
  });
});
