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

export function isLyftaCsv(headers: string[]): boolean {
  const h = new Set(headers.map((x) => x.trim().toLowerCase()));
  if (h.has('exercise_title') || h.has('start_time') || h.has('set_order')) return false;
  const hasSetIndex = h.has('set index') || h.has('set_index');
  const hasExercise = h.has('exercise') || h.has('exercise name') || h.has('exercise_name');
  return hasSetIndex && hasExercise;
}

interface LyftaEntry {
  setIndex: number | null;
  rowOrder: number;
  set: ImportedSet;
}

interface LyftaBlock {
  sourceName: string;
  entries: LyftaEntry[];
  seenIndices: Set<number>;
}

export function parseLyftaCsv(text: string): RawImportParseResult {
  const rows = parseDelimitedRows(text);
  if (rows.length < 2) return { format: 'lyfta-csv', workouts: [], weights: [] };

  const headers = rows[0];
  const dateCol = headerIndex(headers, ['date', 'workout date', 'workout_date']);
  const workoutCol = headerIndex(headers, ['workout', 'workout name', 'workout_name', 'title']);
  const exCol = headerIndex(headers, ['exercise', 'exercise name', 'exercise_name']);
  const setIdxCol = headerIndex(headers, ['set index', 'set_index']);
  const setTypeCol = headerIndex(headers, ['set type', 'set_type']);
  const weightCol = headerIndex(headers, [
    'weight',
    'weight_kg',
    'weight (kg)',
    'weight (kgs)',
    'weight_lbs',
    'weight (lbs)',
    'weight (lb)',
    'weight (pounds)',
  ]);
  const unitCol = headerIndex(headers, ['unit', 'weight unit']);
  const repsCol = headerIndex(headers, ['reps']);
  const rpeCol = headerIndex(headers, ['rpe']);
  const noteCol = headerIndex(headers, ['notes', 'note', 'exercise_notes']);

  const defaultIsLb = weightCol >= 0 && isPoundUnit(headers[weightCol]);
  const get = (row: string[], idx: number): string => (idx >= 0 && idx < row.length ? row[idx].trim() : '');

  interface Bucket {
    workout: ImportedWorkout;
    blocks: LyftaBlock[];
  }
  const buckets = new Map<string, Bucket>();

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const dateInfo = parseFlexibleDate(get(r, dateCol));
    const exName = get(r, exCol);
    if (!dateInfo || !exName) continue;

    const workoutName = get(r, workoutCol) || `Lyfta (${dateInfo.date})`;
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

    const rawSetIdx = parseCsvNumber(get(r, setIdxCol));
    const setIndex = rawSetIdx != null ? Math.trunc(rawSetIdx) : null;

    const lastBlock = bucket.blocks[bucket.blocks.length - 1];
    let block: LyftaBlock;
    if (
      !lastBlock ||
      lastBlock.sourceName !== exName ||
      (setIndex !== null && lastBlock.seenIndices.has(setIndex))
    ) {
      block = { sourceName: exName, entries: [], seenIndices: new Set() };
      bucket.blocks.push(block);
    } else {
      block = lastBlock;
    }
    if (setIndex !== null) block.seenIndices.add(setIndex);

    const rawType = get(r, setTypeCol).toLowerCase();
    const phase: ImportedSet['phase'] = rawType.includes('warm') ? 'warmup' : 'work';
    const type: ImportedSet['type'] = rawType.includes('drop')
      ? 'drop'
      : rawType.includes('fail')
        ? 'failure'
        : 'normal';

    const rowUnit = get(r, unitCol).toLowerCase();
    const isLb = rowUnit ? isPoundUnit(rowUnit) : defaultIsLb;
    const rawW = parseCsvNumber(get(r, weightCol));
    const reps = parseCsvNumber(get(r, repsCol));
    const rpe = parseCsvNumber(get(r, rpeCol));

    block.entries.push({
      setIndex,
      rowOrder: i,
      set: {
        phase,
        type,
        weightKg: rawW != null ? round2(isLb ? lbToKg(rawW) : rawW) : null,
        reps: reps != null ? Math.round(reps) : null,
        rir: rpeToRir(rpe),
        note: get(r, noteCol) || null,
      },
    });
  }

  const workouts = Array.from(buckets.values())
    .map((b) => {
      b.workout.exercises = b.blocks
        .map((block): ImportedExercise => {
          block.entries.sort((a, c) => {
            if (a.setIndex !== null && c.setIndex !== null && a.setIndex !== c.setIndex) {
              return a.setIndex - c.setIndex;
            }
            return a.rowOrder - c.rowOrder;
          });
          return {
            sourceName: block.sourceName,
            sets: block.entries.map((entry) => entry.set),
          };
        })
        .filter((e) => e.sets.length > 0);
      b.workout.fingerprint = computeWorkoutFingerprint(b.workout.date, b.workout.exercises);
      return b.workout;
    })
    .filter((w) => w.exercises.length > 0);

  return { format: 'lyfta-csv', workouts, weights: [] };
}
