import { computeEffectiveLoadKg } from '@/lib/training/bodyweight-load';
import type { BodyweightMode, DumbbellLoadMode } from '@/types/exercise';
import type { WorkoutSet } from '@/types/workout';

export const HARD_RIR_THRESHOLD = 3;
export const MAX_E1RM_REPS = 12;

/**
 * Mike Tuchscherer (RTS) RPE %1RM table for reps 1..12 across RPE 10.0 down to 6.5 (0.5 steps).
 * Row index = reps - 1; Column index = round((10 - rpe) * 2) => 0=RPE10, 1=9.5, 2=9.0, ..., 7=6.5.
 */
const TUCHSCHERER_FLAT = new Float64Array([
  // 10.0   9.5    9.0    8.5    8.0    7.5    7.0    6.5
  1.0, 0.978, 0.955, 0.939, 0.922, 0.907, 0.892, 0.878, // 1 rep
  0.955, 0.939, 0.922, 0.907, 0.892, 0.878, 0.863, 0.85, // 2 reps
  0.922, 0.907, 0.892, 0.878, 0.863, 0.85, 0.837, 0.824, // 3 reps
  0.892, 0.878, 0.863, 0.85, 0.837, 0.824, 0.811, 0.799, // 4 reps
  0.863, 0.85, 0.837, 0.824, 0.811, 0.799, 0.786, 0.774, // 5 reps
  0.837, 0.824, 0.811, 0.799, 0.786, 0.774, 0.762, 0.751, // 6 reps
  0.811, 0.799, 0.786, 0.774, 0.762, 0.751, 0.739, 0.723, // 7 reps
  0.786, 0.774, 0.762, 0.751, 0.739, 0.723, 0.707, 0.694, // 8 reps
  0.762, 0.751, 0.739, 0.723, 0.707, 0.694, 0.68, 0.667, // 9 reps
  0.739, 0.723, 0.707, 0.694, 0.68, 0.667, 0.653, 0.64, // 10 reps
  0.707, 0.694, 0.68, 0.667, 0.653, 0.64, 0.626, 0.613, // 11 reps
  0.68, 0.667, 0.653, 0.64, 0.626, 0.613, 0.599, 0.586, // 12 reps
]);

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function rirToRpe(rir: number): number {
  const clamped = rir < 0 ? 0 : rir > 5 ? 5 : rir;
  return round2(10 - clamped);
}

export function rpeToRir(rpe: number): number {
  const clamped = rpe < 5 ? 5 : rpe > 10 ? 10 : rpe;
  return round2(10 - clamped);
}

/**
 * Returns the fraction of 1RM represented by `reps` at `rir` (0..5) using the
 * Tuchscherer RPE table with smooth interpolation for intermediate values.
 */
export function tuchschererPct1RM(reps: number, rir: number): number | null {
  if (!Number.isFinite(reps) || reps < 1 || reps > MAX_E1RM_REPS) return null;
  if (!Number.isFinite(rir) || rir < 0) return null;

  const repRound = Math.round(reps) - 1;
  const repIdx = repRound < 0 ? 0 : repRound >= MAX_E1RM_REPS ? MAX_E1RM_REPS - 1 : repRound;
  const rowOffset = repIdx << 3;

  // Table covers RIR 0.0 (col 0) through RIR 3.5 (col 7) in 0.5 RIR steps
  const clampedRir = rir > 5 ? 5 : rir;
  const pos = clampedRir * 2;
  if (pos <= 7) {
    const lo = pos | 0;
    const frac = pos - lo;
    if (frac === 0) return TUCHSCHERER_FLAT[rowOffset + lo];
    const loVal = TUCHSCHERER_FLAT[rowOffset + lo];
    return loVal + (TUCHSCHERER_FLAT[rowOffset + lo + 1] - loVal) * frac;
  }

  // Smooth linear extrapolation for RIR 3.5..5.0 (approx -2.5% per RIR)
  const extraRir = clampedRir - 3.5;
  const ext = TUCHSCHERER_FLAT[rowOffset + 7] - extraRir * 0.025;
  return ext > 0.45 ? ext : 0.45;
}

/**
 * Estimates 1RM in kg from weight, reps, and optional RIR.
 * - Strictly caps at `reps <= 12` (returns `null` above 12 reps or when `reps <= 0` or `weightKg <= 0`).
 * - Uses Tuchscherer RPE table when `rir` is provided; falls back to Epley otherwise.
 */
