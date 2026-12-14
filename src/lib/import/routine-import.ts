import { db, generateId } from '@/lib/db/openlyft-db';
import { lbToKg } from '@/lib/units';
import type { CatalogExercise, CustomExercise } from '@/types/exercise';
import type { Routine, RoutineFolder, RoutineSetTarget, RoutineSlot } from '@/types/workout';
import {
  buildExerciseMatches,
  buildSourceKey,
  normalizeExerciseKey,
  saveRememberedMappings,
} from './exercise-matcher';
import { isHevyText } from './hevy';
import {
  isPoundUnit,
  parseDurationSeconds,
  round2,
  type ImportedRoutine,
  type ImportedRoutineFolder,
  type ImportedRoutineSlot,
  type ImportedWorkout,
  type RoutineImportPreview,
} from './types';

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

export function isOpenLyftRoutinesJson(text: string): boolean {
  const trimmed = text.replace(/^\uFEFF/, '').trim();
  if (!trimmed.startsWith('{')) return false;
  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    return (
      parsed &&
      typeof parsed === 'object' &&
      parsed.format === 'openlyft-routines' &&
      Array.isArray(parsed.routines)
    );
  } catch {
    return false;
  }
}

export function parseOpenLyftRoutinesJson(text: string): {
  folders: ImportedRoutineFolder[];
  routines: ImportedRoutine[];
} {
  const parsed = JSON.parse(text.replace(/^\uFEFF/, '').trim()) as {
    format?: unknown;
    folders?: unknown[];
    routines?: unknown[];
  };
  if (parsed.format !== 'openlyft-routines' || !Array.isArray(parsed.routines)) {
    throw new Error('Invalid OpenLyft routines JSON format.');
  }

  const folders: ImportedRoutineFolder[] = [];
  const folderNameById = new Map<string, string>();
  if (Array.isArray(parsed.folders)) {
    for (const raw of parsed.folders) {
      if (!raw || typeof raw !== 'object') continue;
      const f = raw as Record<string, unknown>;
      const name = typeof f.name === 'string' ? f.name.trim() : '';
      if (!name) continue;
      const sourceId = typeof f.id === 'string' ? f.id : undefined;
      if (sourceId) folderNameById.set(sourceId, name);
      folders.push({
        sourceId,
        name,
        order: typeof f.order === 'number' ? f.order : undefined,
      });
    }
  }

  const routines: ImportedRoutine[] = [];
  for (const raw of parsed.routines) {
    if (!raw || typeof raw !== 'object') continue;
    const r = raw as Record<string, unknown>;
    const name = typeof r.name === 'string' && r.name.trim() ? r.name.trim() : 'Imported Routine';
    const folderSourceId = typeof r.folderId === 'string' ? r.folderId : null;
    const rawSlots = Array.isArray(r.slots) ? r.slots : [];
    const slots: ImportedRoutineSlot[] = [];

    for (const rawSlot of rawSlots) {
      if (!rawSlot || typeof rawSlot !== 'object') continue;
      const s = rawSlot as Record<string, unknown>;
      const sourceName =
        typeof s.nameSnapshot === 'string' && s.nameSnapshot.trim()
          ? s.nameSnapshot.trim()
          : typeof s.exerciseId === 'string' && s.exerciseId.trim()
            ? s.exerciseId.trim()
            : '';
      if (!sourceName) continue;
      const rawTargets = Array.isArray(s.setTargets) ? s.setTargets : [];
      const setTargets: RoutineSetTarget[] = [];
      for (const rawT of rawTargets) {
        if (!rawT || typeof rawT !== 'object') continue;
        const t = rawT as Record<string, unknown>;
        const phase = t.phase === 'warmup' ? 'warmup' : 'work';
        setTargets.push({
          phase,
          targetWeightKg: typeof t.targetWeightKg === 'number' ? round2(t.targetWeightKg) : null,
          repsMin: typeof t.repsMin === 'number' ? Math.round(t.repsMin) : null,
          repsMax: typeof t.repsMax === 'number' ? Math.round(t.repsMax) : null,
          targetDurationSec: typeof t.targetDurationSec === 'number' ? Math.round(t.targetDurationSec) : null,
        });
      }
      slots.push({
        sourceName,
        sourceId: typeof s.exerciseId === 'string' ? s.exerciseId : undefined,
        sets: typeof s.sets === 'number' && s.sets > 0 ? Math.round(s.sets) : 3,
        warmupSets: typeof s.warmupSets === 'number' && s.warmupSets >= 0 ? Math.round(s.warmupSets) : 0,
        repsMin: typeof s.repsMin === 'number' ? Math.round(s.repsMin) : null,
        repsMax: typeof s.repsMax === 'number' ? Math.round(s.repsMax) : null,
        targetWeightKg: typeof s.targetWeightKg === 'number' ? round2(s.targetWeightKg) : null,
        targetDurationSec: typeof s.targetDurationSec === 'number' ? Math.round(s.targetDurationSec) : null,
        targetRir: typeof s.targetRir === 'number' ? round2(s.targetRir) : null,
        restSec: typeof s.restSec === 'number' ? Math.round(s.restSec) : 90,
        supersetGroupId: typeof s.supersetGroupId === 'string' ? s.supersetGroupId : null,
        supersetMode:
          s.supersetMode === 'superset' || s.supersetMode === 'jump'
            ? s.supersetMode
            : null,
        note: typeof s.note === 'string' ? s.note : null,
        ...(setTargets.length > 0 ? { setTargets } : {}),
      });
    }

    routines.push({
      sourceId: typeof r.id === 'string' ? r.id : undefined,
      name,
      folderSourceId,
      folderName: folderSourceId ? (folderNameById.get(folderSourceId) ?? null) : null,
      order: typeof r.order === 'number' ? r.order : undefined,
      note: typeof r.note === 'string' ? r.note : null,
      slots,
    });
  }

  return { folders, routines };
}

