import { lbToKg } from '@/lib/units';
import {
  computeWorkoutFingerprint,
  isPoundUnit,
  parseCsvNumber,
  parseDelimitedRows,
  parseFlexibleDate,
  round2,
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

export function isJefitCsv(headers: string[]): boolean {
  const h = new Set(headers.map((x) => x.trim().toLowerCase()));
  return (
    (h.has('ename') && (h.has('logs') || h.has('mydate') || h.has('starttime'))) ||
    (h.has('logs') && (h.has('exercise') || h.has('exercise name')) && (h.has('date') || h.has('mydate')))
  );
}

export function parseJefitCsv(text: string): RawImportParseResult {
  const rows = parseDelimitedRows(text);
  if (rows.length < 2) return { format: 'jefit-csv', workouts: [], weights: [] };

  const headers = rows[0];
  const dateCol = headerIndex(headers, ['mydate', 'date']);
  const timeCol = headerIndex(headers, ['starttime', 'start_time', 'time']);
  const exCol = headerIndex(headers, ['ename', 'exercise name', 'exercise']);
  const logsCol = headerIndex(headers, ['logs']);
  const weightCol = headerIndex(headers, [
    'weight',
    'weight (kg)',
    'weight (kgs)',
    'weight (lbs)',
    'weight (lb)',
    'weight (pounds)',
  ]);
  const repsCol = headerIndex(headers, ['reps']);
  const unitCol = headerIndex(headers, ['unit', 'weight unit']);
  const noteCol = headerIndex(headers, ['note', 'notes', 'comment']);

  const weightHeader = weightCol >= 0 ? headers[weightCol].toLowerCase() : '';
  const get = (row: string[], idx: number): string => (idx >= 0 && idx < row.length ? row[idx].trim() : '');

  interface Bucket {
    workout: ImportedWorkout;
    blocks: ImportedExercise[];
  }
  const buckets = new Map<string, Bucket>();

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const rawDate = get(r, dateCol);
    const rawTime = get(r, timeCol);
    const combinedDate = rawTime && !rawDate.includes(':') ? `${rawDate} ${rawTime}` : rawDate;
    const dateInfo = parseFlexibleDate(combinedDate) ?? parseFlexibleDate(rawDate);
    const exName = get(r, exCol);
    if (!dateInfo || !exName) continue;

    const bucketKey = `${dateInfo.date}|${rawTime || 'session'}`;
    let bucket = buckets.get(bucketKey);
    if (!bucket) {
      bucket = {
        workout: {
          fingerprint: '',
          date: dateInfo.date,
          startedAt: dateInfo.ms,
          finishedAt: dateInfo.ms,
          durationSec: 0,
          name: `JEFIT (${dateInfo.date})`,
          exercises: [],
        },
        blocks: [],
      };
      buckets.set(bucketKey, bucket);
    }

    const lastEx = bucket.blocks[bucket.blocks.length - 1];
    let ex: ImportedExercise;
    if (lastEx && lastEx.sourceName === exName) {
      ex = lastEx;
    } else {
      ex = { sourceName: exName, sets: [] };
      bucket.blocks.push(ex);
    }

    const rowUnit = get(r, unitCol).toLowerCase();
    const logsRaw = get(r, logsCol);
    const note = get(r, noteCol) || null;

    if (logsRaw) {
      const defaultPackedLb = rowUnit ? isPoundUnit(rowUnit) : isPoundUnit(weightHeader);
      const tokenRe = /(\d+(?:[.,]\d+)?)\s*(kg|lbs?|lb|pounds?)?\s*[x×]\s*(\d+)/gi;
      let m: RegExpExecArray | null;
      while ((m = tokenRe.exec(logsRaw)) !== null) {
        const w = parseCsvNumber(m[1]);
        const tokUnit = (m[2] ?? '').toLowerCase();
        const isLb = tokUnit ? isPoundUnit(tokUnit) : defaultPackedLb;
        const set: ImportedSet = {
          phase: 'work',
          type: 'normal',
          weightKg: w != null ? round2(isLb ? lbToKg(w) : w) : null,
          reps: Number(m[3]),
          note,
        };
        ex.sets.push(set);
      }
    } else {
      const rawW = parseCsvNumber(get(r, weightCol));
      const rawR = parseCsvNumber(get(r, repsCol));
      const isLb = rowUnit ? isPoundUnit(rowUnit) : isPoundUnit(weightHeader);
      if (rawW != null || rawR != null) {
        ex.sets.push({
          phase: 'work',
          type: 'normal',
          weightKg: rawW != null ? round2(isLb ? lbToKg(rawW) : rawW) : null,
          reps: rawR != null ? Math.round(rawR) : null,
          note,
        });
      }
    }
  }

  const workouts = Array.from(buckets.values())
    .map((b) => {
      b.workout.exercises = b.blocks.filter((e) => e.sets.length > 0);
      b.workout.fingerprint = computeWorkoutFingerprint(b.workout.date, b.workout.exercises);
      return b.workout;
    })
    .filter((w) => w.exercises.length > 0);

  return { format: 'jefit-csv', workouts, weights: [] };
}
