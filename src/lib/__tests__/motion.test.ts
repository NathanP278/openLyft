import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DIALOG_PANEL_VARIANTS,
  DURATION_EXIT,
  DURATION_UI,
  FLOATING_BAR_VARIANTS,
  OVERLAY_BACKDROP_VARIANTS,
  POPOVER_VARIANTS,
  PR_BANNER_VARIANTS,
  SHEET_PANEL_VARIANTS,
  STEP_PANEL_VARIANTS,
  TAB_PANEL_VARIANTS,
  prefersReducedMotion,
} from '@/lib/motion';

function mockReducedMotion(matches: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(prefers-reduced-motion: reduce)' ? matches : false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

function walkTsxFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__' || entry.name === 'node_modules') continue;
      out.push(...walkTsxFiles(full));
    } else if (entry.name.endsWith('.tsx') || entry.name.endsWith('.ts')) {
      out.push(full);
    }
  }
  return out;
}

describe('openLyft motion physics & reduced-motion contracts', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('enforces asymmetric timing where exits are faster than routine UI transitions', () => {
    expect(DURATION_EXIT).toBeLessThan(DURATION_UI);
    mockReducedMotion(false);
    const backdropEnter = OVERLAY_BACKDROP_VARIANTS.visible();
    const backdropExit = OVERLAY_BACKDROP_VARIANTS.hidden();
    expect(backdropExit.transition.duration).toBeLessThan(backdropEnter.transition.duration);
  });

  it('includes spatial motion in normal mode and omits all spatial transforms under prefers-reduced-motion', () => {
    mockReducedMotion(false);
    expect(prefersReducedMotion()).toBe(false);
    expect(SHEET_PANEL_VARIANTS.hidden()).toHaveProperty('y');
    expect(DIALOG_PANEL_VARIANTS.hidden()).toHaveProperty('y');
    expect(POPOVER_VARIANTS.hidden()).toHaveProperty('y');
    expect(FLOATING_BAR_VARIANTS.hidden()).toHaveProperty('y');
    expect(TAB_PANEL_VARIANTS.exit()).toHaveProperty('y');
    expect(STEP_PANEL_VARIANTS.exit()).toHaveProperty('x');
    expect(PR_BANNER_VARIANTS.hidden()).toHaveProperty('y');

    mockReducedMotion(true);
    expect(prefersReducedMotion()).toBe(true);

    const reducedStates = [
      SHEET_PANEL_VARIANTS.hidden(),
      SHEET_PANEL_VARIANTS.visible(),
      DIALOG_PANEL_VARIANTS.hidden(),
      DIALOG_PANEL_VARIANTS.visible(),
      POPOVER_VARIANTS.hidden(),
      POPOVER_VARIANTS.visible(),
      FLOATING_BAR_VARIANTS.hidden(),
      FLOATING_BAR_VARIANTS.visible(),
      TAB_PANEL_VARIANTS.enter(),
      TAB_PANEL_VARIANTS.visible(),
      TAB_PANEL_VARIANTS.exit(),
      STEP_PANEL_VARIANTS.enter(),
      STEP_PANEL_VARIANTS.visible(),
      STEP_PANEL_VARIANTS.exit(),
      PR_BANNER_VARIANTS.hidden(),
      PR_BANNER_VARIANTS.visible(),
    ];

    for (const state of reducedStates) {
      expect(state).not.toHaveProperty('x');
      expect(state).not.toHaveProperty('y');
      expect(state).not.toHaveProperty('scale');
      expect(state).toHaveProperty('opacity');
    }
  });

  it('keeps UI components free of layout-thrashing transition-all utilities', () => {
    const srcRoot = path.join(process.cwd(), 'src');
    const files = [
      ...walkTsxFiles(path.join(srcRoot, 'app')),
      ...walkTsxFiles(path.join(srcRoot, 'components')),
    ];
    const offenders: string[] = [];
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      if (/\btransition-all\b/.test(content)) {
        offenders.push(path.relative(process.cwd(), file));
      }
    }
    expect(offenders).toEqual([]);
  });
});