const PRESCRIPTION_RE = /\b\d+\s*[x×]\s*(?:\d+(?:\s*[-–]\s*\d+)?\s*(?:reps?)?|\d+\s*s\s*hold)\b/i;
const DETAIL_LINE_RE =
  /^\d+\s*(?:[x×]\s*(?:\d+(?:\s*[-–]\s*\d+)?\s*(?:reps?)?|\d+\s*s\s*hold)|sets?\b)/i;

export function isRoutineTemplateText(text: string): boolean {
  const trimmed = text.replace(/^\uFEFF/, '').trim();
  if (!trimmed || trimmed.startsWith('{')) return false;
  // Never match dated logged Hevy workouts ("Set 1: ...")
  if (isHevyText(trimmed)) return false;
  // Avoid matching tabular CSV/TSV files
  const firstLine = trimmed.split(/\r?\n/)[0] ?? '';
  if (
    firstLine.includes('\t') ||
    (firstLine.match(/,/g) ?? []).length >= 2 ||
    (firstLine.match(/;/g) ?? []).length >= 2
  ) {
    return false;
  }
  if (PRESCRIPTION_RE.test(trimmed)) return true;
  // Also recognize OpenLyft's sets-only routine text ("1. Exercise\n   3 sets")
  return /^\s*\d+\.\s+\S/m.test(trimmed) && /^\s*\d+\s*sets?\b/im.test(trimmed);
}

function parseSlotDetailLine(detail: string, slot: ImportedRoutineSlot): void {
  const holdMatch = /(\d+)\s*[x×]\s*(\d+)\s*s\s*hold/i.exec(detail);
  const rangeMatch = /(\d+)\s*[x×]\s*(\d+)\s*[-–]\s*(\d+)\s*(?:reps?)?/i.exec(detail);
  const singleRepMatch = /(\d+)\s*[x×]\s*(\d+)\s*(?:reps?)?/i.exec(detail);
  const setsOnlyMatch = /\b(\d+)\s*sets?\b/i.exec(detail);

  if (holdMatch) {
    slot.sets = Math.max(1, Number(holdMatch[1]));
    slot.targetDurationSec = Number(holdMatch[2]);
    slot.repsMin = null;
    slot.repsMax = null;
  } else if (rangeMatch) {
    slot.sets = Math.max(1, Number(rangeMatch[1]));
    slot.repsMin = Number(rangeMatch[2]);
    slot.repsMax = Number(rangeMatch[3]);
  } else if (singleRepMatch) {
    slot.sets = Math.max(1, Number(singleRepMatch[1]));
    slot.repsMin = Number(singleRepMatch[2]);
    slot.repsMax = Number(singleRepMatch[2]);
  } else if (setsOnlyMatch) {
    slot.sets = Math.max(1, Number(setsOnlyMatch[1]));
  }

  const weightMatch = /@\s*(\d+(?:[.,]\d+)?)\s*(kg|lbs?|lb|pounds?)\b/i.exec(detail);
  if (weightMatch) {
    const val = Number(weightMatch[1].replace(',', '.'));
    slot.targetWeightKg = isPoundUnit(weightMatch[2])
      ? round2(lbToKg(val))
      : round2(val);
  }

  const rirMatch = /\bRIR\s*(\d+(?:[.,]\d+)?)/i.exec(detail);
  if (rirMatch) {
    slot.targetRir = round2(Number(rirMatch[1].replace(',', '.')));
  }

  const restMatch = /\bRest\s+([0-9hms:\s]+?)(?:\s*[·,|;]|$)/i.exec(detail);
  if (restMatch) {
    const sec = parseDurationSeconds(restMatch[1].trim());
    if (sec > 0) slot.restSec = sec;
  }

  const warmupMatch = /\b(\d+)\s*warmup\s*sets?\b/i.exec(detail);
  if (warmupMatch) {
    slot.warmupSets = Number(warmupMatch[1]);
  }
}

