import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MuscleDistributionBars } from '@/components/muscles/muscle-distribution-bars';
import { SevenDayStrip } from '@/components/muscles/seven-day-strip';
import { MuscleRadarChart } from '@/components/muscles/muscle-radar-chart';
import { BodyMap } from '@/components/muscles/body-map';
import type { MuscleDistributionRow, RadarAxis, SevenDayStripItem } from '@/lib/muscles/distribution';

describe('MuscleDistributionBars', () => {
  it('renders Muscle and Completed Sets headers, fractional counts, inline targets, and click selection', () => {
    const onSelectMuscle = vi.fn();
    const rows: MuscleDistributionRow[] = [
      { slug: 'lats', label: 'Lats', sets: 8.5, target: 12, normalized: 8.5 / 12 },
      { slug: 'chest', label: 'Chest', sets: 4.5, normalized: 0.5 },
      { slug: 'biceps', label: 'Biceps', sets: 4, normalized: 0.45 },
    ];

    render(
      <MuscleDistributionBars
        rows={rows}
        selected="lats"
        onSelectMuscle={onSelectMuscle}
      />,
    );

    expect(screen.getByText('Muscle')).toBeInTheDocument();
    expect(screen.getByText('Completed Sets')).toBeInTheDocument();
    expect(screen.getByText('8.5 / 12 sets')).toBeInTheDocument();
    expect(screen.getByText('4.5')).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();

    const chestBtn = screen.getByRole('button', { name: /chest/i });
    fireEvent.click(chestBtn);
    expect(onSelectMuscle).toHaveBeenCalledWith('chest');

    const latsBtn = screen.getByRole('button', { name: /lats/i });
    expect(latsBtn).toHaveAttribute('aria-pressed', 'true');
  });

  it('renders emptyMessage cleanly when rows are empty', () => {
    render(
      <MuscleDistributionBars
        rows={[]}
        emptyMessage="Complete your first working set to see live muscle distribution."
      />,
    );
    expect(
      screen.getByText('Complete your first working set to see live muscle distribution.'),
    ).toBeInTheDocument();
  });
});

describe('SevenDayStrip', () => {
  it('renders 7 days, marks trained days with data-trained="true" and today with data-today="true"', () => {
    const days: SevenDayStripItem[] = [
      { weekdayLetter: 'S', dayNumber: 6, dateIso: '2026-12-06', hasWorkout: true, isToday: false },
      { weekdayLetter: 'M', dayNumber: 7, dateIso: '2026-12-07', hasWorkout: false, isToday: false },
      { weekdayLetter: 'T', dayNumber: 8, dateIso: '2026-12-08', hasWorkout: true, isToday: false },
      { weekdayLetter: 'W', dayNumber: 9, dateIso: '2026-12-09', hasWorkout: false, isToday: false },
      { weekdayLetter: 'T', dayNumber: 10, dateIso: '2026-12-10', hasWorkout: false, isToday: false },
      { weekdayLetter: 'F', dayNumber: 11, dateIso: '2026-12-11', hasWorkout: true, isToday: false },
      { weekdayLetter: 'S', dayNumber: 12, dateIso: '2026-12-12', hasWorkout: false, isToday: true },
    ];

    const { container } = render(<SevenDayStrip days={days} />);
    const items = container.querySelectorAll('[data-testid="seven-day-item"]');
    expect(items).toHaveLength(7);
    expect(items[0]).toHaveAttribute('data-trained', 'true');
    expect(items[1]).toHaveAttribute('data-trained', 'false');
    expect(items[6]).toHaveAttribute('data-today', 'true');
    expect(container.querySelector('[data-testid="seven-day-today-dot"]')).not.toBeNull();
  });
});

