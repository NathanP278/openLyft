import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  advanceRotation,
  getNextScheduledRoutine,
  rescheduleDay,
} from '@/lib/routines/schedule';
import { computeRoutineMuscleLoad } from '@/lib/routines/routine-muscle-map';
import {
  CALISTHENICS_LADDERS,
  STARTER_PROGRAMS,
  installStarterProgram,
} from '@/lib/routines/starters';
import { db } from '@/lib/db/openlyft-db';
import { RoutineSchema, UserSettingsSchema } from '@/lib/db/backup';
import { createDefaultUserSettings } from '@/lib/settings/modules';
import type { CatalogExercise } from '@/types/exercise';
import type { Routine } from '@/types/workout';
import type { UserSettings } from '@/types/settings';

function loadCatalogIds(): Set<string> {
  const gzPath = path.resolve(process.cwd(), 'public/data/exercises-v1.json.gz');
  const raw = zlib.gunzipSync(fs.readFileSync(gzPath)).toString('utf8');
  const items = JSON.parse(raw) as CatalogExercise[];
  return new Set(items.map((e) => e.id));
}

function makeRoutine(id: string, name: string): Routine {
  return {
    id,
    name,
    order: 0,
    slots: [],
    createdAt: 1,
    updatedAt: 1,
  };
}

