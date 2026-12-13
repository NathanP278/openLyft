import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '@/lib/db/openlyft-db';
import { detectAndParseImport, commitImportPreview } from '@/lib/import/commit-import';
import { clearRememberedMappings } from '@/lib/import/exercise-matcher';
import { parseCsvNumber } from '@/lib/import/types';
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

  it('hardens parseHevyCsv: splits non-contiguous repeats, sorts set_index, handles BOM, decimal commas, and distance_miles', () => {
    const csv =
      '\uFEFF' +
      [
        'title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_kg,reps,distance_miles,duration_seconds,rpe',
        'Full Body,12 Dec 2026 09:00,12 Dec 2026 10:00,,Bench Press (Barbell),2,,2,normal,"82,5",6,,,8',
        'Full Body,12 Dec 2026 09:00,12 Dec 2026 10:00,,Bench Press (Barbell),2,,0,warmup,60,8,,,',
        'Full Body,12 Dec 2026 09:00,12 Dec 2026 10:00,,Bench Press (Barbell),2,,1,normal,80,8,,,7.5',
        'Full Body,12 Dec 2026 09:00,12 Dec 2026 10:00,,Barbell Row,2,,0,normal,70,10,,,',
        'Full Body,12 Dec 2026 09:00,12 Dec 2026 10:00,,Bench Press (Barbell),,,0,normal,75,10,,,',
        'Full Body,12 Dec 2026 09:00,12 Dec 2026 10:00,,Treadmill Run,,,0,normal,,,1.5,600,',
      ].join('\n');

    const preview = detectAndParseImport({ fileName: 'hevy.csv', text: csv }, MOCK_CATALOG);
    expect(preview.format).toBe('hevy-csv');
    expect(preview.workouts).toHaveLength(1);
    const exercises = preview.workouts[0].exercises;
    expect(exercises.map((e) => e.sourceName)).toEqual([
      'Bench Press (Barbell)',
      'Barbell Row',
      'Bench Press (Barbell)',
      'Treadmill Run',
    ]);
    // Sets sorted by numeric set_index: 0 (60kg), 1 (80kg), 2 (82.5kg)
    expect(exercises[0].sets.map((s) => s.weightKg)).toEqual([60, 80, 82.5]);
    expect(exercises[0].sets[0].phase).toBe('warmup');
    expect(exercises[0].supersetGroupId).toBe('ss_2');
    expect(exercises[1].supersetGroupId).toBe('ss_2');
    expect(exercises[2].supersetGroupId).toBeNull();
    expect(exercises[3].sets[0].distanceM).toBe(2414);
    expect(exercises[3].sets[0].durationSec).toBe(600);
  });

  it('hardens parseHevyText: splits multi-workout pastes and parses timed, distance, BW+load, and tag sets', () => {
    const text = [
      'Morning Push',
      '10 Dec 2026, 09:00',
      '',
      'Bench Press (Barbell)',
      'Set 1: 60 kg x 8 [Warmup]',
      'Set 2: 80 kg x 5 [Drop]',
      'Pull Up',
      'Set 1: BW + 15 kg x 8 [Failure]',
      'Plank',
      'Set 1: 45s',
      'Set 2: 1m 30s',
      'Set 3: 01:30',
      'Running',
      'Set 1: 2.5 km',
      'Set 2: 1.2 mi',
      'Set 3: 500 m',
      '',
      'Evening Legs',
      '11 Dec 2026, 18:00',
      '',
      'Barbell Row',
      'Set 1: 70 kg x 10',
    ].join('\n');

    const preview = detectAndParseImport({ fileName: 'hevy-multi.txt', text }, MOCK_CATALOG);
    expect(preview.format).toBe('hevy-text');
    expect(preview.workouts).toHaveLength(2);
    expect(preview.workouts[0].name).toBe('Morning Push');
    expect(preview.workouts[0].date).toBe('2026-12-10');
    expect(preview.workouts[1].name).toBe('Evening Legs');
    expect(preview.workouts[1].date).toBe('2026-12-11');

    const [bench, pullup, plank, run] = preview.workouts[0].exercises;
    expect(bench.sets[0].phase).toBe('warmup');
    expect(bench.sets[1].type).toBe('drop');
    expect(pullup.sets[0].weightKg).toBe(15);
    expect(pullup.sets[0].reps).toBe(8);
    expect(pullup.sets[0].type).toBe('failure');
    expect(plank.sets.map((s) => s.durationSec)).toEqual([45, 90, 90]);
    expect(run.sets.map((s) => s.distanceM)).toEqual([2500, 1931, 500]);
  });

  it('hardens parseStrongCsv (Weight Unit / Distance Unit / W,D,F / RPE) and parseFitNotesCsv (Comment, Distance, Time)', () => {
    const strongCsv = [
      'Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Weight Unit,Reps,Distance,Distance Unit,Seconds,Notes,Workout Notes,RPE',
      '2026-12-10 08:00:00,Mixed Units,50m,Barbell Bench Press,W,135,lbs,5,0,,0,Easy,Felt good,',
      '2026-12-10 08:00:00,Mixed Units,50m,Barbell Bench Press,1,100,kg,5,0,,0,,Felt good,8.5',
      '2026-12-10 08:00:00,Mixed Units,50m,Barbell Bench Press,D,80,kg,8,0,,0,,Felt good,',
      '2026-12-10 08:00:00,Mixed Units,50m,Barbell Bench Press,F,60,kg,12,0,,0,,Felt good,10',
      '2026-12-10 08:00:00,Mixed Units,50m,Sled Push,1,50,kg,1,0.5,mi,90,,Felt good,',
    ].join('\n');

    const strongPreview = detectAndParseImport({ fileName: 'strong.csv', text: strongCsv }, MOCK_CATALOG);
    expect(strongPreview.format).toBe('strong-csv');
    const benchSets = strongPreview.workouts[0].exercises[0].sets;
    expect(benchSets[0].phase).toBe('warmup');
    expect(benchSets[0].weightKg).toBeCloseTo(61.23, 1);
    expect(benchSets[1].weightKg).toBe(100);
    expect(benchSets[1].rir).toBe(1.5);
    expect(benchSets[2].type).toBe('drop');
    expect(benchSets[3].type).toBe('failure');
    expect(benchSets[3].rir).toBe(0);
    expect(strongPreview.workouts[0].exercises[1].sets[0].distanceM).toBe(805);
    expect(strongPreview.workouts[0].exercises[1].sets[0].durationSec).toBe(90);

    const fitnotesCsv = [
      'Date,Exercise,Category,Weight (kgs),Reps,Distance,Distance Unit,Time,Comment',
      '2026-12-11,Rowing,Cardio,0,1,2.5,km,08:30,Steady state',
    ].join('\n');
    const fnPreview = detectAndParseImport({ fileName: 'fitnotes.csv', text: fitnotesCsv }, MOCK_CATALOG);
    expect(fnPreview.format).toBe('fitnotes-csv');
    const fnSet = fnPreview.workouts[0].exercises[0].sets[0];
    expect(fnSet.distanceM).toBe(2500);
    expect(fnSet.durationSec).toBe(510);
    expect(fnSet.note).toBe('Steady state');
  });

  it('parses EU thousands+decimal, decimal comma, and US thousands in parseCsvNumber', () => {
    expect(parseCsvNumber('1.250,5')).toBe(1250.5);
    expect(parseCsvNumber('82,5')).toBe(82.5);
    expect(parseCsvNumber('2,25')).toBe(2.25);
    expect(parseCsvNumber('1,250')).toBe(1250);
  });

  it('parses "1h 5m" duration in parseHevyText without dropping hours', () => {
    const text = ['Cardio', '12 Dec 2026, 09:00', '', 'Cycling', 'Set 1: 1h 5m'].join('\n');
    const preview = detectAndParseImport({ fileName: 'hevy.txt', text }, MOCK_CATALOG);
    expect(preview.format).toBe('hevy-text');
    expect(preview.workouts[0].exercises[0].sets[0].durationSec).toBe(3900);
  });

  it('preserves distinct non-Latin exercise keys, ignores Strong Rest Timer rows, handles pounds, avoids V8 date false positives, and keeps multiline CSVs out of Hevy Text', async () => {
    // Non-Latin exercise names get distinct keys and never collide into one custom exercise
    const nonLatinCsv = [
      'Date,Workout Name,Duration,Exercise Name,Set Order,Weight (pounds),Reps,Distance,Seconds,Notes,Workout Notes,RPE',
      '2026-12-10 09:00:00,Intl,45m,ベンチプレス,1,135,8,0,0,,,8',
      '2026-12-10 09:00:00,Intl,45m,ベンチプレス,Rest Timer,0,0,0,90,,,',
      '2026-12-10 09:00:00,Intl,45m,スクワット,1,225,5,0,0,,,8.5',
    ].join('\n');
    const nlPreview = detectAndParseImport({ fileName: 'strong-intl.csv', text: nonLatinCsv }, MOCK_CATALOG);
    expect(nlPreview.format).toBe('strong-csv');
    expect(nlPreview.exerciseMatches).toHaveLength(2);
    expect(new Set(nlPreview.exerciseMatches.map((m) => m.sourceKey)).size).toBe(2);
    // Rest Timer row skipped, pounds converted to kg
    expect(nlPreview.workouts[0].exercises[0].sets).toHaveLength(1);
    expect(nlPreview.workouts[0].exercises[0].sets[0].weightKg).toBeCloseTo(61.23, 1);

    const res1 = await commitImportPreview(nlPreview, {}, MOCK_CATALOG);
    expect(res1.importedWorkouts).toBe(1);
    expect(res1.createdCustomExercises).toBe(2);
    // Re-importing same duplicate does NOT create orphaned custom exercises
    const res2 = await commitImportPreview(nlPreview, {}, MOCK_CATALOG);
    expect(res2.importedWorkouts).toBe(0);
    expect(res2.createdCustomExercises).toBe(0);

    // Hevy text: real "at 9:00am" date parses, and "Bench Press 2" is NOT misread as a date
    const hevyText = [
      'Upper Power',
      'Monday, Dec 10, 2026 at 9:00am',
      '',
      'Bench Press 2',
      'Set 1: 80 kg x 5',
      'Farmer Carry',
      'Set 1: 20 kg x 50 m',
      'Plank',
      'Set 1: 20 kg x 60s',
    ].join('\n');
    const htPreview = detectAndParseImport({ fileName: 'hevy.txt', text: hevyText }, MOCK_CATALOG);
    expect(htPreview.format).toBe('hevy-text');
    expect(htPreview.workouts).toHaveLength(1);
    expect(htPreview.workouts[0].date).toBe('2026-12-10');
    expect(htPreview.workouts[0].exercises[0].sourceName).toBe('Bench Press 2');
    expect(htPreview.workouts[0].exercises[1].sets[0].reps).toBeNull();
    expect(htPreview.workouts[0].exercises[1].sets[0].distanceM).toBe(50);
    expect(htPreview.workouts[0].exercises[2].sets[0].reps).toBeNull();
    expect(htPreview.workouts[0].exercises[2].sets[0].durationSec).toBe(60);

    // Multiline CSV note containing "Set 1:" must stay hevy-csv, NOT hevy-text
    const multilineHevyCsv = [
      'title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_kg,reps,distance_km,duration_seconds,rpe',
      `"Push",10 Dec 2026 09:00,10 Dec 2026 10:00,"Notes:\nSet 1: felt great",Barbell Bench Press,,,0,normal,80,8,,,8`,
    ].join('\n');
    const mlPreview = detectAndParseImport({ fileName: 'hevy.csv', text: multilineHevyCsv }, MOCK_CATALOG);
    expect(mlPreview.format).toBe('hevy-csv');
    expect(mlPreview.workouts).toHaveLength(1);
  });

  it('does NOT drop a distinct same-day OpenLyft CSV workout whose sets are a subset of an earlier workout', async () => {
    const csv = [
      'date,workout_name,duration_sec,exercise,set_order,phase,set_type,weight,unit,reps,partial_reps,duration_sec_set,distance_m,rir,rpe,side,note',
      '2026-12-10,Morning Push,2400,Barbell Bench Press,1,work,normal,100,kg,10,,,,2,8,,',
      '2026-12-10,Morning Push,2400,Barbell Bench Press,2,work,normal,100,kg,10,,,,2,8,,',
      '2026-12-10,Morning Push,2400,Barbell Bench Press,3,work,normal,100,kg,10,,,,2,8,,',
      '2026-12-10,Afternoon Push,1500,Barbell Bench Press,1,work,normal,100,kg,10,,,,2,8,,',
      '2026-12-10,Afternoon Push,1500,Barbell Bench Press,2,work,normal,100,kg,10,,,,2,8,,',
    ].join('\n');
    const preview = detectAndParseImport({ fileName: 'openlyft.csv', text: csv }, MOCK_CATALOG);
    expect(preview.workouts).toHaveLength(2);
    const res = await commitImportPreview(preview, {}, MOCK_CATALOG);
    expect(res.importedWorkouts).toBe(2);
    expect(res.skippedDuplicates).toBe(0);
  });
});
