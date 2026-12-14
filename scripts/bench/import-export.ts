import { exportWorkoutsCsv } from '@/lib/export/csv-export';
import { encodeWorkoutFit } from '@/lib/export/fit-export';
import { isDuplicateImportedWorkout } from '@/lib/import/commit-import';
import { buildExerciseMatches } from '@/lib/import/exercise-matcher';
import { parseCsvNumber, parseDelimitedRows, parseFlexibleDate } from '@/lib/import/types';
import type { ImportedWorkout } from '@/lib/import/types';
import { buildRealisticHistory, DeterministicHasher } from './fixture';

export function runImportExportBench(): string {
  const { catalog, catalogById, sessions, activeExercises } = buildRealisticHistory(260);
  const hasher = new DeterministicHasher();

  // Compact witness call so Fast Anything retains small replay witnesses for parseDelimitedRows
  const sampleCsv = parseDelimitedRows('date,exercise,weight,note\r\n2026-12-01,"Bench, ""Flat""",100,ok\n\n2026-12-02,Squat,120,"");');
  hasher.updateNum(sampleCsv.length);

  // 1. Export all 260 workouts to CSV, then parse the full CSV back
  const csvText = exportWorkoutsCsv(sessions, 'kg');
  hasher.updateNum(csvText.length);

  for (let round = 0; round < 4; round++) {
    const rows = parseDelimitedRows(csvText);
    hasher.updateNum(rows.length);
    let sumW = 0;
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      const w = parseCsvNumber(r[7]);
      if (w !== null) sumW += w;
      if (i % 20 === 0) {
        const dt = parseFlexibleDate(r[0]);
        if (dt) hasher.updateStr(dt.date);
      }
    }
    hasher.updateNum(sumW);
  }

  // 2. Natural-format date parsing stress test (exercises RegExp construction)
  const naturalDates = [
    '10 Dec 2026, 09:00',
    'Monday, Dec 10, 2026 at 9:00am',
    '2026-11-24 14:30:00',
    '2026-12-11T07:00:00.000Z',
    '12/10/2026',
    'Bench Press 2',
  ];
  for (let i = 0; i < 400; i++) {
    for (const d of naturalDates) {
      const parsed = parseFlexibleDate(d);
      hasher.updateStr(parsed?.date ?? 'none');
    }
  }

  // 3. Exercise matching (mix of exact, inverted equipment, fuzzy variations, unmatched)
  const importedWorkouts: ImportedWorkout[] = [];
  const syntheticNames: string[] = [
    ...activeExercises.slice(0, 40).map((e) => e.name),
    ...activeExercises.slice(40, 70).map((e) => `${e.name} (Dumbbell)`),
    'Incline DB Bench Press',
    'Barbell Back Squat Heavy',
    'Romanian Deadlift RDL',
    'Cable Lateral Deltoid Raise',
    'Overhead Barbell Shoulder Press',
    'Weighted Chin Up Strict',
    'Single Arm Dumbbell Bent Row',
    'Seated Cable Row Close Grip',
    'Bulgarian Split Squat Dumbbell',
    'Standing Smith Calf Raise',
    'EZ Bar Preacher Bicep Curl',
    'Rope Triceps Pushdown Cable',
    'Totally Custom Weird Movement Alpha',
    'Unmatched Specialty Machine Beta',
    'Experimental Mobility Flow Gamma',
    'Iso Lateral Chest Press Plate Loaded',
    'Decline Hammer Strength Press',
    'Pendulum Squat Machine Deep',
    'Bayesian Cable Bicep Curl',
    'Katana Cable Tricep Extension',
  ];

  for (let w = 0; w < 60; w++) {
    importedWorkouts.push({
      fingerprint: `fp_${w}`,
      date: sessions[w].date,
      startedAt: sessions[w].startedAt,
      finishedAt: sessions[w].finishedAt,
      durationSec: sessions[w].durationSec,
      name: `Imported ${w}`,
      exercises: Array.from({ length: 6 }, (_, j) => ({
        sourceName: syntheticNames[(w * 3 + j) % syntheticNames.length],
        sets: [
          { phase: 'work', type: 'normal', weightKg: 60 + j * 5, reps: 8 },
          { phase: 'work', type: 'normal', weightKg: 65 + j * 5, reps: 8 },
        ],
      })),
    });
  }

  // Compact witness call with fuzzy overlap so Fast Anything retains rich witnesses
  const sampleCatalog = catalog.slice(0, 12);
  const sampleWorkout: ImportedWorkout = {
    fingerprint: 'fp_sample',
    date: sessions[0].date,
    startedAt: sessions[0].startedAt,
    finishedAt: sessions[0].finishedAt,
    durationSec: 1800,
    name: 'Sample',
    exercises: [
      { sourceName: `${sampleCatalog[0].name} heavy`, sets: [{ phase: 'work', type: 'normal', weightKg: 60, reps: 8 }] },
      { sourceName: `${sampleCatalog[1].name} strict`, sets: [{ phase: 'work', type: 'normal', weightKg: 40, reps: 10 }] },
      { sourceName: sampleCatalog[2].name, sets: [{ phase: 'work', type: 'normal', weightKg: 50, reps: 8 }] },
    ],
  };
  const sampleMatches = buildExerciseMatches([sampleWorkout], sampleCatalog);
  hasher.updateNum(sampleMatches.length);

  for (let round = 0; round < 4; round++) {
    const matches = buildExerciseMatches(importedWorkouts, catalog);
    hasher.updateNum(matches.length);
    for (const m of matches) {
      hasher.updateStr(m.matchedExerciseId ?? 'unmatched');
      hasher.updateStr(m.confidence);
    }
  }

  // 4. Duplicate workout detection
  let dups = 0;
  for (const iw of importedWorkouts) {
    if (isDuplicateImportedWorkout(iw, sessions, 'hevy-csv')) dups += 1;
  }
  hasher.updateNum(dups);

  // 5. Garmin FIT binary encoding
  for (let i = 0; i < 30; i++) {
    const bytes = encodeWorkoutFit(sessions[i], { catalogById, unit: 'kg' });
    hasher.updateNum(bytes.length);
    hasher.updateNum(bytes[bytes.length - 1]);
  }

  return `import-export:csvLen=${csvText.length}:hash=${hasher.hex()}`;
}

const isMain = process.argv[1]?.replace(/\\/g, '/').endsWith('import-export.ts');
if (isMain) {
  console.log(runImportExportBench());
}
