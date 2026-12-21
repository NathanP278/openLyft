import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db/openlyft-db';
import {
  exportFitNotesCsv,
  exportHevyCsv,
  exportStrongCsv,
} from '@/lib/export/app-exporters';
import { exportWorkoutsCsv } from '@/lib/export/csv-export';
import {
  commitImportPreview,
  detectAndParseImport,
  isDuplicateImportedWorkout,
} from '@/lib/import/commit-import';
import { clearRememberedMappings } from '@/lib/import/exercise-matcher';
import type { CatalogExercise } from '@/types/exercise';
import type { WorkoutSession } from '@/types/workout';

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
    id: 'dumbbell-row',
    name: 'Dumbbell Row',
    aliases: [],
    instructions: [],
    primaryMuscle: 'lats',
    secondaryMuscles: ['biceps'],
    equipment: 'dumbbell',
  },
  {
    id: 'barbell-squat',
    name: 'Barbell Squat',
    aliases: [],
    instructions: [],
    primaryMuscle: 'quadriceps',
    secondaryMuscles: ['gluteal'],
    equipment: 'barbell',
  },
];

const CATALOG_MAP = new Map(CATALOG.map((c) => [c.id, c]));

function makeComplexSession(): WorkoutSession {
  return {
    id: 'wrk_complex_1',
    date: '2026-12-10',
    startedAt: new Date(2026, 11, 10, 9, 0, 0).getTime(),
    finishedAt: new Date(2026, 11, 10, 9, 55, 0).getTime(),
    durationSec: 3300,
    pausedSec: 0,
    name: 'Upper Power',
    note: 'Great pump',
    exercises: [
      {
        id: 'ex_1',
        exerciseId: 'barbell-bench-press',
        nameSnapshot: 'Barbell Bench Press',
        supersetGroupId: 'ss_alpha',
        supersetMode: 'superset',
        note: 'Paused reps',
        sets: [
          { id: 's1', phase: 'warmup', type: 'normal', weightKg: 60, reps: 8, done: true },
          {
            id: 's2',
            phase: 'work',
            type: 'normal',
            weightKg: 82.5,
            reps: 6,
            partialReps: 2,
            done: true,
            rir: 1.5,
            drops: [{ weightKg: 65, reps: 8 }],
          },
          { id: 's3', phase: 'work', type: 'failure', weightKg: 75, reps: 10, done: true, rir: 0 },
        ],
      },
      {
        id: 'ex_2',
        exerciseId: 'dumbbell-row',
        nameSnapshot: 'Dumbbell Row',
        supersetGroupId: 'ss_alpha',
        supersetMode: 'superset',
        sets: [
          {
            id: 's4',
            phase: 'work',
            type: 'normal',
            weightKg: 32.5,
            reps: 10,
            done: true,
            sides: {
              L: { weightKg: 32.5, reps: 10, rir: 2, done: true },
              R: { weightKg: 32.5, reps: 10, rir: 1.5, done: true },
            },
          },
        ],
      },
    ],
    createdAt: 1000,
    updatedAt: 2000,
  };
}

