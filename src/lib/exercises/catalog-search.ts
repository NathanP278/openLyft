import type { CatalogExercise, EquipmentKind, MuscleSlug } from '@/types/exercise';

export interface ExerciseSearchFilters {
  muscle?: MuscleSlug;
  equipment?: EquipmentKind;
  favouritesOnly?: boolean;
  usedIds?: Set<string>;
  favIds?: Set<string>;
}

interface IndexedExercise {
  exercise: CatalogExercise;
  rawName: string;
  rawId: string;
  rawAliases: string[];
  rawAliasesLen: number;
  rawPrimary: MuscleSlug;
  rawSecondary: MuscleSlug[];
  rawSecondaryLen: number;
  rawEquip: EquipmentKind;
  name: string;
  id: string;
  aliases: string[];
  nameWords: string[];
  primarySpaced: string;
  secondarySpaced: string[];
  equipSpaced: string;
  haystack: string;
  secondarySet: Set<MuscleSlug> | null;
}

interface IndexedCatalogEntry {
  indexed: IndexedExercise;
  nameRank: number;
}

interface IndexedCatalog {
  len: number;
  first: CatalogExercise | undefined;
  last: CatalogExercise | undefined;
  entries: IndexedCatalogEntry[];
  sortedExercises: CatalogExercise[];
  byMuscle: Map<MuscleSlug, IndexedCatalogEntry[]>;
  byEquipment: Map<EquipmentKind, IndexedCatalogEntry[]>;
  byChar: Map<number, IndexedCatalogEntry[]> | null;
  byBigram: Map<number, IndexedCatalogEntry[]> | null;
}

const NAME_WORD_SPLIT_RE = /[\s\-()]+/;
const DASH_RE = /-/g;
const WHITESPACE_RE = /\s+/;

const exerciseIndexCache = new WeakMap<CatalogExercise, IndexedExercise>();
const catalogIndexCache = new WeakMap<CatalogExercise[], IndexedCatalog>();

function getIndexedExercise(ex: CatalogExercise): IndexedExercise {
  const cached = exerciseIndexCache.get(ex);
  if (
    cached &&
    cached.rawName === ex.name &&
    cached.rawId === ex.id &&
    cached.rawAliases === ex.aliases &&
    cached.rawAliasesLen === ex.aliases.length &&
    cached.rawPrimary === ex.primaryMuscle &&
    cached.rawSecondary === ex.secondaryMuscles &&
    cached.rawSecondaryLen === ex.secondaryMuscles.length &&
    cached.rawEquip === ex.equipment
  ) {
    return cached;
  }

  const name = ex.name.toLowerCase();
  const id = ex.id.toLowerCase();
  const rawAliases = ex.aliases;
  const aliases = new Array<string>(rawAliases.length);
  for (let i = 0; i < rawAliases.length; i++) {
    aliases[i] = rawAliases[i].toLowerCase();
  }

  const primarySpaced = ex.primaryMuscle.includes('-')
    ? ex.primaryMuscle.replace(DASH_RE, ' ')
    : ex.primaryMuscle;

  const rawSecondary = ex.secondaryMuscles;
  const secondarySpaced = new Array<string>(rawSecondary.length);
  for (let i = 0; i < rawSecondary.length; i++) {
    const m = rawSecondary[i];
    secondarySpaced[i] = m.includes('-') ? m.replace(DASH_RE, ' ') : m;
  }

  const equipSpaced = ex.equipment.includes('-')
    ? ex.equipment.replace(DASH_RE, ' ')
    : ex.equipment;

  let haystack = `${name} ${id}`;
  for (let i = 0; i < aliases.length; i++) haystack += ` ${aliases[i]}`;
  haystack += ` ${ex.primaryMuscle} ${primarySpaced}`;
  for (let i = 0; i < rawSecondary.length; i++) haystack += ` ${rawSecondary[i]}`;
  for (let i = 0; i < secondarySpaced.length; i++) haystack += ` ${secondarySpaced[i]}`;
  haystack += ` ${ex.equipment} ${equipSpaced}`;

  const rawWords = name.split(NAME_WORD_SPLIT_RE);
  const nameWords: string[] = [];
  for (let i = 0; i < rawWords.length; i++) {
    if (rawWords[i].length > 0) nameWords.push(rawWords[i]);
  }

  const secondarySet = rawSecondary.length > 0 ? new Set(rawSecondary) : null;

  const entry: IndexedExercise = {
    exercise: ex,
    rawName: ex.name,
    rawId: ex.id,
    rawAliases,
    rawAliasesLen: rawAliases.length,
    rawPrimary: ex.primaryMuscle,
    rawSecondary,
    rawSecondaryLen: rawSecondary.length,
    rawEquip: ex.equipment,
    name,
    id,
    aliases,
    nameWords,
    primarySpaced,
    secondarySpaced,
    equipSpaced,
    haystack,
    secondarySet,
  };
  exerciseIndexCache.set(ex, entry);
  return entry;
}

