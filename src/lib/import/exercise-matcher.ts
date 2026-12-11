import type { CatalogExercise, CustomExercise } from '@/types/exercise';
import type { ExerciseMatchCandidate, ImportedWorkout } from './types';

const REMEMBERED_MAPPINGS_KEY = 'openlyft_import_mappings_v1';

export function normalizeExerciseKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function buildSourceKey(sourceName: string, sourceId?: string): string {
  const cleanName = normalizeExerciseKey(sourceName);
  if (cleanName) return cleanName;
  return sourceId ? `id:${sourceId.trim().toLowerCase()}` : 'unknown';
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
  const byExternalId = new Map<string, CatalogExercise>();
  const byNormalizedName = new Map<string, CatalogExercise>();
  const normalizedEntries: Array<{ key: string; ex: CatalogExercise }> = [];

  for (const ex of allKnown) {
    byId.set(ex.id, ex);
    if (ex.openGymId) byExternalId.set(ex.openGymId.toLowerCase(), ex);
    if (ex.gymManeId) byExternalId.set(ex.gymManeId.toLowerCase(), ex);

    const names = [ex.name, ...(ex.aliases ?? [])];
    for (const n of names) {
      const norm = normalizeExerciseKey(n);
      if (!norm) continue;
      if (!byNormalizedName.has(norm)) byNormalizedName.set(norm, ex);
      normalizedEntries.push({ key: norm, ex });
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
        const cleanId = ex.sourceId.trim().toLowerCase();
        const direct = byId.get(cleanId) ?? byExternalId.get(cleanId);
        if (direct) {
          matched = direct;
          confidence = 'id';
        }
      }

      const normName = normalizeExerciseKey(ex.sourceName);
      if (!matched && normName) {
        const exact = byNormalizedName.get(normName);
        if (exact) {
          matched = exact;
          confidence = 'exact';
        }
      }

      if (!matched && normName) {
        let bestScore = 0;
        let bestEx: CatalogExercise | null = null;
        for (const entry of normalizedEntries) {
          const score = tokenJaccard(normName, entry.key);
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
