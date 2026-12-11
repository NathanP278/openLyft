import { lbToKg } from '@/lib/units';
import {
  computeWorkoutFingerprint,
  parseCsvNumber,
  parseCsvRows,
  parseFlexibleDate,
  round2,
  rpeToRir,
  type ImportedExercise,
  type ImportedSet,
  type ImportedWorkout,
  type RawImportParseResult,
} from './types';

function headerMap(headers: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  headers.forEach((h, i) => {
    out[h.trim().toLowerCase()] = i;
  });
  return out;
}

export function isHevyCsv(headers: string[]): boolean {
  const h = new Set(headers.map((x) => x.trim().toLowerCase()));
  return h.has('exercise_title') && h.has('start_time') && h.has('set_index');
}

export function parseHevyCsv(text: string): RawImportParseResult {
  const rows = parseCsvRows(text);
  if (rows.length < 2) {
    return { format: 'hevy-csv', workouts: [], weights: [] };
  }

  const col = headerMap(rows[0]);
  const get = (row: string[], key: string): string => {
    const idx = col[key];
    return idx != null && idx < row.length ? row[idx].trim() : '';
  };

  const usesLbs = col['weight_lbs'] != null && col['weight_kg'] == null;
  const usesMiles = col['distance_miles'] != null && col['distance_km'] == null;

  interface WorkoutBucket {
    workout: ImportedWorkout;
    exMap: Map<string, ImportedExercise>;
  }
  const buckets = new Map<string, WorkoutBucket>();

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const startParsed = parseFlexibleDate(get(r, 'start_time'));
    const exTitle = get(r, 'exercise_title');
    if (!startParsed || !exTitle) continue;

    const endParsed = parseFlexibleDate(get(r, 'end_time'));
    const title = get(r, 'title') || 'Hevy Workout';
    const description = get(r, 'description') || null;
    const key = `${startParsed.ms}|${title}`;

    let bucket = buckets.get(key);
    if (!bucket) {
      const finishedAt = endParsed && endParsed.ms >= startParsed.ms ? endParsed.ms : startParsed.ms;
      const durationSec = Math.max(0, Math.round((finishedAt - startParsed.ms) / 1000));
      bucket = {
        workout: {
          fingerprint: '',
          date: startParsed.date,
          startedAt: startParsed.ms,
          finishedAt,
          durationSec,
          name: title,
          note: description,
          exercises: [],
        },
        exMap: new Map(),
      };
      buckets.set(key, bucket);
    }

    const supersetRaw = get(r, 'superset_id');
    const exNote = get(r, 'exercise_notes') || null;
    const exKey = `${exTitle}|${supersetRaw}|${exNote ?? ''}`;
    let ex = bucket.exMap.get(exKey);
    if (!ex) {
      ex = {
        sourceName: exTitle,
        supersetGroupId: supersetRaw ? `ss_${supersetRaw}` : null,
        note: exNote,
        sets: [],
      };
      bucket.exMap.set(exKey, ex);
      bucket.workout.exercises.push(ex);
    }

    const rawSetType = get(r, 'set_type').toLowerCase();
    const phase: ImportedSet['phase'] = rawSetType === 'warmup' ? 'warmup' : 'work';
    const type: ImportedSet['type'] =
      rawSetType === 'dropset' || rawSetType === 'drop'
        ? 'drop'
        : rawSetType === 'failure'
          ? 'failure'
          : 'normal';

    const rawKg = parseCsvNumber(get(r, 'weight_kg'));
    const rawLbs = parseCsvNumber(get(r, 'weight_lbs'));
    let weightKg: number | null = null;
    if (rawKg != null) weightKg = round2(rawKg);
    else if (rawLbs != null || usesLbs) {
      weightKg = rawLbs != null ? round2(lbToKg(rawLbs)) : null;
    }

    const reps = parseCsvNumber(get(r, 'reps'));
    const durationSec = parseCsvNumber(get(r, 'duration_seconds'));
    const rawDistKm = parseCsvNumber(get(r, 'distance_km'));
    const rawDistMi = parseCsvNumber(get(r, 'distance_miles'));
    let distanceM: number | null = null;
    if (rawDistKm != null) distanceM = Math.round(rawDistKm * 1000);
    else if (rawDistMi != null && usesMiles) distanceM = Math.round(rawDistMi * 1609.344);

    const rpe = parseCsvNumber(get(r, 'rpe'));
    ex.sets.push({
      phase,
      type,
      weightKg,
      reps: reps != null ? Math.round(reps) : null,
      durationSec: durationSec != null ? Math.round(durationSec) : null,
      distanceM,
      rir: rpeToRir(rpe),
    });
  }

  const workouts = Array.from(buckets.values())
    .map((b) => {
      b.workout.fingerprint = computeWorkoutFingerprint(b.workout.date, b.workout.exercises);
      return b.workout;
    })
    .filter((w) => w.exercises.some((e) => e.sets.length > 0));

  return { format: 'hevy-csv', workouts, weights: [] };
}

