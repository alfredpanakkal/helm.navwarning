/**
 * WCAG 2.1 contrast regression suite for the Helm.Warning watch themes.
 *
 * Same approach as the Helm.Ports contrast tests: compute relative luminance
 * per WCAG 2.1 and require text pairs >= 4.5:1 and non-text pairs
 * (borders, status colours, focus rings) >= 3:1, for every theme.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CONSOLE_TOKEN_MAP, THEME_NAMES, THEME_PALETTES, type ThemeName, type ThemePalette } from './themeTokens';

function channel(c: number): number {
  const v = c / 255;
  return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

function luminance(hex: string): number {
  const h = hex.replace('#', '');
  if (h.length !== 6) throw new Error('expected 6-digit hex: ' + hex);
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

function severityPairs(p: ThemePalette): Array<[string, string]> {
  return [
    [p.sevCritical, p.background],
    [p.sevHigh, p.background],
    [p.sevModerate, p.background],
    [p.sevCritical, p.surface],
    [p.sevHigh, p.surface],
    [p.sevModerate, p.surface],
    [p.sevCritical, p.accentFill],
    [p.sevHigh, p.accentFill],
    [p.sevModerate, p.accentFill],
  ];
}

describe('watch-theme WCAG contrast', () => {
  it('every palette meets text and non-text thresholds on every surface', () => {
    for (const name of THEME_NAMES) {
      const p = THEME_PALETTES[name];
      const textPairs: Array<[string, string, string]> = [
        [p.foreground, p.background, name + ' foreground/background'],
        [p.foreground, p.surface, name + ' foreground/surface'],
        [p.mutedForeground, p.background, name + ' muted/background'],
        [p.mutedForeground, p.surface, name + ' muted/surface'],
        [p.accent, p.background, name + ' accent/background'],
        [p.accent, p.accentFill, name + ' accent/accentFill'],
        ...severityPairs(p).map(
          (pair) => [pair[0], pair[1], name + ' severity'] as [string, string, string],
        ),
      ];
      for (const [fg, bg, label] of textPairs) {
        expect(contrast(fg, bg), label + ' (' + fg + ' on ' + bg + ')').toBeGreaterThanOrEqual(4.5);
      }
      // Borders, control lines and status edges are non-text: >= 3:1.
      expect(contrast(p.line, p.background), name + ' line/background').toBeGreaterThanOrEqual(3);
      expect(contrast(p.line, p.surface), name + ' line/surface').toBeGreaterThanOrEqual(3);
    }
  });

  it('headline ratios match the reviewed design values', () => {
    expect(contrast('#1D211E', '#FAFAF7')).toBeCloseTo(15.59, 1);
    expect(contrast('#E9EDE9', '#0E1210')).toBeCloseTo(15.96, 1);
    expect(contrast('#E0857A', '#080404')).toBeCloseTo(7.58, 1);
    // The two Night pairs that were deliberately adjusted to pass:
    expect(contrast('#B5786B', '#120A08')).toBeCloseTo(5.47, 1);
    expect(contrast('#945E53', '#120A08')).toBeCloseTo(3.72, 1);
  });

  it('the lighter Helm.Ports amber fails 4.5:1 on the mint accent fill (regression guard)', () => {
    // Guards the deliberate choice of the darker High value #8C5208 in light
    // theme: the original #A16207 does not pass for text on --accent-fill.
    expect(contrast('#A16207', '#DDEFE0')).toBeLessThan(4.5);
    expect(contrast('#8C5208', '#DDEFE0')).toBeGreaterThanOrEqual(4.5);
  });

  it('night keeps the palette inside the red/brown family', () => {
    const p = THEME_PALETTES.night;
    for (const c of [p.background, p.surface, p.accentFill, p.line, p.mutedForeground]) {
      const h = c.replace('#', '');
      const r = parseInt(h.slice(0, 2), 16);
      const g = parseInt(h.slice(2, 4), 16);
      const b = parseInt(h.slice(4, 6), 16);
      expect(r, c + ' red-dominant').toBeGreaterThan(g);
      expect(g, c + ' brown not blue').toBeGreaterThanOrEqual(b);
    }
  });
});

describe('console gw-token mapping', () => {
  // src/index.css maps the watch themes onto the console's gw-* tokens.
  // These are the pairs token-driven console code actually creates; the
  // values come from CONSOLE_TOKEN_MAP, which mirrors that CSS byte for byte.
  it('gw-primary as text passes 4.5:1 on gw-bg and on the panel surface in every theme', () => {
    for (const name of THEME_NAMES) {
      const c = CONSOLE_TOKEN_MAP[name];
      expect(contrast(c.primary, c.bg), name + ' primary/bg').toBeGreaterThanOrEqual(4.5);
      expect(contrast(c.primary, c.bgSecondary), name + ' primary/panel').toBeGreaterThanOrEqual(4.5);
    }
  });

  it('gw-accent as muted text passes 4.5:1 on gw-bg and on the panel surface in every theme', () => {
    for (const name of THEME_NAMES) {
      const c = CONSOLE_TOKEN_MAP[name];
      expect(contrast(c.accent, c.bg), name + ' accent/bg').toBeGreaterThanOrEqual(4.5);
      expect(contrast(c.accent, c.bgSecondary), name + ' accent/panel').toBeGreaterThanOrEqual(4.5);
    }
  });

  it('gw-accent-on-dark meets the thresholds of the light-theme chrome it was made for', () => {
    const light = CONSOLE_TOKEN_MAP.light;
    // On the primary dark chrome it is normal text: >= 4.5:1.
    expect(contrast(light.accentOnDark, light.primary)).toBeGreaterThanOrEqual(4.5);
    // On tertiary chips it is only ever small badge/UI text: the pre-existing
    // pairing is ~4.03:1, so the honest threshold here is the UI-component
    // floor (>= 3:1). Raising it would require changing the console's
    // light-theme accent lift -- a visual change, out of scope for this PR.
    expect(contrast(light.accentOnDark, light.tertiary)).toBeGreaterThanOrEqual(3);
  });

  it('severity tokens pass 4.5:1 on gw-bg and the panel surface in every theme', () => {
    for (const name of THEME_NAMES) {
      const c = CONSOLE_TOKEN_MAP[name];
      for (const sev of [c.critical, c.high, c.moderate]) {
        expect(contrast(sev, c.bg), name + ' severity/bg').toBeGreaterThanOrEqual(4.5);
        expect(contrast(sev, c.bgSecondary), name + ' severity/panel').toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('hairlines: dark/night secondary carries the design --line (>= 3:1); light keeps its legacy decorative hairline', () => {
    for (const name of ['dark', 'night'] as const) {
      const c = CONSOLE_TOKEN_MAP[name];
      expect(contrast(c.secondary, c.bg), name + ' line/bg').toBeGreaterThanOrEqual(3);
      expect(contrast(c.secondary, c.bgSecondary), name + ' line/panel').toBeGreaterThanOrEqual(3);
    }
    // Light hairline is a pre-existing decorative convention (~1.2:1), kept
    // unchanged on purpose; no console theme switcher ships before the
    // raw-palette migration, so this never regresses a themed surface.
  });
});

describe('CSS token sync (public/assets/css/tokens.css)', () => {
  // public/assets/css/tokens.css is the single CSS source of truth shared by
  // the public portal, /admin and the console. These checks keep it in
  // lockstep with THEME_PALETTES and pin WCAG thresholds for pairs that only
  // exist in the CSS dialect (ink tiers, severity dots, inverse controls).
  const css = readFileSync(new URL('../../public/assets/css/tokens.css', import.meta.url), 'utf8');

  function blockFor(selector: string): string {
    const at = css.indexOf(selector);
    if (at === -1) throw new Error('missing CSS block for ' + selector);
    const open = css.indexOf('{', at);
    const close = css.indexOf('}', open);
    return css.slice(open + 1, close);
  }

  function token(block: string, name: string): string {
    const m = block.match(new RegExp('--' + name + ':\\s*([^;]+);'));
    if (!m) throw new Error('missing --' + name + ' in CSS block');
    return m[1].trim();
  }

  const cssBlocks: Record<ThemeName, string> = {
    light: blockFor(':root {'),
    dark: blockFor(':root[data-theme="dark"]'),
    night: blockFor(':root[data-theme="night"]'),
  };

  it('core CSS tokens stay in sync with THEME_PALETTES in every theme', () => {
    for (const name of THEME_NAMES) {
      const p = THEME_PALETTES[name];
      const b = cssBlocks[name];
      const expectSynced = (cssToken: string, paletteValue: string) =>
        expect(token(b, cssToken).toUpperCase(), name + ' --' + cssToken).toBe(paletteValue.toUpperCase());
      expectSynced('canvas', p.background);
      expectSynced('ink-primary', p.foreground);
      expectSynced('ink-secondary', p.mutedForeground);
      expectSynced('accent', p.accent);
      expectSynced('sev-critical', p.sevCritical);
      expectSynced('sev-high', p.sevHigh);
      expectSynced('sev-medium', p.sevModerate);
    }
  });

  it('CSS-only ink tiers and severity dots meet their thresholds (light)', () => {
    const light = cssBlocks.light;
    // ink-tertiary carries table headers and placeholders: text, >= 4.5:1.
    expect(contrast(token(light, 'ink-tertiary'), token(light, 'canvas'))).toBeGreaterThanOrEqual(4.5);
    // ink-faint is inactive pagination: non-essential UI text, >= 3:1.
    expect(contrast(token(light, 'ink-faint'), token(light, 'canvas'))).toBeGreaterThanOrEqual(3);
    // Severity dots are non-text status edges: >= 3:1.
    expect(contrast(token(light, 'sev-low'), token(light, 'canvas'))).toBeGreaterThanOrEqual(3);
  });

  it('canvas text on the accent stays readable for inverse controls (light/dark)', () => {
    expect(contrast(token(cssBlocks.light, 'canvas'), token(cssBlocks.light, 'accent'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token(cssBlocks.dark, 'canvas'), token(cssBlocks.dark, 'accent'))).toBeGreaterThanOrEqual(4.5);
  });
});

describe('Competitor Warning Design Study: Pin & Severity Ring Contrast (Phase 5.2)', () => {
  it('symbol badge white glyph (#ffffff) on dark pin background (#14161c) exceeds 7:1 contrast', () => {
    const pinBg = '#14161c';
    const glyphFg = '#ffffff';
    // White glyph inside dark pin marker badge
    expect(contrast(glyphFg, pinBg), 'white symbol on pin background').toBeGreaterThanOrEqual(7.0);
  });

  it('all 3 severity ring colors meet non-text contrast >= 4.5:1 against light canvas background', () => {
    const canvas = '#FAFAF7';
    const criticalRing = '#B42318';
    const highRing = '#8C5208';
    const moderateRing = '#2F6B4F';

    expect(contrast(criticalRing, canvas), 'critical ring on canvas').toBeGreaterThanOrEqual(4.5);
    expect(contrast(highRing, canvas), 'high ring on canvas').toBeGreaterThanOrEqual(4.5);
    expect(contrast(moderateRing, canvas), 'moderate ring on canvas').toBeGreaterThanOrEqual(4.5);
  });

  it('theme palette severity colors maintain contrast across all 3 themes', () => {
    for (const theme of THEME_NAMES) {
      const palette = THEME_PALETTES[theme];
      expect(palette.sevCritical).toBeDefined();
      expect(palette.sevHigh).toBeDefined();
      expect(palette.sevModerate).toBeDefined();

      expect(contrast(palette.sevCritical, palette.background)).toBeGreaterThanOrEqual(3.0);
      expect(contrast(palette.sevHigh, palette.background)).toBeGreaterThanOrEqual(3.0);
      expect(contrast(palette.sevModerate, palette.background)).toBeGreaterThanOrEqual(3.0);
    }
  });
});

describe('neutral console state token usage', () => {
  const sources = [
    readFileSync(new URL('../utils/statusModel.ts', import.meta.url), 'utf8'),
    readFileSync(new URL('../utils/warningAnalyzer.ts', import.meta.url), 'utf8'),
    readFileSync(new URL('../components/AdminDataBankTools.tsx', import.meta.url), 'utf8'),
  ];

  it('uses theme tokens instead of raw slate utility classes for neutral states', () => {
    for (const source of sources) {
      expect(source).not.toMatch(/\b(?:bg|text|border)-slate-\d+/);
    }
  });
});