function parseSingleRoutineBlock(blockText: string): ImportedRoutine | null {
  const lines = blockText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return null;

  const name = lines[0].replace(/^#+\s*/, '').trim() || 'Imported Routine';
  let routineNote: string | null = null;
  let startIdx = 1;

  if (lines[1] && /^notes?\s*:/i.test(lines[1])) {
    routineNote = lines[1].replace(/^notes?\s*:/i, '').trim() || null;
    startIdx = 2;
  }

  const slots: ImportedRoutineSlot[] = [];
  let currentSlot: ImportedRoutineSlot | null = null;

  for (let i = startIdx; i < lines.length; i++) {
    const line = lines[i];

    // Slot note line ("Note: Pause on chest")
    if (currentSlot && /^note\s*:/i.test(line)) {
      currentSlot.note = line.replace(/^note\s*:/i, '').trim() || null;
      continue;
    }

    // Detail line belonging to currentSlot (starts with prescription like "4 × 6–8 reps ..." or "3 sets")
    if (currentSlot && DETAIL_LINE_RE.test(line)) {
      parseSlotDetailLine(line, currentSlot);
      continue;
    }

    // Inline format: "Barbell Bench Press - 4 × 8 reps" or "1. Barbell Bench Press: 4x8"
    const inlineMatch = /^(?:\d+[.)]\s*|[-*]\s*)?(.+?)\s*(?:[-–—:]\s*)(\d+\s*[x×]\s*.+)$/i.exec(line);
    if (inlineMatch) {
      let exName = inlineMatch[1].trim();
      const ssMatch = /\[Superset\s+([A-Z0-9]+)\]/i.exec(exName);
      let supersetGroupId: string | null = null;
      if (ssMatch) {
        supersetGroupId = `ss_${ssMatch[1].toUpperCase()}`;
        exName = exName.replace(ssMatch[0], '').trim();
      }
      currentSlot = {
        sourceName: exName,
        sets: 3,
        warmupSets: 0,
        repsMin: 8,
        repsMax: 12,
        restSec: 90,
        supersetGroupId,
        supersetMode: supersetGroupId ? 'superset' : null,
      };
      parseSlotDetailLine(inlineMatch[2], currentSlot);
      slots.push(currentSlot);
      continue;
    }

    // Numbered / bulleted exercise header ("1. Barbell Bench Press [Superset A]")
    let exName = line.replace(/^(?:\d+[.)]\s*|[-*]\s*)/, '').trim();
    const ssMatch = /\[Superset\s+([A-Z0-9]+)\]/i.exec(exName);
    let supersetGroupId: string | null = null;
    if (ssMatch) {
      supersetGroupId = `ss_${ssMatch[1].toUpperCase()}`;
      exName = exName.replace(ssMatch[0], '').trim();
    }
    if (!exName) continue;

    currentSlot = {
      sourceName: exName,
      sets: 3,
      warmupSets: 0,
      repsMin: null,
      repsMax: null,
      restSec: 90,
      supersetGroupId,
      supersetMode: supersetGroupId ? 'superset' : null,
    };
    slots.push(currentSlot);
  }

  if (slots.length === 0) return null;
  return {
    name,
    note: routineNote,
    slots,
  };
}

export function parseRoutineTemplateText(text: string): {
  folders: ImportedRoutineFolder[];
  routines: ImportedRoutine[];
} {
  const blocks = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n\s*---+\s*\r?\n/)
    .map((b) => b.trim())
    .filter(Boolean);

  const routines = blocks
    .map(parseSingleRoutineBlock)
    .filter((r): r is ImportedRoutine => r !== null);

  return { folders: [], routines };
}

