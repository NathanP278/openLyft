import type { MuscleSlug } from '@/types/exercise';
import type { SetPhase, SetType } from '@/types/workout';

export type ImportFormat =
  | 'hevy-csv'
  | 'hevy-text'
  | 'strong-csv'
  | 'fitnotes-csv'
  | 'fitnotes-sqlite'
  | 'opengym-json'
  | 'gymmane-json'
  | 'jefit-csv'
  | 'repcount-csv'
  | 'alpha-progression-csv'
  | 'strengthlog-csv'
  | 'lyfta-csv'
  | 'openlyft-csv'
  | 'mapped-csv'
  | 'openlyft-routines'
  | 'hevy-routine-text'
  | 'generic-csv';

export interface ImportedSideData {
  weightKg?: number | null;
  reps?: number | null;
  durationSec?: number | null;
  rir?: number | null;
  done: boolean;
}

export interface ImportedSet {
  phase: SetPhase;
  type: SetType;
  weightKg?: number | null;
  reps?: number | null;
  partialReps?: number | null;
  durationSec?: number | null;
  distanceM?: number | null;
  rir?: number | null;
  note?: string | null;
  sides?: { L?: ImportedSideData; R?: ImportedSideData } | null;
  drops?: Array<{ weightKg: number; reps: number }> | null;
}

export interface ImportedExercise {
  sourceName: string;
  sourceId?: string;
  primaryMuscleHint?: MuscleSlug;
  supersetGroupId?: string | null;
  note?: string | null;
  sets: ImportedSet[];
}

export interface ImportedWorkout {
  fingerprint: string;
  date: string; // YYYY-MM-DD
  startedAt: number;
  finishedAt: number;
  durationSec: number;
  name: string;
  note?: string | null;
  exercises: ImportedExercise[];
}

export interface ImportedWeight {
  date: string; // YYYY-MM-DD
  weightKg: number;
  recordedAt?: string;
  note?: string;
}

export interface ExerciseMatchCandidate {
  sourceKey: string;
  sourceName: string;
  sourceId?: string;
  matchedExerciseId: string | null;
  matchedExerciseName: string | null;
  confidence: 'remembered' | 'id' | 'exact' | 'fuzzy' | 'unmatched';
  primaryMuscleHint?: MuscleSlug;
  occurrences: number;
}

export interface ImportPreview {
  format: ImportFormat;
  workouts: ImportedWorkout[];
  weights: ImportedWeight[];
  exerciseMatches: ExerciseMatchCandidate[];
  matchedCount: number;
  unmatchedCount: number;
  warnings: string[];
}

export interface RawImportParseResult {
  format: ImportFormat;
  workouts: ImportedWorkout[];
  weights: ImportedWeight[];
  warnings?: string[];
}

export interface ColumnMapping {
  date: string;
  exercise: string;
  weight?: string;
  reps?: string;
  duration?: string;
  distance?: string;
  workoutName?: string;
  startTime?: string;
  endTime?: string;
  setOrder?: string;
  setType?: string;
  weightUnit?: string;
  defaultWeightUnit: 'kg' | 'lb';
  rpe?: string;
  rir?: string;
  notes?: string;
  supersetId?: string;
  category?: string;
}

export interface ColumnMappingRequest {
  kind: 'needs-column-mapping';
  fileName: string;
  rawText: string;
  delimiter: ',' | ';' | '\t';
  headers: string[];
  sampleRows: string[][];
  suggestedMapping: Partial<ColumnMapping>;
  matchedPresetName?: string;
}

export interface ImportedRoutineFolder {
  sourceId?: string;
  name: string;
  order?: number;
}

export interface ImportedRoutineSlot {
  sourceName: string;
  sourceId?: string;
  sets: number;
  warmupSets?: number;
  repsMin?: number | null;
  repsMax?: number | null;
  targetWeightKg?: number | null;
  targetDurationSec?: number | null;
  targetRir?: number | null;
  restSec?: number | null;
  supersetGroupId?: string | null;
  supersetMode?: 'superset' | 'jump' | null;
  note?: string | null;
}

