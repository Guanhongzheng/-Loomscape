/**
 * Color cards ("色卡") let the whole app change color without changing its
 * contrast structure: the light surfaces stay light, the night surfaces stay
 * dark, and only the hue/family changes. Every token is an `R G B` triplet so
 * components can layer it with any alpha.
 *
 * `copper` is kept as the field name for compatibility, but it now means the
 * soft accent: the same theme hue as `accent`, lifted toward the surface so it
 * can tint cards, links, display type and pills without introducing a second
 * colour family. Every palette keeps the pair in the same hue family.
 *
 * Keep `palette.test.ts` in sync when tuning these values. It checks the text
 * contrast of the generated light and night surfaces before a palette ships.
 */

export type PaletteId = 'moon' | 'mist' | 'jade' | 'amber' | 'rose' | 'graphite';

export type Palette = {
  id: PaletteId;
  name: string;
  note: string;
  light: {
    paper: string;
    surface: string;
    sunken: string;
    skeleton: string;
    ink: string;
    muted: string;
    line: string;
    accent: string;
    copper: string;
    stage: string;
  };
  night: {
    bg: string;
    deep: string;
    surface: string;
    surfaceHi: string;
    surfaceFlat: string;
    inset: string;
    insetSm: string;
    nav: string;
    ink: string;
    muted: string;
    line: string;
    skeleton: string;
    accent: string;
    copper: string;
    glowA: string;
    glowB: string;
    gradA: string;
    gradB: string;
    gradC: string;
  };
};

export const PALETTE_COOKIE = 'loomscape-palette';
export const DEFAULT_PALETTE_ID: PaletteId = 'moon';

export const PALETTES: readonly Palette[] = [
  {
    id: 'moon',
    name: '月砂',
    note: '暮紫 · 月砂',
    light: {
      paper: '242 238 234',
      surface: '242 238 234',
      sunken: '215 209 220',
      skeleton: '215 209 220',
      ink: '61 54 72',
      muted: '112 103 124',
      line: '215 209 220',
      accent: '110 97 145',
      copper: '186 175 216',
      stage: '247 243 251',
    },
    night: {
      bg: '20 16 28',
      deep: '12 9 19',
      surface: '30 24 42',
      surfaceHi: '44 35 60',
      surfaceFlat: '36 29 50',
      inset: '12 9 19',
      insetSm: '15 11 22',
      nav: '20 15 28',
      ink: '246 242 251',
      muted: '191 182 212',
      line: '82 69 106',
      skeleton: '56 47 73',
      accent: '164 146 212',
      copper: '194 182 226',
      glowA: '126 103 184',
      glowB: '188 146 104',
      gradA: '36 27 50',
      gradB: '23 19 31',
      gradC: '16 12 22',
    },
  },
  {
    id: 'mist',
    name: '雾海',
    note: '冷雾 · 海蓝',
    light: {
      paper: '238 243 249',
      surface: '238 243 249',
      sunken: '208 219 233',
      skeleton: '208 219 233',
      ink: '40 53 70',
      muted: '96 112 134',
      line: '208 219 233',
      accent: '72 104 151',
      copper: '175 192 216',
      stage: '243 247 252',
    },
    night: {
      bg: '14 20 31',
      deep: '8 12 20',
      surface: '22 31 44',
      surfaceHi: '33 45 62',
      surfaceFlat: '27 37 52',
      inset: '10 15 24',
      insetSm: '12 18 28',
      nav: '15 22 33',
      ink: '240 245 253',
      muted: '172 185 203',
      line: '70 88 111',
      skeleton: '49 63 81',
      accent: '126 178 233',
      copper: '168 203 240',
      glowA: '82 129 191',
      glowB: '188 152 101',
      gradA: '27 42 61',
      gradB: '17 27 41',
      gradC: '10 17 28',
    },
  },
  {
    id: 'jade',
    name: '青岚',
    note: '松石 · 青岚',
    light: {
      paper: '239 246 241',
      surface: '239 246 241',
      sunken: '208 223 214',
      skeleton: '208 223 214',
      ink: '38 58 49',
      muted: '85 113 99',
      line: '208 223 214',
      accent: '43 110 90',
      copper: '175 216 204',
      stage: '244 250 245',
    },
    night: {
      bg: '12 23 20',
      deep: '7 14 12',
      surface: '19 34 29',
      surfaceHi: '29 49 42',
      surfaceFlat: '24 41 35',
      inset: '9 17 14',
      insetSm: '11 20 17',
      nav: '13 24 21',
      ink: '241 249 244',
      muted: '166 190 179',
      line: '60 91 80',
      skeleton: '45 67 58',
      accent: '112 208 170',
      copper: '178 230 209',
      glowA: '64 148 119',
      glowB: '188 145 89',
      gradA: '26 48 41',
      gradB: '16 30 25',
      gradC: '9 18 15',
    },
  },
  {
    id: 'amber',
    name: '暮金',
    note: '琥珀 · 暖金',
    light: {
      paper: '248 241 232',
      surface: '248 241 232',
      sunken: '231 217 202',
      skeleton: '231 217 202',
      ink: '66 51 38',
      muted: '126 105 86',
      line: '231 217 202',
      accent: '143 84 39',
      copper: '216 193 175',
      stage: '251 245 236',
    },
    night: {
      bg: '26 17 12',
      deep: '15 10 7',
      surface: '39 27 18',
      surfaceHi: '55 39 26',
      surfaceFlat: '47 33 22',
      inset: '17 11 8',
      insetSm: '21 14 10',
      nav: '27 18 13',
      ink: '252 244 234',
      muted: '209 188 168',
      line: '107 82 61',
      skeleton: '74 56 40',
      accent: '238 168 96',
      copper: '245 205 163',
      glowA: '179 112 55',
      glowB: '158 104 54',
      gradA: '56 38 25',
      gradB: '34 24 16',
      gradC: '20 14 9',
    },
  },
  {
    id: 'rose',
    name: '绯梅',
    note: '梅子 · 绯红',
    light: {
      paper: '249 240 245',
      surface: '249 240 245',
      sunken: '231 213 223',
      skeleton: '231 213 223',
      ink: '66 46 60',
      muted: '127 102 116',
      line: '231 213 223',
      accent: '139 69 107',
      copper: '216 175 197',
      stage: '252 243 248',
    },
    night: {
      bg: '26 15 24',
      deep: '15 8 13',
      surface: '38 23 35',
      surfaceHi: '54 33 49',
      surfaceFlat: '45 28 41',
      inset: '17 10 15',
      insetSm: '21 12 19',
      nav: '27 15 24',
      ink: '252 242 248',
      muted: '211 180 198',
      line: '106 73 93',
      skeleton: '73 51 64',
      accent: '234 146 190',
      copper: '239 169 204',
      glowA: '167 95 133',
      glowB: '177 111 149',
      gradA: '54 34 49',
      gradB: '33 21 31',
      gradC: '19 12 18',
    },
  },
  {
    id: 'graphite',
    name: '石墨',
    note: '石墨 · 银灰',
    light: {
      paper: '242 243 245',
      surface: '242 243 245',
      sunken: '216 219 224',
      skeleton: '216 219 224',
      ink: '48 52 59',
      muted: '103 110 122',
      line: '216 219 224',
      accent: '84 92 109',
      copper: '175 188 216',
      stage: '245 246 248',
    },
    night: {
      bg: '17 18 21',
      deep: '10 11 14',
      surface: '27 29 34',
      surfaceHi: '39 42 49',
      surfaceFlat: '33 36 42',
      inset: '11 12 15',
      insetSm: '14 15 19',
      nav: '18 19 22',
      ink: '246 247 249',
      muted: '180 184 193',
      line: '75 79 89',
      skeleton: '52 55 63',
      accent: '176 190 214',
      copper: '188 200 220',
      glowA: '118 128 146',
      glowB: '154 139 122',
      gradA: '38 41 48',
      gradB: '24 26 31',
      gradC: '13 14 17',
    },
  },
];

