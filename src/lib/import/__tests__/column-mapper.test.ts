import { beforeEach, describe, expect, it } from 'vitest';
import {
  COLUMN_PRESETS_KEY,
  autoGuessColumnMapping,
  clearColumnPresets,
  detectDelimiter,
  findMatchingColumnPreset,
  parseWithColumnMapping,
  saveColumnPreset,
} from '@/lib/import/column-mapper';
import { inspectImportInput } from '@/lib/import/commit-import';
import type { ColumnMapping } from '@/lib/import/types';
import type { CatalogExercise } from '@/types/exercise';

const CATALOG: CatalogExercise[] = [
  {
    id: 'barbell-bench-press',
    name: 'Barbell Bench Press',
    aliases: [],
    instructions: [],
    primaryMuscle: 'chest',
    secondaryMuscles: ['triceps'],
    equipment: 'barbell',
  },
];

describe('universal CSV/TSV column mapper', () => {
  beforeEach(() => {
    clearColumnPresets();
  });

  it('detects comma, semicolon, and tab delimiters strictly outside quoted fields and strips BOM', () => {
    expect(detectDelimiter('\uFEFF"Date, Local";Lift;Load;Reps\n2026-12-10;Bench;"82,5";8')).toBe(';');
    expect(detectDelimiter('Date\tLift\tLoad\tReps\n2026-12-10\tBench\t80\t8')).toBe('\t');
    expect(detectDelimiter('Date,Lift,Load,Reps\n2026-12-10,"Bench; Heavy",80,8')).toBe(',');
    // Unquoted inch mark inside a cell must not flip quote mode and swallow semicolons
    expect(detectDelimiter('Date;Lift 5" Board;Load;Reps\n2026-12-10;Bench;80;8')).toBe(';');
  });

  it('auto-guesses non-standard headers (Session Date, Lift, Load, Repetitions, Effort)', () => {
    const guessed = autoGuessColumnMapping([
      'Session Date',
      'Routine',
      'Lift',
      'Load',
      'Repetitions',
      'Effort (RPE)',
      'Memo',
    ]);
    expect(guessed.date).toBe('Session Date');
    expect(guessed.workoutName).toBe('Routine');
    expect(guessed.exercise).toBe('Lift');
    expect(guessed.weight).toBe('Load');
    expect(guessed.reps).toBe('Repetitions');
    expect(guessed.rpe).toBe('Effort (RPE)');
    expect(guessed.notes).toBe('Memo');
  });

  it('parses semicolon-delimited localized decimal commas, per-row units vs default lb, and validates required fields', () => {
    const semiCsv = [
      '\uFEFFSession Date;Session Title;Lift;Load;Repetitions;Unit;Set Kind;Effort',
      '2026-12-10;Upper A;Barbell Bench Press;"82,5";8;kg;Warmup;7',
      '2026-12-10;Upper A;Barbell Bench Press;225;5;lb;Normal;8,5',
    ].join('\n');

    const mapping: ColumnMapping = {
      date: 'Session Date',
      workoutName: 'Session Title',
      exercise: 'Lift',
      weight: 'Load',
      reps: 'Repetitions',
      weightUnit: 'Unit',
      defaultWeightUnit: 'kg',
      setType: 'Set Kind',
      rpe: 'Effort',
    };

    const res = parseWithColumnMapping(semiCsv, ';', mapping);
    expect(res.format).toBe('mapped-csv');
    expect(res.workouts).toHaveLength(1);
    expect(res.workouts[0].name).toBe('Upper A');
    expect(res.workouts[0].exercises[0].sets[0].phase).toBe('warmup');
    expect(res.workouts[0].exercises[0].sets[0].weightKg).toBe(82.5);
    expect(res.workouts[0].exercises[0].sets[1].weightKg).toBeCloseTo(102.06, 1);
    expect(res.workouts[0].exercises[0].sets[1].rir).toBe(1.5);

    // Fallback defaultWeightUnit = 'lb' when no per-row unit column is mapped
    const tsv = ['When\tMove\tMass\tCount', '2026-12-11\tBarbell Bench Press\t225\t5'].join('\n');
    const lbRes = parseWithColumnMapping(tsv, '\t', {
      date: 'When',
      exercise: 'Move',
      weight: 'Mass',
      reps: 'Count',
      defaultWeightUnit: 'lb',
    });
    expect(lbRes.workouts[0].exercises[0].sets[0].weightKg).toBeCloseTo(102.06, 1);

    // Missing required measurement column throws validation error
    expect(() =>
      parseWithColumnMapping(tsv, '\t', {
        date: 'When',
        exercise: 'Move',
        defaultWeightUnit: 'kg',
      }),
    ).toThrow(/weight|reps|duration|distance/i);
  });

  it('saves and matches column presets in localStorage by normalized header signature', () => {
    const headers = ['Session Date', 'Lift', 'Load', 'Repetitions'];
    const mapping: ColumnMapping = {
      date: 'Session Date',
      exercise: 'Lift',
      weight: 'Load',
      reps: 'Repetitions',
      defaultWeightUnit: 'lb',
    };
    saveColumnPreset('My Niche App', headers, mapping);
    expect(window.localStorage.getItem(COLUMN_PRESETS_KEY)).toBeTruthy();

    // Case/whitespace variations still match the same header signature
    const found = findMatchingColumnPreset(['  session date ', 'LIFT', 'load', 'repetitions']);
    expect(found).not.toBeNull();
    expect(found?.name).toBe('My Niche App');
    expect(found?.mapping.defaultWeightUnit).toBe('lb');
  });

  it('routes unrecognized semicolon/TSV files to needs-column-mapping via inspectImportInput', () => {
    const unknownCsv = [
      'Session Date;Lift;Load;Repetitions',
      '2026-12-10;Barbell Bench Press;"82,5";8',
    ].join('\n');

    const inspected = inspectImportInput({ fileName: 'custom.csv', text: unknownCsv }, CATALOG);
    expect(inspected.kind).toBe('needs-column-mapping');
    if (inspected.kind === 'needs-column-mapping') {
      expect(inspected.request.delimiter).toBe(';');
      expect(inspected.request.headers).toEqual(['Session Date', 'Lift', 'Load', 'Repetitions']);
      expect(inspected.request.suggestedMapping.date).toBe('Session Date');
      expect(inspected.request.suggestedMapping.exercise).toBe('Lift');

      const mapped = inspectImportInput(
        { fileName: 'custom.csv', text: unknownCsv },
        CATALOG,
        [],
        {
          date: 'Session Date',
          exercise: 'Lift',
          weight: 'Load',
          reps: 'Repetitions',
          defaultWeightUnit: 'kg',
        },
      );
      expect(mapped.kind).toBe('workout');
      if (mapped.kind === 'workout') {
        expect(mapped.preview.format).toBe('mapped-csv');
        expect(mapped.preview.workouts[0].exercises[0].sets[0].weightKg).toBe(82.5);
      }
    }

    // TSV containing "3x8" must NOT be hijacked by isRoutineTemplateText
    const tsvWith3x8 = ['When\tMove\tMass\tNote', '2026-12-10\tBarbell Bench Press\t80\t3x8'].join('\n');
    const inspectedTsv = inspectImportInput({ fileName: 'custom.tsv', text: tsvWith3x8 }, CATALOG);
    expect(inspectedTsv.kind).toBe('needs-column-mapping');
  });
});
