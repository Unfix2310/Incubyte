import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const WEB_ROOT = path.resolve(import.meta.dirname, '..');
const THEME_CSS_PATH = path.join(WEB_ROOT, 'src/styles/theme.css');

function parseBlockTokens(css: string, selectorRegex: RegExp): Record<string, string> {
  const match = css.match(selectorRegex);
  if (!match?.[1]) {
    return {};
  }
  const tokens: Record<string, string> = {};
  const declRe = /--tc-([a-z-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*;/g;
  for (const decl of match[1].matchAll(declRe)) {
    const name = decl[1];
    const hex = decl[2];
    if (name && hex) {
      tokens[name] = hex.toUpperCase();
    }
  }
  return tokens;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return [r, g, b];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((channel) => {
    const srgb = channel / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

function contrastRatio(fg: string | undefined, bg: string | undefined): number {
  if (!fg || !bg) {
    throw new Error(`Missing color token (fg=${fg}, bg=${bg})`);
  }
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function listSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listSourceFiles(full));
    } else if (/\.(ts|tsx|css|html)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

const REQUIRED_TOKENS = [
  'canvas',
  'surface',
  'surface-low',
  'surface-high',
  'ink',
  'muted',
  'border',
  'border-strong',
  'accent',
  'accent-hover',
  'on-accent',
  'accent-text',
  'danger',
  'on-danger',
  'success',
  'warning',
  'focus-ring',
] as const;

const TEXT_BG_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['ink', 'canvas'],
  ['ink', 'surface'],
  ['ink', 'surface-low'],
  ['ink', 'surface-high'],
  ['muted', 'canvas'],
  ['muted', 'surface'],
  ['muted', 'surface-low'],
  ['on-accent', 'accent'],
  ['on-accent', 'accent-hover'],
  ['accent-text', 'canvas'],
  ['accent-text', 'surface'],
  ['accent-text', 'surface-low'],
  ['on-danger', 'danger'],
  ['success', 'canvas'],
  ['success', 'surface'],
  ['warning', 'canvas'],
  ['warning', 'surface'],
];

const BORDER_BG_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['border-strong', 'canvas'],
  ['border-strong', 'surface'],
  ['border-strong', 'surface-low'],
  ['focus-ring', 'canvas'],
  ['focus-ring', 'surface'],
];

describe('theme tokens and contrast', () => {
  const css = fs.readFileSync(THEME_CSS_PATH, 'utf8');
  const lightTokens = parseBlockTokens(css, /:root\s*\{([\s\S]*?)\}/);
  const darkTokens = parseBlockTokens(css, /\.dark\s*\{([\s\S]*?)\}/);

  it('theme: every text/background token pair meets WCAG AA in light', () => {
    for (const token of REQUIRED_TOKENS) {
      expect(lightTokens[token], `light missing --tc-${token}`).toBeDefined();
    }
    for (const [fg, bg] of TEXT_BG_PAIRS) {
      const ratio = contrastRatio(lightTokens[fg], lightTokens[bg]);
      expect(ratio, `light ${fg} on ${bg} (${ratio.toFixed(2)}:1)`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('theme: every text/background token pair meets WCAG AA in dark', () => {
    for (const token of REQUIRED_TOKENS) {
      expect(darkTokens[token], `dark missing --tc-${token}`).toBeDefined();
    }
    for (const [fg, bg] of TEXT_BG_PAIRS) {
      const ratio = contrastRatio(darkTokens[fg], darkTokens[bg]);
      expect(ratio, `dark ${fg} on ${bg} (${ratio.toFixed(2)}:1)`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('theme: control borders meet 3:1 in both themes', () => {
    for (const [fg, bg] of BORDER_BG_PAIRS) {
      const lightRatio = contrastRatio(lightTokens[fg], lightTokens[bg]);
      expect(
        lightRatio,
        `light ${fg} on ${bg} (${lightRatio.toFixed(2)}:1)`,
      ).toBeGreaterThanOrEqual(3);

      const darkRatio = contrastRatio(darkTokens[fg], darkTokens[bg]);
      expect(darkRatio, `dark ${fg} on ${bg} (${darkRatio.toFixed(2)}:1)`).toBeGreaterThanOrEqual(
        3,
      );
    }
  });

  it('theme: no source file uses dark: utilities', () => {
    const srcDir = path.join(WEB_ROOT, 'src');
    const files = listSourceFiles(srcDir);
    const offenders: string[] = [];
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      if (/\bdark:/.test(content)) {
        offenders.push(path.relative(WEB_ROOT, file));
      }
    }
    expect(offenders).toEqual([]);
  });
});
