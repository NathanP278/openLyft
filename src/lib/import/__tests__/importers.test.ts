import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '@/lib/db/openlyft-db';
import { detectAndParseImport, commitImportPreview } from '@/lib/import/commit-import';
import { clearRememberedMappings } from '@/lib/import/exercise-matcher';
import type { CatalogExercise } from '@/types/exercise';

const MOCK_CATALOG: CatalogExercise[] = [
  {
    id: 'barbell-bench-press',
    name: 'Barbell Bench Press',
    openGymId: 'og_bench',
    gymManeId: 'gm_bench',
    aliases: ['Bench Press (Barbell)', 'Flat Barbell Bench Press'],
    instructions: [],
    primaryMuscle: 'chest',
    secondaryMuscles: ['triceps', 'front-delts'],
    equipment: 'barbell',
  },
  {
    id: 'barbell-row',
    name: 'Barbell Row',
    aliases: ['Bent Over Row (Barbell)'],
    instructions: [],
    primaryMuscle: 'upper-back',
    secondaryMuscles: ['lats', 'biceps'],
    equipment: 'barbell',
  },
  {
    id: 'pull-up',
    name: 'Pull Up',
    aliases: ['Pull-Up'],
    instructions: [],
    primaryMuscle: 'lats',
    secondaryMuscles: ['biceps'],
    equipment: 'bodyweight',
  },
];

