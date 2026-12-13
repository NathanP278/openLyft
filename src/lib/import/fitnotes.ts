import { lbToKg } from '@/lib/units';
import { readSqliteTables } from './sqlite-reader';
import {
  computeWorkoutFingerprint,
  isPoundUnit,
  mapCategoryToMuscle,
  parseCsvNumber,
  parseCsvRows,
  parseDurationSeconds,
  parseFlexibleDate,
  round2,
  type ImportedExercise,
  type ImportedWeight,
  type ImportedWorkout,
  type RawImportParseResult,
} from './types';

function findCol(headers: string[], matcher: (h: string) => boolean): number {
  return headers.findIndex((h) => matcher(h.trim().toLowerCase()));
}

export function isFitNotesCsv(headers: string[]): boolean {
  const h = new Set(headers.map((x) => x.trim().toLowerCase()));
  return (
    h.has('date') &&
    h.has('exercise') &&
    h.has('category') &&
    h.has('reps') &&
    !h.has('workout') &&
    !h.has('set type')
  );
}

export function parseFitNotesCsv(text: string): RawImportParseResult {
  const rows = parseCsvRows(text);
  if (rows.length < 2) return { format: 'fitnotes-csv', workouts: [], weights: [] };

  const headers = rows[0];
  const dateCol = findCol(headers, (h) => h === 'date');
  const exCol = findCol(headers, (h) => h === 'exercise');
  const catCol = findCol(headers, (h) => h === 'category');
  const weightCol = findCol(headers, (h) => h.startsWith('weight'));
  const repsCol = findCol(headers, (h) => h === 'reps');
  const distCol = findCol(headers, (h) => h === 'distance');
  const distUnitCol = findCol(headers, (h) => h === 'distance unit');
  const timeCol = findCol(headers, (h) => h === 'time');
  const commentCol = findCol(headers, (h) => h === 'comment');

  const isLbs = weightCol >= 0 && isPoundUnit(headers[weightCol]);
  const get = (row: string[], idx: number): string => (idx >= 0 && idx < row.length ? row[idx].trim() : '');

  interface DayBucket {
    workout: ImportedWorkout;
    blocks: ImportedExercise[];
  }
  const byDay = new Map<string, DayBucket>();

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const dateInfo = parseFlexibleDate(get(r, dateCol));
    const exName = get(r, exCol);
    if (!dateInfo || !exName) continue;

    let bucket = byDay.get(dateInfo.date);
    if (!bucket) {
      bucket = {
        workout: {
          fingerprint: '',
          date: dateInfo.date,
          startedAt: dateInfo.ms,
          finishedAt: dateInfo.ms,
          durationSec: 0,
          name: `FitNotes (${dateInfo.date})`,
          exercises: [],
        },
        blocks: [],
      };
      byDay.set(dateInfo.date, bucket);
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

    const rawW = parseCsvNumber(get(r, weightCol));
    const weightKg = rawW != null ? round2(isLbs ? lbToKg(rawW) : rawW) : null;
    const reps = parseCsvNumber(get(r, repsCol));
    const durationSec = parseDurationSeconds(get(r, timeCol));
    const rawDist = parseCsvNumber(get(r, distCol));
    const distUnit = get(r, distUnitCol).toLowerCase();
    let distanceM: number | null = null;
    if (rawDist != null && rawDist > 0) {
      distanceM = /^(?:mi|mile)/.test(distUnit)
        ? Math.round(rawDist * 1609.344)
        : /^(?:km|kilomet)/.test(distUnit)
          ? Math.round(rawDist * 1000)
          : Math.round(rawDist);
    }

    ex.sets.push({
      phase: 'work',
      type: 'normal',
      weightKg,
      reps: reps != null ? Math.round(reps) : null,
      durationSec: durationSec > 0 ? durationSec : null,
      distanceM,
      note: get(r, commentCol) || null,
    });
  }

  const workouts = Array.from(byDay.values())
    .map((b) => {
      b.workout.exercises = b.blocks.filter((e) => e.sets.length > 0);
      b.workout.fingerprint = computeWorkoutFingerprint(b.workout.date, b.workout.exercises);
      return b.workout;
    })
    .filter((w) => w.exercises.some((e) => e.sets.length > 0));

  return { format: 'fitnotes-csv', workouts, weights: [] };
}

