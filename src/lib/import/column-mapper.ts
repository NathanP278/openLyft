import { lbToKg } from '@/lib/units';
import {
  computeWorkoutFingerprint,
  detectCsvDelimiter,
  isPoundUnit,
  mapCategoryToMuscle,
  parseCsvNumber,
  parseDelimitedRows,
  parseDurationSeconds,
  parseFlexibleDate,
  round2,
  rpeToRir,
  type ColumnMapping,
  type ColumnMappingRequest,
  type ImportedExercise,
  type ImportedSet,
  type ImportedWorkout,
  type RawImportParseResult,
} from './types';

export const COLUMN_PRESETS_KEY = 'openlyft_csv_column_presets_v1';

interface StoredColumnPreset {
  name: string;
  headerSignature: string;
  mapping: ColumnMapping;
  updatedAt: number;
}

export function detectDelimiter(text: string): ',' | ';' | '\t' {
  return detectCsvDelimiter(text);
}

function headerSignature(headers: string[]): string {
  return headers
    .map((h) => h.trim().toLowerCase().replace(/\s+/g, ' '))
    .filter(Boolean)
    .join('|');
}

function loadStoredPresets(): StoredColumnPreset[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(COLUMN_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is StoredColumnPreset =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as StoredColumnPreset).name === 'string' &&
        typeof (item as StoredColumnPreset).headerSignature === 'string' &&
        Boolean((item as StoredColumnPreset).mapping),
    );
  } catch {
    return [];
  }
}

export function saveColumnPreset(
  name: string,
  headers: string[],
  mapping: ColumnMapping,
): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const trimmed = name.trim();
    if (!trimmed) return;
    const sig = headerSignature(headers);
    if (!sig) return;
    const existing = loadStoredPresets().filter((p) => p.headerSignature !== sig && p.name !== trimmed);
    existing.unshift({
      name: trimmed,
      headerSignature: sig,
      mapping,
      updatedAt: Date.now(),
    });
    window.localStorage.setItem(COLUMN_PRESETS_KEY, JSON.stringify(existing.slice(0, 25)));
  } catch {
    // Ignore storage quota errors
  }
}

export function findMatchingColumnPreset(
  headers: string[],
): { name: string; mapping: ColumnMapping } | null {
  const sig = headerSignature(headers);
  if (!sig) return null;
  const hit = loadStoredPresets().find((p) => p.headerSignature === sig);
  if (!hit) return null;
  return { name: hit.name, mapping: hit.mapping };
}

export function clearColumnPresets(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(COLUMN_PRESETS_KEY);
  } catch {
    // Ignore
  }
}

function pickHeader(headers: string[], patterns: RegExp[], used: Set<string>): string | undefined {
  for (const pat of patterns) {
    const found = headers.find((h) => !used.has(h) && pat.test(h.trim().toLowerCase()));
    if (found) {
      used.add(found);
      return found;
    }
  }
  return undefined;
}

function disambiguateHeaders(rawHeaders: string[]): string[] {
  const seen = new Map<string, number>();
  return rawHeaders.map((raw, idx) => {
    const base = raw.trim() || `Column ${idx + 1}`;
    const lower = base.toLowerCase();
    const count = seen.get(lower) ?? 0;
    seen.set(lower, count + 1);
    return count === 0 ? base : `${base} (${count + 1})`;
  });
}

export function autoGuessColumnMapping(headers: string[]): Partial<ColumnMapping> {
  const used = new Set<string>();
  const mapping: Partial<ColumnMapping> = {};

  mapping.date = pickHeader(
    headers,
    [/^date$/, /session\s*date/, /workout\s*date/, /start[\s_]*time/, /\bdate\b/, /\bwhen\b/],
    used,
  );
  mapping.exercise = pickHeader(
    headers,
    [/^exercise/, /exercise[\s_]*(name|title)/, /\blift\b/, /\bmovement\b/, /\bactivity\b/],
    used,
  );
  mapping.workoutName = pickHeader(
    headers,
    [/workout[\s_]*(name|title)/, /^workout$/, /^routine$/, /^session(\s*title|\s*name)?$/, /^title$/],
    used,
  );
  mapping.weightUnit = pickHeader(headers, [/weight[\s_]*unit/, /^unit$/], used);
  mapping.weight = pickHeader(headers, [/^weight/, /\bload\b/, /\bmass\b/, /\bkg\b/, /\blbs?\b/], used);
  mapping.reps = pickHeader(headers, [/^reps?$/, /repetitions?/, /\brep\b/], used);
  mapping.rpe = pickHeader(headers, [/\brpe\b/, /\beffort\b/], used);
  mapping.rir = pickHeader(headers, [/\brir\b/], used);
  mapping.duration = pickHeader(headers, [/duration/, /seconds?/, /^time$/], used);
  mapping.distance = pickHeader(headers, [/distance/, /\bkm\b/, /\bmiles?\b/], used);
  mapping.setType = pickHeader(headers, [/set[\s_]*(type|kind)/, /^phase$/], used);
  mapping.setOrder = pickHeader(headers, [/set[\s_]*(order|index|number)/, /^set$/], used);
  mapping.notes = pickHeader(headers, [/notes?/, /comments?/, /memo/], used);
  mapping.supersetId = pickHeader(headers, [/superset/], used);
  mapping.category = pickHeader(headers, [/category/, /muscle/, /body[\s_]*part/], used);
  mapping.startTime = pickHeader(headers, [/start[\s_]*time/], used);
  mapping.endTime = pickHeader(headers, [/end[\s_]*time/], used);

  const weightHeader = (mapping.weight ?? '').toLowerCase();
  mapping.defaultWeightUnit = isPoundUnit(weightHeader) ? 'lb' : 'kg';

  return mapping;
}

