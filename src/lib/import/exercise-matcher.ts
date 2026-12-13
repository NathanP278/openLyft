import type { CatalogExercise, CustomExercise } from '@/types/exercise';
import type { ExerciseMatchCandidate, ImportedWorkout } from './types';

const REMEMBERED_MAPPINGS_KEY = 'openlyft_import_mappings_v1';

const ABBREVIATION_EXPANSIONS: Record<string, string> = {
  db: 'dumbbell',
  bb: 'barbell',
  kb: 'kettlebell',
  bw: 'bodyweight',
  ohp: 'overhead press',
  rdl: 'romanian deadlift',
  sldl: 'stiff leg deadlift',
};

const EQUIPMENT_SUFFIXES = new Set([
  'barbell',
  'bb',
  'dumbbell',
  'db',
  'cable',
  'machine',
  'smith',
  'smith machine',
  'kettlebell',
  'kb',
  'bodyweight',
  'bw',
  'band',
  'resistance band',
  'ez bar',
  'trap bar',
  'plate',
  'sled',
  'leverage',
  'suspension',
  'trx',
  'medicine ball',
]);

export function normalizeExerciseKey(raw: string): string {
  const base = raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  if (!base) return '';
  return base
    .split(' ')
    .map((tok) => ABBREVIATION_EXPANSIONS[tok] ?? tok)
    .join(' ');
}

export function invertEquipmentName(raw: string): string {
  const trimmed = raw.trim();
  const parenMatch = /^(.+?)\s*\(([^)]+)\)\s*$/.exec(trimmed);
  if (parenMatch) {
    const body = parenMatch[1].trim();
    const inside = parenMatch[2].trim().toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ');
    if (EQUIPMENT_SUFFIXES.has(inside)) {
      return normalizeExerciseKey(`${parenMatch[2]} ${body}`);
    }
  }
  return normalizeExerciseKey(trimmed);
}

function stableShortHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h = Math.imul(h ^ input.charCodeAt(i), 16777619) >>> 0;
  }
  return h.toString(36);
}

export function buildSourceKey(sourceName: string, sourceId?: string): string {
  const cleanName = normalizeExerciseKey(sourceName);
  if (cleanName) return cleanName;
  if (sourceId?.trim()) return `id:${sourceId.trim().toLowerCase()}`;
  const trimmed = sourceName.trim();
  return trimmed ? `raw:${stableShortHash(trimmed)}` : 'unknown';
}

export function loadRememberedMappings(): Record<string, string> {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const raw = window.localStorage.getItem(REMEMBERED_MAPPINGS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && v.trim()) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

export function saveRememberedMappings(updates: Record<string, string | 'custom'>): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const current = loadRememberedMappings();
    for (const [k, v] of Object.entries(updates)) {
      if (v === 'custom') {
        delete current[k];
      } else if (v) {
        current[k] = v;
      }
    }
    window.localStorage.setItem(REMEMBERED_MAPPINGS_KEY, JSON.stringify(current));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearRememberedMappings(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(REMEMBERED_MAPPINGS_KEY);
  } catch {
    // Ignore
  }
}

function tokenJaccard(a: string, b: string): number {
  const setA = new Set(a.split(' ').filter(Boolean));
  const setB = new Set(b.split(' ').filter(Boolean));
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersect = 0;
  for (const t of setA) {
    if (setB.has(t)) intersect++;
  }
  const union = setA.size + setB.size - intersect;
  return union === 0 ? 0 : intersect / union;
}