function getIndexedCatalog(catalog: CatalogExercise[]): IndexedCatalog {
  const len = catalog.length;
  const first = len > 0 ? catalog[0] : undefined;
  const last = len > 0 ? catalog[len - 1] : undefined;
  const cached = catalogIndexCache.get(catalog);
  if (cached && cached.len === len && cached.first === first && cached.last === last) {
    return cached;
  }

  const rawItems = new Array<IndexedExercise>(len);
  for (let i = 0; i < len; i++) {
    rawItems[i] = getIndexedExercise(catalog[i]);
  }

  rawItems.sort((a, b) => a.exercise.name.localeCompare(b.exercise.name));

  const entries = new Array<IndexedCatalogEntry>(len);
  const sortedExercises = new Array<CatalogExercise>(len);
  const byMuscle = new Map<MuscleSlug, IndexedCatalogEntry[]>();
  const byEquipment = new Map<EquipmentKind, IndexedCatalogEntry[]>();

  for (let i = 0; i < len; i++) {
    const indexed = rawItems[i];
    const ex = indexed.exercise;
    const entry: IndexedCatalogEntry = { indexed, nameRank: i };
    entries[i] = entry;
    sortedExercises[i] = ex;

    let mList = byMuscle.get(ex.primaryMuscle);
    if (!mList) {
      mList = [];
      byMuscle.set(ex.primaryMuscle, mList);
    }
    mList.push(entry);

    const sec = ex.secondaryMuscles;
    for (let j = 0; j < sec.length; j++) {
      const m = sec[j];
      if (m === ex.primaryMuscle) continue;
      let dup = false;
      for (let k = 0; k < j; k++) {
        if (sec[k] === m) {
          dup = true;
          break;
        }
      }
      if (dup) continue;
      let sList = byMuscle.get(m);
      if (!sList) {
        sList = [];
        byMuscle.set(m, sList);
      }
      sList.push(entry);
    }

    let eList = byEquipment.get(ex.equipment);
    if (!eList) {
      eList = [];
      byEquipment.set(ex.equipment, eList);
    }
    eList.push(entry);
  }

  const built: IndexedCatalog = {
    len,
    first,
    last,
    entries,
    sortedExercises,
    byMuscle,
    byEquipment,
    byChar: null,
    byBigram: null,
  };
  catalogIndexCache.set(catalog, built);
  return built;
}

function ensureTextIndex(cat: IndexedCatalog): void {
  if (cat.byBigram !== null) return;
  const byChar = new Map<number, IndexedCatalogEntry[]>();
  const byBigram = new Map<number, IndexedCatalogEntry[]>();
  const seenChar = new Set<number>();
  const seenBigram = new Set<number>();

  const entries = cat.entries;
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const h = entry.indexed.haystack;
    const hLen = h.length;
    seenChar.clear();
    seenBigram.clear();

    let prev = -1;
    for (let j = 0; j < hLen; j++) {
      const code = h.charCodeAt(j);
      if (code === 32) {
        prev = -1;
        continue;
      }
      if (!seenChar.has(code)) {
        seenChar.add(code);
        let cList = byChar.get(code);
        if (!cList) {
          cList = [];
          byChar.set(code, cList);
        }
        cList.push(entry);
      }
      if (prev >= 0) {
        const bg = (prev << 16) | code;
        if (!seenBigram.has(bg)) {
          seenBigram.add(bg);
          let bList = byBigram.get(bg);
          if (!bList) {
            bList = [];
            byBigram.set(bg, bList);
          }
          bList.push(entry);
        }
      }
      prev = code;
    }
  }

  cat.byChar = byChar;
  cat.byBigram = byBigram;
}

