import type { MuscleSlug } from '@/types/exercise';
import type { RoutineSetTarget } from '@/types/workout';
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
  setTargets?: RoutineSetTarget[];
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

export function isPoundUnit(raw: string | undefined | null): boolean {
  if (!raw) return false;
  const s = raw.trim().toLowerCase();
  if (!s) return false;
  return /\blbs?\b|\bpounds?\b/i.test(s) || s.startsWith('lb') || s.startsWith('pound');
}

export function rirToRpe(rir: number | null | undefined): number | null {
  if (rir == null || !Number.isFinite(rir)) return null;
  return round2(Math.max(5, Math.min(10, 10 - rir)));
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

const WHITESPACE_ALL_RE = /\s+/g;
const THOUSANDS_COMMA_RE = /^-?\d{1,3}(?:,\d{3})+$/;
const DOT_GLOBAL_RE = /\./g;
const COMMA_GLOBAL_RE = /,/g;
const ISO_UTC_OFFSET_RE = /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:?\d{2})$/i;
const ISO_LOCAL_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/;
const AT_WORD_RE = /\bat\b/gi;
const AMPM_SPACE_RE = /(\d)(am|pm)\b/gi;
const MONTH_WITH_DAY_OR_YEAR_RE =
  /(?:\b\d{1,2}\s+(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b|\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,4}\b)/i;
const NUMERIC_DATE_RE = /\b\d{1,4}[/-]\d{1,2}[/-]\d{1,4}\b/;

