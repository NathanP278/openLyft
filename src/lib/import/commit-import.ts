import { db } from '@/lib/db/openlyft-db';
import { lbToKg } from '@/lib/units';
import { materializeTrainingDays } from '@/lib/workout/training-days';
import type { CatalogExercise, CustomExercise } from '@/types/exercise';
import type { WorkoutExercise, WorkoutSession, WorkoutSet } from '@/types/workout';
import type { WeightLogEntry } from '@/types/suite';
import { isAlphaProgressionCsv, parseAlphaProgressionCsv } from './adapters/alpha-progression';
import { isJefitCsv, parseJefitCsv } from './adapters/jefit';
import { isLyftaCsv, parseLyftaCsv } from './adapters/lyfta';
import { isOpenLyftCsv, parseOpenLyftCsv } from './adapters/openlyft-csv';
import { isRepCountCsv, parseRepCountCsv } from './adapters/repcount';
import { isStrengthLogCsv, parseStrengthLogCsv } from './adapters/strengthlog';
import {
  buildExerciseMatches,
  buildSourceKey,
  invertEquipmentName,
  normalizeExerciseKey,
  saveRememberedMappings,
} from './exercise-matcher';
import { isFitNotesCsv, parseFitNotesCsv, parseFitNotesSqlite } from './fitnotes';
import { isGymManeJson, parseGymManeJson } from './gymmane';
import { isHevyCsv, isHevyText, parseHevyCsv, parseHevyText } from './hevy';
import { isOpenGymJson, parseOpenGymJson } from './opengym';
import {
  buildRoutineImportPreview,
  isOpenLyftRoutinesJson,
  isRoutineTemplateText,
  parseOpenLyftRoutinesJson,
  parseRoutineTemplateText,
} from './routine-import';
import { looksLikeSqlite } from './sqlite-reader';
import { isStrongCsv, parseStrongCsv } from './strong';
import {
  buildColumnMappingRequest,
  detectDelimiter,
  parseWithColumnMapping,
} from './column-mapper';
import {
  computeWorkoutFingerprint,
  isPoundUnit,
  parseCsvNumber,
  parseCsvRows,
  parseFlexibleDate,
  round2,
  type ColumnMapping,
  type ImportFormat,
  type ImportPreview,
  type ImportedExercise,
  type ImportedSet,
  type ImportedWorkout,
  type ParseOrMapResult,
  type RawImportParseResult,
} from './types';

function parseGenericCsv(text: string): RawImportParseResult {
  const rows = parseCsvRows(text);
  if (rows.length < 2) {
    throw new Error('Could not detect a supported workout CSV format.');
  }
  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const dateCol = headers.findIndex((h) => h.includes('date') || h.includes('time'));
  const exCol = headers.findIndex((h) => h.includes('exercise') || h.includes('movement'));
  const weightCol = headers.findIndex((h) => h.includes('weight') || h.includes('load'));
  const repsCol = headers.findIndex((h) => h.includes('rep'));
  if (dateCol < 0 || exCol < 0 || (weightCol < 0 && repsCol < 0)) {
    throw new Error('Unsupported CSV format: expected Date, Exercise, and Weight/Reps columns.');
  }
  const isLb = weightCol >= 0 && isPoundUnit(headers[weightCol]);

  const byDay = new Map<string, { workout: ImportedWorkout; blocks: ImportedExercise[] }>();
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const dateInfo = parseFlexibleDate(r[dateCol]);
    const exName = (r[exCol] ?? '').trim();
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
          name: `Imported Workout (${dateInfo.date})`,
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
      ex = { sourceName: exName, sets: [] };
      bucket.blocks.push(ex);
    }

    const rawW = weightCol >= 0 ? parseCsvNumber(r[weightCol]) : null;
    const rawR = repsCol >= 0 ? parseCsvNumber(r[repsCol]) : null;
    ex.sets.push({
      phase: 'work',
      type: 'normal',
      weightKg: rawW != null ? round2(isLb ? lbToKg(rawW) : rawW) : null,
      reps: rawR != null ? Math.round(rawR) : null,
    });
  }

  const workouts = Array.from(byDay.values()).map((b) => {
    b.workout.exercises = b.blocks.filter((e) => e.sets.length > 0);
    b.workout.fingerprint = computeWorkoutFingerprint(b.workout.date, b.workout.exercises);
    return b.workout;
  });
  return { format: 'generic-csv', workouts, weights: [] };
}

