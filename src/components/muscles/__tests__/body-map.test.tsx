import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BodyMap } from '@/components/muscles/body-map';
import { MUSCLE_METADATA } from '@/lib/muscles/muscles';

describe('<BodyMap /> Hevy-style upgrade', () => {
  it('renders grayscale WebP base image, SVG silhouette fallback, and clipPath inside 0 0 600 1200 frames', async () => {
    const { container } = render(
      <BodyMap mode="volume" sex="male" view="both" values={{ chest: 0.85, lats: 1 }} />,
    );

    await waitFor(() => {
      expect(container.querySelectorAll('svg[data-body-side]')).toHaveLength(2);
    });

    const frontSvg = container.querySelector('svg[data-body-side="front"]');
    const backSvg = container.querySelector('svg[data-body-side="back"]');
    expect(frontSvg?.getAttribute('viewBox')).toBe('0 0 600 1200');
    expect(backSvg?.getAttribute('viewBox')).toBe('0 0 600 1200');

    const frontImg = frontSvg?.querySelector('image');
    const backImg = backSvg?.querySelector('image');
    expect(frontImg?.getAttribute('href')).toBe('/art/body/male-front.webp');
    expect(backImg?.getAttribute('href')).toBe('/art/body/male-back.webp');

    expect(frontSvg?.querySelector('[data-body-inert="true"]')).not.toBeNull();
    expect(frontSvg?.querySelector('clipPath')).not.toBeNull();
  });

  it('respects size="mini" (non-interactive) vs size="hero" presets', async () => {
    const onSelectMuscle = vi.fn();
    const { container, rerender } = render(
      <BodyMap
        mode="volume"
        size="mini"
        values={{ chest: 0.9 }}
        onSelectMuscle={onSelectMuscle}
      />,
    );

    await waitFor(() => {
      expect(container.querySelector('[data-testid="body-map"]')).not.toBeNull();
    });

    const miniRoot = container.querySelector('[data-testid="body-map"]');
    expect(miniRoot?.getAttribute('data-size')).toBe('mini');
    expect(screen.queryAllByRole('button')).toHaveLength(0);

    rerender(
      <BodyMap
        mode="volume"
        size="hero"
        values={{ chest: 0.9 }}
        onSelectMuscle={onSelectMuscle}
      />,
    );
    const heroRoot = container.querySelector('[data-testid="body-map"]');
    expect(heroRoot?.getAttribute('data-size')).toBe('hero');
    expect(screen.getByRole('button', { name: MUSCLE_METADATA.chest.label })).toBeInTheDocument();
  });

  it('toggles Both | Front | Back views when showViewToggle is enabled', async () => {
    const { container } = render(
      <BodyMap mode="volume" showViewToggle values={{ chest: 0.7, lats: 0.9 }} />,
    );

    await waitFor(() => {
      expect(container.querySelectorAll('svg[data-body-side]')).toHaveLength(2);
    });

    fireEvent.click(screen.getByRole('button', { name: 'Front' }));
    expect(container.querySelectorAll('svg[data-body-side]')).toHaveLength(1);
    expect(container.querySelector('svg[data-body-side="front"]')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(container.querySelectorAll('svg[data-body-side]')).toHaveLength(1);
    expect(container.querySelector('svg[data-body-side="back"]')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Both' }));
    expect(container.querySelectorAll('svg[data-body-side]')).toHaveLength(2);
  });

  it('renders valueLabels callout pill on tap/focus and preserves keyboard selection even if WebP fails to load', async () => {
    const onSelectMuscle = vi.fn();
    const { container } = render(
      <BodyMap
        mode="volume"
        values={{ lats: 1, chest: 0.5 }}
        selected={['lats']}
        valueLabels={{ lats: '4 sets', chest: '2 sets' }}
        onSelectMuscle={onSelectMuscle}
      />,
    );

    const latsBtn = await screen.findByRole('button', { name: MUSCLE_METADATA.lats.label });
    const frontImg = container.querySelector('svg[data-body-side="front"] image');
    if (frontImg) fireEvent.error(frontImg);

    expect(latsBtn).toHaveAttribute('aria-pressed', 'true');
    expect(latsBtn).toHaveAttribute('data-muscle', 'lats');
    expect(latsBtn).toHaveAttribute('data-intensity', '1.00');
    expect(latsBtn).toHaveAttribute('data-selected', 'true');

    fireEvent.click(latsBtn);
    expect(onSelectMuscle).toHaveBeenCalledWith('lats');
    expect(screen.getByTestId('body-map-callout')).toHaveTextContent('Lats · 4 sets');

    const chestBtn = screen.getByRole('button', { name: MUSCLE_METADATA.chest.label });
    fireEvent.focus(chestBtn);
    expect(screen.getByTestId('body-map-callout')).toHaveTextContent('Chest · 2 sets');

    fireEvent.keyDown(chestBtn, { key: 'Enter' });
    fireEvent.keyDown(chestBtn, { key: ' ' });
    expect(onSelectMuscle).toHaveBeenNthCalledWith(2, 'chest');
    expect(onSelectMuscle).toHaveBeenNthCalledWith(3, 'chest');
  });
});
