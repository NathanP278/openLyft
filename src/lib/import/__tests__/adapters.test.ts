import { describe, expect, it } from 'vitest';
import { exportWorkoutsCsv } from '@/lib/export/csv-export';
import { detectAndParseImport } from '@/lib/import/commit-import';
import { isFitNotesCsv } from '@/lib/import/fitnotes';
import { isHevyCsv } from '@/lib/import/hevy';
import { isStrongCsv } from '@/lib/import/strong';
import { isAlphaProgressionCsv, parseAlphaProgressionCsv } from '@/lib/import/adapters/alpha-progression';
import { isJefitCsv, parseJefitCsv } from '@/lib/import/adapters/jefit';
import { isLyftaCsv, parseLyftaCsv } from '@/lib/import/adapters/lyfta';
import { isOpenLyftCsv, parseOpenLyftCsv } from '@/lib/import/adapters/openlyft-csv';
import { isRepCountCsv, parseRepCountCsv } from '@/lib/import/adapters/repcount';
import { isStrengthLogCsv, parseStrengthLogCsv } from '@/lib/import/adapters/strengthlog';
import { parseDelimitedRows } from '@/lib/import/types';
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
    aliases: ['Single-Arm Dumbbell Row'],
    instructions: [],
    primaryMuscle: 'lats',
    secondaryMuscles: ['biceps'],
    equipment: 'dumbbell',
  },
];

const FIXTURES = {
  'openlyft-csv': [
    'date,workout_name,duration_sec,exercise,set_order,phase,set_type,weight,unit,reps,partial_reps,duration_sec_set,distance_m,rir,rpe,side,note',
    '2026-12-10,Push A,3600,Barbell Bench Press,1,work,normal,80,kg,8,2,,,2,8,,Clean',
  ].join('\n'),
  'hevy-csv': [
    'title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_kg,reps,distance_km,duration_seconds,rpe',
    'Push,10 Dec 2026 09:00,10 Dec 2026 10:00,,Barbell Bench Press,,,0,normal,80,8,,,8',
  ].join('\n'),
  'strong-csv': [
    'Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE',
    '2026-12-10 09:00:00,Push,45m,Barbell Bench Press,1,80,8,0,0,,,8',
  ].join('\n'),
  'alpha-progression-csv': [
    'Workout;Date;Exercise;Set;Weight;Reps;RIR;Unit',
    'Upper A;2026-12-10;Barbell Bench Press;1;82,5;8;1,5;kg',
    'Upper A;2026-12-10;Barbell Bench Press;2;82,5;7;1;kg',
  ].join('\n'),
  'repcount-csv': [
    'Date,Workout,Exercise,Category,Weight,Reps,RPE,Set Type,Notes,Duration',
    '2026-12-10,Push Day,Barbell Bench Press,Chest,60,10,,Warmup,Light,45m',
    '2026-12-10,Push Day,Barbell Bench Press,Chest,80,8,8.5,Normal,Good,45m',
    '2026-12-10,Push Day,Barbell Bench Press,Chest,60,12,9.5,Drop,,45m',
  ].join('\n'),
  'strengthlog-csv': [
    'Date,Workout,Exercise,Set,Weight,Reps,RPE,Comment,Unit',
    '2026-12-10,Morning Push,Barbell Bench Press,1,80,8,8,Paused,kg',
    '2026-12-10,Evening Pull,Dumbbell Row,1,30,10,8.5,Strict,kg',
  ].join('\n'),
  'lyfta-csv': [
    'Date,Workout,Exercise,Set Index,Weight,Reps,RPE,Notes',
    '2026-12-10 09:00,Upper,Barbell Bench Press,1,85,6,8,Explosive',
    '2026-12-10 09:00,Upper,Barbell Bench Press,2,85,6,8.5,Solid',
  ].join('\n'),
  'jefit-csv': [
    'mydate,starttime,ename,logs',
    '2026-12-10,09:00:00,Barbell Bench Press,"135x10,135x8"',
  ].join('\n'),
  'fitnotes-csv': [
    'Date,Exercise,Category,Weight (kgs),Reps,Distance,Distance Unit,Time,Comment',
    '2026-12-10,Barbell Bench Press,Chest,80,8,,,,Solid',
  ].join('\n'),
} as const;

