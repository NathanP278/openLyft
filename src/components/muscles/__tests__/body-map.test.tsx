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
    expect(frontImg?.getAttribute('clip-path')).toBeNull();
    expect(backImg?.getAttribute('clip-path')).toBeNull();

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
    expect(miniRoot?.querySelector('.h-9')).not.toBeNull();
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

  it('keeps interactive muscle strokes and selection glow outside .bm-muscle-layer and clipPath', async () => {
    const { container } = render(
      <BodyMap
        mode="volume"
        values={{ chest: 0.9 }}
        selected={['chest']}
        onSelectMuscle={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(container.querySelector('[data-muscle="chest"]')).not.toBeNull();
    });

    const chestGroup = container.querySelector('[data-muscle="chest"]');
    expect(chestGroup?.closest('.bm-muscle-layer')).toBeNull();
    expect(chestGroup?.closest('[clip-path]')).toBeNull();
    expect(container.querySelector('.bm-muscle-layer[clip-path]')).not.toBeNull();
  });

  it('clears hover callout on mouseLeave, tracks controlled selected updates, and allows keyboard callout inspection without onSelectMuscle', async () => {
    const onSelectMuscle = vi.fn();
    const { rerender } = render(
      <BodyMap
        mode="volume"
        values={{ chest: 0.8, lats: 1 }}
        selected={['lats']}
        valueLabels={{ chest: '3 sets', lats: '4 sets' }}
        onSelectMuscle={onSelectMuscle}
      />,
    );

    const chestBtn = await screen.findByRole('button', { name: MUSCLE_METADATA.chest.label });
    expect(screen.getByTestId('body-map-callout')).toHaveTextContent('Lats · 4 sets');

    // Hover previews Chest, mouseLeave returns to controlled selected (Lats)
    fireEvent.mouseEnter(chestBtn);
    expect(screen.getByTestId('body-map-callout')).toHaveTextContent('Chest · 3 sets');
    fireEvent.mouseLeave(chestBtn);
    expect(screen.getByTestId('body-map-callout')).toHaveTextContent('Lats · 4 sets');

    // Controlled selected clearing hides callout instead of sticking
    rerender(
      <BodyMap
        mode="volume"
        values={{ chest: 0.8, lats: 1 }}
        selected={[]}
        valueLabels={{ chest: '3 sets', lats: '4 sets' }}
        onSelectMuscle={onSelectMuscle}
      />,
    );
    expect(screen.queryByTestId('body-map-callout')).toBeNull();

    // Passing valueLabels without onSelectMuscle still exposes keyboard inspection
    rerender(
      <BodyMap
        mode="volume"
        values={{ chest: 0.8 }}
        valueLabels={{ chest: '3 sets' }}
      />,
    );
    const inspectChest = screen.getByRole('button', { name: MUSCLE_METADATA.chest.label });
    fireEvent.focus(inspectChest);
    expect(screen.getByTestId('body-map-callout')).toHaveTextContent('Chest · 3 sets');
  });

  it('bounds SVG panels inside an overflow-hidden flex frame so silhouettes never bleed outside their card', async () => {
    const { container } = render(
      <BodyMap mode="volume" sex="male" view="both" size="default" values={{ chest: 0.7 }} />,
    );

    await waitFor(() => {
      expect(container.querySelectorAll('svg[data-body-side]')).toHaveLength(2);
    });

    const frontSvg = container.querySelector('svg[data-body-side="front"]');
    const panel = frontSvg?.parentElement;
    const frame = panel?.parentElement;
    expect(frame?.className).toContain('flex');
    expect(frame?.className).toContain('overflow-hidden');
    expect(panel?.className).toContain('min-h-0');
    const svgClass = frontSvg?.getAttribute('class') ?? '';
    expect(svgClass).toContain('min-h-0');
    expect(svgClass).toContain('max-h-full');
  });

  it('shows floating muscle-name callout on hover and tap in selectionMode without valueLabels', async () => {
    const onSelect = vi.fn();
    const { rerender } = render(
      <BodyMap
        mode="volume"
        selectionMode
        values={{ quadriceps: 1 }}
        selected={['quadriceps']}
        onSelectMuscle={onSelect}
      />,
    );

    const quadsBtn = await screen.findByRole('button', { name: MUSCLE_METADATA.quadriceps.label });
    fireEvent.mouseEnter(quadsBtn);
    expect(screen.getByTestId('body-map-callout')).toHaveTextContent(/Quads.*Selected/i);

    const chestBtn = screen.getByRole('button', { name: MUSCLE_METADATA.chest.label });
    fireEvent.mouseEnter(chestBtn);
    expect(screen.getByTestId('body-map-callout')).toHaveTextContent(/Chest.*Tap to select/i);

    fireEvent.mouseLeave(chestBtn);
    fireEvent.click(chestBtn);
    expect(onSelect).toHaveBeenCalledWith('chest');

    // Rerender with chest now selected — callout stays visible for touch feedback
    rerender(
      <BodyMap
        mode="volume"
        selectionMode
        values={{ quadriceps: 1, chest: 1 }}
        selected={['quadriceps', 'chest']}
        onSelectMuscle={onSelect}
      />,
    );
    expect(screen.getByTestId('body-map-callout')).toHaveTextContent(/Chest.*Selected/i);

    // Clearing all selections externally clears stale lastTappedMuscle callout
    rerender(
      <BodyMap
        mode="volume"
        selectionMode
        values={{}}
        selected={[]}
        onSelectMuscle={onSelect}
      />,
    );
    expect(screen.queryByTestId('body-map-callout')).toBeNull();
  });

  it('clears focus hover residual when activating a muscle via click/tap', async () => {
    const onSelect = vi.fn();
    render(
      <BodyMap
        mode="volume"
        selectionMode
        values={{}}
        selected={[]}
        onSelectMuscle={onSelect}
      />,
    );
    const chestBtn = await screen.findByRole('button', { name: MUSCLE_METADATA.chest.label });
    fireEvent.focus(chestBtn);
    expect(screen.getByTestId('body-map-callout')).toHaveTextContent(/Chest/i);
    // Clicking clears focusedMuscle so deselected muscles don't stay stuck with hover tint
    fireEvent.click(chestBtn);
    expect(onSelect).toHaveBeenCalledWith('chest');
    expect(screen.queryByTestId('body-map-callout')).toBeNull();
  });
});