export function isHevyText(text: string): boolean {
  return /\bSet\s+\d+:\s+/i.test(text) && /\bx\s*\d+/i.test(text);
}

export function parseHevyText(text: string): RawImportParseResult {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  const nonEmpty = lines.filter(Boolean);
  if (nonEmpty.length < 2) {
    return { format: 'hevy-text', workouts: [], weights: [] };
  }

  const title = nonEmpty[0] || 'Hevy Workout';
  let parsedDate = parseFlexibleDate(nonEmpty[1]);
  let startLine = parsedDate ? 2 : 1;
  if (!parsedDate) {
    for (let i = 1; i < Math.min(5, nonEmpty.length); i++) {
      const attempt = parseFlexibleDate(nonEmpty[i]);
      if (attempt) {
        parsedDate = attempt;
        startLine = i + 1;
        break;
      }
    }
  }
  const now = new Date();
  const dateInfo = parsedDate ?? {
    date: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`,
    ms: now.getTime(),
  };

  const exercises: ImportedExercise[] = [];
  let currentEx: ImportedExercise | null = null;
  const setRe = /^(?:Set\s+\d+|Warm\s*up(?:\s+set)?)\s*:\s*(.+)$/i;

  for (let i = startLine; i < nonEmpty.length; i++) {
    const line = nonEmpty[i];
    if (/^https?:\/\//i.test(line) || /^logged with hevy/i.test(line)) continue;

    const m = setRe.exec(line);
    if (m) {
      if (!currentEx) continue;
      const body = m[1];
      const isWarmup = /^warm/i.test(line) || /\[warm/i.test(body);
      const isDrop = /\[drop/i.test(body);
      const isFail = /\[fail/i.test(body);

      const weightReps = /(\d+(?:\.\d+)?)\s*(kg|lbs?|lb)\s*[x×]\s*(\d+)/i.exec(body);
      const bwReps = /(\d+)\s*reps?/i.exec(body);
      const rpeMatch = /rpe\s*(\d+(?:\.\d+)?)/i.exec(body);

      let weightKg: number | null = null;
      let reps: number | null = null;
      if (weightReps) {
        const val = Number(weightReps[1]);
        weightKg = weightReps[2].toLowerCase().startsWith('lb') ? round2(lbToKg(val)) : round2(val);
        reps = Number(weightReps[3]);
      } else if (bwReps) {
        reps = Number(bwReps[1]);
      }

      currentEx.sets.push({
        phase: isWarmup ? 'warmup' : 'work',
        type: isDrop ? 'drop' : isFail ? 'failure' : 'normal',
        weightKg,
        reps,
        rir: rpeMatch ? rpeToRir(Number(rpeMatch[1])) : null,
      });
    } else {
      currentEx = { sourceName: line, sets: [] };
      exercises.push(currentEx);
    }
  }

  const validExercises = exercises.filter((e) => e.sets.length > 0);
  if (validExercises.length === 0) {
    return { format: 'hevy-text', workouts: [], weights: [] };
  }

  const workout: ImportedWorkout = {
    fingerprint: computeWorkoutFingerprint(dateInfo.date, validExercises),
    date: dateInfo.date,
    startedAt: dateInfo.ms,
    finishedAt: dateInfo.ms,
    durationSec: 0,
    name: title,
    exercises: validExercises,
  };
  return { format: 'hevy-text', workouts: [workout], weights: [] };
}