describe('multi-app workout importers', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    clearRememberedMappings();
  });

  it('parses Hevy CSV with quoted commas, warmup/drop/failure types, and lb->kg conversion (Review Focus #2)', () => {
    const csv = [
      'title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_lbs,reps,distance_km,duration_seconds,rpe',
      '"Push, Heavy",10 Dec 2026 09:00,10 Dec 2026 10:00,"Felt strong","Bench Press (Barbell)",1,"Pause, 1s",0,warmup,135,5,,,',
      '"Push, Heavy",10 Dec 2026 09:00,10 Dec 2026 10:00,"Felt strong","Bench Press (Barbell)",1,"Pause, 1s",1,normal,225,5,,,8.5',
      '"Push, Heavy",10 Dec 2026 09:00,10 Dec 2026 10:00,"Felt strong","Bench Press (Barbell)",1,"Pause, 1s",2,dropset,185,8,,,9.5',
    ].join('\n');

    const preview = detectAndParseImport({ fileName: 'hevy.csv', text: csv }, MOCK_CATALOG);
    expect(preview.format).toBe('hevy-csv');
    expect(preview.workouts).toHaveLength(1);
    expect(preview.workouts[0].name).toBe('Push, Heavy');
    expect(preview.workouts[0].exercises[0].note).toBe('Pause, 1s');
    expect(preview.workouts[0].exercises[0].sets[0].phase).toBe('warmup');
    expect(preview.workouts[0].exercises[0].sets[1].weightKg).toBeCloseTo(102.06, 1);
    expect(preview.workouts[0].exercises[0].sets[1].rir).toBeCloseTo(1.5, 1);
    expect(preview.workouts[0].exercises[0].sets[2].type).toBe('drop');
    expect(preview.matchedCount).toBe(1);
    expect(preview.unmatchedCount).toBe(0);
  });

  it('parses Hevy copied workout text cleanly', () => {
    const text = [
      'Upper Power',
      '10 Dec 2026, 09:00',
      '',
      'Bench Press (Barbell)',
      'Set 1: 100 kg x 5',
      'Set 2: 100 kg x 5 [Fail]',
    ].join('\n');

    const preview = detectAndParseImport({ fileName: 'hevy-paste.txt', text }, MOCK_CATALOG);
    expect(preview.format).toBe('hevy-text');
    expect(preview.workouts).toHaveLength(1);
    expect(preview.workouts[0].exercises[0].sets).toHaveLength(2);
    expect(preview.workouts[0].exercises[0].sets[1].type).toBe('failure');
  });

  it('parses Strong CSV (lb & semicolon support) and FitNotes CSV', () => {
    const strongCsv = [
      'Date;Workout Name;Duration;Exercise Name;Set Order;Weight;Reps;Distance;Seconds;Notes;Workout Notes;RPE',
      '2026-12-09 08:30:00;Pull Day;45m;Bent Over Row (Barbell);W;135;5;0;0;;Good pull;',
      '2026-12-09 08:30:00;Pull Day;45m;Bent Over Row (Barbell);1;185;8;0;0;;Good pull;8',
    ].join('\n');
    const strongPreview = detectAndParseImport({ fileName: 'strong_lbs.csv', text: strongCsv }, MOCK_CATALOG);
    expect(strongPreview.format).toBe('strong-csv');
    expect(strongPreview.workouts[0].durationSec).toBe(2700);
    expect(strongPreview.workouts[0].exercises[0].sets[0].phase).toBe('warmup');
    expect(strongPreview.workouts[0].exercises[0].sets[1].weightKg).toBeCloseTo(83.91, 1);

    const fitnotesCsv = [
      'Date,Exercise,Category,Weight (kgs),Reps,Distance,Distance Unit,Time,Comment',
      '2026-12-08,Barbell Bench Press,Chest,90,6,,,,Crisp reps',
      '2026-12-08,Mystery Machine Fly,Chest,50,12,,,,',
    ].join('\n');
    const fnPreview = detectAndParseImport({ fileName: 'FitNotes_Export.csv', text: fitnotesCsv }, MOCK_CATALOG);
    expect(fnPreview.format).toBe('fitnotes-csv');
    expect(fnPreview.workouts).toHaveLength(1);
    expect(fnPreview.matchedCount).toBe(1);
    expect(fnPreview.unmatchedCount).toBe(1);
  });

  it('parses FitNotes binary SQLite backup including bodyweight records', async () => {
    const { createClient } = await import('@libsql/client');
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const tmp = path.join(os.tmpdir(), `fitnotes-imp-${Date.now()}-${Math.random().toString(36).slice(2)}.fitnotes`);
    const client = createClient({ url: `file:${tmp}` });
    try {
      await client.executeMultiple(`
        CREATE TABLE Category (_id INTEGER PRIMARY KEY, name TEXT);
        CREATE TABLE exercise (_id INTEGER PRIMARY KEY, name TEXT, category_id INTEGER);
        CREATE TABLE training_log (_id INTEGER PRIMARY KEY, exercise_id INTEGER, date TEXT, metric_weight REAL, reps INTEGER, duration_seconds INTEGER, comment TEXT);
        CREATE TABLE MeasurementUnit (_id INTEGER PRIMARY KEY, short_name TEXT);
        CREATE TABLE Measurement (_id INTEGER PRIMARY KEY, name TEXT, unit_id INTEGER);
        CREATE TABLE MeasurementRecord (_id INTEGER PRIMARY KEY, measurement_id INTEGER, date TEXT, value REAL);
        INSERT INTO Category VALUES (1, 'Chest');
        INSERT INTO exercise VALUES (10, 'Barbell Bench Press', 1);
        INSERT INTO training_log VALUES (1, 10, '2026-12-05', 100.0, 5, 0, 'Solid');
        INSERT INTO MeasurementUnit VALUES (1, 'kg');
        INSERT INTO Measurement VALUES (1, 'Bodyweight', 1);
        INSERT INTO MeasurementRecord VALUES (1, 1, '2026-12-05', 79.4);
      `);
      client.close();
      const bytes = new Uint8Array(fs.readFileSync(tmp));
      const preview = detectAndParseImport({ fileName: 'FitNotes_Backup.fitnotes', bytes }, MOCK_CATALOG);
      expect(preview.format).toBe('fitnotes-sqlite');
      expect(preview.workouts).toHaveLength(1);
      expect(preview.workouts[0].exercises[0].sets[0].weightKg).toBe(100);
      expect(preview.weights).toEqual([{ date: '2026-12-05', weightKg: 79.4 }]);
    } finally {
      try { client.close(); } catch { /* ignore */ }
      try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch { /* ignore */ }
    }
  });

  it('parses openGym JSON and GymMane JSON using openGymId/gymManeId matching', () => {
    const ogJson = JSON.stringify({
      unit: 'kg',
      routines: [],
      customEx: [{ id: 'custom_1', n: 'Cable Curl' }],
      workouts: [
        {
          d: '2026-12-06',
          start: Date.parse('2026-12-06T09:00:00Z'),
          end: Date.parse('2026-12-06T09:50:00Z'),
          entries: [
            { id: 'og_bench', sets: [{ done: true, w: 95, r: 6 }] },
            { id: 'custom_1', sets: [{ done: true, w: 20, r: 12 }] },
          ],
        },
      ],
      bodyweight: [{ d: '2026-12-06', w: 80.2 }],
    });
    const ogPreview = detectAndParseImport({ fileName: 'opengym-backup.json', text: ogJson }, MOCK_CATALOG);
    expect(ogPreview.format).toBe('opengym-json');
    expect(ogPreview.workouts).toHaveLength(1);
    expect(ogPreview.weights).toHaveLength(1);
    expect(ogPreview.exerciseMatches.find((m) => m.sourceId === 'og_bench')?.matchedExerciseId).toBe('barbell-bench-press');

    const gmJson = JSON.stringify({
      app: 'GymMane',
      workouts: [
        {
          date: '2026-12-07',
          name: 'GymMane Upper',
          durationSec: 2400,
          exercises: [
            { exerciseId: 'gm_bench', name: 'Bench', sets: [{ weightKg: 100, reps: 5, done: true }] },
          ],
        },
      ],
    });
    const gmPreview = detectAndParseImport({ fileName: 'gymmane-backup.json', text: gmJson }, MOCK_CATALOG);
    expect(gmPreview.format).toBe('gymmane-json');
    expect(gmPreview.exerciseMatches[0].matchedExerciseId).toBe('barbell-bench-press');
  });

  it('deduplicates re-imported sessions, creates custom exercises for unmatched items, and materializes trainingDays', async () => {
    const csv = [
      'title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_kg,reps,distance_km,duration_seconds,rpe',
      '"Pull",10 Dec 2026 09:00,10 Dec 2026 09:45,,"Barbell Row",,,0,normal,70,8,,,8',
      '"Pull",10 Dec 2026 09:00,10 Dec 2026 09:45,,"Custom Seal Row",,,0,normal,60,10,,,',
    ].join('\n');

    const preview = detectAndParseImport({ fileName: 'hevy.csv', text: csv }, MOCK_CATALOG);
    expect(preview.unmatchedCount).toBe(1);

    const first = await commitImportPreview(preview, {});
    const second = await commitImportPreview(preview, {});

    expect(first.importedWorkouts).toBe(1);
    expect(first.createdCustomExercises).toBe(1);
    expect(second.importedWorkouts).toBe(0);
    expect(second.skippedDuplicates).toBe(1);

    const td = await db.trainingDays.get('2026-12-10');
    expect(td).toBeTruthy();
    expect(td?.workingSets).toBe(2);
    expect(td?.volumeKg).toBe(70 * 8 + 60 * 10);
  });

  it('resolves catalog override displayName, handles thousands/decimal commas & Strong km distance, and reverts remembered mappings', async () => {
    const strongCsv = [
      'Date,Workout Name,Duration,Exercise Name,Set Order,Weight (kg),Reps,Distance (km),Seconds,Notes,Workout Notes,RPE',
      '2026-12-11T07:00:00.000Z,Conditioning,30m,Bench 5" Board,1,"82,5",5,"1,5",0,,Good,',
      '2026-12-11T07:00:00.000Z,Conditioning,30m,Bench 5" Board,2,"1,500",1,2,0,,Good,',
    ].join('\n');

    const preview = detectAndParseImport({ fileName: 'strong.csv', text: strongCsv }, MOCK_CATALOG);
    expect(preview.workouts[0].startedAt).toBe(Date.parse('2026-12-11T07:00:00.000Z'));
    expect(preview.workouts[0].exercises[0].sourceName).toBe('Bench 5" Board');
    expect(preview.workouts[0].exercises[0].sets[0].weightKg).toBe(82.5);
    expect(preview.workouts[0].exercises[0].sets[0].distanceM).toBe(1500);
    expect(preview.workouts[0].exercises[0].sets[1].weightKg).toBe(1500);
    expect(preview.workouts[0].exercises[0].sets[1].distanceM).toBe(2000);

    const key = preview.exerciseMatches[0].sourceKey;
    await commitImportPreview(preview, { [key]: 'barbell-bench-press' }, MOCK_CATALOG);
    const saved = await db.workouts.toArray();
    expect(saved[0].exercises[0].exerciseId).toBe('barbell-bench-press');
    expect(saved[0].exercises[0].nameSnapshot).toBe('Barbell Bench Press');

    // Revert mapping back to custom clears remembered mapping
    await db.workouts.clear();
    await commitImportPreview(preview, { [key]: 'custom' }, MOCK_CATALOG);
    const rePreview = detectAndParseImport({ fileName: 'strong.csv', text: strongCsv }, MOCK_CATALOG);
    expect(rePreview.exerciseMatches[0].matchedExerciseId).toBeNull();
  });
});
