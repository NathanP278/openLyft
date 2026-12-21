import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import {
  INERT_BODY_PARTS,
  MUSCLES_22,
  MUSCLE_METADATA,
  getBodyBaseArtUrl,
  splitBodyPaths,
} from '@/lib/muscles/muscles';
import { BodyMap } from '@/components/muscles/body-map';

describe('22-muscle geometry mapping', () => {
  it('resolves non-empty SVG paths for all 22 muscles across male and female views', async () => {
    const geom = await splitBodyPaths();
    for (const sex of ['male', 'female'] as const) {
      const present = new Set([
        ...Object.keys(geom[sex].front.p),
        ...Object.keys(geom[sex].back.p),
      ]);
      for (const slug of MUSCLES_22) {
        expect(present.has(slug), `${sex} missing ${slug}`).toBe(true);
        const frontPaths = geom[sex].front.p[slug] ?? [];
        const backPaths = geom[sex].back.p[slug] ?? [];
        expect(frontPaths.length + backPaths.length).toBeGreaterThan(0);
      }
      expect(geom[sex].front.p.neck?.length).toBeGreaterThan(0);
      expect(geom[sex].back.p.neck?.length).toBeGreaterThan(0);
    }
  });

  it('keeps non-muscle inert silhouette parts separated from trainable muscles', async () => {
    const geom = await splitBodyPaths();
    for (const sex of ['male', 'female'] as const) {
      for (const side of ['front', 'back'] as const) {
        const view = geom[sex][side];
        for (const inertPart of INERT_BODY_PARTS) {
          expect(Object.keys(view.p)).not.toContain(inertPart);
        }
        expect(Object.keys(view.inert).length).toBeGreaterThan(0);
      }
      const inertCombined = new Set([
        ...Object.keys(geom[sex].front.inert),
        ...Object.keys(geom[sex].back.inert),
      ]);
      for (const part of ['head', 'hair', 'hands', 'feet'] as const) {
        expect(inertCombined.has(part)).toBe(true);
      }
      expect(inertCombined.has('neck')).toBe(false);
    }
  });

  it('replaces raw compound/synthetic paths with exact split path counts without double-stacking', async () => {
    const geom = await splitBodyPaths();

    expect(geom.male.front.p.serratus).toHaveLength(12);
    expect(geom.male.front.p.obliques).toHaveLength(4);
    expect(geom.male.front.p['front-delts']).toHaveLength(2);
    expect(geom.male.front.p['side-delts']).toHaveLength(2);
    expect(geom.male.back.p['rear-delts']).toHaveLength(2);
    expect(geom.male.back.p.lats).toHaveLength(2);
    expect(geom.male.back.p['upper-back']).toHaveLength(4);

    expect(geom.female.front.p.serratus).toHaveLength(10);
    expect(geom.female.front.p.obliques).toHaveLength(2);
    expect(geom.female.front.p['front-delts']).toHaveLength(2);
    expect(geom.female.front.p['side-delts']).toHaveLength(2);
    expect(geom.female.back.p['rear-delts']).toHaveLength(2);
    expect(geom.female.back.p.lats).toHaveLength(2);
    expect(geom.female.back.p['upper-back']).toHaveLength(2);
  });

  it('memoizes splitBodyPaths and dynamically imports body-paths', async () => {
    const first = await splitBodyPaths();
    const second = await splitBodyPaths();
    expect(first).toBe(second);

    const source = fs.readFileSync(
      path.join(process.cwd(), 'src', 'lib', 'muscles', 'muscles.ts'),
      'utf8',
    );
    expect(source).not.toMatch(/import\s+[\s\S]*?\s+from\s+['"]\.\/body-paths['"]/);
    expect(source).toMatch(/import\(\s*['"]\.\/body-paths['"]\s*\)/);
  });

  it('normalizes all four SplitBodyView viewBoxes to uniform 1:2 (600x1200) proportions and exposes getBodyBaseArtUrl', async () => {
    const geom = await splitBodyPaths();
    for (const sex of ['male', 'female'] as const) {
      for (const side of ['front', 'back'] as const) {
        const parts = geom[sex][side].vb.trim().split(/\s+/).map(Number);
        expect(parts).toHaveLength(4);
        const [, , width, height] = parts;
        expect(width).toBe(600);
        expect(height).toBe(1200);
        expect(width * 2).toBe(height);
        expect(getBodyBaseArtUrl(sex, side)).toBe(`/art/body/${sex}-${side}.webp`);
      }
    }
  });

  it('ships lightweight grayscale WebP base figures (<= 35 KB each, < 140 KB total) in public/art/body/', () => {
    const files = [
      'male-front.webp',
      'male-back.webp',
      'female-front.webp',
      'female-back.webp',
    ];
    let totalBytes = 0;
    for (const file of files) {
      const fullPath = path.join(process.cwd(), 'public', 'art', 'body', file);
      expect(fs.existsSync(fullPath), `missing ${fullPath}`).toBe(true);
      const size = fs.statSync(fullPath).size;
      expect(size).toBeGreaterThan(0);
      expect(size).toBeLessThanOrEqual(35 * 1024);
      totalBytes += size;
    }
    expect(totalBytes).toBeLessThan(140 * 1024);
  });
});

describe('<BodyMap />', () => {
  it('renders front and back views, switches sex/view, and shades volume/recovery/untrained modes', async () => {
    const { container, rerender } = render(
      createElement(BodyMap, {
        mode: 'volume',
        values: { chest: 0.9, 'side-delts': 0.5, lats: 1 },
        sex: 'male',
        view: 'both',
      }),
    );

    await waitFor(() => {
      expect(container.querySelectorAll('svg[data-body-side]')).toHaveLength(2);
    });

    const chestGroup = container.querySelector('[data-muscle="chest"]') as SVGGElement | null;
    expect(chestGroup).not.toBeNull();
    expect(chestGroup?.style.getPropertyValue('--bm-fill')).toContain('--accent-cobalt');
    expect(chestGroup?.getAttribute('data-intensity')).toBe('0.90');

    const sideDeltGroup = container.querySelector('[data-muscle="side-delts"]') as SVGGElement | null;
    expect(sideDeltGroup).not.toBeNull();
    expect(sideDeltGroup?.getAttribute('data-intensity')).toBe('0.50');

    // Non-interactive by default (no onSelectMuscle)
    expect(screen.queryAllByRole('button')).toHaveLength(0);

    // Recovery mode: 0 = ready (emerald), 0.5 = recovering (amber), 1 = fatigued (coral)
    rerender(
      createElement(BodyMap, {
        mode: 'recovery',
        values: { chest: 0, biceps: 0.5, lats: 1 },
        sex: 'female',
        view: 'both',
      }),
    );

    expect(
      (container.querySelector('[data-muscle="chest"]') as SVGGElement).style.getPropertyValue('--bm-fill'),
    ).toContain('--accent-emerald');
    expect(
      (container.querySelector('[data-muscle="biceps"]') as SVGGElement).style.getPropertyValue('--bm-fill'),
    ).toContain('--accent-amber');
    expect(
      (container.querySelector('[data-muscle="lats"]') as SVGGElement).style.getPropertyValue('--bm-fill'),
    ).toContain('--accent-coral');

    // Untrained mode: amber -> violet overdue heat
    rerender(
      createElement(BodyMap, {
        mode: 'untrained',
        values: { chest: 0.3, quadriceps: 0.9 },
        sex: 'female',
        view: 'front',
      }),
    );
    expect(container.querySelectorAll('svg[data-body-side]')).toHaveLength(1);
    expect(
      (container.querySelector('[data-muscle="chest"]') as SVGGElement).style.getPropertyValue('--bm-fill'),
    ).toContain('--accent-amber');
    expect(
      (container.querySelector('[data-muscle="quadriceps"]') as SVGGElement).style.getPropertyValue('--bm-fill'),
    ).toContain('--accent-violet');
  });

  it('supports interactive click, keyboard Enter/Space, and selected muscle highlight', async () => {
    const onSelectMuscle = vi.fn();
    render(
      createElement(BodyMap, {
        mode: 'volume',
        values: { chest: 0.8, lats: 0.6 },
        sex: 'male',
        view: 'both',
        selected: ['chest'],
        onSelectMuscle,
      }),
    );

    const chestBtn = await screen.findByRole('button', { name: MUSCLE_METADATA.chest.label });
    expect(chestBtn.tagName.toLowerCase()).toBe('g');
    expect(chestBtn).toHaveAttribute('aria-pressed', 'true');
    expect(chestBtn).toHaveAttribute('data-selected', 'true');

    const sideDeltsBtn = screen.getByRole('button', { name: MUSCLE_METADATA['side-delts'].label });
    expect(sideDeltsBtn).toHaveAttribute('aria-pressed', 'false');

    const latsBtn = screen.getByRole('button', { name: MUSCLE_METADATA.lats.label });
    const neckBtn = screen.getByRole('button', { name: MUSCLE_METADATA.neck.label });
    fireEvent.click(chestBtn);
    fireEvent.keyDown(sideDeltsBtn, { key: 'Enter' });
    fireEvent.keyDown(latsBtn, { key: ' ' });
    fireEvent.click(neckBtn);

    expect(onSelectMuscle).toHaveBeenNthCalledWith(1, 'chest');
    expect(onSelectMuscle).toHaveBeenNthCalledWith(2, 'side-delts');
    expect(onSelectMuscle).toHaveBeenNthCalledWith(3, 'lats');
    expect(onSelectMuscle).toHaveBeenNthCalledWith(4, 'neck');
  });
});
