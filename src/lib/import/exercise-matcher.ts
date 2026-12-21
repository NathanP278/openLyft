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
  'harness',
  'neck harness',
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

interface NormalizedTokenEntry {
  ex: CatalogExercise;
  tokenCount: number;
}

interface CatalogMatchIndex {
  len: number;
  first: CatalogExercise | undefined;
  last: CatalogExercise | undefined;
  byId: Map<string, CatalogExercise>;
  byIdLower: Map<string, CatalogExercise>;
  byExternalId: Map<string, CatalogExercise>;
  byNormalizedName: Map<string, CatalogExercise>;
  entries: NormalizedTokenEntry[];
  tokenPostings: Map<string, number[]>;
}

const catalogMatchIndexCache = new WeakMap<CatalogExercise[], CatalogMatchIndex>();

function extractUniqueTokens(s: string): string[] {
  const out: string[] = [];
  const len = s.length;
  let i = 0;
  while (i < len) {
    while (i < len && s.charCodeAt(i) === 32) i++;
    if (i >= len) break;
    const start = i;
    while (i < len && s.charCodeAt(i) !== 32) i++;
    const tok = s.slice(start, i);
    let dup = false;
    for (let j = 0; j < out.length; j++) {
      if (out[j] === tok) {
        dup = true;
        break;
      }
    }
    if (!dup) out.push(tok);
  }
  return out;
}

function addEntryToIndex(
  ex: CatalogExercise,
  byId: Map<string, CatalogExercise>,
  byIdLower: Map<string, CatalogExercise>,
  byExternalId: Map<string, CatalogExercise>,
  byNormalizedName: Map<string, CatalogExercise>,
  entries: NormalizedTokenEntry[],
  tokenPostings: Map<string, number[]>,
): void {
  byId.set(ex.id, ex);
  byIdLower.set(ex.id.toLowerCase(), ex);
  if (ex.openGymId) byExternalId.set(ex.openGymId.toLowerCase(), ex);
  if (ex.gymManeId) byExternalId.set(ex.gymManeId.toLowerCase(), ex);

  const aliases = ex.aliases;
  const nameCount = 1 + (aliases ? aliases.length : 0);
  for (let i = 0; i < nameCount; i++) {
    const n = i === 0 ? ex.name : aliases![i - 1];
    const norm = normalizeExerciseKey(n);
    if (norm) {
      if (!byNormalizedName.has(norm)) byNormalizedName.set(norm, ex);
      const tokens = extractUniqueTokens(norm);
      const entryIdx = entries.length;
      entries.push({ ex, tokenCount: tokens.length });
      for (let t = 0; t < tokens.length; t++) {
        const tok = tokens[t];
        let list = tokenPostings.get(tok);
        if (!list) {
          list = [];
          tokenPostings.set(tok, list);
        }
        list.push(entryIdx);
      }
    }
    const inverted = invertEquipmentName(n);
    if (inverted && inverted !== norm) {
      if (!byNormalizedName.has(inverted)) byNormalizedName.set(inverted, ex);
      const tokens = extractUniqueTokens(inverted);
      const entryIdx = entries.length;
      entries.push({ ex, tokenCount: tokens.length });
      for (let t = 0; t < tokens.length; t++) {
        const tok = tokens[t];
        let list = tokenPostings.get(tok);
        if (!list) {
          list = [];
          tokenPostings.set(tok, list);
        }
        list.push(entryIdx);
      }
    }
  }
}

function getCatalogMatchIndex(catalog: CatalogExercise[]): CatalogMatchIndex {
  const len = catalog.length;
  const first = len > 0 ? catalog[0] : undefined;
  const last = len > 0 ? catalog[len - 1] : undefined;
  const cached = catalogMatchIndexCache.get(catalog);
  if (cached && cached.len === len && cached.first === first && cached.last === last) {
    return cached;
  }

  const byId = new Map<string, CatalogExercise>();
  const byIdLower = new Map<string, CatalogExercise>();
  const byExternalId = new Map<string, CatalogExercise>();
  const byNormalizedName = new Map<string, CatalogExercise>();
  const entries: NormalizedTokenEntry[] = [];
  const tokenPostings = new Map<string, number[]>();

  for (let i = 0; i < len; i++) {
    addEntryToIndex(
      catalog[i],
      byId,
      byIdLower,
      byExternalId,
      byNormalizedName,
      entries,
      tokenPostings,
    );
  }

  const built: CatalogMatchIndex = {
    len,
    first,
    last,
    byId,
    byIdLower,
    byExternalId,
    byNormalizedName,
    entries,
    tokenPostings,
  };
  catalogMatchIndexCache.set(catalog, built);
  return built;
}