export interface ImportedRoutine {
  sourceId?: string;
  name: string;
  folderSourceId?: string | null;
  folderName?: string | null;
  order?: number;
  note?: string | null;
  slots: ImportedRoutineSlot[];
}

export interface RoutineImportPreview {
  kind: 'routine-import';
  format: 'openlyft-routines' | 'hevy-routine-text';
  folders: ImportedRoutineFolder[];
  routines: ImportedRoutine[];
  exerciseMatches: ExerciseMatchCandidate[];
}

export type ParseOrMapResult =
  | { kind: 'workout'; preview: ImportPreview }
  | { kind: 'needs-column-mapping'; request: ColumnMappingRequest }
  | { kind: 'routine'; preview: RoutineImportPreview };

export const LB_TO_KG_FACTOR = 0.45359237;

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function parseCsvNumber(raw: string | undefined | null): number | null {
  if (raw == null) return null;
  let cleaned = raw.trim().replace(/\s+/g, '');
  if (!cleaned) return null;
  if (cleaned.includes(',') && cleaned.includes('.')) {
    // Both present: whichever occurs last is the decimal separator
    cleaned =
      cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')
        ? cleaned.replace(/\./g, '').replace(',', '.')
        : cleaned.replace(/,/g, '');
  } else if (cleaned.includes(',')) {
    // Thousands grouping like "1,500" or "12,345,678" vs European decimal comma like "82,5"
    cleaned = /^-?\d{1,3}(?:,\d{3})+$/.test(cleaned)
      ? cleaned.replace(/,/g, '')
      : cleaned.replace(/,/g, '.');
  }
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function rpeToRir(rpe: number | null): number | null {
  if (rpe == null || !Number.isFinite(rpe)) return null;
  if (rpe >= 5 && rpe <= 10) {
    return round2(Math.max(0, Math.min(5, 10 - rpe)));
  }
  return null;
}

export function formatIsoDateLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseFlexibleDate(raw: string | undefined | null): { date: string; ms: number } | null {
  if (!raw) return null;
  const s = raw.trim();
  if (!s) return null;

  // Explicit timezone offset or UTC 'Z' (e.g. 2026-12-11T07:00:00.000Z): preserve exact instant
  if (/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(s)) {
    const parsedUtc = Date.parse(s);
    if (Number.isFinite(parsedUtc)) {
      return { date: s.slice(0, 10), ms: parsedUtc };
    }
  }

  // YYYY-MM-DD (optional local HH:mm[:ss])
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
  if (isoMatch) {
    const [, y, mo, da, hh, mm, ss] = isoMatch;
    const d = new Date(
      Number(y),
      Number(mo) - 1,
      Number(da),
      hh ? Number(hh) : 12,
      mm ? Number(mm) : 0,
      ss ? Number(ss) : 0,
    );
    if (!Number.isNaN(d.getTime())) {
      return { date: `${y}-${mo}-${da}`, ms: d.getTime() };
    }
  }

  // Hevy style: "10 Dec 2026, 09:00" or "10 Dec 2026 09:00"
  const cleaned = s.replace(/,/g, ' ').replace(/\s+/g, ' ');
  const parsed = Date.parse(cleaned);
  if (Number.isFinite(parsed)) {
    const d = new Date(parsed);
    return { date: formatIsoDateLocal(d), ms: parsed };
  }

  return null;
}

export function parseDurationSeconds(raw: string | undefined | null): number {
  if (!raw) return 0;
  const s = raw.trim().toLowerCase();
  if (!s) return 0;
  if (/^\d+$/.test(s)) return Number(s);

  // HH:MM:SS or MM:SS
  const colonParts = s.split(':').map((p) => Number(p));
  if (colonParts.length >= 2 && colonParts.every((n) => Number.isFinite(n))) {
    if (colonParts.length === 3) return colonParts[0] * 3600 + colonParts[1] * 60 + colonParts[2];
    return colonParts[0] * 60 + colonParts[1];
  }

  // "1h 15m 30s" or "45m"
  let total = 0;
  const h = /(\d+)\s*h/.exec(s);
  const m = /(\d+)\s*m/.exec(s);
  const sec = /(\d+)\s*s/.exec(s);
  if (h) total += Number(h[1]) * 3600;
  if (m) total += Number(m[1]) * 60;
  if (sec) total += Number(sec[1]);
  return total;
}

export function detectCsvDelimiter(rawText: string): ',' | ';' | '\t' {
  const text = rawText.replace(/^\uFEFF/, '');
  let commas = 0;
  let semicolons = 0;
  let tabs = 0;
  let inQuotes = false;
  let atCellStart = true;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') i++;
        else inQuotes = false;
      }
      continue;
    }
    if (ch === '"' && atCellStart) {
      inQuotes = true;
      atCellStart = false;
    } else if (ch === '\r' || ch === '\n') {
      if (commas > 0 || semicolons > 0 || tabs > 0) break;
      atCellStart = true;
    } else if (ch === ',') {
      commas++;
      atCellStart = true;
    } else if (ch === ';') {
      semicolons++;
      atCellStart = true;
    } else if (ch === '\t') {
      tabs++;
      atCellStart = true;
    } else {
      atCellStart = false;
    }
  }

  if (tabs > commas && tabs >= semicolons) return '\t';
  if (semicolons > commas && semicolons > tabs) return ';';
  return ',';
}

