import { lbToKg } from '@/lib/units';
import {
  computeWorkoutFingerprint,
  isPoundUnit,
  parseCsvNumber,
  parseDelimitedRows,
  parseFlexibleDate,
  round2,
  rpeToRir,
  type ImportedExercise,
  type ImportedSet,
  type ImportedWorkout,
  type RawImportParseResult,
} from '../types';

function headerIndex(headers: string[], names: string[]): number {
  const lower = headers.map((h) => h.trim().toLowerCase());
  for (const name of names) {
    const idx = lower.indexOf(name);
    if (idx >= 0) return idx;
  }
  return -1;
}

export function isStrengthLogCsv(headers: string[]): boolean {
  const h = new Set(headers.map((x) => x.trim().toLowerCase()));
  if (h.has('exercise_title') || h.has('workout_name') || h.has('rir') || h.has('set type')) {
    return false;
  }
  return (
    h.has('date') &&
    h.has('workout') &&
    h.has('exercise') &&
    h.has('set') &&
    (h.has('comment') || h.has('comments'))
  );
}

export function parseStrengthLogCsv(text: string): RawImportParseResult {
  const rows = parseDelimitedRows(text);
  if (rows.length < 2) return { format: 'strengthlog-csv', workouts: [], weights: [] };

  const headers = rows[0];
  const dateCol = headerIndex(headers, ['date']);
  const workoutCol = headerIndex(headers, ['workout']);
  const exCol = headerIndex(headers, ['exercise']);
  const setCol = headerIndex(headers, ['set']);
  const weightCol = headerIndex(headers, [
    'weight',
    'weight (kg)',
    'weight (kgs)',
    'weight (lbs)',
    'weight (lb)',
    'weight (pounds)',
  ]);
  const repsCol = headerIndex(headers, ['reps']);
  const rpeCol = headerIndex(headers, ['rpe']);
  const commentCol = headerIndex(headers, ['comment', 'comments']);
  const unitCol = headerIndex(headers, ['unit', 'weight unit']);

  const defaultIsLb = weightCol >= 0 && isPoundUnit(headers[weightCol]);
  const get = (row: string[], idx: number): string => (idx >= 0 && idx < row.length ? row[idx].trim() : '');

  interface StrengthLogBlock {
    exercise: ImportedExercise;
    seenOrders: Set<number>;
  }
  interface Bucket {
    workout: ImportedWorkout;
    blocks: StrengthLogBlock[];
  }
  const buckets = new Map<string, Bucket>();

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const dateInfo = parseFlexibleDate(get(r, dateCol));
    const exName = get(r, exCol);
    if (!dateInfo || !exName) continue;

    const workoutName = get(r, workoutCol) || `StrengthLog (${dateInfo.date})`;
    const key = `${dateInfo.ms}|${workoutName}`;

    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        workout: {
          fingerprint: '',
          date: dateInfo.date,
          startedAt: dateInfo.ms,
          finishedAt: dateInfo.ms,
          durationSec: 0,
          name: workoutName,
          exercises: [],
        },
        blocks: [],
      };
      buckets.set(key, bucket);
    }

    const setCode = get(r, setCol).toUpperCase();
    const numericOrder = /^\d+$/.test(setCode) ? Number(setCode) : null;
    const lastBlock = bucket.blocks[bucket.blocks.length - 1];
    let block: StrengthLogBlock;
    if (
      lastBlock &&
      lastBlock.exercise.sourceName === exName &&
      !(numericOrder !== null && lastBlock.seenOrders.has(numericOrder))
    ) {
      block = lastBlock;
    } else {
      block = { exercise: { sourceName: exName, sets: [] }, seenOrders: new Set<number>() };
      bucket.blocks.push(block);
    }
    if (numericOrder !== null) block.seenOrders.add(numericOrder);
    const ex = block.exercise;

    const phase: ImportedSet['phase'] = setCode === 'W' || setCode.startsWith('WARM') ? 'warmup' : 'work';
    const type: ImportedSet['type'] = setCode === 'D' ? 'drop' : setCode === 'F' ? 'failure' : 'normal';

    const rowUnit = get(r, unitCol).toLowerCase();
    const isLb = rowUnit ? isPoundUnit(rowUnit) : defaultIsLb;
    const rawW = parseCsvNumber(get(r, weightCol));
    const reps = parseCsvNumber(get(r, repsCol));
    const rpe = parseCsvNumber(get(r, rpeCol));

    ex.sets.push({
      phase,
      type,
      weightKg: rawW != null ? round2(isLb ? lbToKg(rawW) : rawW) : null,
      reps: reps != null ? Math.round(reps) : null,
      rir: rpeToRir(rpe),
      note: get(r, commentCol) || null,
    });
  }

  const workouts = Array.from(buckets.values())
    .map((b) => {
      b.workout.exercises = b.blocks
        .map((blk) => blk.exercise)
        .filter((e) => e.sets.length > 0);
      b.workout.fingerprint = computeWorkoutFingerprint(b.workout.date, b.workout.exercises);
      return b.workout;
    })
    .filter((w) => w.exercises.length > 0);

  return { format: 'strengthlog-csv', workouts, weights: [] };
}
