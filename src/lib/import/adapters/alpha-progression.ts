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

export function isAlphaProgressionCsv(headers: string[]): boolean {
  const h = new Set(headers.map((x) => x.trim().toLowerCase()));
  if (h.has('exercise_title') || h.has('workout_name') || h.has('set_order') || h.has('set index')) {
    return false;
  }
  const hasCore = h.has('workout') && h.has('date') && h.has('exercise') && (h.has('set') || h.has('set number'));
  if (!hasCore) return false;
  if (h.has('rir') || h.has('target rir')) return true;
  return h.has('unit') && !h.has('comment') && !h.has('category') && !h.has('set type');
}

export function parseAlphaProgressionCsv(text: string): RawImportParseResult {
  const rows = parseDelimitedRows(text);
  if (rows.length < 2) return { format: 'alpha-progression-csv', workouts: [], weights: [] };

  const headers = rows[0];
  const dateCol = headerIndex(headers, ['date']);
  const workoutCol = headerIndex(headers, ['workout']);
  const exCol = headerIndex(headers, ['exercise']);
  const setCol = headerIndex(headers, ['set', 'set number']);
  const weightCol = headerIndex(headers, [
    'weight',
    'weight (kg)',
    'weight (kgs)',
    'weight (lbs)',
    'weight (lb)',
    'weight (pounds)',
  ]);
  const repsCol = headerIndex(headers, ['reps']);
  const rirCol = headerIndex(headers, ['rir', 'target rir']);
  const rpeCol = headerIndex(headers, ['rpe']);
  const unitCol = headerIndex(headers, ['unit', 'weight unit']);
  const noteCol = headerIndex(headers, ['notes', 'note']);

  const defaultIsLb = weightCol >= 0 && isPoundUnit(headers[weightCol]);
  const get = (row: string[], idx: number): string => (idx >= 0 && idx < row.length ? row[idx].trim() : '');

  interface AlphaBlock {
    exercise: ImportedExercise;
    seenOrders: Set<number>;
  }
  interface Bucket {
    workout: ImportedWorkout;
    blocks: AlphaBlock[];
  }
  const buckets = new Map<string, Bucket>();

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const dateInfo = parseFlexibleDate(get(r, dateCol));
    const exName = get(r, exCol);
    if (!dateInfo || !exName) continue;

    const workoutName = get(r, workoutCol) || `Alpha Progression (${dateInfo.date})`;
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
    let block: AlphaBlock;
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
    const rawRir = parseCsvNumber(get(r, rirCol));
    const rawRpe = parseCsvNumber(get(r, rpeCol));
    const rir =
      rawRir != null
        ? round2(Math.max(0, Math.min(10, rawRir)))
        : rpeToRir(rawRpe);

    ex.sets.push({
      phase,
      type,
      weightKg: rawW != null ? round2(isLb ? lbToKg(rawW) : rawW) : null,
      reps: reps != null ? Math.round(reps) : null,
      rir,
      note: get(r, noteCol) || null,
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

  return { format: 'alpha-progression-csv', workouts, weights: [] };
}
