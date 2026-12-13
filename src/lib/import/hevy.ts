import { lbToKg } from '@/lib/units';
import {
  computeWorkoutFingerprint,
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

interface IndexedSetEntry {
  setIndex: number | null;
  rowOrder: number;
  set: ImportedSet;
}

interface HevyExerciseBlock {
  key: string;
  exercise: ImportedExercise;
  entries: IndexedSetEntry[];
  seenIndices: Set<number>;
}

export function parseHevyCsv(text: string): RawImportParseResult {
  const rows = parseDelimitedRows(text);
  if (rows.length < 2) {
    return { format: 'hevy-csv', workouts: [], weights: [] };
  }

  const col = headerMap(rows[0]);
  const get = (row: string[], key: string): string => {
    const idx = col[key];
    return idx != null && idx < row.length ? row[idx].trim() : '';
  };

  const usesLbs = col['weight_lbs'] != null && col['weight_kg'] == null;

  interface WorkoutBucket {
    workout: ImportedWorkout;
    blocks: HevyExerciseBlock[];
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
        blocks: [],
      };
      buckets.set(key, bucket);
    }

    const supersetRaw = get(r, 'superset_id');
    const exNote = get(r, 'exercise_notes') || null;
    const blockKey = `${exTitle}|${supersetRaw}|${exNote ?? ''}`;
    const rawSetIdx = parseCsvNumber(get(r, 'set_index'));
    const setIndex = rawSetIdx != null ? Math.trunc(rawSetIdx) : null;

    const lastBlock = bucket.blocks[bucket.blocks.length - 1];
    const shouldStartNewBlock =
      !lastBlock ||
      lastBlock.key !== blockKey ||
      (setIndex !== null && lastBlock.seenIndices.has(setIndex));

    let block: HevyExerciseBlock;
    if (shouldStartNewBlock) {
      block = {
        key: blockKey,
        exercise: {
          sourceName: exTitle,
          supersetGroupId: supersetRaw ? `ss_${supersetRaw}` : null,
          note: exNote,
          sets: [],
        },
        entries: [],
        seenIndices: new Set<number>(),
      };
      bucket.blocks.push(block);
    } else {
      block = lastBlock;
    }

    if (setIndex !== null) block.seenIndices.add(setIndex);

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
    if (rawDistKm != null && rawDistKm > 0) distanceM = Math.round(rawDistKm * 1000);
    else if (rawDistMi != null && rawDistMi > 0) distanceM = Math.round(rawDistMi * 1609.344);

    const rpe = parseCsvNumber(get(r, 'rpe'));
    block.entries.push({
      setIndex,
      rowOrder: i,
      set: {
        phase,
        type,
        weightKg,
        reps: reps != null ? Math.round(reps) : null,
        durationSec: durationSec != null && durationSec > 0 ? Math.round(durationSec) : null,
        distanceM,
        rir: rpeToRir(rpe),
      },
    });
  }

  const workouts = Array.from(buckets.values())
    .map((b) => {
      b.workout.exercises = b.blocks
        .map((block) => {
          block.entries.sort((a, c) => {
            if (a.setIndex !== null && c.setIndex !== null && a.setIndex !== c.setIndex) {
              return a.setIndex - c.setIndex;
            }
            return a.rowOrder - c.rowOrder;
          });
          block.exercise.sets = block.entries.map((entry) => entry.set);
          return block.exercise;
        })
        .filter((e) => e.sets.length > 0);
      b.workout.fingerprint = computeWorkoutFingerprint(b.workout.date, b.workout.exercises);
      return b.workout;
    })
    .filter((w) => w.exercises.some((e) => e.sets.length > 0));

  return { format: 'hevy-csv', workouts, weights: [] };
}

const HEVY_TEXT_SET_RE = /^(?:Set\s+\d+|Warm\s*up(?:\s+set)?)\s*:\s*(.+)$/i;

export function isHevyText(text: string): boolean {
  const cleaned = text.replace(/^\uFEFF/, '').trim();
  if (!cleaned) return false;
  // Avoid matching tabular CSV/TSV files whose multiline notes happen to contain "Set 1:"
  const firstLine = cleaned.split(/\r?\n/)[0] ?? '';
  if (
    firstLine.includes('\t') ||
    (firstLine.match(/,/g) ?? []).length >= 2 ||
    (firstLine.match(/;/g) ?? []).length >= 2
  ) {
    return false;
  }
  return /^\s*(?:Set\s+\d+|Warm\s*up(?:\s+set)?)\s*:/im.test(cleaned);
}

function isHevyMetaNoise(line: string): boolean {
  return /^https?:\/\//i.test(line) || /^logged with hevy/i.test(line);
}