describe('native gym-app CSV adapters', () => {
  it('passes a 9x9 cross-detection matrix with zero format collisions', () => {
    const detectors = [
      ['openlyft-csv', isOpenLyftCsv],
      ['hevy-csv', isHevyCsv],
      ['strong-csv', isStrongCsv],
      ['alpha-progression-csv', isAlphaProgressionCsv],
      ['repcount-csv', isRepCountCsv],
      ['strengthlog-csv', isStrengthLogCsv],
      ['lyfta-csv', isLyftaCsv],
      ['jefit-csv', isJefitCsv],
      ['fitnotes-csv', isFitNotesCsv],
    ] as const;

    for (const [expectedFormat, csvText] of Object.entries(FIXTURES)) {
      const headers = parseDelimitedRows(csvText)[0] ?? [];
      for (const [detectorFormat, detector] of detectors) {
        expect(
          detector(headers),
          `detector ${detectorFormat} on fixture ${expectedFormat}`,
        ).toBe(detectorFormat === expectedFormat);
      }

      const preview = detectAndParseImport(
        { fileName: `${expectedFormat}.csv`, text: csvText },
        CATALOG,
      );
      expect(preview.format).toBe(expectedFormat);
      expect(preview.workouts.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('parses JEFIT packed logs strings (weightxreps) and tabular rows', () => {
    const packed = parseJefitCsv(FIXTURES['jefit-csv']);
    expect(packed.format).toBe('jefit-csv');
    expect(packed.workouts).toHaveLength(1);
    expect(packed.workouts[0].exercises[0].sets).toHaveLength(2);
    expect(packed.workouts[0].exercises[0].sets[0].reps).toBe(10);
    expect(packed.workouts[0].exercises[0].sets[1].reps).toBe(8);

    const tabularCsv = [
      'mydate,starttime,ename,weight,reps,unit',
      '2026-12-11,10:00:00,Barbell Bench Press,80,8,kg',
      '2026-12-11,10:00:00,Barbell Bench Press,85,6,kg',
    ].join('\n');
    const tabular = parseJefitCsv(tabularCsv);
    expect(tabular.workouts[0].exercises[0].sets.map((s) => s.weightKg)).toEqual([80, 85]);
  });

  it('parses RepCount CSV preserving Warmup/Drop set types, RPE, category hint, notes, and duration', () => {
    const res = parseRepCountCsv(FIXTURES['repcount-csv']);
    expect(res.format).toBe('repcount-csv');
    expect(res.workouts).toHaveLength(1);
    expect(res.workouts[0].durationSec).toBe(2700);
    const sets = res.workouts[0].exercises[0].sets;
    expect(sets[0].phase).toBe('warmup');
    expect(sets[1].rir).toBe(1.5);
    expect(sets[1].note).toBe('Good');
    expect(sets[2].type).toBe('drop');
    expect(res.workouts[0].exercises[0].primaryMuscleHint).toBe('chest');
  });

  it('parses semicolon-delimited Alpha Progression CSV preserving direct RIR without lossy conversion', () => {
    const res = parseAlphaProgressionCsv(FIXTURES['alpha-progression-csv']);
    expect(res.format).toBe('alpha-progression-csv');
    expect(res.workouts).toHaveLength(1);
    const sets = res.workouts[0].exercises[0].sets;
    expect(sets[0].weightKg).toBe(82.5);
    expect(sets[0].rir).toBe(1.5);
    expect(sets[1].rir).toBe(1);
  });

  it('parses StrengthLog CSV preserving two separate workouts on the same date and comments', () => {
    const res = parseStrengthLogCsv(FIXTURES['strengthlog-csv']);
    expect(res.format).toBe('strengthlog-csv');
    expect(res.workouts).toHaveLength(2);
    expect(res.workouts[0].name).toBe('Morning Push');
    expect(res.workouts[0].exercises[0].sets[0].note).toBe('Paused');
    expect(res.workouts[1].name).toBe('Evening Pull');
    expect(res.workouts[1].exercises[0].sets[0].rir).toBe(1.5);
  });

  it('parses Lyfta CSV preserving set index order, RPE, and notes', () => {
    const res = parseLyftaCsv(FIXTURES['lyfta-csv']);
    expect(res.format).toBe('lyfta-csv');
    expect(res.workouts).toHaveLength(1);
    expect(res.workouts[0].exercises[0].sets).toHaveLength(2);
    expect(res.workouts[0].exercises[0].sets[0].weightKg).toBe(85);
    expect(res.workouts[0].exercises[0].sets[0].note).toBe('Explosive');
    expect(res.workouts[0].exercises[0].sets[1].rir).toBe(1.5);
  });

  it('reconstructs full-fidelity OpenLyft CSV including unilateral sides, partialReps, drops[], and RIR', () => {
    const session: WorkoutSession = {
      id: 'wrk_ol_1',
      date: '2026-12-12',
      startedAt: Date.parse('2026-12-12T09:00:00Z'),
      finishedAt: Date.parse('2026-12-12T10:00:00Z'),
      durationSec: 3600,
      pausedSec: 0,
      name: 'Upper Hypertrophy',
      exercises: [
        {
          id: 'ex1',
          exerciseId: 'barbell-bench-press',
          nameSnapshot: 'Barbell Bench Press',
          sets: [
            {
              id: 's1',
              phase: 'work',
              type: 'normal',
              weightKg: 90,
              reps: 8,
              partialReps: 2,
              done: true,
              rir: 1.5,
              drops: [{ weightKg: 70, reps: 10 }],
            },
          ],
        },
        {
          id: 'ex2',
          exerciseId: 'dumbbell-row',
          nameSnapshot: 'Dumbbell Row',
          sets: [
            {
              id: 's2',
              phase: 'work',
              type: 'normal',
              weightKg: 32,
              reps: 10,
              done: true,
              sides: {
                L: { weightKg: 32, reps: 10, rir: 2, done: true },
                R: { weightKg: 32, reps: 11, rir: 1.5, done: true },
              },
            },
          ],
        },
      ],
      createdAt: 1,
      updatedAt: 1,
    };

    const csv = exportWorkoutsCsv([session], 'kg');
    const preview = detectAndParseImport({ fileName: 'openlyft-workouts.csv', text: csv }, CATALOG);
    expect(preview.format).toBe('openlyft-csv');
    expect(preview.workouts).toHaveLength(1);

    const benchSet = preview.workouts[0].exercises[0].sets[0];
    expect(benchSet.weightKg).toBe(90);
    expect(benchSet.reps).toBe(8);
    expect(benchSet.partialReps).toBe(2);
    expect(benchSet.rir).toBe(1.5);
    expect(benchSet.drops).toEqual([{ weightKg: 70, reps: 10 }]);

    const rowSet = preview.workouts[0].exercises[1].sets[0];
    expect(rowSet.sides?.L).toMatchObject({ weightKg: 32, reps: 10, rir: 2, done: true });
    expect(rowSet.sides?.R).toMatchObject({ weightKg: 32, reps: 11, rir: 1.5, done: true });

    const direct = parseOpenLyftCsv(csv);
    expect(direct.workouts).toHaveLength(1);
  });

  it('routes 3-column JEFIT CSV (not hijacked as routine text), parses decimal commas in JEFIT packed logs, and routes Lyfta CSV with Set Type to lyfta-csv', () => {
    const jefit3Col = [
      'mydate,ename,logs',
      '2026-12-10,Barbell Bench Press,"82,5x8, 82,5x6"',
    ].join('\n');
    const jefitPreview = detectAndParseImport({ fileName: 'jefit.csv', text: jefit3Col }, CATALOG);
    expect(jefitPreview.format).toBe('jefit-csv');
    expect(jefitPreview.workouts[0].exercises[0].sets.map((s) => s.weightKg)).toEqual([82.5, 82.5]);
    expect(jefitPreview.workouts[0].exercises[0].sets.map((s) => s.reps)).toEqual([8, 6]);

    const lyftaWithSetType = [
      'Date,Workout,Exercise,Set Index,Set Type,Weight,Reps,RPE,Notes',
      '2026-12-10 09:00,Upper,Barbell Bench Press,1,Normal,85,6,8,Explosive',
    ].join('\n');
    const lyftaPreview = detectAndParseImport(
      { fileName: 'lyfta.csv', text: lyftaWithSetType },
      CATALOG,
    );
    expect(lyftaPreview.format).toBe('lyfta-csv');
  });
});