function buildWorkoutPreview(
  rawResult: RawImportParseResult,
  catalog: CatalogExercise[],
  existingCustom: CustomExercise[],
): ImportPreview {
  const exerciseMatches = buildExerciseMatches(rawResult.workouts, catalog, existingCustom);
  const matchedCount = exerciseMatches.filter((m) => m.matchedExerciseId !== null).length;
  const unmatchedCount = exerciseMatches.length - matchedCount;

  return {
    format: rawResult.format,
    workouts: rawResult.workouts,
    weights: rawResult.weights,
    exerciseMatches,
    matchedCount,
    unmatchedCount,
    warnings: rawResult.warnings ?? [],
  };
}

export function inspectImportInput(
  input: { fileName: string; text?: string; bytes?: Uint8Array },
  catalog: CatalogExercise[],
  existingCustom: CustomExercise[] = [],
  columnMapping?: ColumnMapping,
): ParseOrMapResult {
  if (input.bytes && looksLikeSqlite(input.bytes)) {
    return {
      kind: 'workout',
      preview: buildWorkoutPreview(parseFitNotesSqlite(input.bytes), catalog, existingCustom),
    };
  }

  const text =
    input.text ??
    (input.bytes ? new TextDecoder('utf-8').decode(input.bytes) : '');
  const trimmed = text.replace(/^\uFEFF/, '').trim();
  if (!trimmed) {
    throw new Error('Import input is empty.');
  }

  if (columnMapping) {
    const delimiter = detectDelimiter(trimmed);
    const rawResult = parseWithColumnMapping(trimmed, delimiter, columnMapping);
    return {
      kind: 'workout',
      preview: buildWorkoutPreview(rawResult, catalog, existingCustom),
    };
  }

  if (trimmed.startsWith('{')) {
    if (isOpenLyftRoutinesJson(trimmed)) {
      const parsedRoutines = parseOpenLyftRoutinesJson(trimmed);
      return {
        kind: 'routine',
        preview: buildRoutineImportPreview(
          'openlyft-routines',
          parsedRoutines,
          catalog,
          existingCustom,
        ),
      };
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new Error('Invalid JSON file.');
    }
    if (isOpenGymJson(parsed)) {
      return {
        kind: 'workout',
        preview: buildWorkoutPreview(parseOpenGymJson(parsed), catalog, existingCustom),
      };
    }
    if (isGymManeJson(parsed)) {
      return {
        kind: 'workout',
        preview: buildWorkoutPreview(parseGymManeJson(parsed), catalog, existingCustom),
      };
    }
    throw new Error('Unrecognized JSON backup format. For openLyft JSON backups, use Restore Backup.');
  }

  const rows = parseCsvRows(trimmed);
  const headers = rows[0] ?? [];
  if (isOpenLyftCsv(headers)) {
    return {
      kind: 'workout',
      preview: buildWorkoutPreview(parseOpenLyftCsv(trimmed), catalog, existingCustom),
    };
  }
  if (isHevyCsv(headers)) {
    return {
      kind: 'workout',
      preview: buildWorkoutPreview(parseHevyCsv(trimmed), catalog, existingCustom),
    };
  }
  if (isStrongCsv(headers)) {
    return {
      kind: 'workout',
      preview: buildWorkoutPreview(parseStrongCsv(trimmed, input.fileName), catalog, existingCustom),
    };
  }
  if (isAlphaProgressionCsv(headers)) {
    return {
      kind: 'workout',
      preview: buildWorkoutPreview(parseAlphaProgressionCsv(trimmed), catalog, existingCustom),
    };
  }
  if (isRepCountCsv(headers)) {
    return {
      kind: 'workout',
      preview: buildWorkoutPreview(parseRepCountCsv(trimmed), catalog, existingCustom),
    };
  }
  if (isStrengthLogCsv(headers)) {
    return {
      kind: 'workout',
      preview: buildWorkoutPreview(parseStrengthLogCsv(trimmed), catalog, existingCustom),
    };
  }
  if (isLyftaCsv(headers)) {
    return {
      kind: 'workout',
      preview: buildWorkoutPreview(parseLyftaCsv(trimmed), catalog, existingCustom),
    };
  }
  if (isJefitCsv(headers)) {
    return {
      kind: 'workout',
      preview: buildWorkoutPreview(parseJefitCsv(trimmed), catalog, existingCustom),
    };
  }
  if (isFitNotesCsv(headers)) {
    return {
      kind: 'workout',
      preview: buildWorkoutPreview(parseFitNotesCsv(trimmed), catalog, existingCustom),
    };
  }

  if (isHevyText(trimmed)) {
    return {
      kind: 'workout',
      preview: buildWorkoutPreview(parseHevyText(trimmed), catalog, existingCustom),
    };
  }

  if (isRoutineTemplateText(trimmed)) {
    const parsedRoutines = parseRoutineTemplateText(trimmed);
    if (parsedRoutines.routines.length > 0) {
      return {
        kind: 'routine',
        preview: buildRoutineImportPreview(
          'hevy-routine-text',
          parsedRoutines,
          catalog,
          existingCustom,
        ),
      };
    }
  }

  if (rows.length >= 2 && headers.length >= 2) {
    return {
      kind: 'needs-column-mapping',
      request: buildColumnMappingRequest(input.fileName, trimmed),
    };
  }

  throw new Error('Could not detect a supported workout or routine import format.');
}