export function parseDelimitedRows(
  rawText: string,
  forcedDelimiter?: ',' | ';' | '\t' | string,
): string[][] {
  const text = rawText.replace(/^\uFEFF/, '');
  const delimiter = forcedDelimiter ?? detectCsvDelimiter(text);

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"' && cell.length === 0) {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some((c) => c.trim().length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      if (row.some((c) => c.trim().length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  row.push(cell);
  if (row.some((c) => c.trim().length > 0)) rows.push(row);
  return rows;
}

export function parseCsvRows(rawText: string, forcedDelimiter?: string): string[][] {
  return parseDelimitedRows(rawText, forcedDelimiter);
}

export function computeWorkoutFingerprint(
  date: string,
  exercises: Array<{ sourceName: string; sets: Array<{ weightKg?: number | null; reps?: number | null; durationSec?: number | null }> }>,
): string {
  const sig = exercises
    .map(
      (ex) =>
        `${ex.sourceName.toLowerCase().trim()}:${ex.sets
          .map((s) => `${Math.round((s.weightKg ?? 0) * 10)}x${s.reps ?? 0}x${s.durationSec ?? 0}`)
          .join(',')}`,
    )
    .join('|');
  // FNV-1a 32-bit hash for compact deterministic fingerprint
  let h = 2166136261;
  const payload = `${date}|${sig}`;
  for (let i = 0; i < payload.length; i++) {
    h = Math.imul(h ^ payload.charCodeAt(i), 16777619) >>> 0;
  }
  return `${date}_${h.toString(36)}`;
}

export function mapCategoryToMuscle(raw: string | undefined | null): MuscleSlug | undefined {
  const key = (raw ?? '').trim().toLowerCase();
  if (!key) return undefined;
  const map: Record<string, MuscleSlug> = {
    chest: 'chest',
    pectorals: 'chest',
    shoulders: 'front-delts',
    delts: 'side-delts',
    back: 'lats',
    lats: 'lats',
    'upper back': 'upper-back',
    'lower back': 'lower-back',
    traps: 'trapezius',
    trapezius: 'trapezius',
    biceps: 'biceps',
    triceps: 'triceps',
    forearms: 'forearm',
    forearm: 'forearm',
    abs: 'abs',
    abdominals: 'abs',
    core: 'abs',
    obliques: 'obliques',
    legs: 'quadriceps',
    quads: 'quadriceps',
    quadriceps: 'quadriceps',
    hamstrings: 'hamstring',
    hamstring: 'hamstring',
    glutes: 'gluteal',
    gluteal: 'gluteal',
    calves: 'calves',
    adductors: 'adductors',
  };
  return map[key];
}