const BY_ID = new Map<string, Palette>(PALETTES.map((palette) => [palette.id, palette]));

export function isPaletteId(value: unknown): value is PaletteId {
  return typeof value === 'string' && BY_ID.has(value);
}

export function resolvePaletteId(value: string | null | undefined): PaletteId {
  const id = value?.trim();
  return isPaletteId(id) ? id : DEFAULT_PALETTE_ID;
}

export function paletteById(id: string | null | undefined): Palette {
  return (id ? BY_ID.get(id) : undefined) ?? PALETTES[0];
}

/**
 * CSS custom properties written to `<html>` by the server and the client store.
 * The light tokens color paper/dialogs/stage cards; the `night` tokens color the
 * homepage canvas and the workspace shell, which re-declare them inside
 * `.studio-dark`.
 */
export function paletteVars(palette: Palette): Record<string, string> {
  const { light, night } = palette;
  return {
    '--paper': light.paper,
    '--surface': light.surface,
    '--sunken': light.sunken,
    '--skeleton': light.skeleton,
    '--ink': light.ink,
    '--muted': light.muted,
    '--line': light.line,
    '--accent': light.accent,
    '--copper': light.copper,
    '--pal-stage': light.stage,
    '--pal-night-bg': night.bg,
    '--pal-night-deep': night.deep,
    '--pal-night-surface': night.surface,
    '--pal-night-surface-hi': night.surfaceHi,
    '--pal-night-surface-flat': night.surfaceFlat,
    '--pal-night-inset': night.inset,
    '--pal-night-inset-sm': night.insetSm,
    '--pal-night-nav': night.nav,
    '--pal-night-ink': night.ink,
    '--pal-night-muted': night.muted,
    '--pal-night-line': night.line,
    '--pal-night-skeleton': night.skeleton,
    '--pal-night-accent': night.accent,
    '--pal-night-copper': night.copper,
    '--pal-night-glow-a': night.glowA,
    '--pal-night-glow-b': night.glowB,
    '--pal-night-grad-a': night.gradA,
    '--pal-night-grad-b': night.gradB,
    '--pal-night-grad-c': night.gradC,
  };
}

/** Convert an `R G B` triplet to a `#rrggbb` color for meta/manifest consumers. */
export function tripletToHex(triplet: string): string {
  const parts = triplet
    .trim()
    .split(/\s+/)
    .slice(0, 3)
    .map((part) => {
      const value = Math.max(0, Math.min(255, Math.round(Number(part))));
      return Number.isFinite(value) ? value.toString(16).padStart(2, '0') : '00';
    });
  return `#${parts.join('') || '000000'}`;
}

/** Four representative swatches for the color-card preview. */
export function paletteSwatches(palette: Palette): string[] {
  return [
    `rgb(${palette.night.bg})`,
    `rgb(${palette.night.surface})`,
    `rgb(${palette.night.accent})`,
    `rgb(${palette.night.copper})`,
  ];
}