export function detectAndParseImport(
  input: { fileName: string; text?: string; bytes?: Uint8Array },
  catalog: CatalogExercise[],
  existingCustom: CustomExercise[] = [],
  columnMapping?: ColumnMapping,
): ImportPreview {
  const inspected = inspectImportInput(input, catalog, existingCustom, columnMapping);
  if (inspected.kind === 'workout') return inspected.preview;
  if (inspected.kind === 'needs-column-mapping') {
    const rawResult = parseGenericCsv(inspected.request.rawText);
    return buildWorkoutPreview(rawResult, catalog, existingCustom);
  }
  throw new Error('Input contains routines rather than logged workouts.');
}

function makeSlug(name: string): string {
  const base = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  if (base) return base;
  let h = 2166136261;
  const trimmed = name.trim();
  for (let i = 0; i < trimmed.length; i++) {
    h = Math.imul(h ^ trimmed.charCodeAt(i), 16777619) >>> 0;
  }
  return trimmed ? `ex-${h.toString(36)}` : 'custom-exercise';
}

const sessionFingerprintCache = new WeakMap<WorkoutSession, string>();
const sessionTuplesCache = new WeakMap<WorkoutSession, FlatDedupTuple[]>();
const sessionsByDateCache = new WeakMap<
  WorkoutSession[],
  { len: number; first: WorkoutSession | undefined; last: WorkoutSession | undefined; byDate: Map<string, WorkoutSession[]> }
>();