function asNum(v: string | number | null | undefined): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v === 'string') {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

function asStr(v: string | number | null | undefined): string {
  return typeof v === 'string' ? v : '';
}

export function parseFitNotesSqlite(bytes: Uint8Array): RawImportParseResult {
  const tables = readSqliteTables(bytes);
  const logs = tables.training_log;
  const exerciseRows = tables.exercise;
  if (!logs || !exerciseRows) {
    throw new Error('SQLite database does not contain FitNotes tables (training_log, exercise).');
  }

  const categories = new Map<number, string>();
  for (const row of tables.category ?? []) {
    categories.set(Math.trunc(asNum(row._id)), asStr(row.name));
  }

  const exercises = new Map<number, { name: string; muscle: ReturnType<typeof mapCategoryToMuscle> }>();
  for (const row of exerciseRows) {
    const id = Math.trunc(asNum(row._id));
    const name = asStr(row.name).trim();
    if (!name) continue;
    const catName = categories.get(Math.trunc(asNum(row.category_id)));
    exercises.set(id, { name, muscle: mapCategoryToMuscle(catName) });
  }

  interface DayBucket {
    workout: ImportedWorkout;
    blocks: ImportedExercise[];
  }
  const byDay = new Map<string, DayBucket>();

  for (const log of logs) {
    const reps = Math.trunc(asNum(log.reps));
    const durationSec = Math.trunc(asNum(log.duration_seconds));
    const rawDist = asNum(log.distance);
    const distUnitId = Math.trunc(asNum(log.distance_unit_id));
    // FitNotes SQLite distance_unit_id: 1 = km, 2 = mi, 3 = m (default m if unknown)
    const distanceM =
      rawDist > 0
        ? distUnitId === 1
          ? Math.round(rawDist * 1000)
          : distUnitId === 2
            ? Math.round(rawDist * 1609.344)
            : Math.round(rawDist)
        : null;
    if (reps <= 0 && durationSec <= 0 && distanceM == null) continue;

    const dateInfo = parseFlexibleDate(asStr(log.date));
    if (!dateInfo) continue;

    const exInfo = exercises.get(Math.trunc(asNum(log.exercise_id)));
    if (!exInfo) continue;

    let bucket = byDay.get(dateInfo.date);
    if (!bucket) {
      bucket = {
        workout: {
          fingerprint: '',
          date: dateInfo.date,
          startedAt: dateInfo.ms,
          finishedAt: dateInfo.ms,
          durationSec: 0,
          name: `FitNotes (${dateInfo.date})`,
          exercises: [],
        },
        blocks: [],
      };
      byDay.set(dateInfo.date, bucket);
    }

    const lastEx = bucket.blocks[bucket.blocks.length - 1];
    let ex: ImportedExercise;
    if (lastEx && lastEx.sourceName === exInfo.name) {
      ex = lastEx;
    } else {
      ex = {
        sourceName: exInfo.name,
        primaryMuscleHint: exInfo.muscle,
        sets: [],
      };
      bucket.blocks.push(ex);
    }

    const weightKg = round2(asNum(log.metric_weight));
    ex.sets.push({
      phase: 'work',
      type: 'normal',
      weightKg: weightKg > 0 ? weightKg : null,
      reps: reps > 0 ? reps : null,
      durationSec: durationSec > 0 ? durationSec : null,
      distanceM,
      note: asStr(log.comment).trim() || null,
    });
  }

  const weights: ImportedWeight[] = [];
  const measRows = tables.measurement ?? [];
  const recRows = tables.measurementrecord ?? [];
  if (measRows.length > 0 && recRows.length > 0) {
    const units = new Map<number, string>();
    for (const u of tables.measurementunit ?? []) {
      units.set(Math.trunc(asNum(u._id)), asStr(u.short_name).toLowerCase());
    }
    let bwId: number | null = null;
    let inLb = false;
    for (const m of measRows) {
      if (asStr(m.name).trim().toLowerCase() === 'bodyweight') {
        bwId = Math.trunc(asNum(m._id));
        inLb = isPoundUnit(units.get(Math.trunc(asNum(m.unit_id))) ?? '');
        break;
      }
    }
    if (bwId != null) {
      for (const rec of recRows) {
        if (Math.trunc(asNum(rec.measurement_id)) !== bwId) continue;
        const dateInfo = parseFlexibleDate(asStr(rec.date));
        const val = asNum(rec.value);
        if (!dateInfo || val <= 0) continue;
        weights.push({
          date: dateInfo.date,
          weightKg: round2(inLb ? lbToKg(val) : val),
        });
      }
    }
  }

  const workouts = Array.from(byDay.values())
    .map((b) => {
      b.workout.exercises = b.blocks.filter((e) => e.sets.length > 0);
      b.workout.fingerprint = computeWorkoutFingerprint(b.workout.date, b.workout.exercises);
      return b.workout;
    })
    .filter((w) => w.exercises.some((e) => e.sets.length > 0));

  return { format: 'fitnotes-sqlite', workouts, weights };
}