describe('MuscleRadarChart', () => {
  const fullCurrent: Record<RadarAxis, number> = {
    back: 12,
    chest: 10,
    core: 4,
    shoulders: 8,
    arms: 9.5,
    legs: 14,
  };
  const fullPrevious: Record<RadarAxis, number> = {
    back: 10,
    chest: 8,
    core: 3,
    shoulders: 6,
    arms: 7,
    legs: 11,
  };
  const allZeros: Record<RadarAxis, number> = {
    back: 0,
    chest: 0,
    core: 0,
    shoulders: 0,
    arms: 0,
    legs: 0,
  };

  it('renders all 6 axis labels and both current and previous polygons when previous has nonzero values', () => {
    const { container } = render(
      <MuscleRadarChart
        current={fullCurrent}
        previous={fullPrevious}
        currentLabel="This Month"
        previousLabel="Last Month"
      />,
    );

    for (const label of ['Back', 'Chest', 'Core', 'Shoulders', 'Arms', 'Legs']) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }

    const currentPoly = container.querySelector('[data-testid="radar-polygon-current"]');
    const prevPoly = container.querySelector('[data-testid="radar-polygon-previous"]');
    expect(currentPoly).not.toBeNull();
    expect(prevPoly).not.toBeNull();
    expect(currentPoly?.getAttribute('points')).not.toContain('NaN');
    expect(prevPoly?.getAttribute('points')).not.toContain('NaN');
  });

  it('renders cleanly without NaN when previous is null or all zeros, or when current is all zeros', () => {
    const { container, rerender } = render(
      <MuscleRadarChart current={fullCurrent} previous={null} />,
    );
    expect(container.querySelector('[data-testid="radar-polygon-current"]')?.getAttribute('points')).not.toContain('NaN');
    expect(container.querySelector('[data-testid="radar-polygon-previous"]')).toBeNull();

    rerender(<MuscleRadarChart current={fullCurrent} previous={allZeros} />);
    expect(container.querySelector('[data-testid="radar-polygon-current"]')?.getAttribute('points')).not.toContain('NaN');
    expect(container.querySelector('[data-testid="radar-polygon-previous"]')).toBeNull();

    rerender(<MuscleRadarChart current={allZeros} previous={allZeros} />);
    const polygons = container.querySelectorAll('polygon');
    for (const poly of Array.from(polygons)) {
      expect(poly.getAttribute('points')).not.toContain('NaN');
    }
  });

  it('guards NaN and Infinity values out of aria-label and SVG coordinates', () => {
    const dirtyCurrent: Record<RadarAxis, number> = {
      back: Number.NaN,
      chest: Number.POSITIVE_INFINITY,
      core: -5,
      shoulders: 6,
      arms: Number.NEGATIVE_INFINITY,
      legs: 4,
    };
    const { container } = render(
      <MuscleRadarChart current={dirtyCurrent} previous={dirtyCurrent} />,
    );
    const svg = container.querySelector('svg');
    const aria = svg?.getAttribute('aria-label') ?? '';
    expect(aria).not.toContain('NaN');
    expect(aria).not.toContain('Infinity');
    expect(aria).toContain('Back: 0 sets');
    expect(aria).toContain('Chest: 0 sets');
    expect(aria).toContain('Shoulders: 6 sets');
    for (const poly of Array.from(container.querySelectorAll('polygon'))) {
      const pts = poly.getAttribute('points') ?? '';
      expect(pts).not.toContain('NaN');
      expect(pts).not.toContain('Infinity');
    }
  });
});

describe('BodyMap surfaceTheme', () => {
  it('scopes card theme tokens on light mode and omits opaque base webp image on transparent sticker mode', async () => {
    const { container, rerender } = render(
      <BodyMap mode="volume" values={{ chest: 1 }} surfaceTheme="light" />,
    );
    const root = container.firstElementChild as HTMLElement | null;
    expect(root).not.toBeNull();
    expect(root).toHaveAttribute('data-surface-theme', 'light');
    expect(root?.style.getPropertyValue('--accent-cobalt')).toBe('#3b63e6');
    expect(root?.style.getPropertyValue('--bm-stroke')).toBe('rgba(15, 23, 42, 0.16)');

    rerender(<BodyMap mode="volume" values={{ chest: 1 }} surfaceTheme="transparent" />);
    const transparentRoot = container.firstElementChild as HTMLElement | null;
    expect(transparentRoot).toHaveAttribute('data-surface-theme', 'transparent');
    await screen.findByLabelText('Front muscle map');
    expect(container.querySelector('image')).toBeNull();
    // Unworked muscles in .bm-muscle-layer must stay transparent (no double-stacked alpha over fallback group)
    const overlayPaths = Array.from(container.querySelectorAll('.bm-muscle-layer path'));
    expect(overlayPaths.length).toBeGreaterThan(0);
    expect(overlayPaths.some((p) => p.getAttribute('fill') === 'var(--bm-base)')).toBe(false);
    expect(overlayPaths.some((p) => p.getAttribute('fill') === 'transparent')).toBe(true);
  });
});