function getSessionsForDate(sessions: WorkoutSession[], date: string): WorkoutSession[] {
  const len = sessions.length;
  if (len === 0) return [];
  if (len <= 4) {
    const out: WorkoutSession[] = [];
    for (let i = 0; i < len; i++) {
      if (sessions[i].date === date) out.push(sessions[i]);
    }
    return out;
  }
  const first = sessions[0];
  const last = sessions[len - 1];
  let cached = sessionsByDateCache.get(sessions);
  if (!cached || cached.len !== len || cached.first !== first || cached.last !== last) {
    const byDate = new Map<string, WorkoutSession[]>();
    for (let i = 0; i < len; i++) {
      const s = sessions[i];
      let arr = byDate.get(s.date);
      if (!arr) {
        arr = [s];
        byDate.set(s.date, arr);
      } else {
        arr.push(s);
      }
    }
    cached = { len, first, last, byDate };
    sessionsByDateCache.set(sessions, cached);
  }
  return cached.byDate.get(date) ?? [];
}

function existingSessionFingerprint(session: WorkoutSession): string {
  const cached = sessionFingerprintCache.get(session);
  if (cached !== undefined) return cached;
  const fp = computeWorkoutFingerprint(
    session.date,
    session.exercises.map((ex) => ({
      sourceName: ex.nameSnapshot,
      sets: ex.sets.map((s) => ({
        weightKg: s.weightKg,
        reps: s.reps,
        durationSec: s.durationSec,
      })),
    })),
  );
  sessionFingerprintCache.set(session, fp);
  return fp;
}

interface FlatDedupTuple {
  exerciseId?: string;
  normName: string;
  invertedName: string;
  weightKg: number;
  reps: number;
  durationSec: number;
}

function flattenWorkoutSessionTuples(session: WorkoutSession): FlatDedupTuple[] {
  const cached = sessionTuplesCache.get(session);
  if (cached) return cached;
  const out: FlatDedupTuple[] = [];
  for (const ex of session.exercises ?? []) {
    const normName = normalizeExerciseKey(ex.nameSnapshot);
    const invertedName = invertEquipmentName(ex.nameSnapshot);
    for (const s of ex.sets ?? []) {
      if (s.sides) {
        for (const sideKey of ['L', 'R'] as const) {
          const side = s.sides[sideKey];
          if (!side?.done) continue;
          out.push({
            exerciseId: ex.exerciseId,
            normName,
            invertedName,
            weightKg: side.weightKg ?? s.weightKg ?? 0,
            reps: side.reps ?? 0,
            durationSec: side.durationSec ?? 0,
          });
        }
        continue;
      }
      if (!s.done) continue;
      const reps =
        s.reps ??
        (s.clusters && s.clusters.length > 0
          ? s.clusters.reduce((acc, c) => acc + (c.reps ?? 0), 0)
          : 0);
      out.push({
        exerciseId: ex.exerciseId,
        normName,
        invertedName,
        weightKg: s.weightKg ?? 0,
        reps,
        durationSec: s.durationSec ?? 0,
      });
      for (const drop of s.drops ?? []) {
        out.push({
          exerciseId: ex.exerciseId,
          normName,
          invertedName,
          weightKg: drop.weightKg ?? 0,
          reps: drop.reps ?? 0,
          durationSec: 0,
        });
      }
    }
  }
  sessionTuplesCache.set(session, out);
  return out;
}

function flattenImportedWorkoutTuples(
  incoming: ImportedWorkout,
  resolvedExercises?: Array<{ exerciseId: string; displayName: string; sets: ImportedSet[] }>,
): FlatDedupTuple[] {
  const out: FlatDedupTuple[] = [];
  const sourceList = resolvedExercises
    ? resolvedExercises.map((ex) => ({
        exerciseId: ex.exerciseId,
        name: ex.displayName,
        sets: ex.sets,
      }))
    : incoming.exercises.map((ex) => ({
        exerciseId: ex.sourceId,
        name: ex.sourceName,
        sets: ex.sets,
      }));

  for (const ex of sourceList) {
    const normName = normalizeExerciseKey(ex.name);
    const invertedName = invertEquipmentName(ex.name);
    for (const s of ex.sets) {
      if (s.sides) {
        for (const sideKey of ['L', 'R'] as const) {
          const side = s.sides[sideKey];
          if (!side?.done) continue;
          out.push({
            exerciseId: ex.exerciseId,
            normName,
            invertedName,
            weightKg: side.weightKg ?? s.weightKg ?? 0,
            reps: side.reps ?? 0,
            durationSec: side.durationSec ?? 0,
          });
        }
        continue;
      }
      out.push({
        exerciseId: ex.exerciseId,
        normName,
        invertedName,
        weightKg: s.weightKg ?? 0,
        reps: s.reps ?? 0,
        durationSec: s.durationSec ?? 0,
      });
      for (const drop of s.drops ?? []) {
        out.push({
          exerciseId: ex.exerciseId,
          normName,
          invertedName,
          weightKg: drop.weightKg ?? 0,
          reps: drop.reps ?? 0,
          durationSec: 0,
        });
      }
    }
  }
  return out;
}