export function buildExerciseMatches(
  workouts: ImportedWorkout[],
  catalog: CatalogExercise[],
  customExercises: CustomExercise[] = [],
): ExerciseMatchCandidate[] {
  const allKnown: CatalogExercise[] = [...catalog, ...customExercises];
  const byId = new Map<string, CatalogExercise>();
  const byIdLower = new Map<string, CatalogExercise>();
  const byExternalId = new Map<string, CatalogExercise>();
  const byNormalizedName = new Map<string, CatalogExercise>();
  const normalizedEntries: Array<{ key: string; ex: CatalogExercise }> = [];

  for (const ex of allKnown) {
    byId.set(ex.id, ex);
    byIdLower.set(ex.id.toLowerCase(), ex);
    if (ex.openGymId) byExternalId.set(ex.openGymId.toLowerCase(), ex);
    if (ex.gymManeId) byExternalId.set(ex.gymManeId.toLowerCase(), ex);

    const names = [ex.name, ...(ex.aliases ?? [])];
    for (const n of names) {
      const norm = normalizeExerciseKey(n);
      if (norm) {
        if (!byNormalizedName.has(norm)) byNormalizedName.set(norm, ex);
        normalizedEntries.push({ key: norm, ex });
      }
      const inverted = invertEquipmentName(n);
      if (inverted && inverted !== norm) {
        if (!byNormalizedName.has(inverted)) byNormalizedName.set(inverted, ex);
        normalizedEntries.push({ key: inverted, ex });
      }
    }
  }

  const remembered = loadRememberedMappings();
  const grouped = new Map<string, ExerciseMatchCandidate>();

  for (const w of workouts) {
    for (const ex of w.exercises) {
      const sourceKey = buildSourceKey(ex.sourceName, ex.sourceId);
      const existing = grouped.get(sourceKey);
      if (existing) {
        existing.occurrences += 1;
        if (!existing.primaryMuscleHint && ex.primaryMuscleHint) {
          existing.primaryMuscleHint = ex.primaryMuscleHint;
        }
        continue;
      }

      let matched: CatalogExercise | null = null;
      let confidence: ExerciseMatchCandidate['confidence'] = 'unmatched';

      const rememberedId = remembered[sourceKey];
      if (rememberedId && byId.has(rememberedId)) {
        matched = byId.get(rememberedId)!;
        confidence = 'remembered';
      }

      if (!matched && ex.sourceId) {
        const rawId = ex.sourceId.trim();
        const cleanId = rawId.toLowerCase();
        const direct = byId.get(rawId) ?? byIdLower.get(cleanId) ?? byExternalId.get(cleanId);
        if (direct) {
          matched = direct;
          confidence = 'id';
        }
      }

      const normName = normalizeExerciseKey(ex.sourceName);
      const invertedName = invertEquipmentName(ex.sourceName);
      if (!matched && (normName || invertedName)) {
        const exact =
          (normName ? byNormalizedName.get(normName) : undefined) ??
          (invertedName ? byNormalizedName.get(invertedName) : undefined);
        if (exact) {
          matched = exact;
          confidence = 'exact';
        }
      }

      if (!matched && (normName || invertedName)) {
        let bestScore = 0;
        let bestEx: CatalogExercise | null = null;
        for (const entry of normalizedEntries) {
          const score = Math.max(
            normName ? tokenJaccard(normName, entry.key) : 0,
            invertedName && invertedName !== normName ? tokenJaccard(invertedName, entry.key) : 0,
          );
          if (score > bestScore) {
            bestScore = score;
            bestEx = entry.ex;
          }
        }
        if (bestEx && bestScore >= 0.72) {
          matched = bestEx;
          confidence = 'fuzzy';
        }
      }

      grouped.set(sourceKey, {
        sourceKey,
        sourceName: ex.sourceName || matched?.name || ex.sourceId || 'Unnamed Exercise',
        sourceId: ex.sourceId,
        matchedExerciseId: matched?.id ?? null,
        matchedExerciseName: matched?.name ?? null,
        confidence,
        primaryMuscleHint: ex.primaryMuscleHint,
        occurrences: 1,
      });
    }
  }

  return Array.from(grouped.values()).sort((a, b) => {
    if ((a.matchedExerciseId === null) !== (b.matchedExerciseId === null)) {
      return a.matchedExerciseId === null ? -1 : 1;
    }
    return b.occurrences - a.occurrences;
  });
}