export function buildRoutineImportPreview(
  format: 'openlyft-routines' | 'hevy-routine-text',
  parsed: { folders: ImportedRoutineFolder[]; routines: ImportedRoutine[] },
  catalog: CatalogExercise[],
  existingCustom: CustomExercise[] = [],
): RoutineImportPreview {
  // Reuse buildExerciseMatches via synthetic workout projection
  const syntheticWorkouts: ImportedWorkout[] = parsed.routines.map((r, idx) => ({
    fingerprint: `rtn_${idx}`,
    date: '2026-01-01',
    startedAt: 0,
    finishedAt: 0,
    durationSec: 0,
    name: r.name,
    exercises: r.slots.map((s) => ({
      sourceName: s.sourceName,
      sourceId: s.sourceId,
      sets: [],
    })),
  }));

  const exerciseMatches = buildExerciseMatches(syntheticWorkouts, catalog, existingCustom);
  return {
    kind: 'routine-import',
    format,
    folders: parsed.folders,
    routines: parsed.routines,
    exerciseMatches,
  };
}

function deduplicateRoutineName(baseName: string, existingNamesLower: Set<string>): string {
  const trimmed = baseName.trim() || 'Imported Routine';
  if (!existingNamesLower.has(trimmed.toLowerCase())) {
    existingNamesLower.add(trimmed.toLowerCase());
    return trimmed;
  }
  const firstCandidate = `${trimmed} (Imported)`;
  if (!existingNamesLower.has(firstCandidate.toLowerCase())) {
    existingNamesLower.add(firstCandidate.toLowerCase());
    return firstCandidate;
  }
  let n = 2;
  while (existingNamesLower.has(`${trimmed} (Imported ${n})`.toLowerCase())) {
    n += 1;
  }
  const nextCandidate = `${trimmed} (Imported ${n})`;
  existingNamesLower.add(nextCandidate.toLowerCase());
  return nextCandidate;
}