function tuplesMatch(a: FlatDedupTuple, b: FlatDedupTuple): boolean {
  const sameExercise =
    (Boolean(a.exerciseId) && Boolean(b.exerciseId) && a.exerciseId === b.exerciseId) ||
    (a.normName.length > 0 && a.normName === b.normName) ||
    (a.invertedName.length > 0 && a.invertedName === b.invertedName) ||
    (a.normName.length > 0 && a.normName === b.invertedName) ||
    (a.invertedName.length > 0 && a.invertedName === b.normName);
  if (!sameExercise) return false;
  if (a.reps !== b.reps) return false;
  if (Math.abs(a.weightKg - b.weightKg) > 0.05) return false;
  if (Math.abs(a.durationSec - b.durationSec) > 1) return false;
  return true;
}

function multisetCovered(needles: FlatDedupTuple[], haystack: FlatDedupTuple[]): boolean {
  if (needles.length === 0 || needles.length > haystack.length) return false;
  const used = new Array<boolean>(haystack.length).fill(false);
  for (const needle of needles) {
    const idx = haystack.findIndex((cand, i) => !used[i] && tuplesMatch(needle, cand));
    if (idx < 0) return false;
    used[idx] = true;
  }
  return true;
}

export function isDuplicateImportedWorkout(
  incoming: ImportedWorkout,
  existingSessions: WorkoutSession[],
  format: ImportFormat,
  resolvedExercises?: Array<{ exerciseId: string; displayName: string; sets: ImportedSet[] }>,
): boolean {
  const sameDay = getSessionsForDate(existingSessions, incoming.date);
  if (sameDay.length === 0) return false;

  for (const ex of sameDay) {
    if (existingSessionFingerprint(ex) === incoming.fingerprint) return true;
    if (ex.id.startsWith('imp_') && ex.id.slice(4) === incoming.fingerprint) return true;
  }

  const incomingTuples = flattenImportedWorkoutTuples(incoming, resolvedExercises);

  for (const ex of sameDay) {
    const exTuples = flattenWorkoutSessionTuples(ex);
    if (
      incomingTuples.length > 0 &&
      incomingTuples.length === exTuples.length &&
      multisetCovered(incomingTuples, exTuples)
    ) {
      return true;
    }
  }

  if (format === 'fitnotes-csv' || format === 'fitnotes-sqlite') {
    const dayPool = sameDay.flatMap((ex) => flattenWorkoutSessionTuples(ex));
    if (
      incomingTuples.length > 0 &&
      incomingTuples.length === dayPool.length &&
      multisetCovered(incomingTuples, dayPool)
    ) {
      return true;
    }
  }

  return false;
}