describe('routine schedule & live muscle load', () => {
  beforeEach(async () => {
    await db.routines.clear();
    await db.routineFolders.clear();
    await db.userSettings.clear();
  });

  it('advances rotation queue guilt-free regardless of missed days and wraps modulo length', () => {
    const routines = [
      makeRoutine('rA', 'Push'),
      makeRoutine('rB', 'Pull'),
      makeRoutine('rC', 'Legs'),
    ];
    const settings: UserSettings = {
      ...createDefaultUserSettings(100),
      scheduleMode: 'rotation',
      rotationIds: ['rA', 'rB', 'rC'],
      rotationIndex: 0,
    };

    expect(getNextScheduledRoutine(settings, routines, '2026-12-11')?.id).toBe('rA');
    const afterA = advanceRotation(settings, 'rA');
    expect(afterA.rotationIndex).toBe(1);
    // Skipping a full week does not lose position or break the queue
    expect(getNextScheduledRoutine(afterA, routines, '2026-12-18')?.id).toBe('rB');

    const afterB = advanceRotation(afterA, 'rB');
    expect(afterB.rotationIndex).toBe(2);
    const afterC = advanceRotation(afterB, 'rC');
    expect(afterC.rotationIndex).toBe(0);
    expect(getNextScheduledRoutine(afterC, routines, '2026-12-25')?.id).toBe('rA');
  });

  it('supports explicit rest slots in rotation and preserves position on ad-hoc workouts', () => {
    const routines = [makeRoutine('rA', 'Upper'), makeRoutine('rB', 'Lower')];
    const settings: UserSettings = {
      ...createDefaultUserSettings(100),
      scheduleMode: 'rotation',
      rotationIds: ['rA', 'rest', 'rB'],
      rotationIndex: 0,
    };

    // Completing an ad-hoc workout not in the rotation keeps rotationIndex intact
    const afterAdHoc = advanceRotation(settings, 'freestyle-session');
    expect(afterAdHoc.rotationIndex).toBe(0);

    const afterA = advanceRotation(settings, 'rA');
    expect(afterA.rotationIndex).toBe(1);
    expect(getNextScheduledRoutine(afterA, routines, '2026-12-12')).toBeNull();

    const afterRest = advanceRotation(afterA, 'rest');
    expect(afterRest.rotationIndex).toBe(2);
    expect(getNextScheduledRoutine(afterRest, routines, '2026-12-13')?.id).toBe('rB');
  });

  it('resolves weekly schedules by UTC weekday and honors per-day rescheduleDay overrides', () => {
    const routines = [makeRoutine('rMon', 'Push'), makeRoutine('rWed', 'Pull')];
    // 2026-12-14 is a Monday, 2026-12-15 is a Tuesday, 2026-12-16 is a Wednesday
    const settings: UserSettings = {
      ...createDefaultUserSettings(100),
      scheduleMode: 'weekly',
      weeklyPlan: { mon: 'rMon', wed: 'rWed' },
      dayOverrides: {},
    };

    expect(getNextScheduledRoutine(settings, routines, '2026-12-14')?.id).toBe('rMon');
    expect(getNextScheduledRoutine(settings, routines, '2026-12-15')).toBeNull();
    expect(getNextScheduledRoutine(settings, routines, '2026-12-16')?.id).toBe('rWed');

    const restedMonday = rescheduleDay(settings, '2026-12-14', 'rest');
    expect(getNextScheduledRoutine(restedMonday, routines, '2026-12-14')).toBeNull();

    const swappedTuesday = rescheduleDay(restedMonday, '2026-12-15', 'rMon');
    expect(getNextScheduledRoutine(swappedTuesday, routines, '2026-12-15')?.id).toBe('rMon');
  });

  it('credits 1.0 primary and 0.4 secondary working sets while excluding warmups (slots and exercise-set shapes)', () => {
    const catalog = new Map<string, CatalogExercise>([
      [
        'barbell-bench-press',
        {
          id: 'barbell-bench-press',
          name: 'Barbell Bench Press',
          aliases: [],
          instructions: [],
          primaryMuscle: 'chest',
          secondaryMuscles: ['triceps', 'front-delts'],
          equipment: 'barbell',
        },
      ],
    ]);

    const routineWithSlots: Routine = {
      id: 'r1',
      name: 'Push',
      order: 0,
      slots: [
        {
          id: 's1',
          exerciseId: 'barbell-bench-press',
          nameSnapshot: 'Barbell Bench Press',
          sets: 3,
          warmupSets: 2,
        },
      ],
      createdAt: 1,
      updatedAt: 1,
    };

    const loadFromSlots = computeRoutineMuscleLoad(routineWithSlots, catalog);
    expect(loadFromSlots.chest).toBe(3);
    expect(loadFromSlots.triceps).toBeCloseTo(1.2);
    expect(loadFromSlots['front-delts']).toBeCloseTo(1.2);

    const workoutLike = {
      exercises: [
        {
          exerciseId: 'barbell-bench-press',
          sets: [
            { phase: 'warmup' as const },
            { phase: 'work' as const },
            { phase: 'work' as const },
            { phase: 'work' as const },
          ],
        },
      ],
    };

    const loadFromSets = computeRoutineMuscleLoad(workoutLike, catalog);
    expect(loadFromSets.chest).toBe(3);
    expect(loadFromSets.triceps).toBeCloseTo(1.2);
    expect(loadFromSets['front-delts']).toBeCloseTo(1.2);
  });

  it('validates all STARTER_PROGRAMS and CALISTHENICS_LADDERS slugs against the real exercise catalog', () => {
    const catalogIds = loadCatalogIds();
    expect(STARTER_PROGRAMS.length).toBeGreaterThanOrEqual(6);
    expect(CALISTHENICS_LADDERS.length).toBeGreaterThanOrEqual(8);

    for (const program of STARTER_PROGRAMS) {
      expect(program.routines.length).toBeGreaterThan(0);
      for (const routine of program.routines) {
        expect(routine.slots.length).toBeGreaterThan(0);
        for (const slot of routine.slots) {
          expect(catalogIds.has(slot.exerciseId), `Missing catalog slug ${slot.exerciseId} in ${program.id}`).toBe(true);
        }
      }
    }

    for (const ladder of CALISTHENICS_LADDERS) {
      expect(ladder.steps.length).toBeGreaterThanOrEqual(2);
      let prevStep = 0;
      for (const rung of ladder.steps) {
        expect(rung.step).toBeGreaterThan(prevStep);
        prevStep = rung.step;
        expect(catalogIds.has(rung.exerciseId), `Missing ladder slug ${rung.exerciseId} in ${ladder.id}`).toBe(true);
      }
    }
  });

  it('installs a starter program into Dexie with Zod-valid routines and updated schedule settings', async () => {
    const installed = await installStarterProgram('upper-lower-4d');
    expect(installed).toHaveLength(4);

    for (const routine of installed) {
      expect(() => RoutineSchema.parse(routine)).not.toThrow();
    }

    const storedRoutines = await db.routines.toArray();
    expect(storedRoutines).toHaveLength(4);

    const settings = await db.userSettings.get('active');
    expect(settings).toBeDefined();
    expect(() => UserSettingsSchema.parse(settings)).not.toThrow();
    expect(settings!.rotationIds).toEqual(installed.map((r) => r.id));
    expect(settings!.rotationIndex).toBe(0);
  });
});