export function buildColumnMappingRequest(fileName: string, rawText: string): ColumnMappingRequest {
  const delimiter = detectDelimiter(rawText);
  const rows = parseDelimitedRows(rawText, delimiter);
  const rawHeaders = rows[0] ?? [];
  const sampleRows = rows.slice(1, 6);
  // Drop trailing blank header columns that have no data in sample rows
  let lastNonEmpty = rawHeaders.length - 1;
  while (
    lastNonEmpty >= 0 &&
    !rawHeaders[lastNonEmpty].trim() &&
    sampleRows.every((r) => !(r[lastNonEmpty] ?? '').trim())
  ) {
    lastNonEmpty -= 1;
  }
  const headers = disambiguateHeaders(rawHeaders.slice(0, lastNonEmpty + 1));
  const preset = findMatchingColumnPreset(headers);
  const suggestedMapping = preset ? { ...preset.mapping } : autoGuessColumnMapping(headers);

  return {
    kind: 'needs-column-mapping',
    fileName,
    rawText,
    delimiter,
    headers,
    sampleRows,
    suggestedMapping,
    matchedPresetName: preset?.name,
  };
}

export function parseWithColumnMapping(
  text: string,
  delimiter: ',' | ';' | '\t',
  mapping: ColumnMapping,
): RawImportParseResult {
  if (!mapping.date?.trim() || !mapping.exercise?.trim()) {
    throw new Error('Column mapping requires both Date and Exercise columns.');
  }
  if (
    !mapping.weight?.trim() &&
    !mapping.reps?.trim() &&
    !mapping.duration?.trim() &&
    !mapping.distance?.trim()
  ) {
    throw new Error(
      'Column mapping requires at least one measurement column (Weight, Reps, Duration, or Distance).',
    );
  }

  const rows = parseDelimitedRows(text, delimiter);
  if (rows.length < 2) {
    return { format: 'mapped-csv', workouts: [], weights: [] };
  }

  const headers = disambiguateHeaders(rows[0]);
  const indexOf = (colName?: string): number => {
    if (!colName) return -1;
    const exact = headers.indexOf(colName);
    if (exact >= 0) return exact;
    const lower = colName.trim().toLowerCase();
    return headers.findIndex((h) => h.toLowerCase() === lower);
  };

  const dateCol = indexOf(mapping.date);
  const exCol = indexOf(mapping.exercise);
  const workoutCol = indexOf(mapping.workoutName);
  const startCol = indexOf(mapping.startTime);
  const endCol = indexOf(mapping.endTime);
  const setOrderCol = indexOf(mapping.setOrder);
  const setTypeCol = indexOf(mapping.setType);
  const weightCol = indexOf(mapping.weight);
  const weightUnitCol = indexOf(mapping.weightUnit);
  const repsCol = indexOf(mapping.reps);
  const rpeCol = indexOf(mapping.rpe);
  const rirCol = indexOf(mapping.rir);
  const durCol = indexOf(mapping.duration);
  const distCol = indexOf(mapping.distance);
  const notesCol = indexOf(mapping.notes);
  const supersetCol = indexOf(mapping.supersetId);
  const catCol = indexOf(mapping.category);

  const distHeader = distCol >= 0 ? headers[distCol].toLowerCase() : '';
  const get = (row: string[], idx: number): string => (idx >= 0 && idx < row.length ? row[idx].trim() : '');

  interface Bucket {
    workout: ImportedWorkout;
    blocks: Array<{ key: string; exercise: ImportedExercise; seenOrders: Set<number> }>;
  }
  const buckets = new Map<string, Bucket>();

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const dateRaw = get(r, dateCol);
    const startRaw = get(r, startCol);
    const endRaw = get(r, endCol);
    const combinedStart =
      startRaw && dateRaw && !dateRaw.includes(':') && /^\d{1,2}:\d{2}/.test(startRaw)
        ? `${dateRaw} ${startRaw}`
        : startRaw;
    const dateInfo =
      (combinedStart ? parseFlexibleDate(combinedStart) : null) ??
      parseFlexibleDate(dateRaw);
    const exName = get(r, exCol);
    if (!dateInfo || !exName) continue;

    const combinedEnd =
      endRaw && /^\d{1,2}:\d{2}/.test(endRaw) ? `${dateInfo.date} ${endRaw}` : endRaw;
    const endInfo = parseFlexibleDate(combinedEnd);
    const workoutName = get(r, workoutCol) || `Imported Workout (${dateInfo.date})`;
    const hasExplicitTime =
      Boolean(startRaw) || /\d{1,2}:\d{2}/.test(dateRaw);
    const bucketKey = `${dateInfo.date}|${workoutName}|${hasExplicitTime ? dateInfo.ms : ''}`;

    let bucket = buckets.get(bucketKey);
    if (!bucket) {
      const finishedAt = endInfo && endInfo.ms >= dateInfo.ms ? endInfo.ms : dateInfo.ms;
      const durationSec =
        endInfo && endInfo.ms > dateInfo.ms ? Math.round((endInfo.ms - dateInfo.ms) / 1000) : 0;
      bucket = {
        workout: {
          fingerprint: '',
          date: dateInfo.date,
          startedAt: dateInfo.ms,
          finishedAt,
          durationSec,
          name: workoutName,
          exercises: [],
        },
        blocks: [],
      };
      buckets.set(bucketKey, bucket);
    }

    const supersetRaw = get(r, supersetCol);
    const blockKey = `${exName}|${supersetRaw}`;
    const orderRaw = get(r, setOrderCol);
    const orderNum = parseCsvNumber(orderRaw);
    const orderInt = orderNum != null ? Math.trunc(orderNum) : null;

    const lastBlock = bucket.blocks[bucket.blocks.length - 1];
    let block = lastBlock;
    if (!block || block.key !== blockKey || (orderInt !== null && block.seenOrders.has(orderInt))) {
      block = {
        key: blockKey,
        exercise: {
          sourceName: exName,
          primaryMuscleHint: mapCategoryToMuscle(get(r, catCol)),
          supersetGroupId: supersetRaw ? `ss_${supersetRaw}` : null,
          sets: [],
        },
        seenOrders: new Set<number>(),
      };
      bucket.blocks.push(block);
    }
    if (orderInt !== null) block.seenOrders.add(orderInt);

    const setTypeRaw = `${get(r, setTypeCol)} ${orderRaw}`.toLowerCase();
    const phase: ImportedSet['phase'] =
      /\bwarm/.test(setTypeRaw) || orderRaw.toUpperCase() === 'W' ? 'warmup' : 'work';
    const type: ImportedSet['type'] =
      /\bdrop/.test(setTypeRaw) || orderRaw.toUpperCase() === 'D'
        ? 'drop'
        : /\bfail/.test(setTypeRaw) || orderRaw.toUpperCase() === 'F'
          ? 'failure'
          : 'normal';

    const rowUnit = get(r, weightUnitCol).toLowerCase();
    const isLb = rowUnit ? isPoundUnit(rowUnit) : mapping.defaultWeightUnit === 'lb';
    const rawW = parseCsvNumber(get(r, weightCol));
    const rawR = parseCsvNumber(get(r, repsCol));
    const rawRir = parseCsvNumber(get(r, rirCol));
    const rawRpe = parseCsvNumber(get(r, rpeCol));
    const rawDur = get(r, durCol);
    const durSec = rawDur ? parseDurationSeconds(rawDur) : 0;
    const rawDist = parseCsvNumber(get(r, distCol));

    let distanceM: number | null = null;
    if (rawDist != null && rawDist > 0) {
      if (/\b(?:mi|miles?)\b/.test(distHeader)) distanceM = Math.round(rawDist * 1609.344);
      else if (/\b(?:km|kilomet)/.test(distHeader)) distanceM = Math.round(rawDist * 1000);
      else distanceM = Math.round(rawDist);
    }

    const rir =
      rawRir != null ? round2(Math.max(0, Math.min(10, rawRir))) : rpeToRir(rawRpe);

    block.exercise.sets.push({
      phase,
      type,
      weightKg: rawW != null ? round2(isLb ? lbToKg(rawW) : rawW) : null,
      reps: rawR != null ? Math.round(rawR) : null,
      durationSec: durSec > 0 ? durSec : null,
      distanceM,
      rir,
      note: get(r, notesCol) || null,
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

  return { format: 'mapped-csv', workouts, weights: [] };
}
