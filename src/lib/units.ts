export type WeightUnit = 'kg' | 'lb';

export const KG_TO_LB = 2.2046226218;

export function round2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  const rounded =
    Math.round((n + Math.sign(n) * Number.EPSILON * Math.max(1, Math.abs(n))) * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function kgToLb(kg: number): number {
  if (!Number.isFinite(kg)) return 0;
  return kg * KG_TO_LB;
}

export function lbToKg(lb: number): number {
  if (!Number.isFinite(lb)) return 0;
  return lb / KG_TO_LB;
}

export function formatWeight(kg: number, unit: WeightUnit): string {
  const safeKg = Number.isFinite(kg) ? kg : 0;
  const value = unit === 'lb' ? kgToLb(safeKg) : safeKg;
  const rounded = round2(value);
  return `${rounded} ${unit}`;
}

export function getTodayIsoDate(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
