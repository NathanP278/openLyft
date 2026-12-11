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

  // Normalize owned plates sorted descending
  const plates: Array<{ weight: number; qWeight: number; maxCount: number }> = [];
  for (const [rawW, rawCount] of Object.entries(inventory)) {
    const weight = Number(rawW);
    const maxCount = Math.floor(rawCount);
    const qWeight = Math.round(weight * QUARTER_GRID);
    if (Number.isFinite(weight) && weight > 0 && qWeight > 0 && maxCount > 0) {
      plates.push({ weight, qWeight, maxCount });
    }
  }
  plates.sort((a, b) => b.weight - a.weight);

  // Clamp DP capacity to maximum physically ownable per-side load to prevent OOM on huge typos
  const maxOwnedPerSideQ = plates.reduce((sum, p) => sum + p.qWeight * p.maxCount, 0);
  const cap = Math.min(rawCap, maxOwnedPerSideQ);
  if (cap <= 0) {
    return {
      perSide: [],
      achievedKg: round2(safeBar),
      shortfallKg: round2(remainingTotal),
    };
  }

  const INF = 1e9;
  const dpCount = new Int32Array(cap + 1).fill(INF);
  const dpPlates: Array<number[] | null> = new Array(cap + 1).fill(null);
  dpCount[0] = 0;
  dpPlates[0] = [];

  for (const plate of plates) {
    const usable = Math.min(plate.maxCount, Math.floor(cap / plate.qWeight));
    if (usable <= 0) continue;

    // 0/1 bounded transition per unit copy (cap is small; clean and exact for tie-breaking)
    for (let copy = 0; copy < usable; copy++) {
      for (let w = cap; w >= plate.qWeight; w--) {
        const prevW = w - plate.qWeight;
        if (dpCount[prevW] >= INF) continue;
        const candCount = dpCount[prevW] + 1;
        if (candCount > dpCount[w]) continue;

        const candList = [...(dpPlates[prevW] ?? []), plate.weight].sort((a, b) => b - a);
        if (
          candCount < dpCount[w] ||
          (candCount === dpCount[w] && dpPlates[w] !== null && isHeavierLex(candList, dpPlates[w]!))
        ) {
          dpCount[w] = candCount;
          dpPlates[w] = candList;
        }
      }
    }
  }

  let bestW = 0;
  for (let w = cap; w >= 0; w--) {
    if (dpCount[w] < INF) {
      bestW = w;
      break;
    }
  }

  const perSide = dpPlates[bestW] ?? [];
  const achievedKg = round2(safeBar + (bestW / QUARTER_GRID) * multiplier);
  const shortfallKg = round2(Math.max(0, safeTarget - achievedKg));
  return { perSide, achievedKg, shortfallKg };
}

export function plateDelta(
  prevPerSide: number[],
  nextPerSide: number[],
): { strip: number[]; add: number[] } {
  const prevCounts = new Map<number, number>();
  const nextCounts = new Map<number, number>();

  for (const p of prevPerSide) prevCounts.set(p, (prevCounts.get(p) ?? 0) + 1);
  for (const p of nextPerSide) nextCounts.set(p, (nextCounts.get(p) ?? 0) + 1);

  const allKeys = new Set([...prevCounts.keys(), ...nextCounts.keys()]);
  const strip: number[] = [];
  const add: number[] = [];

  for (const plate of Array.from(allKeys).sort((a, b) => b - a)) {
    const diff = (nextCounts.get(plate) ?? 0) - (prevCounts.get(plate) ?? 0);
    if (diff < 0) {
      for (let i = 0; i < -diff; i++) strip.push(plate);
    } else if (diff > 0) {
      for (let i = 0; i < diff; i++) add.push(plate);
    }
  }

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
    const sorted = Array.from(
      new Set(discrete.filter((w) => Number.isFinite(w) && w >= 0)),
    ).sort((a, b) => a - b);
    if (sorted.length === 0) return round2(safeTarget);

    if (direction === 'up') {
      return round2(sorted.find((w) => w >= safeTarget - 1e-6) ?? sorted[sorted.length - 1]);
    }
    if (direction === 'down') {
      const below = [...sorted].reverse().find((w) => w <= safeTarget + 1e-6);
      return round2(below ?? sorted[0]);
    }
    let best = sorted[0];
    let bestDist = Math.abs(sorted[0] - safeTarget);
    for (const w of sorted) {
      const d = Math.abs(w - safeTarget);
      if (d < bestDist || (d === bestDist && w > best)) {
        best = w;
        bestDist = d;
      }
    }
    return round2(best);
  }

  const step = opts.stepKg && opts.stepKg > 0 ? opts.stepKg : 2.5;
  if (direction === 'up') return round2(Math.ceil(safeTarget / step - 1e-9) * step);
  if (direction === 'down') return round2(Math.floor(safeTarget / step + 1e-9) * step);
  return round2(Math.round(safeTarget / step) * step);
}
