import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  formatPlateDelta,
  formatPlatesCondensed,
  parsePlateShorthand,
  plateDelta,
  snapToEquipment,
  solvePlates,
} from '@/lib/training/plates';
import { generateWarmupRamp } from '@/lib/training/warmups';

describe('DP plate solver, equipment snapping & warmup ramp', () => {
  it('respects bounded plate pair counts via DP instead of naive greedy (Review Focus #2)', () => {
    const inv = { 20: 1, 10: 2, 5: 2, 2.5: 2 };
    const res = solvePlates(100, 20, inv, 'pairs');
    expect(res.achievedKg).toBe(100);
    expect(res.shortfallKg).toBe(0);
    expect(res.perSide).toEqual([20, 10, 10]);
    expect(formatPlatesCondensed(res.perSide)).toBe('20 + 2×10');

    // Also handles micro-plates cleanly on quarter-unit grid (0.25/0.5/1.25 kg)
    const micro = solvePlates(63.5, 20, { 20: 1, 1.25: 2, 0.5: 2 }, 'pairs');
    expect(micro.achievedKg).toBe(63.5);
    expect(micro.perSide).toEqual([20, 1.25, 0.5]);
  });

  it('computes exact strip/add plateDelta, parses shorthand, and snaps to pin stacks / racks', () => {
    expect(plateDelta([20, 10], [20, 15, 2.5])).toEqual({
      strip: [10],
      add: [15, 2.5],
    });
    expect(formatPlateDelta([20, 10], [20, 15, 2.5])).toBe('Strip 10 · Add 15 + 2.5');
    expect(parsePlateShorthand('2p', 20, 20)).toBe(100);
    expect(parsePlateShorthand('1.5p/side', 20, 20)).toBe(80);
    expect(parsePlateShorthand('bad', 20, 20)).toBeNull();

    expect(snapToEquipment(53, { stackWeights: [40, 47, 54, 61], direction: 'up' })).toBe(54);
    expect(snapToEquipment(53, { stackWeights: [40, 47, 54, 61], direction: 'down' })).toBe(47);
    expect(snapToEquipment(53, { stackWeights: [40, 47, 54, 61], direction: 'nearest' })).toBe(54);
    expect(snapToEquipment(23, { dumbbellRack: [10, 12.5, 15, 20, 22.5, 25], direction: 'nearest' })).toBe(22.5);
  });

  it('satisfies fast-check bounded inventory and <= targetKg invariants across random gyms', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 20, max: 300 }),
        fc.record({
          20: fc.integer({ min: 0, max: 4 }),
          10: fc.integer({ min: 0, max: 4 }),
          5: fc.integer({ min: 0, max: 4 }),
          2.5: fc.integer({ min: 0, max: 4 }),
          1.25: fc.integer({ min: 0, max: 2 }),
        }),
        (targetKg, inv) => {
          const res = solvePlates(targetKg, 20, inv, 'pairs');
          expect(res.achievedKg).toBeLessThanOrEqual(targetKg + 1e-6);
          const sumPerSide = res.perSide.reduce((s, p) => s + p, 0);
          expect(res.achievedKg).toBeCloseTo(20 + sumPerSide * 2, 2);

          // Verify no plate count exceeds inventory
          const used = new Map<number, number>();
          for (const p of res.perSide) used.set(p, (used.get(p) ?? 0) + 1);
          for (const [plate, count] of used.entries()) {
            const owned = (inv as Record<string, number>)[String(plate)] ?? 0;
            expect(count).toBeLessThanOrEqual(owned);
          }
        },
      ),
      { numRuns: 100 },
    );
  });

  it('generates strictly ascending snapped warmup ramp below working weight', () => {
    const ramp = generateWarmupRamp(100, 20, { plateStepKg: 2.5 });
    expect(ramp.length).toBeGreaterThanOrEqual(2);
    for (let i = 0; i < ramp.length; i++) {
      expect(ramp[i].weightKg).toBeGreaterThanOrEqual(20);
      expect(ramp[i].weightKg).toBeLessThan(100);
      if (i > 0) expect(ramp[i].weightKg).toBeGreaterThan(ramp[i - 1].weightKg);
    }

    const stackRamp = generateWarmupRamp(70, 0, { stackWeights: [20, 30, 40, 50, 60, 70] });
    expect(stackRamp.every((r) => [20, 30, 40, 50, 60].includes(r.weightKg))).toBe(true);
  });

  it('bounds DP allocation by max owned plate inventory on huge typo weights', () => {
    const t0 = performance.now();
    const res = solvePlates(999_999, 20, { 20: 2, 10: 1 }, 'pairs');
    expect(res.achievedKg).toBe(120); // 20 + 2 * (40 + 10)
    expect(res.perSide).toEqual([20, 20, 10]);
    expect(performance.now() - t0).toBeLessThan(200);
  });
});
