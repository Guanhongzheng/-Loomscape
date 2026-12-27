import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PALETTE_ID,
  PALETTE_COOKIE,
  PALETTES,
  paletteById,
  paletteSwatches,
  paletteVars,
  resolvePaletteId,
} from '@/lib/palette';

function parseTriplet(value: string): [number, number, number] {
  const parts = value.split(/\s+/).map(Number);
  expect(parts).toHaveLength(3);
  for (const part of parts) {
    expect(Number.isFinite(part)).toBe(true);
    expect(part).toBeGreaterThanOrEqual(0);
    expect(part).toBeLessThanOrEqual(255);
  }
  return parts as [number, number, number];
}

function luminance(value: string) {
  const [r, g, b] = parseTriplet(value).map((channel) => {
    const normalized = channel / 255;
    return normalized <= 0.03928
      ? normalized / 12.92
      : ((normalized + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(foreground: string, background: string) {
  const first = luminance(foreground);
  const second = luminance(background);
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return (lighter + 0.05) / (darker + 0.05);
}

function hue(value: string) {
  const [red, green, blue] = parseTriplet(value).map((channel) => channel / 255);
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const delta = max - min;
  if (delta === 0) return 0;
  const sector =
    max === red
      ? ((green - blue) / delta) % 6
      : max === green
        ? (blue - red) / delta + 2
        : (red - green) / delta + 4;
  return (sector * 60 + 360) % 360;
}

function hueDistance(first: string, second: string) {
  const difference = Math.abs(hue(first) - hue(second));
  return Math.min(difference, 360 - difference);
}

describe('color cards', () => {
  it('has unique, resolvable palettes with readable light and night surfaces', () => {
    expect(new Set(PALETTES.map((palette) => palette.id)).size).toBe(PALETTES.length);
    expect(PALETTES.length).toBeGreaterThanOrEqual(5);

    for (const palette of PALETTES) {
      // Primary and secondary copy on paper, stage cards, dialogs and the
      // workspace shell must remain readable. This is the contract the color
      // cards are allowed to change hue without breaking.
      for (const [foreground, background, label] of [
        [palette.light.ink, palette.light.paper, 'light ink / paper'],
        [palette.light.ink, palette.light.stage, 'light ink / stage'],
        [palette.light.muted, palette.light.paper, 'light muted / paper'],
        [palette.light.muted, palette.light.stage, 'light muted / stage'],
        [palette.light.accent, palette.light.paper, 'light accent / paper'],
        [palette.night.ink, palette.night.bg, 'night ink / background'],
        [palette.night.ink, palette.night.surface, 'night ink / surface'],
        [palette.night.muted, palette.night.bg, 'night muted / background'],
        [palette.night.muted, palette.night.surface, 'night muted / surface'],
        [palette.light.paper, palette.night.bg, 'paper ink / homepage canvas'],
        [palette.night.surface, palette.night.accent, 'night surface text / accent'],
        [palette.night.copper, palette.night.bg, 'night copper / background'],
        [palette.light.surface, palette.light.accent, 'light surface text / accent'],
        [palette.night.bg, palette.night.accent, 'night button text / accent'],
      ] as const) {
        expect(contrast(foreground, background), `${palette.id} ${label}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('keeps the soft accent in the theme hue family and lighter than accent', () => {
    for (const palette of PALETTES) {
      const pairs = [
        ['light', palette.light.accent, palette.light.copper],
        ['night', palette.night.accent, palette.night.copper],
      ] as const;

      for (const [mode, accent, soft] of pairs) {
        // The secondary tone is what tints cards, links, homepage type and
        // tone pills. A different hue there reads as an unrelated gold accent.
        expect(hueDistance(accent, soft), `${palette.id} ${mode} hue`).toBeLessThanOrEqual(12);
        expect(luminance(soft), `${palette.id} ${mode} lightness`).toBeGreaterThan(
          luminance(accent),
        );
      }
    }
  });

  it('keeps the color card swatch previews valid', () => {
    for (const palette of PALETTES) {
      expect(paletteSwatches(palette)).toHaveLength(4);
      for (const swatch of paletteSwatches(palette)) {
        expect(swatch).toMatch(/^rgb\(\d{1,3} \d{1,3} \d{1,3}\)$/);
      }
    }
  });

  it('resolves unknown palette cookies to the default and writes every token', () => {
    expect(resolvePaletteId(null)).toBe(DEFAULT_PALETTE_ID);
    expect(resolvePaletteId('does-not-exist')).toBe(DEFAULT_PALETTE_ID);
    expect(resolvePaletteId('  jade  ')).toBe('jade');
    expect(paletteById('jade').id).toBe('jade');
    expect(paletteById(undefined).id).toBe(DEFAULT_PALETTE_ID);

    const palette = paletteById('amber');
    const vars = paletteVars(palette);
    expect(vars).toMatchObject({
      '--paper': palette.light.paper,
      '--ink': palette.light.ink,
      '--accent': palette.light.accent,
      '--copper': palette.light.copper,
      '--pal-stage': palette.light.stage,
      '--pal-night-bg': palette.night.bg,
      '--pal-night-surface': palette.night.surface,
      '--pal-night-accent': palette.night.accent,
    });
    expect(PALETTE_COOKIE).toBe('loomscape-palette');
  });
});
