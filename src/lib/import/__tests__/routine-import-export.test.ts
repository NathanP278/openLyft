import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db/openlyft-db';
import {
  exportRoutineAsHevyText,
  exportRoutinesJson,
} from '@/lib/export/routine-export';
import { inspectImportInput } from '@/lib/import/commit-import';
import { clearRememberedMappings } from '@/lib/import/exercise-matcher';
import {
  commitRoutineImport,
  isOpenLyftRoutinesJson,
  isRoutineTemplateText,
  parseOpenLyftRoutinesJson,
  parseRoutineTemplateText,
} from '@/lib/import/routine-import';
import type { CatalogExercise } from '@/types/exercise';
import type { Routine, RoutineFolder } from '@/types/workout';

const CATALOG: CatalogExercise[] = [
  {
    id: 'barbell-bench-press',
    name: 'Barbell Bench Press',
    aliases: ['Bench Press (Barbell)'],
    instructions: [],
    primaryMuscle: 'chest',
    secondaryMuscles: ['triceps', 'front-delts'],
    equipment: 'barbell',
  },
  {
    id: 'barbell-row',
    name: 'Barbell Row',
    aliases: [],
    instructions: [],
    primaryMuscle: 'upper-back',
    secondaryMuscles: ['lats', 'biceps'],
    equipment: 'barbell',
  },
];

const CATALOG_MAP = new Map(CATALOG.map((c) => [c.id, c]));

const SAMPLE_FOLDER: RoutineFolder = {
  id: 'fld_orig_1',
  name: 'Push / Pull',
  order: 0,
  createdAt: 1000,
  updatedAt: 1000,
};

const SAMPLE_ROUTINE: Routine = {
  id: 'rtn_orig_1',
  name: 'Upper A',
  folderId: 'fld_orig_1',
  order: 0,
  note: 'Focus on controlled eccentrics',
  slots: [
    {
      id: 'slot_1',
      exerciseId: 'barbell-bench-press',
      nameSnapshot: 'Barbell Bench Press',
      sets: 4,
      warmupSets: 2,
      repsMin: 6,
      repsMax: 8,
      targetWeightKg: 85,
      targetRir: 2,
      restSec: 150,
      supersetGroupId: 'ss_1',
      supersetMode: 'superset',
      note: 'Pause on chest',
      setTargets: [
        { phase: 'warmup', targetWeightKg: 40, repsMin: 8, repsMax: 8, targetDurationSec: null },
        { phase: 'work', targetWeightKg: 85, repsMin: 6, repsMax: 8, targetDurationSec: null },
      ],
    },
    {
      id: 'slot_2',
      exerciseId: 'barbell-row',
      nameSnapshot: 'Barbell Row',
      sets: 3,
      warmupSets: 1,
      repsMin: 8,
      repsMax: 12,
      targetWeightKg: 70,
      targetRir: 1.5,
      restSec: 120,
      supersetGroupId: 'ss_1',
      supersetMode: 'superset',
    },
  ],
  createdAt: 1000,
  updatedAt: 1000,
};