export function buildExerciseMatches(
  workouts: ImportedWorkout[],
  catalog: CatalogExercise[],
  customExercises: CustomExercise[] = [],
): ExerciseMatchCandidate[] {
  const baseIndex = getCatalogMatchIndex(catalog);
  let byId = baseIndex.byId;
  let byIdLower = baseIndex.byIdLower;
  let byExternalId = baseIndex.byExternalId;
  let byNormalizedName = baseIndex.byNormalizedName;
  let entries = baseIndex.entries;
  let tokenPostings = baseIndex.tokenPostings;

  if (customExercises.length > 0) {
    byId = new Map(baseIndex.byId);
    byIdLower = new Map(baseIndex.byIdLower);
    byExternalId = new Map(baseIndex.byExternalId);
    byNormalizedName = new Map(baseIndex.byNormalizedName);
    entries = baseIndex.entries.slice();
    tokenPostings = new Map<string, number[]>();
    for (const [k, v] of baseIndex.tokenPostings.entries()) {
      tokenPostings.set(k, v.slice());
    }
    for (let i = 0; i < customExercises.length; i++) {
      addEntryToIndex(
        customExercises[i],
        byId,
        byIdLower,
        byExternalId,
        byNormalizedName,
        entries,
        tokenPostings,
      );
    }
  }

  const remembered = loadRememberedMappings();
  const grouped = new Map<string, ExerciseMatchCandidate>();
  const sourceKeyCache = new Map<string, { sourceKey: string; normName: string; invertedName: string }>();

  const overlapCounts = new Int32Array(entries.length);
  const touched: number[] = [];

  for (let wIdx = 0; wIdx < workouts.length; wIdx++) {
    const wExercises = workouts[wIdx].exercises;
    for (let eIdx = 0; eIdx < wExercises.length; eIdx++) {
      const ex = wExercises[eIdx];
      const cacheKey = ex.sourceId ? `${ex.sourceName}\0${ex.sourceId}` : ex.sourceName;
      let resolvedKeys = sourceKeyCache.get(cacheKey);
      if (!resolvedKeys) {
        const normName = normalizeExerciseKey(ex.sourceName);
        const sourceKey = normName
          ? normName
          : ex.sourceId?.trim()
            ? `id:${ex.sourceId.trim().toLowerCase()}`
            : ex.sourceName.trim()
              ? `raw:${stableShortHash(ex.sourceName.trim())}`
              : 'unknown';
        resolvedKeys = { sourceKey, normName, invertedName: '' };
        sourceKeyCache.set(cacheKey, resolvedKeys);
      }

      const sourceKey = resolvedKeys.sourceKey;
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

      const normName = resolvedKeys.normName;
      let invertedName = resolvedKeys.invertedName;
      if (!matched) {
        if (!invertedName && ex.sourceName.includes('(')) {
          invertedName = invertEquipmentName(ex.sourceName);
          resolvedKeys.invertedName = invertedName;
        } else if (!invertedName) {
          invertedName = normName;
          resolvedKeys.invertedName = invertedName;
        }

        if (normName || invertedName) {
          const exact =
            (normName ? byNormalizedName.get(normName) : undefined) ??
            (invertedName ? byNormalizedName.get(invertedName) : undefined);
          if (exact) {
            matched = exact;
            confidence = 'exact';
          }
        }
      }

      if (!matched && (normName || invertedName)) {
        let bestScore = 0;
        let bestEntryIdx = entries.length;
        let bestEx: CatalogExercise | null = null;

        const scoreTokensAgainstIndex = (queryStr: string) => {
          const qTokens = extractUniqueTokens(queryStr);
          const qLen = qTokens.length;
          if (qLen === 0) return;

          touched.length = 0;
          for (let t = 0; t < qLen; t++) {
            const posting = tokenPostings.get(qTokens[t]);
            if (!posting) continue;
            for (let p = 0; p < posting.length; p++) {
              const entryIdx = posting[p];
              const prev = overlapCounts[entryIdx];
              if (prev === 0) touched.push(entryIdx);
              overlapCounts[entryIdx] = prev + 1;
            }
          }

          for (let i = 0; i < touched.length; i++) {
            const entryIdx = touched[i];
            const intersect = overlapCounts[entryIdx];
            overlapCounts[entryIdx] = 0;
            const entry = entries[entryIdx];
            const union = qLen + entry.tokenCount - intersect;
            if (union <= 0) continue;
            const score = intersect / union;
            if (score > bestScore || (score === bestScore && entryIdx < bestEntryIdx)) {
              bestScore = score;
              bestEntryIdx = entryIdx;
              bestEx = entry.ex;
            }
          }
        };

        if (normName) scoreTokensAgainstIndex(normName);
        if (invertedName && invertedName !== normName) scoreTokensAgainstIndex(invertedName);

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