describe('two-way workout CSV exporters & tolerant round-trip dedup', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    clearRememberedMappings();
  });

  it('emits exact Hevy, Strong, and FitNotes CSV headers for kg and lb', () => {
    const s = makeComplexSession();

    const hevyKg = exportHevyCsv([s], 'kg').split('\r\n');
    expect(hevyKg[0]).toBe(
      'title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_kg,reps,distance_km,duration_seconds,rpe',
    );
    expect(hevyKg.some((line) => line.includes(',warmup,'))).toBe(true);
    expect(hevyKg.some((line) => line.includes(',dropset,'))).toBe(true);
    expect(hevyKg.some((line) => line.includes(',failure,'))).toBe(true);

    const hevyLb = exportHevyCsv([s], 'lb').split('\r\n');
    expect(hevyLb[0]).toBe(
      'title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_lbs,reps,distance_miles,duration_seconds,rpe',
    );

    const strongKg = exportStrongCsv([s], 'kg').split('\r\n');
    expect(strongKg[0]).toBe(
      'Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE',
    );
    expect(strongKg.some((line) => line.includes(',W,'))).toBe(true);
    expect(strongKg.some((line) => line.includes(',D,'))).toBe(true);
    expect(strongKg.some((line) => line.includes(',F,'))).toBe(true);

    const fitNotesKg = exportFitNotesCsv([s], 'kg', CATALOG_MAP).split('\r\n');
    expect(fitNotesKg[0]).toBe(
      'Date,Exercise,Category,Weight (kgs),Reps,Distance,Distance Unit,Time,Comment',
    );
    expect(fitNotesKg[1]).toContain(',Chest,');

    const fitNotesLb = exportFitNotesCsv([s], 'lb', CATALOG_MAP).split('\r\n');
    expect(fitNotesLb[0]).toBe(
      'Date,Exercise,Category,Weight (lbs),Reps,Distance,Distance Unit,Time,Comment',
    );
  });

  it('neutralizes CSV formula injection (=, +, -, @) in all three exporters', () => {
    const malicious: WorkoutSession = {
      ...makeComplexSession(),
      name: '=HYPERLINK("https://evil.test","Click")',
      note: '+SUM(A1:A5)',
      exercises: [
        {
          id: 'ex_bad',
          exerciseId: 'barbell-bench-press',
          nameSnapshot: '@CMD("calc")',
          note: '-2+3',
          sets: [{ id: 's1', phase: 'work', type: 'normal', weightKg: 80, reps: 5, done: true, note: '=1+1' }],
        },
      ],
    };

    for (const csv of [
      exportHevyCsv([malicious], 'kg'),
      exportStrongCsv([malicious], 'kg'),
      exportFitNotesCsv([malicious], 'kg', CATALOG_MAP),
    ]) {
      expect(csv).not.toMatch(/(?:^|,|\r\n)"?[=+\-@]/);
      expect(csv).toContain("'@CMD");
    }
  });

  it('round-trips Hevy, Strong, OpenLyft, and FitNotes exports in kg AND lb with 0 duplicates (including unilateral sides, drops[], and two same-day FitNotes workouts)', async () => {
    const session1 = makeComplexSession();
    const session2SameDay: WorkoutSession = {
      id: 'wrk_complex_2',
      date: '2026-12-10',
      startedAt: new Date(2026, 11, 10, 18, 0, 0).getTime(),
      finishedAt: new Date(2026, 11, 10, 18, 45, 0).getTime(),
      durationSec: 2700,
      pausedSec: 0,
      name: 'Evening Legs',
      exercises: [
        {
          id: 'ex_leg',
          exerciseId: 'barbell-squat',
          nameSnapshot: 'Barbell Squat',
          sets: [
            { id: 'sq1', phase: 'work', type: 'normal', weightKg: 120, reps: 5, done: true },
            { id: 'sq2', phase: 'work', type: 'normal', weightKg: 120, reps: 5, done: true },
          ],
        },
      ],
      createdAt: 3000,
      updatedAt: 4000,
    };

    await db.workouts.bulkPut([session1, session2SameDay]);

    const roundTrips: Array<{ label: string; fileName: string; csv: string }> = [
      { label: 'hevy-kg', fileName: 'hevy-kg.csv', csv: exportHevyCsv([session1], 'kg') },
      { label: 'hevy-lb', fileName: 'hevy-lb.csv', csv: exportHevyCsv([session1], 'lb') },
      { label: 'strong-kg', fileName: 'strong-kg.csv', csv: exportStrongCsv([session1], 'kg') },
      { label: 'strong-lb', fileName: 'strong_lbs.csv', csv: exportStrongCsv([session1], 'lb') },
      { label: 'openlyft-kg', fileName: 'openlyft-kg.csv', csv: exportWorkoutsCsv([session1], 'kg') },
      { label: 'openlyft-lb', fileName: 'openlyft-lb.csv', csv: exportWorkoutsCsv([session1], 'lb') },
      {
        label: 'fitnotes-kg-two-sessions',
        fileName: 'fitnotes-kg.csv',
        csv: exportFitNotesCsv([session1, session2SameDay], 'kg', CATALOG_MAP),
      },
      {
        label: 'fitnotes-lb-two-sessions',
        fileName: 'fitnotes-lb.csv',
        csv: exportFitNotesCsv([session1, session2SameDay], 'lb', CATALOG_MAP),
      },
    ];

    for (const rt of roundTrips) {
      const preview = detectAndParseImport({ fileName: rt.fileName, text: rt.csv }, CATALOG);
      expect(preview.workouts.length, rt.label).toBeGreaterThanOrEqual(1);
      expect(
        isDuplicateImportedWorkout(preview.workouts[0], [session1, session2SameDay], preview.format),
        `direct duplicate helper for ${rt.label}`,
      ).toBe(true);

      const res = await commitImportPreview(preview, {}, CATALOG);
      expect(res.importedWorkouts, `importedWorkouts for ${rt.label}`).toBe(0);
      expect(res.skippedDuplicates, `skippedDuplicates for ${rt.label}`).toBeGreaterThanOrEqual(1);
    }

    // Total stored sessions remains exactly 2
    expect(await db.workouts.count()).toBe(2);
  });

  it('does NOT falsely skip two distinct same-day OpenLyft CSV workouts with same exercise count, and round-trips pasted/renamed Strong lb CSV without 2.2x corruption', async () => {
    const s1 = makeComplexSession();
    const s2: WorkoutSession = {
      id: 'wrk_distinct_2',
      date: '2026-12-10',
      startedAt: new Date(2026, 11, 10, 18, 0, 0).getTime(),
      finishedAt: new Date(2026, 11, 10, 18, 45, 0).getTime(),
      durationSec: 2700,
      pausedSec: 0,
      name: 'Evening Lower',
      exercises: [
        {
          id: 'ex_l1',
          exerciseId: 'barbell-squat',
          nameSnapshot: 'Barbell Squat',
          sets: [{ id: 'sq_1', phase: 'work', type: 'normal', weightKg: 140, reps: 5, done: true }],
        },
        {
          id: 'ex_l2',
          exerciseId: 'dumbbell-row',
          nameSnapshot: 'Dumbbell Row',
          sets: [{ id: 'rw_1', phase: 'work', type: 'normal', weightKg: 25, reps: 15, done: true }],
        },
      ],
      createdAt: 3000,
      updatedAt: 4000,
    };

    // Export both distinct same-day workouts to OpenLyft CSV and import into EMPTY DB -> must import BOTH!
    const olCsv = exportWorkoutsCsv([s1, s2], 'kg');
    const olPreview = detectAndParseImport({ fileName: 'openlyft.csv', text: olCsv }, CATALOG);
    expect(olPreview.workouts).toHaveLength(2);
    const olRes = await commitImportPreview(olPreview, {}, CATALOG);
    expect(olRes.importedWorkouts).toBe(2);
    expect(olRes.skippedDuplicates).toBe(0);

    // Export Strong lb CSV and re-import as pasted.txt (no filename hint) -> must keep exact kg weights and skip duplicate
    const strongLbCsv = exportStrongCsv([s1], 'lb');
    const pastedPreview = detectAndParseImport({ fileName: 'pasted.txt', text: strongLbCsv }, CATALOG);
    expect(pastedPreview.format).toBe('strong-csv');
    expect(pastedPreview.workouts[0].exercises[0].sets[0].weightKg).toBeCloseTo(60, 1);
    const strongRes = await commitImportPreview(pastedPreview, {}, CATALOG);
    expect(strongRes.importedWorkouts).toBe(0);
    expect(strongRes.skippedDuplicates).toBe(1);
  });

  it('round-trips Neck exercises through FitNotes CSV export and import with neck primaryMuscleHint', () => {
    const neckCatalog: CatalogExercise[] = [
      ...CATALOG,
      {
        id: 'lying-plate-neck-flexion',
        name: 'Lying Plate Neck Flexion',
        aliases: ['Neck Curl'],
        instructions: [],
        primaryMuscle: 'neck',
        secondaryMuscles: [],
        equipment: 'other',
      },
    ];
    const neckCatalogMap = new Map(neckCatalog.map((c) => [c.id, c]));
    const neckSession: WorkoutSession = {
      id: 'wrk_neck',
      date: '2026-12-12',
      startedAt: new Date(2026, 11, 12, 10, 0, 0).getTime(),
      finishedAt: new Date(2026, 11, 12, 10, 30, 0).getTime(),
      durationSec: 1800,
      pausedSec: 0,
      name: 'Neck Focus',
      exercises: [
        {
          id: 'ex_neck',
          exerciseId: 'lying-plate-neck-flexion',
          nameSnapshot: 'Lying Plate Neck Flexion',
          sets: [{ id: 'sn1', phase: 'work', type: 'normal', weightKg: 10, reps: 15, done: true }],
        },
      ],
      createdAt: 1000,
      updatedAt: 2000,
    };

    const csv = exportFitNotesCsv([neckSession], 'kg', neckCatalogMap);
    expect(csv).toContain(',Neck,');

    const parsed = detectAndParseImport({ fileName: 'fitnotes-neck.csv', text: csv }, neckCatalog);
    expect(parsed.format).toBe('fitnotes-csv');
    expect(parsed.workouts[0].exercises[0].primaryMuscleHint).toBe('neck');
    expect(parsed.exerciseMatches[0].matchedExerciseId).toBe('lying-plate-neck-flexion');
  });
});
