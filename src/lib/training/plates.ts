import type { LoadKind } from '@/types/exercise';

const QUARTER_GRID = 4; // 0.25 unit precision

export const DEFAULT_KG_PLATE_PAIRS: Record<string, number> = {
  '25': 2,
  '20': 4,
  '15': 2,
  '10': 2,
  '5': 2,
  '2.5': 2,
  '1.25': 2,
};

export const DEFAULT_LB_PLATE_PAIRS: Record<string, number> = {
  '45': 4,
  '35': 2,
  '25': 2,
  '10': 4,
  '5': 2,
  '2.5': 2,
};

export interface PlateSolveResult {
  perSide: number[];
  achievedKg: number;
  shortfallKg: number;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function isHeavierLex(a: number[], b: number[]): boolean {
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return a.length < b.length;
}

interface PlateSpec {
  weight: number;
  qWeight: number;
  maxCount: number;
}

interface CachedInventoryDp {
  rawKeys: string[];
  rawVals: number[];
  plates: PlateSpec[];
  maxOwnedQ: number;
  dpCount: Int32Array;
  dpPrevW: Int32Array;
  dpPlateIdx: Int16Array;
  bestReachableW: Int32Array;
}

const MAX_CACHED_DP_Q = 4000; // 1000 kg per side = 2000 kg total barbell
const MAX_SIG_CACHE_ENTRIES = 16;
const inventoryDpWeakCache = new WeakMap<object, CachedInventoryDp>();
const inventoryDpSigCache = new Map<string, CachedInventoryDp>();

function buildDpTable(plates: PlateSpec[], cap: number): {
  dpCount: Int32Array;
  dpPrevW: Int32Array;
  dpPlateIdx: Int16Array;
  bestReachableW: Int32Array;
} {
  const INF = 1e9;
  const size = cap + 1;
  const dpCount = new Int32Array(size).fill(INF);
  const dpPrevW = new Int32Array(size).fill(-1);
  const dpPlateIdx = new Int16Array(size).fill(-1);
  const dpFirstWeight = new Float64Array(size);
  dpCount[0] = 0;

  let maxReachableW = 0;
  for (let pi = 0; pi < plates.length; pi++) {
    const plate = plates[pi];
    const qW = plate.qWeight;
    const weight = plate.weight;
    const usable = Math.min(plate.maxCount, Math.floor(cap / qW));
    if (usable <= 0) continue;

    for (let copy = 0; copy < usable; copy++) {
      const nextMaxW = Math.min(cap, maxReachableW + qW);
      for (let w = nextMaxW; w >= qW; w--) {
        const prevW = w - qW;
        const prevCount = dpCount[prevW];
        if (prevCount >= INF) continue;
        const candCount = prevCount + 1;
        const curCount = dpCount[w];
        if (candCount > curCount) continue;

        const candFirst = prevW === 0 ? weight : dpFirstWeight[prevW];
        if (candCount < curCount) {
          dpCount[w] = candCount;
          dpPrevW[w] = prevW;
          dpPlateIdx[w] = pi;
          dpFirstWeight[w] = candFirst;
        } else {
          const existFirst = dpFirstWeight[w];
          if (candFirst > existFirst) {
            dpPrevW[w] = prevW;
            dpPlateIdx[w] = pi;
            dpFirstWeight[w] = candFirst;
          } else if (candFirst === existFirst) {
            const candList = new Array<number>(candCount);
            candList[candCount - 1] = weight;
            let cursor = prevW;
            for (let k = candCount - 2; k >= 0; k--) {
              candList[k] = plates[dpPlateIdx[cursor]].weight;
              cursor = dpPrevW[cursor];
            }
            const existList = new Array<number>(curCount);
            cursor = w;
            for (let k = curCount - 1; k >= 0; k--) {
              existList[k] = plates[dpPlateIdx[cursor]].weight;
              cursor = dpPrevW[cursor];
            }
            if (isHeavierLex(candList, existList)) {
              dpPrevW[w] = prevW;
              dpPlateIdx[w] = pi;
              dpFirstWeight[w] = candFirst;
            }
          }
        }
      }
      maxReachableW = nextMaxW;
    }
  }

  const bestReachableW = new Int32Array(size);
  let lastValid = 0;
  for (let w = 0; w < size; w++) {
    if (dpCount[w] < INF) lastValid = w;
    bestReachableW[w] = lastValid;
  }

  return { dpCount, dpPrevW, dpPlateIdx, bestReachableW };
}

function getCachedInventoryDp(inventory: Record<number | string, number>): CachedInventoryDp | null {
  const weakHit = inventoryDpWeakCache.get(inventory);
  if (weakHit) {
    const keys = weakHit.rawKeys;
    const vals = weakHit.rawVals;
    let same = true;
    let ownCount = 0;
    for (const k in inventory) {
      if (!Object.prototype.hasOwnProperty.call(inventory, k)) continue;
      if (ownCount >= keys.length || keys[ownCount] !== k || !Object.is(inventory[k], vals[ownCount])) {
        same = false;
        break;
      }
      ownCount++;
    }
    if (same && ownCount === keys.length) {
      return weakHit;
    }
  }

  const rawKeys: string[] = [];
  const rawVals: number[] = [];
  const plates: PlateSpec[] = [];
  let maxOwnedQ = 0;
  for (const rawW in inventory) {
    if (!Object.prototype.hasOwnProperty.call(inventory, rawW)) continue;
    const rawCount = inventory[rawW];
    rawKeys.push(rawW);
    rawVals.push(rawCount);
    const weight = Number(rawW);
    const maxCount = Math.floor(rawCount);
    const qWeight = Math.round(weight * QUARTER_GRID);
    if (Number.isFinite(weight) && weight > 0 && qWeight > 0 && maxCount > 0) {
      plates.push({ weight, qWeight, maxCount });
      maxOwnedQ += qWeight * maxCount;
    }
  }

  if (maxOwnedQ <= 0 || maxOwnedQ > MAX_CACHED_DP_Q) {
    return null;
  }

  plates.sort((a, b) => b.weight - a.weight);

  let sig = '';
  for (let i = 0; i < plates.length; i++) {
    const p = plates[i];
    if (i > 0) sig += ',';
    sig += `${p.weight}:${p.maxCount}`;
  }

  const sigHit = inventoryDpSigCache.get(sig);
  if (sigHit) {
    const wrapped: CachedInventoryDp = {
      rawKeys,
      rawVals,
      plates: sigHit.plates,
      maxOwnedQ: sigHit.maxOwnedQ,
      dpCount: sigHit.dpCount,
      dpPrevW: sigHit.dpPrevW,
      dpPlateIdx: sigHit.dpPlateIdx,
      bestReachableW: sigHit.bestReachableW,
    };
    inventoryDpWeakCache.set(inventory, wrapped);
    return wrapped;
  }

  const table = buildDpTable(plates, maxOwnedQ);
  const entry: CachedInventoryDp = {
    rawKeys,
    rawVals,
    plates,
    maxOwnedQ,
    dpCount: table.dpCount,
    dpPrevW: table.dpPrevW,
    dpPlateIdx: table.dpPlateIdx,
    bestReachableW: table.bestReachableW,
  };
  if (inventoryDpSigCache.size >= MAX_SIG_CACHE_ENTRIES) {
    const oldest = inventoryDpSigCache.keys().next().value;
    if (oldest !== undefined) inventoryDpSigCache.delete(oldest);
  }
  inventoryDpSigCache.set(sig, entry);
  inventoryDpWeakCache.set(inventory, entry);
  return entry;
}

/**
 * Bounded-knapsack DP plate solver over a quarter-unit integer grid (0.25 precision).
 * Finds the heaviest reachable load <= `targetKg` using the fewest plates per side,
 * breaking equal-count ties toward heavier plates while strictly honoring owned inventory.
 */
export function solvePlates(
  targetKg: number,
  barKg: number,
  inventory: Record<number | string, number>,
  loadKind: LoadKind = 'pairs',
): PlateSolveResult {
  const safeTarget = Number.isFinite(targetKg) ? Math.max(0, targetKg) : 0;
  const safeBar = Number.isFinite(barKg) ? Math.max(0, barKg) : 0;

  if (loadKind === 'none') {
    return { perSide: [], achievedKg: round2(safeTarget), shortfallKg: 0 };
  }

  const multiplier = loadKind === 'pairs' ? 2 : 1;
  const remainingTotal = safeTarget - safeBar;
  if (remainingTotal <= 0) {
    return {
      perSide: [],
      achievedKg: round2(safeBar),
      shortfallKg: round2(Math.max(0, safeTarget - safeBar)),
    };
  }

  const targetPerSide = remainingTotal / multiplier;
  const rawCap = Math.floor(targetPerSide * QUARTER_GRID + 1e-6);
  if (rawCap <= 0) {
    return {
      perSide: [],
      achievedKg: round2(safeBar),
      shortfallKg: round2(remainingTotal),
    };
  }

  const cached = getCachedInventoryDp(inventory);
  if (cached) {
    const cap = rawCap < cached.maxOwnedQ ? rawCap : cached.maxOwnedQ;
    const bestW = cached.bestReachableW[cap];
    const count = cached.dpCount[bestW];
    const perSide = count > 0 ? new Array<number>(count) : [];
    if (count > 0) {
      const plates = cached.plates;
      const dpPlateIdx = cached.dpPlateIdx;
      const dpPrevW = cached.dpPrevW;
      let cursor = bestW;
      for (let k = count - 1; k >= 0; k--) {
        perSide[k] = plates[dpPlateIdx[cursor]].weight;
        cursor = dpPrevW[cursor];
      }
    }
    const achievedKg = round2(safeBar + (bestW / QUARTER_GRID) * multiplier);
    const shortfallKg = round2(Math.max(0, safeTarget - achievedKg));
    return { perSide, achievedKg, shortfallKg };
  }

  // Fallback for empty or extremely large inventories (> 1000 kg per side)
  const plates: PlateSpec[] = [];
  let maxOwnedPerSideQ = 0;
  for (const rawW in inventory) {
    if (!Object.prototype.hasOwnProperty.call(inventory, rawW)) continue;
    const weight = Number(rawW);
    const maxCount = Math.floor(inventory[rawW]);
    const qWeight = Math.round(weight * QUARTER_GRID);
    if (Number.isFinite(weight) && weight > 0 && qWeight > 0 && maxCount > 0) {
      plates.push({ weight, qWeight, maxCount });
      maxOwnedPerSideQ += qWeight * maxCount;
    }
  }
  const cap = Math.min(rawCap, maxOwnedPerSideQ);
  if (cap <= 0) {
    return {
      perSide: [],
      achievedKg: round2(safeBar),
      shortfallKg: round2(remainingTotal),
    };
  }
  plates.sort((a, b) => b.weight - a.weight);

  const table = buildDpTable(plates, cap);
  const bestW = table.bestReachableW[cap];
  const count = table.dpCount[bestW];
  const perSide = count > 0 ? new Array<number>(count) : [];
  if (count > 0) {
    let cursor = bestW;
    for (let k = count - 1; k >= 0; k--) {
      perSide[k] = plates[table.dpPlateIdx[cursor]].weight;
      cursor = table.dpPrevW[cursor];
    }
  }
  const achievedKg = round2(safeBar + (bestW / QUARTER_GRID) * multiplier);
  const shortfallKg = round2(Math.max(0, safeTarget - achievedKg));
  return { perSide, achievedKg, shortfallKg };
}

export function plateDelta(
  prevPerSide: number[],
  nextPerSide: number[],
): { strip: number[]; add: number[] } {
  if (prevPerSide.length === 0 && nextPerSide.length === 0) {
    return { strip: [], add: [] };
  }
  const prev = prevPerSide.slice().sort((a, b) => b - a);
  const next = nextPerSide.slice().sort((a, b) => b - a);
  const strip: number[] = [];
  const add: number[] = [];

  let i = 0;
  let j = 0;
  while (i < prev.length && j < next.length) {
    const pv = prev[i];
    const nv = next[j];
    if (pv === nv) {
      i++;
      j++;
    } else if (pv > nv) {
      strip.push(pv);
      i++;
    } else {
      add.push(nv);
      j++;
    }
  }
  while (i < prev.length) strip.push(prev[i++]);
  while (j < next.length) add.push(next[j++]);

  return { strip, add };
}

export function formatPlatesCondensed(plates: number[]): string {
  if (plates.length === 0) return 'Bar only';
  const sorted = [...plates].sort((a, b) => b - a);
  const parts: string[] = [];

  let i = 0;
  while (i < sorted.length) {
    const val = sorted[i];
    let count = 1;
    while (i + count < sorted.length && sorted[i + count] === val) {
      count += 1;
    }
    parts.push(count > 1 ? `${count}×${val}` : String(val));
    i += count;
  }

  return parts.join(' + ');
}

export function formatPlateDelta(prevPerSide: number[], nextPerSide: number[]): string {
  const { strip, add } = plateDelta(prevPerSide, nextPerSide);
  if (strip.length === 0 && add.length === 0) return 'Same plates';
  const chunks: string[] = [];
  if (strip.length > 0) chunks.push(`Strip ${formatPlatesCondensed(strip)}`);
  if (add.length > 0) chunks.push(`Add ${formatPlatesCondensed(add)}`);
  return chunks.join(' · ');
}

/**
 * Parses plate-count shorthand such as `"2p"`, `"2.5p"`, or `"1p/side"` into total weight.
 */
export function parsePlateShorthand(
  input: string,
  barKg: number,
  stdPlateKg: number,
): number | null {
  const match = /^\s*(\d+(?:\.\d+)?)\s*p(?:\/side)?\s*$/i.exec(input);
  if (!match) return null;
  const platesPerSide = Number(match[1]);
  if (!Number.isFinite(platesPerSide) || platesPerSide < 0) return null;
  return round2(Math.max(0, barKg) + platesPerSide * 2 * Math.max(0, stdPlateKg));
}

export function snapToEquipment(
  targetKg: number,
  opts: {
    direction?: 'nearest' | 'down' | 'up';
    stackWeights?: number[] | null;
    dumbbellRack?: number[] | null;
    stepKg?: number;
  } = {},
): number {
  const safeTarget = Number.isFinite(targetKg) ? Math.max(0, targetKg) : 0;
  const direction = opts.direction ?? 'nearest';

  const discrete =
    opts.stackWeights && opts.stackWeights.length > 0
      ? opts.stackWeights
      : opts.dumbbellRack && opts.dumbbellRack.length > 0
        ? opts.dumbbellRack
        : null;

  if (discrete) {
    const len = discrete.length;
    if (direction === 'up') {
      const thresh = safeTarget - 1e-6;
      let minAbove = Infinity;
      let maxValid = -Infinity;
      for (let i = 0; i < len; i++) {
        const raw = discrete[i];
        if (!Number.isFinite(raw) || raw < 0) continue;
        const w = raw === 0 ? 0 : raw;
        if (w > maxValid) maxValid = w;
        if (w >= thresh && w < minAbove) minAbove = w;
      }
      if (maxValid === -Infinity) return round2(safeTarget);
      return round2(minAbove !== Infinity ? minAbove : maxValid);
    }
    if (direction === 'down') {
      const thresh = safeTarget + 1e-6;
      let maxBelow = -Infinity;
      let minValid = Infinity;
      for (let i = 0; i < len; i++) {
        const raw = discrete[i];
        if (!Number.isFinite(raw) || raw < 0) continue;
        const w = raw === 0 ? 0 : raw;
        if (w < minValid) minValid = w;
        if (w <= thresh && w > maxBelow) maxBelow = w;
      }
      if (minValid === Infinity) return round2(safeTarget);
      return round2(maxBelow !== -Infinity ? maxBelow : minValid);
    }
    let best = -1;
    let bestDist = Infinity;
    for (let i = 0; i < len; i++) {
      const raw = discrete[i];
      if (!Number.isFinite(raw) || raw < 0) continue;
      const w = raw === 0 ? 0 : raw;
      const d = Math.abs(w - safeTarget);
      if (d < bestDist || (d === bestDist && w > best)) {
        best = w;
        bestDist = d;
      }
    }
    if (best < 0) return round2(safeTarget);
    return round2(best);
  }

  const step = opts.stepKg && opts.stepKg > 0 ? opts.stepKg : 2.5;
  if (direction === 'up') return round2(Math.ceil(safeTarget / step - 1e-9) * step);
  if (direction === 'down') return round2(Math.floor(safeTarget / step + 1e-9) * step);
  return round2(Math.round(safeTarget / step) * step);
}