export function parseCsvNumber(raw: string | undefined | null): number | null {
  if (raw == null) return null;
  let cleaned = raw.trim();
  if (!cleaned) return null;
  if (cleaned.indexOf(' ') !== -1 || cleaned.indexOf('\t') !== -1) {
    cleaned = cleaned.replace(WHITESPACE_ALL_RE, '');
    if (!cleaned) return null;
  }
  const hasComma = cleaned.indexOf(',') !== -1;
  if (hasComma) {
    if (cleaned.indexOf('.') !== -1) {
      cleaned =
        cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')
          ? cleaned.replace(DOT_GLOBAL_RE, '').replace(',', '.')
          : cleaned.replace(COMMA_GLOBAL_RE, '');
    } else {
      cleaned = THOUSANDS_COMMA_RE.test(cleaned)
        ? cleaned.replace(COMMA_GLOBAL_RE, '')
        : cleaned.replace(COMMA_GLOBAL_RE, '.');
    }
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
  const m = d.getMonth() + 1;
  const day = d.getDate();
  return `${y}-${m < 10 ? '0' : ''}${m}-${day < 10 ? '0' : ''}${day}`;
}

export function parseFlexibleDate(raw: string | undefined | null): { date: string; ms: number } | null {
  if (!raw) return null;
  const s = raw.trim();
  if (!s) return null;

  // Explicit timezone offset or UTC 'Z' (e.g. 2026-12-11T07:00:00.000Z): preserve exact instant
  if (s.length >= 20 && s.charCodeAt(10) === 84 && ISO_UTC_OFFSET_RE.test(s)) {
    const parsedUtc = Date.parse(s);
    if (Number.isFinite(parsedUtc)) {
      return { date: s.slice(0, 10), ms: parsedUtc };
    }
  }

  // YYYY-MM-DD (optional local HH:mm[:ss])
  if (s.length >= 10 && s.charCodeAt(4) === 45 && s.charCodeAt(7) === 45) {
    const isoMatch = ISO_LOCAL_DATE_RE.exec(s);
    if (isoMatch) {
      const [, y, mo, da, hh, mm, ss] = isoMatch;
      const year = Number(y);
      const month = Number(mo);
      const day = Number(da);
      const d = new Date(
        year,
        month - 1,
        day,
        hh ? Number(hh) : 12,
        mm ? Number(mm) : 0,
        ss ? Number(ss) : 0,
      );
      if (
        !Number.isNaN(d.getTime()) &&
        d.getFullYear() === year &&
        d.getMonth() === month - 1 &&
        d.getDate() === day
      ) {
        return { date: `${y}-${mo}-${da}`, ms: d.getTime() };
      }
      return null;
    }
  }

  // Hevy / natural style: "10 Dec 2026, 09:00", "Monday, Dec 10, 2026 at 9:00am", "12/10/2026"
  const cleaned = s
    .replace(COMMA_GLOBAL_RE, ' ')
    .replace(AT_WORD_RE, ' ')
    .replace(AMPM_SPACE_RE, '$1 $2')
    .replace(WHITESPACE_ALL_RE, ' ')
    .trim();

  // Guard against V8 Date.parse false positives like "Bench Press 2" or "Leg Press 45"
  if (!MONTH_WITH_DAY_OR_YEAR_RE.test(cleaned) && !NUMERIC_DATE_RE.test(cleaned)) {
    return null;
  }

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
    if (colonParts.length === 3) return Math.round(colonParts[0] * 3600 + colonParts[1] * 60 + colonParts[2]);
    return Math.round(colonParts[0] * 60 + colonParts[1]);
  }

  // "1h 15m 30s", "1.5h", or "45m"
  let total = 0;
  const h = /(\d+(?:[.,]\d+)?)\s*h/.exec(s);
  const m = /(\d+(?:[.,]\d+)?)\s*m/.exec(s);
  const sec = /(\d+(?:[.,]\d+)?)\s*s/.exec(s);
  if (h) total += Number(h[1].replace(',', '.')) * 3600;
  if (m) total += Number(m[1].replace(',', '.')) * 60;
  if (sec) total += Number(sec[1].replace(',', '.'));
  return Math.round(total);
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
  const startOffset = rawText.length > 0 && rawText.charCodeAt(0) === 0xfeff ? 1 : 0;
  const text = startOffset === 0 ? rawText : rawText.slice(1);
  const delimiter = forcedDelimiter ?? detectCsvDelimiter(text);
  const len = text.length;

  const rows: string[][] = [];
  let row: string[] = [];
  let rowHasContent = false;

  // Fast single-character delimiter path (covers ',', ';', '\t', etc.)
  if (delimiter.length === 1) {
    const delimCode = delimiter.charCodeAt(0);
    let i = 0;

    while (i < len) {
      let cell: string;
      const firstCode = text.charCodeAt(i);

      if (firstCode === 34) {
        // Quoted field
        i++;
        let segStart = i;
        let parts: string[] | null = null;
        let closed = false;
        while (i < len) {
          const c = text.charCodeAt(i);
          if (c === 34) {
            if (i + 1 < len && text.charCodeAt(i + 1) === 34) {
              if (!parts) parts = [];
              parts.push(text.slice(segStart, i), '"');
              i += 2;
              segStart = i;
              continue;
            }
            // Closing quote
            const tail = text.slice(segStart, i);
            i++;
            const afterStart = i;
            while (i < len) {
              const ac = text.charCodeAt(i);
              if (ac === delimCode || ac === 10 || ac === 13) break;
              i++;
            }
            if (parts) {
              parts.push(tail);
              if (i > afterStart) parts.push(text.slice(afterStart, i));
              cell = parts.join('');
            } else {
              cell = i > afterStart ? tail + text.slice(afterStart, i) : tail;
            }
            closed = true;
            break;
          }
          i++;
        }
        if (!closed) {
          const tail = text.slice(segStart, len);
          cell = parts ? parts.concat(tail).join('') : tail;
        }
        if (!rowHasContent && cell!.trim().length > 0) rowHasContent = true;
        row.push(cell!);
      } else {
        // Unquoted field: slice in one shot
        const cellStart = i;
        while (i < len) {
          const c = text.charCodeAt(i);
          if (c === delimCode || c === 10 || c === 13) break;
          if (!rowHasContent && c > 32) rowHasContent = true;
          i++;
        }
        cell = i === cellStart ? '' : text.slice(cellStart, i);
        if (!rowHasContent && cell.length > 0 && cell.trim().length > 0) rowHasContent = true;
        row.push(cell);
      }

      if (i < len) {
        const sep = text.charCodeAt(i);
        if (sep === delimCode) {
          i++;
          if (i === len) {
            row.push('');
          }
        } else if (sep === 13) {
          if (i + 1 < len && text.charCodeAt(i + 1) === 10) i += 2;
          else i++;
          if (rowHasContent) rows.push(row);
          row = [];
          rowHasContent = false;
        } else if (sep === 10) {
          i++;
          if (rowHasContent) rows.push(row);
          row = [];
          rowHasContent = false;
        }
      }
    }

    if (row.length > 0 && rowHasContent) rows.push(row);
    return rows;
  }

  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < len; i++) {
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

const CATEGORY_TO_MUSCLE: Record<string, MuscleSlug> = {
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
  neck: 'neck',
  'neck flexors': 'neck',
  'neck extensors': 'neck',
  cervical: 'neck',
  sternocleidomastoid: 'neck',
  splenius: 'neck',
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

export function mapCategoryToMuscle(raw: string | undefined | null): MuscleSlug | undefined {
  const key = (raw ?? '').trim().toLowerCase();
  if (!key) return undefined;
  return CATEGORY_TO_MUSCLE[key];
}