function scoreIndexedExercise(
  idx: IndexedExercise,
  query: string,
  tokens: string[],
  filters?: ExerciseSearchFilters,
): number {
  let score = 0;
  const ex = idx.exercise;

  if (query.length > 0) {
    const haystack = idx.haystack;
    const tLen = tokens.length;
    for (let i = 0; i < tLen; i++) {
      if (haystack.indexOf(tokens[i]) === -1) return -1;
    }

    const name = idx.name;
    const aliases = idx.aliases;
    const aLen = aliases.length;
    const nameWords = idx.nameWords;
    const wLen = nameWords.length;

    if (name === query || idx.id === query) {
      score += 1000;
    } else {
      let matchedTier = false;
      for (let i = 0; i < aLen; i++) {
        if (aliases[i] === query) {
          score += 900;
          matchedTier = true;
          break;
        }
      }
      if (!matchedTier && name.startsWith(query)) {
        score += 700;
        matchedTier = true;
      }
      if (!matchedTier) {
        for (let i = 0; i < aLen; i++) {
          if (aliases[i].startsWith(query)) {
            score += 600;
            matchedTier = true;
            break;
          }
        }
      }
      if (!matchedTier) {
        for (let i = 0; i < wLen; i++) {
          if (nameWords[i].startsWith(query)) {
            score += 500;
            matchedTier = true;
            break;
          }
        }
      }
      if (!matchedTier && name.indexOf(query) !== -1) {
        score += 350;
        matchedTier = true;
      }
      if (!matchedTier) {
        for (let i = 0; i < aLen; i++) {
          if (aliases[i].indexOf(query) !== -1) {
            score += 250;
            break;
          }
        }
      }
    }

    if (tLen > 1) {
      let allMatch = true;
      for (let i = 0; i < tLen; i++) {
        const tok = tokens[i];
        let found = false;
        for (let j = 0; j < wLen; j++) {
          if (nameWords[j].startsWith(tok)) {
            found = true;
            break;
          }
        }
        if (!found) {
          allMatch = false;
          break;
        }
      }
      if (allMatch) score += 200;
    }

    const primarySpaced = idx.primarySpaced;
    if (ex.primaryMuscle === query || primarySpaced === query) {
      score += 120;
    } else {
      for (let i = 0; i < tLen; i++) {
        if (primarySpaced.indexOf(tokens[i]) !== -1) {
          score += 120;
          break;
        }
      }
    }

    const equipSpaced = idx.equipSpaced;
    if (ex.equipment === query || equipSpaced === query) {
      score += 80;
    } else {
      for (let i = 0; i < tLen; i++) {
        if (equipSpaced.indexOf(tokens[i]) !== -1) {
          score += 80;
          break;
        }
      }
    }

    const secondarySpaced = idx.secondarySpaced;
    const sLen = secondarySpaced.length;
    outerSecondary: for (let i = 0; i < sLen; i++) {
      const m = secondarySpaced[i];
      for (let j = 0; j < tLen; j++) {
        if (m.indexOf(tokens[j]) !== -1) {
          score += 40;
          break outerSecondary;
        }
      }
    }
  }

  if (filters?.muscle && ex.primaryMuscle === filters.muscle) score += 30;
  if (filters?.favIds?.has(ex.id)) score += 20;
  if (filters?.usedIds?.has(ex.id)) score += 10;
  return score;
}

