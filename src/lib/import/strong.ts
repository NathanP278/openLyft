import { lbToKg } from '@/lib/units';
import {
  computeWorkoutFingerprint,
  parseCsvNumber,
  parseCsvRows,
  parseDurationSeconds,
  parseFlexibleDate,
  round2,
  rpeToRir,
  type ImportedExercise,
  type ImportedSet,
  type ImportedWorkout,
  type RawImportParseResult,
} from './types';

function findCol(headers: string[], candidates: string[]): number {
  const lower = headers.map((h) => h.trim().toLowerCase());
  for (const c of candidates) {
    const idx = lower.indexOf(c);
    if (idx >= 0) return idx;
  }
  return -1;
}

export function isStrongCsv(headers: string[]): boolean {
  const h = new Set(headers.map((x) => x.trim().toLowerCase()));
  return h.has('workout name') && h.has('exercise name') && h.has('set order');
}

export function parseStrongCsv(text: string, fileName = ''): RawImportParseResult {
  const rows = parseCsvRows(text);
  if (rows.length < 2) return { format: 'strong-csv', workouts: [], weights: [] };

  const headers = rows[0];
  const dateCol = findCol(headers, ['date']);
  const nameCol = findCol(headers, ['workout name']);
  const durationCol = findCol(headers, ['duration']);
  const exCol = findCol(headers, ['exercise name']);
  const setOrderCol = findCol(headers, ['set order']);
  const weightCol = findCol(headers, ['weight', 'weight (kg)', 'weight (lbs)', 'weight (lb)']);
  const weightUnitCol = findCol(headers, ['weight unit']);
  const repsCol = findCol(headers, ['reps']);
  const distCol = findCol(headers, ['distance', 'distance (km)', 'distance (mi)', 'distance (m)']);
  const distUnitCol = findCol(headers, ['distance unit']);
  const secCol = findCol(headers, ['seconds', 'duration (sec)']);
  const noteCol = findCol(headers, ['notes']);
  const workoutNoteCol = findCol(headers, ['workout notes']);
  const rpeCol = findCol(headers, ['rpe']);

  const weightHeader = weightCol >= 0 ? headers[weightCol].toLowerCase() : '';
  const distHeader = distCol >= 0 ? headers[distCol].toLowerCase() : '';
  const defaultIsLbs =
    weightHeader.includes('lb') ||
    (!weightHeader.includes('kg') && /\blbs?\b|_lb/i.test(fileName));

  const get = (row: string[], idx: number): string => (idx >= 0 && idx < row.length ? row[idx].trim() : '');

  interface Bucket {
    workout: ImportedWorkout;
    exMap: Map<string, ImportedExercise>;
  }
  const buckets = new Map<string, Bucket>();

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const dateInfo = parseFlexibleDate(get(r, dateCol));
    const exName = get(r, exCol);
    if (!dateInfo || !exName) continue;

    const setOrder = get(r, setOrderCol).toUpperCase();
    if (setOrder === 'REST' || setOrder === 'NOTE') continue;

    const workoutName = get(r, nameCol) || 'Strong Workout';
    const durationSec = parseDurationSeconds(get(r, durationCol));
    const bucketKey = `${dateInfo.ms}|${workoutName}`;

    let bucket = buckets.get(bucketKey);
    if (!bucket) {
      bucket = {
        workout: {
          fingerprint: '',
          date: dateInfo.date,
          startedAt: dateInfo.ms,
          finishedAt: dateInfo.ms + durationSec * 1000,
          durationSec,
          name: workoutName,
          note: get(r, workoutNoteCol) || null,
          exercises: [],
        },
        exMap: new Map(),
      };
      buckets.set(bucketKey, bucket);
    }

    let ex = bucket.exMap.get(exName);
    if (!ex) {
      ex = { sourceName: exName, sets: [] };
      bucket.exMap.set(exName, ex);
      bucket.workout.exercises.push(ex);
    }

    const rowWeightUnit = get(r, weightUnitCol).toLowerCase();
    const rowIsLbs = rowWeightUnit
      ? rowWeightUnit.startsWith('lb')
      : defaultIsLbs;
    const rawW = parseCsvNumber(get(r, weightCol));
    const weightKg = rawW != null ? round2(rowIsLbs ? lbToKg(rawW) : rawW) : null;
    const reps = parseCsvNumber(get(r, repsCol));
    const seconds = parseCsvNumber(get(r, secCol));
    const dist = parseCsvNumber(get(r, distCol));
    const rpe = parseCsvNumber(get(r, rpeCol));

    const phase: ImportedSet['phase'] = setOrder === 'W' ? 'warmup' : 'work';
    const type: ImportedSet['type'] =
      setOrder === 'D' ? 'drop' : setOrder === 'F' ? 'failure' : 'normal';

    const rowDistUnit = get(r, distUnitCol).toLowerCase();
    let distanceM: number | null = null;
    if (dist != null && dist > 0) {
      if (rowDistUnit.startsWith('km') || (!rowDistUnit && distHeader.includes('km'))) {
        distanceM = Math.round(dist * 1000);
      } else if (rowDistUnit.startsWith('mi') || (!rowDistUnit && distHeader.includes('mi'))) {
        distanceM = Math.round(dist * 1609.344);
      } else {
        distanceM = Math.round(dist);
      }
    }

    ex.sets.push({
      phase,
      type,
      weightKg,
      reps: reps != null ? Math.round(reps) : null,
      durationSec: seconds != null && seconds > 0 ? Math.round(seconds) : null,
      distanceM,
      rir: rpeToRir(rpe),
      note: get(r, noteCol) || null,
    });
  }

  const workouts = Array.from(buckets.values())
    .map((b) => {
      b.workout.fingerprint = computeWorkoutFingerprint(b.workout.date, b.workout.exercises);
      return b.workout;
    })
    .filter((w) => w.exercises.some((e) => e.sets.length > 0));

  return { format: 'strong-csv', workouts, weights: [] };
}
