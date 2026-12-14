import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const GLOBALS_CSS_PATH = path.join(ROOT, 'src', 'app', 'globals.css');

function extractBlockFromIndex(css: string, startIdx: number): string {
  if (startIdx < 0) return '';
  const openBrace = css.indexOf('{', startIdx);
  if (openBrace === -1) return '';
  let depth = 0;
  for (let i = openBrace; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}') {
      depth--;
      if (depth === 0) return css.slice(openBrace, i + 1);
    }
  }
  return '';
}

function extractRuleBlock(css: string, selectorStart: string): string {
  const escaped = selectorStart.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`(?:^|\\n)\\s*${escaped}`).exec(css);
  if (!match) return '';
  return extractBlockFromIndex(css, match.index);
}

interface LeafRule {
  selector: string;
  body: string;
}

function collectLeafRules(css: string): LeafRule[] {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules: LeafRule[] = [];

  function walk(text: string): void {
    let i = 0;
    while (i < text.length) {
      while (i < text.length && /[\s;]/.test(text[i])) i++;
      if (i >= text.length) break;

      const start = i;
      while (i < text.length && text[i] !== '{' && text[i] !== ';') i++;
      if (i >= text.length) break;

      if (text[i] === ';') {
        i++;
        continue;
      }

      const header = text.slice(start, i).trim();
      const openBrace = i;
      let depth = 0;
      while (i < text.length) {
        if (text[i] === '{') depth++;
        else if (text[i] === '}') {
          depth--;
          if (depth === 0) break;
        }
        i++;
      }
      const closeBrace = i;
      i++;

      const inner = text.slice(openBrace + 1, closeBrace);
      if (header.startsWith('@') && inner.includes('{')) {
        walk(inner);
      } else if (header) {
        rules.push({ selector: header, body: inner });
      }
    }
  }

  walk(stripped);
  return rules;
}