export async function commitImportPreview(
  preview: ImportPreview,
  userMappings: Record<string, string | 'custom'>,
  catalog: CatalogExercise[] = [],
): Promise<{
  importedWorkouts: number;
  skippedDuplicates: number;
  createdCustomExercises: number;
  importedWeights: number;
}> {
  if (Object.keys(userMappings).length > 0) {
    saveRememberedMappings(userMappings);
  }

  const [existingWorkouts, existingCustom, existingWeights] = await Promise.all([
    db.workouts.toArray(),
    db.customExercises.toArray(),
    db.weightLogs.toArray(),
  ]);

  const catalogById = new Map(catalog.map((c) => [c.id, c]));
  const customByNormName = new Map<string, CustomExercise>();
  const customById = new Map<string, CustomExercise>();
  for (const c of existingCustom) {
    customById.set(c.id, c);
    const cNorm = normalizeExerciseKey(c.name);
    if (cNorm) customByNormName.set(cNorm, c);
  }

  const matchBySourceKey = new Map(preview.exerciseMatches.map((m) => [m.sourceKey, m]));
  const resolvedMap = new Map<string, { exerciseId: string; displayName: string }>();
  const newCustoms: CustomExercise[] = [];
  const now = Date.now();

  for (const match of preview.exerciseMatches) {
    const override = userMappings[match.sourceKey];
    if (override && override !== 'custom') {
      const catEx = catalogById.get(override);
      const existingC = customById.get(override);
      const fallbackName =
        override === match.matchedExerciseId
          ? (match.matchedExerciseName ?? match.sourceName)
          : match.sourceName;
      resolvedMap.set(match.sourceKey, {
        exerciseId: override,
        displayName: catEx?.name ?? existingC?.name ?? fallbackName,
      });
      continue;
    }

    if (override !== 'custom' && match.matchedExerciseId) {
      resolvedMap.set(match.sourceKey, {
        exerciseId: match.matchedExerciseId,
        displayName: match.matchedExerciseName ?? match.sourceName,
      });
      continue;
    }

    // Create or reuse a CustomExercise
    const norm = normalizeExerciseKey(match.sourceName);
    const existing = norm ? customByNormName.get(norm) : undefined;
    if (existing) {
      resolvedMap.set(match.sourceKey, { exerciseId: existing.id, displayName: existing.name });
      continue;
    }

    const slugId = `custom-${makeSlug(match.sourceName)}-${Math.random().toString(36).slice(2, 6)}`;
    const created: CustomExercise = {
      id: slugId,
      name: match.sourceName,
      aliases: [],
      instructions: [],
      primaryMuscle: match.primaryMuscleHint ?? 'chest',
      secondaryMuscles: [],
      equipment: 'other',
      isCustom: true,
      createdAt: now,
      updatedAt: now,
    };
    if (norm) customByNormName.set(norm, created);
    customById.set(created.id, created);
    newCustoms.push(created);
    resolvedMap.set(match.sourceKey, { exerciseId: created.id, displayName: created.name });
  }

  const existingByDate = new Map<string, WorkoutSession[]>();
  const existingFingerprints = new Set<string>();
  for (const w of existingWorkouts) {
    const list = existingByDate.get(w.date) ?? [];
    list.push(w);
    existingByDate.set(w.date, list);
    existingFingerprints.add(existingSessionFingerprint(w));
    if (w.id.startsWith('imp_')) {
      existingFingerprints.add(w.id.slice(4));
    }
  }

  const sessionsToInsert: WorkoutSession[] = [];
  const affectedDates = new Set<string>();
  let skippedDuplicates = 0;

  for (const iw of preview.workouts) {
    const resolvedExercises = iw.exercises.map((ie) => {
      const sourceKey = buildSourceKey(ie.sourceName, ie.sourceId);
      const resolved = resolvedMap.get(sourceKey) ?? {
        exerciseId:
          matchBySourceKey.get(sourceKey)?.matchedExerciseId ?? `custom-${makeSlug(ie.sourceName)}`,
        displayName: ie.sourceName,
      };
      return {
        source: ie,
        exerciseId: resolved.exerciseId,
        displayName: resolved.displayName,
        sets: ie.sets,
      };
    });

    const sameDay = existingByDate.get(iw.date) ?? [];
    const isDup =
      existingFingerprints.has(iw.fingerprint) ||
      isDuplicateImportedWorkout(iw, sameDay, preview.format, resolvedExercises);

    if (isDup) {
      skippedDuplicates += 1;
      continue;
    }

    const workoutExercises: WorkoutExercise[] = resolvedExercises.map((re, exIdx) => {
      const ie = re.source;
      const sets: WorkoutSet[] = ie.sets.map((s, sIdx) => ({
        id: `impset_${iw.fingerprint}_${exIdx}_${sIdx}`,
        phase: s.phase,
        type: s.type,
        weightKg: s.weightKg ?? null,
        reps: s.reps ?? null,
        partialReps: s.partialReps ?? null,
        durationSec: s.durationSec ?? null,
        distanceM: s.distanceM ?? null,
        done: true,
        completedAt: iw.finishedAt || iw.startedAt,
        rir: s.rir ?? null,
        note: s.note ?? null,
        ...(s.sides
          ? {
              sides: {
                L: s.sides.L ?? { done: false },
                R: s.sides.R ?? { done: false },
              },
            }
          : {}),
        ...(s.drops && s.drops.length > 0 ? { drops: s.drops } : {}),
      }));
      return {
        id: `impex_${iw.fingerprint}_${exIdx}`,
        exerciseId: re.exerciseId,
        nameSnapshot: re.displayName,
        supersetGroupId: ie.supersetGroupId ?? null,
        supersetMode: ie.supersetGroupId ? 'superset' : null,
        note: ie.note ?? null,
        sets,
      };
    });

    const session: WorkoutSession = {
      id: `imp_${iw.fingerprint}`,
      date: iw.date,
      startedAt: iw.startedAt,
      finishedAt: iw.finishedAt,
      durationSec: iw.durationSec,
      pausedSec: 0,
      name: iw.name,
      note: iw.note ?? null,
      exercises: workoutExercises,
      createdAt: now,
      updatedAt: now,
    };
    sessionsToInsert.push(session);
    existingFingerprints.add(iw.fingerprint);
    sameDay.push(session);
    existingByDate.set(iw.date, sameDay);
    affectedDates.add(iw.date);
  }

  const existingWeightKeys = new Set(
    existingWeights.map((w) => `${w.date}|${Math.round(w.weightKg * 100)}`),
  );
  const weightsToInsert: WeightLogEntry[] = [];
  for (const w of preview.weights) {
    if (!Number.isFinite(w.weightKg) || w.weightKg < 20 || w.weightKg > 400) continue;
    const key = `${w.date}|${Math.round(w.weightKg * 100)}`;
    if (existingWeightKeys.has(key)) continue;
    existingWeightKeys.add(key);
    weightsToInsert.push({
      id: `w_imp_${w.date}_${Math.round(w.weightKg * 100)}`,
      date: w.date,
      weightKg: round2(w.weightKg),
      note: w.note,
      source: 'openlyft',
      recordedAt: w.recordedAt ?? `${w.date}T12:00:00.000Z`,
      createdAt: now,
      updatedAt: now,
    });
  }

  const referencedExerciseIds = new Set<string>();
  for (const s of sessionsToInsert) {
    for (const ex of s.exercises) {
      referencedExerciseIds.add(ex.exerciseId);
    }
  }
  const usedNewCustoms = newCustoms.filter((c) => referencedExerciseIds.has(c.id));

  await db.transaction('rw', [db.customExercises, db.workouts, db.weightLogs], async () => {
    if (usedNewCustoms.length > 0) await db.customExercises.bulkPut(usedNewCustoms);
    if (sessionsToInsert.length > 0) await db.workouts.bulkPut(sessionsToInsert);
    if (weightsToInsert.length > 0) await db.weightLogs.bulkPut(weightsToInsert);
  });

  await materializeTrainingDays(affectedDates);

  return {
    importedWorkouts: sessionsToInsert.length,
    skippedDuplicates,
    createdCustomExercises: usedNewCustoms.length,
    importedWeights: weightsToInsert.length,
  };
}