export function filterAndRankExercises(
  catalog: CatalogExercise[],
  query: string,
  filters?: ExerciseSearchFilters,
): CatalogExercise[] {
  const len = catalog.length;
  if (len === 0) return [];

  const normalized = query.trim().toLowerCase();
  const hasQuery = normalized.length > 0;
  const muscle = filters?.muscle;
  const equipment = filters?.equipment;
  const favouritesOnly = filters?.favouritesOnly;
  const favIds = filters?.favIds;
  const usedIds = filters?.usedIds;

  if (favouritesOnly && (!favIds || favIds.size === 0)) {
    return [];
  }

  const cat = getIndexedCatalog(catalog);

  if (!hasQuery && !muscle && !equipment && !favouritesOnly && !favIds?.size && !usedIds?.size) {
    return cat.sortedExercises.slice();
  }

  const tokens = hasQuery ? normalized.split(WHITESPACE_RE) : [];

  let candidates: IndexedCatalogEntry[] = cat.entries;
  let muscleFiltered = false;
  let equipFiltered = false;

  if (muscle) {
    const mList = cat.byMuscle.get(muscle);
    if (!mList) return [];
    if (mList.length < candidates.length) {
      candidates = mList;
      muscleFiltered = true;
    }
  }

  if (equipment) {
    const eList = cat.byEquipment.get(equipment);
    if (!eList) return [];
    if (eList.length < candidates.length) {
      candidates = eList;
      muscleFiltered = false;
      equipFiltered = true;
    }
  }

  if (hasQuery && len >= 32) {
    ensureTextIndex(cat);
    const byBigram = cat.byBigram!;
    const byChar = cat.byChar!;
    for (let t = 0; t < tokens.length; t++) {
      const tok = tokens[t];
      const tokLen = tok.length;
      if (tokLen >= 2) {
        for (let i = 0; i < tokLen - 1; i++) {
          const bg = (tok.charCodeAt(i) << 16) | tok.charCodeAt(i + 1);
          const list = byBigram.get(bg);
          if (!list) return [];
          if (list.length < candidates.length) {
            candidates = list;
            muscleFiltered = false;
            equipFiltered = false;
          }
        }
      } else if (tokLen === 1) {
        const list = byChar.get(tok.charCodeAt(0));
        if (!list) return [];
        if (list.length < candidates.length) {
          candidates = list;
          muscleFiltered = false;
          equipFiltered = false;
        }
      }
    }
  }

  if (!hasQuery) {
    const b60: CatalogExercise[] = [];
    const b50: CatalogExercise[] = [];
    const b40: CatalogExercise[] = [];
    const b30: CatalogExercise[] = [];
    const b20: CatalogExercise[] = [];
    const b10: CatalogExercise[] = [];
    const b0: CatalogExercise[] = [];

    for (let i = 0; i < candidates.length; i++) {
      const idx = candidates[i].indexed;
      const ex = idx.exercise;
      if (muscle && !muscleFiltered && ex.primaryMuscle !== muscle && !idx.secondarySet?.has(muscle)) {
        continue;
      }
      if (equipment && !equipFiltered && ex.equipment !== equipment) continue;
      if (favouritesOnly && !favIds!.has(ex.id)) continue;

      let s = 0;
      if (muscle && ex.primaryMuscle === muscle) s += 30;
      if (favIds?.has(ex.id)) s += 20;
      if (usedIds?.has(ex.id)) s += 10;

      if (s === 0) b0.push(ex);
      else if (s === 10) b10.push(ex);
      else if (s === 20) b20.push(ex);
      else if (s === 30) b30.push(ex);
      else if (s === 40) b40.push(ex);
      else if (s === 50) b50.push(ex);
      else b60.push(ex);
    }

    const total = b60.length + b50.length + b40.length + b30.length + b20.length + b10.length + b0.length;
    const out = new Array<CatalogExercise>(total);
    let pos = 0;
    for (let i = 0; i < b60.length; i++) out[pos++] = b60[i];
    for (let i = 0; i < b50.length; i++) out[pos++] = b50[i];
    for (let i = 0; i < b40.length; i++) out[pos++] = b40[i];
    for (let i = 0; i < b30.length; i++) out[pos++] = b30[i];
    for (let i = 0; i < b20.length; i++) out[pos++] = b20[i];
    for (let i = 0; i < b10.length; i++) out[pos++] = b10[i];
    for (let i = 0; i < b0.length; i++) out[pos++] = b0[i];
    return out;
  }

  const scored: Array<{ exercise: CatalogExercise; score: number; nameRank: number }> = [];
  for (let i = 0; i < candidates.length; i++) {
    const entry = candidates[i];
    const idx = entry.indexed;
    const ex = idx.exercise;
    if (muscle && !muscleFiltered && ex.primaryMuscle !== muscle && !idx.secondarySet?.has(muscle)) {
      continue;
    }
    if (equipment && !equipFiltered && ex.equipment !== equipment) continue;
    if (favouritesOnly && !favIds!.has(ex.id)) continue;

    const score = scoreIndexedExercise(idx, normalized, tokens, filters);
    if (score >= 0) {
      scored.push({ exercise: ex, score, nameRank: entry.nameRank });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.nameRank - b.nameRank);
  const out = new Array<CatalogExercise>(scored.length);
  for (let i = 0; i < scored.length; i++) {
    out[i] = scored[i].exercise;
  }
  return out;
}