export async function commitRoutineImport(
  preview: RoutineImportPreview,
  userMappings: Record<string, string | 'custom'>,
  catalog: CatalogExercise[] = [],
): Promise<{ importedRoutines: number; mergedFolders: number; createdFolders: number }> {
  if (Object.keys(userMappings).length > 0) {
    saveRememberedMappings(userMappings);
  }

  const [existingFolders, existingRoutines, existingCustom] = await Promise.all([
    db.routineFolders.toArray(),
    db.routines.toArray(),
    db.customExercises.toArray(),
  ]);

  const catalogById = new Map(catalog.map((c) => [c.id, c]));
  const customById = new Map(existingCustom.map((c) => [c.id, c]));
  const customByNorm = new Map<string, CustomExercise>();
  for (const c of existingCustom) {
    const cNorm = normalizeExerciseKey(c.name);
    if (cNorm) customByNorm.set(cNorm, c);
  }
  const now = Date.now();
  const newCustoms: CustomExercise[] = [];

  const resolvedExercise = new Map<string, { exerciseId: string; displayName: string }>();
  for (const match of preview.exerciseMatches) {
    const override = userMappings[match.sourceKey];
    if (override && override !== 'custom') {
      const cat = catalogById.get(override);
      const cust = customById.get(override);
      const fallbackName =
        override === match.matchedExerciseId
          ? (match.matchedExerciseName ?? match.sourceName)
          : match.sourceName;
      resolvedExercise.set(match.sourceKey, {
        exerciseId: override,
        displayName: cat?.name ?? cust?.name ?? fallbackName,
      });
      continue;
    }

    if (override !== 'custom' && match.matchedExerciseId) {
      resolvedExercise.set(match.sourceKey, {
        exerciseId: match.matchedExerciseId,
        displayName: match.matchedExerciseName ?? match.sourceName,
      });
      continue;
    }

    const norm = normalizeExerciseKey(match.sourceName);
    const existing = norm ? customByNorm.get(norm) : undefined;
    if (existing) {
      resolvedExercise.set(match.sourceKey, { exerciseId: existing.id, displayName: existing.name });
      continue;
    }

    const created: CustomExercise = {
      id: `custom-${makeSlug(match.sourceName)}-${Math.random().toString(36).slice(2, 6)}`,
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
    customById.set(created.id, created);
    if (norm) customByNorm.set(norm, created);
    newCustoms.push(created);
    resolvedExercise.set(match.sourceKey, { exerciseId: created.id, displayName: created.name });
  }

  // Merge folders by case-insensitive name
  const existingFolderIds = new Set(existingFolders.map((f) => f.id));
  const mergedFolderIds = new Set<string>();
  const folderByLowerName = new Map<string, RoutineFolder>();
  for (const f of existingFolders) {
    folderByLowerName.set(f.name.trim().toLowerCase(), f);
  }

  const folderIdMap = new Map<string, string>(); // sourceFolderId -> targetFolderId
  const newFolders: RoutineFolder[] = [];
  let createdFolders = 0;
  let nextFolderOrder = existingFolders.length;

  const ensureFolder = (name: string, sourceId?: string): string => {
    const key = name.trim().toLowerCase();
    const existing = folderByLowerName.get(key);
    if (existing) {
      if (sourceId) folderIdMap.set(sourceId, existing.id);
      if (existingFolderIds.has(existing.id)) {
        mergedFolderIds.add(existing.id);
      }
      return existing.id;
    }
    const created: RoutineFolder = {
      id: generateId('fld'),
      name: name.trim(),
      order: nextFolderOrder++,
      createdAt: now,
      updatedAt: now,
    };
    folderByLowerName.set(key, created);
    newFolders.push(created);
    if (sourceId) folderIdMap.set(sourceId, created.id);
    createdFolders += 1;
    return created.id;
  };

  for (const folder of preview.folders) {
    ensureFolder(folder.name, folder.sourceId);
  }

  // Track existing routine names per folder (null -> '__root__')
  const namesByFolder = new Map<string, Set<string>>();
  for (const r of existingRoutines) {
    const fKey = r.folderId ?? '__root__';
    const set = namesByFolder.get(fKey) ?? new Set<string>();
    set.add(r.name.trim().toLowerCase());
    namesByFolder.set(fKey, set);
  }

  const routinesToInsert: Routine[] = [];
  let nextRoutineOrder = existingRoutines.length;

  for (const ir of preview.routines) {
    let targetFolderId: string | null = null;
    if (ir.folderSourceId && folderIdMap.has(ir.folderSourceId)) {
      targetFolderId = folderIdMap.get(ir.folderSourceId)!;
    } else if (ir.folderName?.trim()) {
      targetFolderId = ensureFolder(ir.folderName, ir.folderSourceId ?? undefined);
    }

    const fKey = targetFolderId ?? '__root__';
    const folderNames = namesByFolder.get(fKey) ?? new Set<string>();
    namesByFolder.set(fKey, folderNames);

    const uniqueName = deduplicateRoutineName(ir.name, folderNames);
    const slots: RoutineSlot[] = ir.slots.map((slot) => {
      const sourceKey = buildSourceKey(slot.sourceName, slot.sourceId);
      const resolved = resolvedExercise.get(sourceKey) ?? {
        exerciseId: slot.sourceId ?? `custom-${makeSlug(slot.sourceName)}`,
        displayName: slot.sourceName,
      };
      return {
        id: generateId('slot'),
        exerciseId: resolved.exerciseId,
        nameSnapshot: resolved.displayName,
        sets: slot.sets,
        warmupSets: slot.warmupSets ?? 0,
        repsMin: slot.repsMin ?? null,
        repsMax: slot.repsMax ?? null,
        targetWeightKg: slot.targetWeightKg ?? null,
        targetDurationSec: slot.targetDurationSec ?? null,
        targetRir: slot.targetRir ?? null,
        restSec: slot.restSec ?? 90,
        supersetGroupId: slot.supersetGroupId ?? null,
        supersetMode: slot.supersetMode ?? null,
        note: slot.note ?? null,
        ...(slot.setTargets && slot.setTargets.length > 0
          ? { setTargets: slot.setTargets.map((t) => ({ ...t })) }
          : {}),
      };
    });

    routinesToInsert.push({
      id: generateId('rtn'),
      name: uniqueName,
      folderId: targetFolderId,
      order: nextRoutineOrder++,
      note: ir.note ?? null,
      slots,
      createdAt: now,
      updatedAt: now,
    });
  }

  const referencedIds = new Set<string>();
  for (const r of routinesToInsert) {
    for (const s of r.slots) referencedIds.add(s.exerciseId);
  }
  const usedNewCustoms = newCustoms.filter((c) => referencedIds.has(c.id));

  await db.transaction('rw', [db.customExercises, db.routineFolders, db.routines], async () => {
    if (usedNewCustoms.length > 0) await db.customExercises.bulkPut(usedNewCustoms);
    if (newFolders.length > 0) await db.routineFolders.bulkPut(newFolders);
    if (routinesToInsert.length > 0) await db.routines.bulkPut(routinesToInsert);
  });

  return {
    importedRoutines: routinesToInsert.length,
    mergedFolders: mergedFolderIds.size,
    createdFolders,
  };
}