function parseHevyTextSetBody(line: string, body: string): ImportedSet {
  const isWarmup = /^warm/i.test(line) || /\[warm/i.test(body);
  const isDrop = /\[drop/i.test(body);
  const isFail = /\[fail/i.test(body);

  // Remove bracketed markers & trailing RPE before parsing numbers
  const stripped = body
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\brpe\s*\d+(?:[.,]\d+)?/gi, ' ')
    .trim();

  const bwPlusReps =
    /(?:bw|bodyweight)\s*\+\s*(\d+(?:[.,]\d+)?)\s*(kg|lbs?|lb)\s*[x×]\s*(\d+)\b(?!\s*(?:s\b|m\b|km\b|mi\b|miles?\b|h\b|:))/i.exec(stripped) ??
    /\+\s*(\d+(?:[.,]\d+)?)\s*(kg|lbs?|lb)\s*[x×]\s*(\d+)\b(?!\s*(?:s\b|m\b|km\b|mi\b|miles?\b|h\b|:))/i.exec(stripped);
  const weightReps =
    /(\d+(?:[.,]\d+)?)\s*(kg|lbs?|lb)\s*[x×]\s*(\d+)\b(?!\s*(?:s\b|m\b|km\b|mi\b|miles?\b|h\b|:))/i.exec(stripped);
  const weightOnly = /(\d+(?:[.,]\d+)?)\s*(kg|lbs?|lb)\b/i.exec(stripped);
  const bwReps = /(\d+)\s*reps?/i.exec(stripped);
  const rpeMatch = /rpe\s*(\d+(?:[.,]\d+)?)/i.exec(body);

  let weightKg: number | null = null;
  let reps: number | null = null;
  if (bwPlusReps) {
    const val = Number(bwPlusReps[1].replace(',', '.'));
    weightKg = bwPlusReps[2].toLowerCase().startsWith('lb') ? round2(lbToKg(val)) : round2(val);
    reps = Number(bwPlusReps[3]);
  } else if (weightReps) {
    const val = Number(weightReps[1].replace(',', '.'));
    weightKg = weightReps[2].toLowerCase().startsWith('lb') ? round2(lbToKg(val)) : round2(val);
    reps = Number(weightReps[3]);
  } else {
    if (weightOnly) {
      const val = Number(weightOnly[1].replace(',', '.'));
      weightKg = weightOnly[2].toLowerCase().startsWith('lb') ? round2(lbToKg(val)) : round2(val);
    }
    if (bwReps) {
      reps = Number(bwReps[1]);
    }
  }

  // Distance parsing: "2.5 km", "1.2 mi", "500 m" (ensure "m" is not followed by digits/letters like "1m 30s")
  let distanceM: number | null = null;
  const distKm = /(\d+(?:[.,]\d+)?)\s*km\b/i.exec(stripped);
  const distMi = /(\d+(?:[.,]\d+)?)\s*(?:mi|miles?)\b/i.exec(stripped);
  const distM = /(\d+(?:[.,]\d+)?)\s*m\b(?!\s*\d+\s*s)/i.exec(stripped);
  if (distKm) {
    distanceM = Math.round(Number(distKm[1].replace(',', '.')) * 1000);
  } else if (distMi) {
    distanceM = Math.round(Number(distMi[1].replace(',', '.')) * 1609.344);
  } else if (distM && !/\b\d+\s*h\b/i.test(stripped) && !/\b\d+\s*s\b/i.test(stripped) && !/^\d+\s*m$/i.test(stripped)) {
    distanceM = Math.round(Number(distM[1].replace(',', '.')));
  } else if (distM && /\s+m\b/i.test(stripped) && !/\b\d+\s*[hs]\b/i.test(stripped)) {
    // Explicit space before "m" like "500 m" denotes meters rather than compact "5m" duration
    distanceM = Math.round(Number(distM[1].replace(',', '.')));
  }

  // Duration parsing: "01:30", "1h 15m 30s", "1h 5m", "1m 30s", "45s"
  let durationSec: number | null = null;
  const colonDur = /\b(\d{1,2}:\d{2}(?::\d{2})?)\b/.exec(stripped);
  const hmsDur = /\b(?:(\d+)\s*h)?\s*(?:(\d+)\s*m(?!i\b))?\s*(?:(\d+)\s*s)?\b/i.exec(stripped);
  if (colonDur) {
    const sec = parseDurationSeconds(colonDur[1]);
    if (sec > 0) durationSec = sec;
  } else {
    const hPart = /\b(\d+)\s*h\b/i.exec(stripped);
    const mPart = !distanceM ? /\b(\d+)\s*m(?!i\b)\b/i.exec(stripped) : null;
    const sPart = /\b(\d+)\s*s\b/i.exec(stripped);
    if (hPart || sPart || (mPart && !/\s+m\b/i.test(stripped))) {
      const sec =
        (hPart ? Number(hPart[1]) * 3600 : 0) +
        (mPart ? Number(mPart[1]) * 60 : 0) +
        (sPart ? Number(sPart[1]) : 0);
      if (sec > 0) durationSec = sec;
    } else if (hmsDur && (hmsDur[1] || hmsDur[3])) {
      const sec =
        (hmsDur[1] ? Number(hmsDur[1]) * 3600 : 0) +
        (hmsDur[2] ? Number(hmsDur[2]) * 60 : 0) +
        (hmsDur[3] ? Number(hmsDur[3]) : 0);
      if (sec > 0) durationSec = sec;
    }
  }

  return {
    phase: isWarmup ? 'warmup' : 'work',
    type: isDrop ? 'drop' : isFail ? 'failure' : 'normal',
    weightKg,
    reps,
    durationSec,
    distanceM,
    rir: rpeMatch ? rpeToRir(Number(rpeMatch[1].replace(',', '.'))) : null,
  };
}

export function parseHevyText(text: string): RawImportParseResult {
  const nonEmpty = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !isHevyMetaNoise(l));

  if (nonEmpty.length < 2) {
    return { format: 'hevy-text', workouts: [], weights: [] };
  }

  const now = new Date();
  const fallbackDate = {
    date: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`,
    ms: now.getTime(),
  };

  interface TextWorkoutBuilder {
    name: string;
    dateInfo: { date: string; ms: number };
    exercises: ImportedExercise[];
  }

  const builders: TextWorkoutBuilder[] = [];
  let current: TextWorkoutBuilder | null = null;
  let currentEx: ImportedExercise | null = null;

  let i = 0;
  // Initialize first workout header
  const firstDateAttempt = parseFlexibleDate(nonEmpty[1]);
  if (firstDateAttempt && !HEVY_TEXT_SET_RE.test(nonEmpty[0])) {
    current = { name: nonEmpty[0], dateInfo: firstDateAttempt, exercises: [] };
    builders.push(current);
    i = 2;
  } else {
    let foundDate: { date: string; ms: number } | null = null;
    let startIdx = 1;
    for (let j = 1; j < Math.min(5, nonEmpty.length); j++) {
      if (HEVY_TEXT_SET_RE.test(nonEmpty[j])) break;
      const attempt = parseFlexibleDate(nonEmpty[j]);
      if (attempt) {
        foundDate = attempt;
        startIdx = j + 1;
        break;
      }
    }
    current = {
      name: HEVY_TEXT_SET_RE.test(nonEmpty[0]) ? 'Hevy Workout' : nonEmpty[0],
      dateInfo: foundDate ?? fallbackDate,
      exercises: [],
    };
    builders.push(current);
    i = HEVY_TEXT_SET_RE.test(nonEmpty[0]) ? 0 : startIdx;
  }

  for (; i < nonEmpty.length; i++) {
    const line = nonEmpty[i];
    const m = HEVY_TEXT_SET_RE.exec(line);
    if (m) {
      if (!currentEx && current) {
        currentEx = { sourceName: 'Exercise', sets: [] };
        current.exercises.push(currentEx);
      }
      if (currentEx) {
        currentEx.sets.push(parseHevyTextSetBody(line, m[1]));
      }
      continue;
    }

    // Check if this non-set line starts a new workout block (followed immediately by a date line)
    const nextLine = nonEmpty[i + 1];
    const nextDate = nextLine && !HEVY_TEXT_SET_RE.test(nextLine) ? parseFlexibleDate(nextLine) : null;
    if (nextDate && current && current.exercises.some((e) => e.sets.length > 0)) {
      current = { name: line, dateInfo: nextDate, exercises: [] };
      builders.push(current);
      currentEx = null;
      i += 1; // consume date line
      continue;
    }

    // Ignore standalone date lines right after a header
    if (parseFlexibleDate(line) && current && current.exercises.length === 0) {
      continue;
    }

    currentEx = { sourceName: line, sets: [] };
    current?.exercises.push(currentEx);
  }

  const workouts: ImportedWorkout[] = builders
    .map((b) => {
      const validExercises = b.exercises.filter((e) => e.sets.length > 0);
      if (validExercises.length === 0) return null;
      return {
        fingerprint: computeWorkoutFingerprint(b.dateInfo.date, validExercises),
        date: b.dateInfo.date,
        startedAt: b.dateInfo.ms,
        finishedAt: b.dateInfo.ms,
        durationSec: 0,
        name: b.name || 'Hevy Workout',
        exercises: validExercises,
      } satisfies ImportedWorkout;
    })
    .filter((w): w is ImportedWorkout => w !== null);

  return { format: 'hevy-text', workouts, weights: [] };
}