export function estimate1RM(
  weightKg: number,
  reps: number,
  rir?: number | null,
): number | null {
  if (
    !Number.isFinite(weightKg) ||
    weightKg <= 0 ||
    !Number.isFinite(reps) ||
    reps <= 0 ||
    reps > MAX_E1RM_REPS
  ) {
    return null;
  }

  if (rir !== null && rir !== undefined && Number.isFinite(rir)) {
    const pct = tuchschererPct1RM(reps, rir);
    if (!pct || pct <= 0) return null;
    return round2(weightKg / pct);
  }

  if (reps === 1) return round2(weightKg);
  return round2(weightKg * (1 + reps / 30));
}

export interface EffectiveSetStats {
  weightKg: number;
  reps: number;
  rir: number | null;
}

/**
 * Extracts canonical working weight, reps, and effort for progression & e1RM.
 * - Excludes warmups, undone sets, and 0-rep failed attempts.
 * - Uses conservative weaker side `min(L, R)` for unilateral sets.
 * - Optionally doubles bilateral dumbbell weight when `dbLoad === 'each'`.
 */
export function effectiveSetWeightAndReps(
  set: WorkoutSet,
  opts?: {
    dbLoad?: DumbbellLoadMode;
    bodyweightKg?: number | null;
    loadPct?: number | null;
    mode?: BodyweightMode;
  },
): EffectiveSetStats | null {
  if (!set.done || set.phase === 'warmup') return null;

  const isBw = Boolean(opts?.mode && opts.mode !== 'none' && (opts.loadPct ?? 0) > 0);
  const bwOpts = isBw
    ? { bodyweightKg: opts?.bodyweightKg, loadPct: opts?.loadPct, mode: opts?.mode }
    : null;

  if (set.sides) {
    const { L, R } = set.sides;
    if (!L.done || !R.done) return null;
    const reps = Math.min(L.reps ?? 0, R.reps ?? 0);
    if (reps <= 0) return null;
    const lWeight = bwOpts ? computeEffectiveLoadKg(L.weightKg, bwOpts) : (L.weightKg ?? 0);
    const rWeight = bwOpts ? computeEffectiveLoadKg(R.weightKg, bwOpts) : (R.weightKg ?? 0);
    const weightKg = Math.min(lWeight, rWeight);
    const rir =
      L.rir != null && R.rir != null
        ? Math.min(L.rir, R.rir)
        : (L.rir ?? R.rir ?? set.rir ?? null);
    return { weightKg, reps, rir };
  }

  const reps = set.reps ?? 0;
  if (reps <= 0) return null;
  const weightKg = bwOpts
    ? computeEffectiveLoadKg(set.weightKg, bwOpts)
    : (set.weightKg ?? 0) * (opts?.dbLoad === 'each' ? 2 : 1);
  return {
    weightKg,
    reps,
    rir: set.rir ?? null,
  };
}

/**
 * Returns whether a set qualifies as a "hard" working set (`RIR <= 3` / `RPE >= 7`,
 * or unrated completed working set with positive reps or hold duration).
 */
export function isHardSet(set: WorkoutSet): boolean {
  if (!set.done || set.phase === 'warmup') return false;

  if (set.sides) {
    const { L, R } = set.sides;
    if (!L.done || !R.done) return false;
    const hasWork =
      Math.min(L.reps ?? 0, R.reps ?? 0) > 0 ||
      Math.min(L.durationSec ?? 0, R.durationSec ?? 0) > 0;
    if (!hasWork) return false;
    const rir =
      L.rir != null && R.rir != null
        ? Math.min(L.rir, R.rir)
        : (L.rir ?? R.rir ?? set.rir ?? null);
    return rir === null || rir <= HARD_RIR_THRESHOLD;
  }

  const hasWork = (set.reps ?? 0) > 0 || (set.durationSec ?? 0) > 0;
  if (!hasWork) return false;
  if (set.rir === null || set.rir === undefined) return true;
  return set.rir <= HARD_RIR_THRESHOLD;
}

/**
 * Estimates RIR weighting factor for fatigue calculation (floor 0.3, peak 1.0 at RIR 0..1).
 */
export function rirWeightFor(rir: number | null | undefined): number {
  if (rir === null || rir === undefined || !Number.isFinite(rir)) return 0.85;
  const clamped = Math.max(0, Math.min(6, rir));
  if (clamped <= 1) return 1.0;
  if (clamped <= 2) return 0.9;
  if (clamped <= 3) return 0.75;
  if (clamped <= 4) return 0.55;
  return 0.3;
}
