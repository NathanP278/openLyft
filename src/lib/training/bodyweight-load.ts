import { formatWeight, round2, type WeightUnit } from '@/lib/units';
import type { BodyweightMode, CatalogExercise, ExerciseConfig } from '@/types/exercise';

export interface EffectiveLoadOptions {
  bodyweightKg?: number | null;
  loadPct?: number | null;
  mode?: BodyweightMode;
}

/**
 * Pure effective-load calculation for bodyweight, weighted bodyweight, assisted, and external lifts.
 * - `'none'` or `!loadPct`: external weight only (`max(0, externalWeightKg ?? 0)`).
 * - `'bodyweight'`: `(bodyweightKg * loadPct) + addedKg` (when `bodyweightKg` is null/<=0, returns `addedKg` only — never invents a fake bodyweight).
 * - `'assisted'`: `max(0, (bodyweightKg * loadPct) - assistKg)` (when `bodyweightKg` is null/<=0, returns `0`).
 */
export function computeEffectiveLoadKg(
  externalWeightKg: number | null | undefined,
  opts: EffectiveLoadOptions = {},
): number {
  const ext = typeof externalWeightKg === 'number' && Number.isFinite(externalWeightKg)
    ? Math.max(0, externalWeightKg)
    : 0;
  const mode: BodyweightMode = opts.mode ?? 'none';
  const pct = typeof opts.loadPct === 'number' && Number.isFinite(opts.loadPct)
    ? Math.min(1, Math.max(0, opts.loadPct))
    : 0;

  if (mode === 'none' || pct <= 0) {
    return round2(ext);
  }

  const bw = typeof opts.bodyweightKg === 'number' && Number.isFinite(opts.bodyweightKg)
    ? Math.max(0, opts.bodyweightKg)
    : 0;

  if (mode === 'assisted') {
    if (bw <= 0) return 0;
    return round2(Math.max(0, bw * pct - ext));
  }

  // 'bodyweight'
  if (bw <= 0) {
    return round2(ext);
  }
  return round2(Math.max(0, bw * pct + ext));
}

export interface ResolvedBodyweightMeta {
  loadPct: number;
  mode: BodyweightMode;
}

/**
 * Resolves effective `{ loadPct, mode }` for an exercise taking `ExerciseConfig` overrides into account.
 * - `config.bodyweightLoadPctOverride === 0` cleanly opts out (`mode: 'none', loadPct: 0`).
 * - `config.assisted === true` forces `'assisted'` mode (with default `0.95` if no pct available).
 * - Custom exercises with `equipment === 'bodyweight'` and no explicit `bodyweightMode` default to `0.65`.
 */
export function resolveExerciseBodyweightMeta(
  exercise: CatalogExercise | undefined,
  config?: ExerciseConfig | null,
): ResolvedBodyweightMeta {
  const overridePct =
    typeof config?.bodyweightLoadPctOverride === 'number' &&
    Number.isFinite(config.bodyweightLoadPctOverride)
      ? Math.min(1, Math.max(0, config.bodyweightLoadPctOverride))
      : null;

  if (overridePct === 0) {
    return { loadPct: 0, mode: 'none' };
  }

  if (config?.assisted === true) {
    const pct = overridePct ?? exercise?.bodyweightLoadPct ?? 0.95;
    if (pct <= 0) return { loadPct: 0, mode: 'none' };
    return { loadPct: round2(pct), mode: 'assisted' };
  }

  if (exercise?.bodyweightMode) {
    const pct = overridePct ?? exercise.bodyweightLoadPct ?? 0;
    if (pct <= 0) return { loadPct: 0, mode: 'none' };
    // If user overrode a 0% BW exercise to > 0%, upgrade mode to 'bodyweight' (or 'assisted' if catalog assisted)
    const mode: BodyweightMode =
      exercise.bodyweightMode === 'none'
        ? exercise.assisted
          ? 'assisted'
          : 'bodyweight'
        : exercise.bodyweightMode;
    return { loadPct: round2(pct), mode };
  }

  if (exercise?.assisted) {
    const pct = overridePct ?? exercise.bodyweightLoadPct ?? 0.95;
    if (pct <= 0) return { loadPct: 0, mode: 'none' };
    return { loadPct: round2(pct), mode: 'assisted' };
  }

  if (exercise?.equipment === 'bodyweight') {
    const pct = overridePct ?? exercise.bodyweightLoadPct ?? 0.65;
    if (pct <= 0) return { loadPct: 0, mode: 'none' };
    return { loadPct: round2(pct), mode: 'bodyweight' };
  }

  if (overridePct != null && overridePct > 0) {
    return { loadPct: round2(overridePct), mode: 'bodyweight' };
  }

  return { loadPct: 0, mode: 'none' };
}

export interface FormatBodyweightSetLabelOptions {
  externalWeightKg: number | null | undefined;
  effectiveWeightKg: number;
  mode: BodyweightMode;
  hasBodyweightSnapshot: boolean;
  unit: WeightUnit;
  compact?: boolean;
}

/**
 * Formats bodyweight/assisted set loads consistently across history, detail sheets, and SetRow PREV:
 * - Full mode (with BW snapshot): `BW (~51.2 kg)`, `+10 kg (~86 kg)`, `-20 kg (~56 kg)`
 * - Full mode (no BW snapshot): `BW`, `+10 kg`, `-20 kg` (never shows `(~0 kg)`)
 * - Compact mode (SetRow PREV): `BW`, `+10 kg`, `-20 kg`
 */
export function formatBodyweightSetLabel(opts: FormatBodyweightSetLabelOptions): string {
  const { externalWeightKg, effectiveWeightKg, mode, hasBodyweightSnapshot, unit, compact } = opts;
  const ext = typeof externalWeightKg === 'number' && Number.isFinite(externalWeightKg)
    ? Math.max(0, externalWeightKg)
    : 0;

  if (mode === 'none') {
    return ext > 0 ? formatWeight(ext, unit) : 'BW';
  }

  let signedRaw: string;
  if (mode === 'assisted') {
    signedRaw = ext > 0 ? `-${formatWeight(ext, unit)}` : 'BW';
  } else {
    signedRaw = ext > 0 ? `+${formatWeight(ext, unit)}` : 'BW';
  }

  if (compact || !hasBodyweightSnapshot) {
    return signedRaw;
  }

  return `${signedRaw} (~${formatWeight(Math.max(0, effectiveWeightKg), unit)})`;
}