function splitSelectors(selectorList: string): string[] {
  return selectorList
    .split(',')
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

describe('Obsidian Precision 2-tier performance contract', () => {
  it('restricts backdrop-filter strictly to Tier 1 floating surfaces and disables under keyboard-open', () => {
    const css = fs.readFileSync(GLOBALS_CSS_PATH, 'utf8');

    expect(css).toContain('--surface-canvas: #09090b');
    expect(css).toContain('--surface-canvas: #f6f7f9');
    expect(css).toContain('--radius-xl: 0.75rem');
    expect(css).toContain('.surface-elevated-sheet');
    expect(css).toContain('.surface-floating-bar');
    expect(css).toContain('html.keyboard-open');

    const sheetBlock = extractRuleBlock(css, '.modal-viewport-sheet');
    expect(sheetBlock).not.toBe('');
    expect(sheetBlock).not.toMatch(/overflow\s*:\s*hidden/i);

    const cardBlock = css.match(/\.surface-glass-card\s*\{[^}]*\}/)?.[0] ?? '';
    expect(cardBlock).not.toBe('');
    expect(cardBlock).not.toContain('backdrop-filter');
  });

  it('keeps body::after free of full-viewport live filter blur if present', () => {
    const css = fs.readFileSync(GLOBALS_CSS_PATH, 'utf8');
    const blocks: string[] = [];
    let pos = 0;
    while (true) {
      const idx = css.indexOf('body::after', pos);
      if (idx === -1) break;
      const block = extractBlockFromIndex(css, idx);
      if (block) blocks.push(block);
      pos = idx + 'body::after'.length;
    }
    for (const block of blocks) {
      expect(block).not.toMatch(/filter\s*:\s*blur\(/i);
    }
  });

  it('keeps Tier 2 surfaces and modal scrims free of nested backdrop-filter blur', () => {
    const css = fs.readFileSync(GLOBALS_CSS_PATH, 'utf8');
    const requiredFlatSelectors = [
      '.surface-glass-card {',
      '.surface-glass-pill {',
      '.liquid-pill-glass {',
      '.liquid-input-well {',
      '.modal-viewport-overlay {',
      'dialog.onboarding-dialog::backdrop {',
    ];

    for (const selector of requiredFlatSelectors) {
      const block = extractRuleBlock(css, selector);
      expect(block, `expected block for ${selector}`).not.toBe('');
      expect(block, `${selector} must not apply backdrop-filter`).not.toMatch(
        /backdrop-filter\s*:/i
      );
    }

    for (const optionalSelector of ['.bg-card,', '.bg-surface-sub {', '.bg-surface-elevated {']) {
      const block = extractRuleBlock(css, optionalSelector);
      if (block) {
        expect(block, `${optionalSelector} must not apply backdrop-filter`).not.toMatch(
          /backdrop-filter\s*:/i
        );
      }
    }
  });

  it('applies non-none backdrop-filter exclusively to Tier 1 elevated sheet and floating bar and disables both under keyboard-open', () => {
    const css = fs.readFileSync(GLOBALS_CSS_PATH, 'utf8');
    const leafRules = collectLeafRules(css);

    const ALLOWED_TIER1 = new Set(['.surface-elevated-sheet', '.surface-floating-bar']);
    const activeBackdropSelectors: string[] = [];
    const keyboardDisabledSelectors = new Set<string>();

    for (const rule of leafRules) {
      const selectors = splitSelectors(rule.selector);
      const declRegex = /(?:-webkit-)?backdrop-filter\s*:\s*([^;{}]+)(?:;|$)/gi;
      let match: RegExpExecArray | null;
      while ((match = declRegex.exec(rule.body)) !== null) {
        const value = match[1].trim().toLowerCase();
        if (value === 'none') {
          for (const sel of selectors) {
            keyboardDisabledSelectors.add(sel);
          }
        } else {
          for (const sel of selectors) {
            activeBackdropSelectors.push(sel);
            expect(
              ALLOWED_TIER1.has(sel),
              `Disallowed live backdrop-filter (${value}) on selector "${sel}"`
            ).toBe(true);
          }
        }
      }
    }

    expect(activeBackdropSelectors).toContain('.surface-elevated-sheet');
    expect(activeBackdropSelectors).toContain('.surface-floating-bar');
    expect(keyboardDisabledSelectors.has('html.keyboard-open .surface-elevated-sheet')).toBe(true);
    expect(keyboardDisabledSelectors.has('html.keyboard-open .surface-floating-bar')).toBe(true);
  });

  it('never animates backdrop-filter in CSS transition lists', () => {
    const css = fs.readFileSync(GLOBALS_CSS_PATH, 'utf8');
    const transitionMatches = css.match(/transition\s*:[^;]+;/gi) ?? [];
    for (const decl of transitionMatches) {
      expect(decl).not.toMatch(/backdrop-filter/i);
    }
  });

  it('defines .exercise-search-row containment and keeps globals.css <= 450 LOC', () => {
    const css = fs.readFileSync(GLOBALS_CSS_PATH, 'utf8');
    const rowBlock = extractRuleBlock(css, '.exercise-search-row');
    expect(rowBlock).not.toBe('');
    expect(rowBlock).toMatch(/content-visibility\s*:\s*auto/i);
    expect(rowBlock).toMatch(/contain\s*:/i);

    const lineCount = css.split(/\r?\n/).length;
    expect(lineCount).toBeLessThanOrEqual(450);
  });

  it('includes lifting semantic Cobalt/Emerald/Coral/Amber/Violet palette tokens', () => {
    const css = fs.readFileSync(GLOBALS_CSS_PATH, 'utf8');
    for (const hex of [
      '#6c8eff',
      '#4f6fe6',
      '#4caf79',
      '#2e965e',
      '#e56b4e',
      '#d45338',
      '#e8c547',
      '#c59610',
      '#9f85ff',
      '#7c5ce6',
    ]) {
      expect(css.toLowerCase()).toContain(hex);
    }
  });
});
