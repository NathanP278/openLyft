import { lbToKg } from '@/lib/units';
import {
  computeWorkoutFingerprint,
  isPoundUnit,
  mapCategoryToMuscle,
  parseCsvNumber,
  parseDelimitedRows,
  parseDurationSeconds,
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

export function isRepCountCsv(headers: string[]): boolean {
  const h = new Set(headers.map((x) => x.trim().toLowerCase()));
  if (
    h.has('exercise_title') ||
    h.has('workout_name') ||
    h.has('workout name') ||
    h.has('set index') ||
    h.has('set_index')
  ) {
    return false;
  }
  return h.has('date') && h.has('exercise') && (h.has('set type') || (h.has('workout') && h.has('category')));
}

export function parseRepCountCsv(text: string): RawImportParseResult {
  const rows = parseDelimitedRows(text);
  if (rows.length < 2) return { format: 'repcount-csv', workouts: [], weights: [] };

  const headers = rows[0];
  const dateCol = headerIndex(headers, ['date']);
  const workoutCol = headerIndex(headers, ['workout']);
  const exCol = headerIndex(headers, ['exercise']);
  const catCol = headerIndex(headers, ['category']);
  const weightCol = headerIndex(headers, [
    'weight',
    'weight (kg)',
    'weight (kgs)',
    'weight (lbs)',
    'weight (lb)',
    'weight (pounds)',
  ]);
  const unitCol = headerIndex(headers, ['unit', 'weight unit']);
  const repsCol = headerIndex(headers, ['reps']);
  const rpeCol = headerIndex(headers, ['rpe']);
  const setTypeCol = headerIndex(headers, ['set type']);
  const noteCol = headerIndex(headers, ['notes', 'note']);
  const durCol = headerIndex(headers, ['duration']);
  const setDurCol = headerIndex(headers, ['time', 'set duration', 'seconds']);

  const defaultIsLb = weightCol >= 0 && isPoundUnit(headers[weightCol]);
  const get = (row: string[], idx: number): string => (idx >= 0 && idx < row.length ? row[idx].trim() : '');

  interface Bucket {
    workout: ImportedWorkout;
    blocks: ImportedExercise[];
  }
  const buckets = new Map<string, Bucket>();

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const dateInfo = parseFlexibleDate(get(r, dateCol));
    const exName = get(r, exCol);
    if (!dateInfo || !exName) continue;

    const workoutName = get(r, workoutCol) || `RepCount (${dateInfo.date})`;
    const durationSec = parseDurationSeconds(get(r, durCol));
    const key = `${dateInfo.ms}|${workoutName}`;

    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        workout: {
          fingerprint: '',
          date: dateInfo.date,
          startedAt: dateInfo.ms,
          finishedAt: dateInfo.ms + durationSec * 1000,
          durationSec,
          name: workoutName,
          exercises: [],
        },
        blocks: [],
      };
      buckets.set(key, bucket);
    }

    const lastEx = bucket.blocks[bucket.blocks.length - 1];
    let ex: ImportedExercise;
    if (lastEx && lastEx.sourceName === exName) {
      ex = lastEx;
    } else {
      ex = {
        sourceName: exName,
        primaryMuscleHint: mapCategoryToMuscle(get(r, catCol)),
        sets: [],
      };
      bucket.blocks.push(ex);
    }

    const setTypeRaw = get(r, setTypeCol).toLowerCase();
    const phase: ImportedSet['phase'] =
      setTypeRaw.includes('warm') || setTypeRaw === 'w' ? 'warmup' : 'work';
    const type: ImportedSet['type'] =
      setTypeRaw.includes('drop') || setTypeRaw === 'd'
        ? 'drop'
        : setTypeRaw.includes('fail') || setTypeRaw === 'f'
          ? 'failure'
          : 'normal';

    const rowUnit = get(r, unitCol).toLowerCase();
    const isLb = rowUnit ? isPoundUnit(rowUnit) : defaultIsLb;
    const rawW = parseCsvNumber(get(r, weightCol));
    const reps = parseCsvNumber(get(r, repsCol));
    const rpe = parseCsvNumber(get(r, rpeCol));
    const setDurSec = setDurCol >= 0 ? parseDurationSeconds(get(r, setDurCol)) : 0;

    ex.sets.push({
      phase,
      type,
      weightKg: rawW != null ? round2(isLb ? lbToKg(rawW) : rawW) : null,
      reps: reps != null ? Math.round(reps) : null,
      durationSec: setDurSec > 0 ? setDurSec : null,
      rir: rpeToRir(rpe),
      note: get(r, noteCol) || null,
    });
  }

  const workouts = Array.from(buckets.values())
    .map((b) => {
      b.workout.exercises = b.blocks.filter((e) => e.sets.length > 0);
      b.workout.fingerprint = computeWorkoutFingerprint(b.workout.date, b.workout.exercises);
      return b.workout;
    })
    .filter((w) => w.exercises.length > 0);

  return { format: 'repcount-csv', workouts, weights: [] };
}
