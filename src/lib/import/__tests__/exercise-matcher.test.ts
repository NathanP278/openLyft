import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildExerciseMatches,
  buildSourceKey,
  clearRememberedMappings,
  invertEquipmentName,
  normalizeExerciseKey,
  saveRememberedMappings,
} from '@/lib/import/exercise-matcher';
import type { ImportedWorkout } from '@/lib/import/types';
import type { CatalogExercise } from '@/types/exercise';

const CATALOG: CatalogExercise[] = [
  {
    id: 'barbell-bench-press',
    name: 'Barbell Bench Press',
    aliases: [],
    instructions: [],
    primaryMuscle: 'chest',
    secondaryMuscles: ['triceps', 'front-delts'],
    equipment: 'barbell',
  },
  {
    id: 'cable-lat-pulldown',
    name: 'Cable Lat Pulldown',
    aliases: [],
    instructions: [],
    primaryMuscle: 'lats',
    secondaryMuscles: ['biceps'],
    equipment: 'cable',
  },
  {
    id: 'dumbbell-bicep-curl',
    name: 'Dumbbell Bicep Curl',
    aliases: [],
    instructions: [],
    primaryMuscle: 'biceps',
    secondaryMuscles: [],
    equipment: 'dumbbell',
  },
  {
    id: 'overhead-press',
    name: 'Overhead Press',
    aliases: [],
    instructions: [],
    primaryMuscle: 'front-delts',
    secondaryMuscles: ['triceps'],
    equipment: 'barbell',
  },
  {
    id: 'romanian-deadlift',
    name: 'Romanian Deadlift',
    aliases: [],
    instructions: [],
    primaryMuscle: 'hamstring',
    secondaryMuscles: ['gluteal'],
    equipment: 'barbell',
  },
  {
    id: 'kettlebell-swing',
    name: 'Kettlebell Swing',
    aliases: [],
    instructions: [],
    primaryMuscle: 'gluteal',
    secondaryMuscles: ['hamstring'],
    equipment: 'kettlebell',
  },
];

function makeWorkout(names: string[]): ImportedWorkout[] {
  return [
    {
      fingerprint: 'fp_1',
      date: '2026-12-12',
      startedAt: 1000,
      finishedAt: 2000,
      durationSec: 1000,
      name: 'Test',
      exercises: names.map((sourceName) => ({
        sourceName,
        sets: [{ phase: 'work', type: 'normal', weightKg: 50, reps: 8 }],
      })),
    },
  ];
}

describe('exercise-matcher upgrades', () => {
  beforeEach(() => {
    clearRememberedMappings();
  });

  it('inverts parenthetical equipment suffixes and expands common abbreviations', () => {
    expect(invertEquipmentName('Bench Press (Barbell)')).toBe('barbell bench press');
    expect(invertEquipmentName('Lat Pulldown (Cable)')).toBe('cable lat pulldown');
    expect(normalizeExerciseKey('DB Bicep Curl')).toBe('dumbbell bicep curl');
    expect(normalizeExerciseKey('OHP')).toBe('overhead press');
    expect(normalizeExerciseKey('RDL')).toBe('romanian deadlift');
    expect(normalizeExerciseKey('KB Swing')).toBe('kettlebell swing');
  });

  it('matches inverted equipment names and abbreviations as exact matches without catalog aliases', () => {
    const matches = buildExerciseMatches(
      makeWorkout([
        'Bench Press (Barbell)',
        'Lat Pulldown (Cable)',
        'DB Bicep Curl',
        'OHP',
        'RDL',
        'KB Swing',
      ]),
      CATALOG,
    );

    const byName = new Map(matches.map((m) => [m.sourceName, m]));
    expect(byName.get('Bench Press (Barbell)')?.matchedExerciseId).toBe('barbell-bench-press');
    expect(byName.get('Bench Press (Barbell)')?.confidence).toBe('exact');
    expect(byName.get('Lat Pulldown (Cable)')?.matchedExerciseId).toBe('cable-lat-pulldown');
    expect(byName.get('Lat Pulldown (Cable)')?.confidence).toBe('exact');
    expect(byName.get('DB Bicep Curl')?.matchedExerciseId).toBe('dumbbell-bicep-curl');
    expect(byName.get('DB Bicep Curl')?.confidence).toBe('exact');
    expect(byName.get('OHP')?.matchedExerciseId).toBe('overhead-press');
    expect(byName.get('OHP')?.confidence).toBe('exact');
    expect(byName.get('RDL')?.matchedExerciseId).toBe('romanian-deadlift');
    expect(byName.get('RDL')?.confidence).toBe('exact');
    expect(byName.get('KB Swing')?.matchedExerciseId).toBe('kettlebell-swing');
    expect(byName.get('KB Swing')?.confidence).toBe('exact');
  });

  it('prioritizes remembered user mappings above exact and fuzzy matches', () => {
    const key = buildSourceKey('Bench Press (Barbell)');
    saveRememberedMappings({ [key]: 'overhead-press' });

    const matches = buildExerciseMatches(makeWorkout(['Bench Press (Barbell)']), CATALOG);
    expect(matches[0].matchedExerciseId).toBe('overhead-press');
    expect(matches[0].confidence).toBe('remembered');
  });
});