describe('routine export & import (JSON & Hevy-style shareable text)', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    clearRememberedMappings();
  });

  it('round-trips routines with folders and full slot fidelity via openlyft-routines JSON', () => {
    const json = exportRoutinesJson([SAMPLE_ROUTINE], [SAMPLE_FOLDER]);
    expect(isOpenLyftRoutinesJson(json)).toBe(true);

    const parsed = parseOpenLyftRoutinesJson(json);
    expect(parsed.folders).toHaveLength(1);
    expect(parsed.folders[0].name).toBe('Push / Pull');
    expect(parsed.routines).toHaveLength(1);
    const r = parsed.routines[0];
    expect(r.name).toBe('Upper A');
    expect(r.note).toBe('Focus on controlled eccentrics');
    expect(r.slots).toHaveLength(2);
    expect(r.slots[0]).toMatchObject({
      sourceName: 'Barbell Bench Press',
      sets: 4,
      warmupSets: 2,
      repsMin: 6,
      repsMax: 8,
      targetWeightKg: 85,
      targetRir: 2,
      restSec: 150,
      supersetGroupId: 'ss_1',
    });
    expect(r.slots[0].setTargets).toEqual([
      { phase: 'warmup', targetWeightKg: 40, repsMin: 8, repsMax: 8, targetDurationSec: null },
      { phase: 'work', targetWeightKg: 85, repsMin: 6, repsMax: 8, targetDurationSec: null },
    ]);
  });

  it('round-trips Hevy-style shareable routine text and does NOT match dated logged Hevy workouts', () => {
    const text = exportRoutineAsHevyText(SAMPLE_ROUTINE, CATALOG_MAP, 'kg');
    expect(text).toContain('Upper A');
    expect(text).toContain('Barbell Bench Press');
    expect(text).toContain('4 × 6–8 reps');
    expect(isRoutineTemplateText(text)).toBe(true);

    const loggedHevyWorkout = [
      'Morning Push',
      '10 Dec 2026, 09:00',
      '',
      'Bench Press (Barbell)',
      'Set 1: 80 kg x 8',
      'Set 2: 80 kg x 8',
    ].join('\n');
    expect(isRoutineTemplateText(loggedHevyWorkout)).toBe(false);

    const parsed = parseRoutineTemplateText(text);
    expect(parsed.routines).toHaveLength(1);
    expect(parsed.routines[0].name).toBe('Upper A');
    expect(parsed.routines[0].slots).toHaveLength(2);
    expect(parsed.routines[0].slots[0].sets).toBe(4);
    expect(parsed.routines[0].slots[0].repsMin).toBe(6);
    expect(parsed.routines[0].slots[0].repsMax).toBe(8);
    expect(parsed.routines[0].slots[0].warmupSets).toBe(2);
    expect(parsed.routines[0].slots[0].targetWeightKg).toBe(85);
    expect(parsed.routines[0].slots[0].targetRir).toBe(2);
    expect(parsed.routines[0].slots[0].restSec).toBe(150);
    expect(parsed.routines[0].slots[0].supersetGroupId).toBeTruthy();
    expect(parsed.routines[0].slots[0].supersetGroupId).toBe(
      parsed.routines[0].slots[1].supersetGroupId,
    );
  });

  it('merges folders case-insensitively, assigns fresh routine IDs, and incrementally deduplicates colliding names', async () => {
    await db.routineFolders.put(SAMPLE_FOLDER);
    await db.routines.put(SAMPLE_ROUTINE);

    const incomingJson = exportRoutinesJson(
      [{ ...SAMPLE_ROUTINE, folderId: 'fld_incoming' }],
      [{ ...SAMPLE_FOLDER, id: 'fld_incoming', name: 'push / pull' }],
    );

    const inspected = inspectImportInput(
      { fileName: 'routines.json', text: incomingJson },
      CATALOG,
    );
    expect(inspected.kind).toBe('routine');
    if (inspected.kind !== 'routine') return;

    const first = await commitRoutineImport(inspected.preview, {}, CATALOG);
    expect(first.importedRoutines).toBe(1);
    expect(first.mergedFolders).toBe(1);
    expect(first.createdFolders).toBe(0);

    const second = await commitRoutineImport(inspected.preview, {}, CATALOG);
    expect(second.importedRoutines).toBe(1);

    const folders = await db.routineFolders.toArray();
    expect(folders).toHaveLength(1);
    expect(folders[0].id).toBe('fld_orig_1');

    const routines = await db.routines.toArray();
    expect(routines).toHaveLength(3);
    expect(routines.sort((a, b) => a.order - b.order).map((r) => r.name)).toEqual([
      'Upper A',
      'Upper A (Imported)',
      'Upper A (Imported 2)',
    ]);
    // Every imported routine has a fresh unique ID and reuses the existing folderId
    expect(new Set(routines.map((r) => r.id)).size).toBe(3);
    expect(routines.every((r) => r.folderId === 'fld_orig_1')).toBe(true);
  });

  it('parses bulleted inline routine lines without overwriting Exercise 1 and accurately counts mergedFolders', async () => {
    const bulletedText = [
      'Push Express',
      '- Barbell Bench Press - 4x8 @ 80kg, Rest 90s',
      '- Dumbbell Row - 3x10',
    ].join('\n');
    expect(isRoutineTemplateText(bulletedText)).toBe(true);
    const parsed = parseRoutineTemplateText(bulletedText);
    expect(parsed.routines).toHaveLength(1);
    expect(parsed.routines[0].slots).toHaveLength(2);
    expect(parsed.routines[0].slots[0].sourceName).toBe('Barbell Bench Press');
    expect(parsed.routines[0].slots[0].sets).toBe(4);
    expect(parsed.routines[0].slots[0].restSec).toBe(90);
    expect(parsed.routines[0].slots[1].sourceName).toBe('Dumbbell Row');
    expect(parsed.routines[0].slots[1].sets).toBe(3);

    // Sets-only routine text also round-trips cleanly
    const setsOnlyText = exportRoutineAsHevyText(
      {
        ...SAMPLE_ROUTINE,
        slots: [{ id: 's_only', exerciseId: 'barbell-bench-press', nameSnapshot: 'Barbell Bench Press', sets: 5 }],
      },
      CATALOG_MAP,
      'kg',
    );
    expect(isRoutineTemplateText(setsOnlyText)).toBe(true);

    // Two routines referencing a brand-new folder must report createdFolders=1, mergedFolders=0
    const twoNewJson = exportRoutinesJson(
      [
        { ...SAMPLE_ROUTINE, id: 'r_a', name: 'Push A', folderId: 'fld_new' },
        { ...SAMPLE_ROUTINE, id: 'r_b', name: 'Push B', folderId: 'fld_new' },
      ],
      [{ id: 'fld_new', name: 'Brand New Split', order: 0, createdAt: 1, updatedAt: 1 }],
    );
    const inspected = inspectImportInput({ fileName: 'two.json', text: twoNewJson }, CATALOG);
    expect(inspected.kind).toBe('routine');
    if (inspected.kind !== 'routine') return;
    const res = await commitRoutineImport(inspected.preview, {}, CATALOG);
    expect(res.createdFolders).toBe(1);
    expect(res.mergedFolders).toBe(0);
  });
});
