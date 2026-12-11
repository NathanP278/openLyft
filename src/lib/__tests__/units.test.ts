import { describe, it, expect } from 'vitest';
import { KG_TO_LB, kgToLb, lbToKg, round2, formatWeight, getTodayIsoDate } from '@/lib/units';

describe('units', () => {
  it('matches openCalory KG_TO_LB constant and round-trips within 0.01', () => {
    expect(KG_TO_LB).toBe(2.2046226218);
    expect(round2(lbToKg(kgToLb(100)))).toBe(100);
    expect(formatWeight(80, 'kg')).toBe('80 kg');
    expect(formatWeight(60, 'lb')).toBe('132.28 lb');
  });

  it('strips trailing zeroes and guards non-finite inputs', () => {
    expect(formatWeight(82.5, 'kg')).toBe('82.5 kg');
    expect(formatWeight(82.25, 'kg')).toBe('82.25 kg');
    expect(formatWeight(0, 'kg')).toBe('0 kg');
    expect(kgToLb(Number.NaN)).toBe(0);
    expect(lbToKg(Number.POSITIVE_INFINITY)).toBe(0);
    expect(round2(Number.NaN)).toBe(0);
    expect(round2(10.005)).toBe(10.01);
    expect(Object.is(round2(-0.001), 0)).toBe(true);
    expect(formatWeight(Number.NaN, 'lb')).toBe('0 lb');
  });

  it('formats local calendar YYYY-MM-DD', () => {
    expect(getTodayIsoDate(new Date(2026, 11, 11, 23, 30))).toBe('2026-12-11');
    expect(getTodayIsoDate(new Date(2026, 0, 5, 0, 15))).toBe('2026-01-05');
  });
});
