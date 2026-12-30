import type { ColorLayer } from '../types';

export interface RGB {
  r: number;
  g: number;
  b: number;
}

export const WHITE_UNDERBASE_COLOR = '#F0F0F0';

export function getDefaultWhiteUnderbaseContourMm(widthCm: number): number {
  return widthCm < 10 ? -0.2 : -0.3;
}

export function normalizeWhiteUnderbaseLayer(layer: ColorLayer): ColorLayer {
  if (
    layer.kind !== 'white-underbase' &&
    layer.name.trim().toUpperCase() !== 'BLOK'
  ) {
    return layer;
  }

  let primitivesChanged = false;
  const primitives = layer.primitives.map((primitive) => {
    if (primitive.paintType !== 'fill') return primitive;
    if (
      primitive.originalColor === WHITE_UNDERBASE_COLOR &&
      primitive.attributes.fill === WHITE_UNDERBASE_COLOR
    ) {
      return primitive;
    }
    primitivesChanged = true;
    return {
      ...primitive,
      attributes: { ...primitive.attributes, fill: WHITE_UNDERBASE_COLOR },
      originalColor: WHITE_UNDERBASE_COLOR,
    };
  });
  const changed =
    layer.name !== 'BLOK' ||
    layer.color !== WHITE_UNDERBASE_COLOR ||
    primitivesChanged;
  return changed
    ? {
        ...layer,
        kind: 'white-underbase',
        name: 'BLOK',
        color: WHITE_UNDERBASE_COLOR,
        primitives: primitivesChanged ? primitives : layer.primitives,
      }
    : layer;
}

export function normalizeWhiteUnderbaseLayers(layers: ColorLayer[]): ColorLayer[] {
  let changed = false;
  const normalized = layers.map((layer) => {
    const next = normalizeWhiteUnderbaseLayer(layer);
    if (next !== layer) changed = true;
    return next;
  });
  return changed ? normalized : layers;
}

export function restoreWhiteUnderbaseColorReference(layers: ColorLayer[]): ColorLayer[] {
  return layers.map((layer) => {
    const sourceColor = layer.originalColors[0]?.toUpperCase();
    if (
      layer.kind !== 'white-underbase' ||
      layer.originalColors.length !== 1 ||
      (sourceColor !== '#FFFFFF' && sourceColor !== WHITE_UNDERBASE_COLOR)
    ) {
      return layer;
    }

    return {
      ...layer,
      kind: undefined,
      name: 'Putih',
      color: '#FFFFFF',
      primitives: layer.primitives.map((primitive) => ({
        ...primitive,
        attributes: {
          ...primitive.attributes,
          [primitive.paintType]: '#FFFFFF',
        },
        originalColor: '#FFFFFF',
      })),
    };
  });
}

export function isPureWhiteColor(hex: string): boolean {
  return hex.trim().toUpperCase() === '#FFFFFF';
}

const NAMED_COLORS_CACHE: Record<string, string> = {
  black: '#000000',
  white: '#FFFFFF',
  red: '#FF0000',
  green: '#008000',
  blue: '#0000FF',
  yellow: '#FFFF00',
  cyan: '#00FFFF',
  aqua: '#00FFFF',
  magenta: '#FF00FF',
  fuchsia: '#FF00FF',
  gray: '#808080',
  grey: '#808080',
  silver: '#C0C0C0',
  maroon: '#800000',
  olive: '#808000',
  lime: '#00FF00',
  teal: '#008080',
  navy: '#000080',
  purple: '#800080',
  orange: '#FFA500',
  gold: '#FFD700',
  brown: '#A52A2A',
  pink: '#FFC0CB',
  crimson: '#DC143C',
  coral: '#FF7F50',
  tomato: '#FF6347',
  khaki: '#F0E68C',
  beige: '#F5F5DC',
  ivory: '#FFFFF0',
  cream: '#FFFDD0',
  indigo: '#4B0082',
  violet: '#EE82EE',
  turquoise: '#40E0D0',
  salmon: '#FA8072',
  tan: '#D2B48C',
  chocolate: '#D2691E',
  firebrick: '#B22222',
  darkred: '#8B0000',
  darkblue: '#00008B',
  darkgreen: '#006400',
  darkgray: '#A9A9A9',
  darkgrey: '#A9A9A9',
  lightgray: '#D3D3D3',
  lightgrey: '#D3D3D3',
  whitesmoke: '#F5F5F5',
  dimgray: '#696969',
  dimgrey: '#696969',
  slategray: '#708090',
  slategrey: '#708090',
  steelblue: '#4682B4',
  royalblue: '#4169E1',
  skyblue: '#87CEEB',
  deepskyblue: '#00BFFF',
  dodgerblue: '#1E90FF',
  forestgreen: '#228B22',
  seagreen: '#2E8B57',
  limegreen: '#32CD32',
  orangered: '#FF4500',
  darkorange: '#FF8C00',
  saddlebrown: '#8B4513',
  sienna: '#A0522D',
  peru: '#CD853F',
};

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function rgbToHex({ r, g, b }: RGB): string {
  const toHex = (v: number) => clampByte(v).toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function hexToRgb(hex: string): RGB {
  const cleaned = hex.replace('#', '');
  const full =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((c) => c + c)
          .join('')
      : cleaned;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return { r: 0, g: 0, b: 0 };
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function hslToRgb(h: number, s: number, l: number): RGB {
  const sn = s / 100;
  const ln = l / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = ln - c / 2;
  let r1 = 0,
    g1 = 0,
    b1 = 0;

  if (h >= 0 && h < 60) [r1, g1, b1] = [c, x, 0];
  else if (h < 120) [r1, g1, b1] = [x, c, 0];
  else if (h < 180) [r1, g1, b1] = [0, c, x];
  else if (h < 240) [r1, g1, b1] = [0, x, c];
  else if (h < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];

  return {
    r: clampByte((r1 + m) * 255),
    g: clampByte((g1 + m) * 255),
    b: clampByte((b1 + m) * 255),
  };
}

/**
 * Normalizes CSS/SVG paint value to uppercase #RRGGBB, or returns null for none/transparent/url().
 */
export function normalizeColor(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const value = raw.trim().toLowerCase();
  if (
    !value ||
    value === 'none' ||
    value === 'transparent' ||
    value === 'inherit' ||
    value === 'currentcolor' ||
    value.startsWith('url(')
  ) {
    return null;
  }

  if (value.startsWith('#')) {
    const hex = value.slice(1);
    if (/^[0-9a-f]{3}$/.test(hex)) {
      return `#${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}`.toUpperCase();
    }
    if (/^[0-9a-f]{4}$/.test(hex)) {
      if (hex[3] === '0') return null;
      return `#${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}`.toUpperCase();
    }
    if (/^[0-9a-f]{6}$/.test(hex)) {
      return `#${hex}`.toUpperCase();
    }
    if (/^[0-9a-f]{8}$/.test(hex)) {
      const alpha = parseInt(hex.slice(6, 8), 16);
      if (alpha === 0) return null;
      return `#${hex.slice(0, 6)}`.toUpperCase();
    }
    return null;
  }

  const rgbMatch = value.match(/^rgba?\(\s*([\d.]+%?)\s*[, ]\s*([\d.]+%?)\s*[, ]\s*([\d.]+%?)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/);
  if (rgbMatch) {
    const parseChannel = (ch: string) =>
      ch.endsWith('%') ? (parseFloat(ch) / 100) * 255 : parseFloat(ch);
    const alphaRaw = rgbMatch[4];
    if (alphaRaw !== undefined) {
      const alpha = alphaRaw.endsWith('%') ? parseFloat(alphaRaw) / 100 : parseFloat(alphaRaw);
      if (alpha <= 0.01) return null;
    }
    return rgbToHex({
      r: parseChannel(rgbMatch[1]),
      g: parseChannel(rgbMatch[2]),
      b: parseChannel(rgbMatch[3]),
    });
  }

  const hslMatch = value.match(/^hsla?\(\s*([\d.]+)\s*[, ]\s*([\d.]+)%\s*[, ]\s*([\d.]+)%(?:\s*[,/]\s*([\d.]+))?\s*\)$/);
  if (hslMatch) {
    if (hslMatch[4] !== undefined && parseFloat(hslMatch[4]) <= 0.01) return null;
    const h = ((parseFloat(hslMatch[1]) % 360) + 360) % 360;
    return rgbToHex(hslToRgb(h, parseFloat(hslMatch[2]), parseFloat(hslMatch[3])));
  }

  if (NAMED_COLORS_CACHE[value]) {
    return NAMED_COLORS_CACHE[value];
  }

  // Browser canvas fallback for rare CSS named colors
  if (typeof document !== 'undefined') {
    const ctx = document.createElement('canvas').getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#010203';
      ctx.fillStyle = value;
      const computed = ctx.fillStyle;
      if (computed.startsWith('#') && computed.length === 7) {
        return computed.toUpperCase();
      }
    }
  }

  return null;
}

/**
 * Perceptually weighted Euclidean RGB distance (0 to ~765).
 */
export function colorDistance(hexA: string, hexB: string): number {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const rMean = (a.r + b.r) / 2;
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return Math.sqrt(
    (2 + rMean / 256) * dr * dr +
      4 * dg * dg +
      (2 + (255 - rMean) / 256) * db * db
  );
}

/**
 * Returns a human-friendly Indonesian color name for screen-printing ink labels.
 */
export function getColorNameId(hex: string): string {
  const normalized = normalizeColor(hex) ?? '#000000';
  const { r, g, b } = hexToRgb(normalized);
  const red = r / 255;
  const green = g / 255;
  const blue = b / 255;
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const delta = max - min;
  const lightness = (max + min) / 2;
  const saturation =
    delta === 0 ? 0 : delta / (1 - Math.abs(2 * lightness - 1));

  if (lightness < 0.08) return 'Hitam';

  if (saturation < 0.1) {
    if (lightness < 0.28) return 'Abu-abu tua';
    if (lightness < 0.62) return 'Abu-abu';
    if (lightness < 0.88) return 'Abu-abu muda';
    return 'Putih';
  }

  let hue = 0;
  if (delta !== 0) {
    if (max === red) hue = 60 * (((green - blue) / delta) % 6);
    else if (max === green) hue = 60 * ((blue - red) / delta + 2);
    else hue = 60 * ((red - green) / delta + 4);
  }
  if (hue < 0) hue += 360;

  let colorName: string;
  if (hue < 15 || hue >= 345) colorName = 'Merah';
  else if (hue < 45) {
    colorName = lightness < 0.55 && saturation < 0.8 ? 'Cokelat' : 'Oranye';
  } else if (hue < 70) colorName = 'Kuning';
  else if (hue < 165) colorName = 'Hijau';
  else if (hue < 200) colorName = 'Sian';
  else if (hue < 255) colorName = 'Biru';
  else if (hue < 290) colorName = 'Ungu';
  else if (hue < 325) colorName = 'Magenta';
  else if (hue < 345) colorName = 'Merah muda';
  else colorName = 'Merah';

  if (colorName === 'Merah muda') {
    return lightness < 0.28 ? 'Merah tua' : colorName;
  }
  if (lightness < 0.28) return `${colorName} tua`;
  if (lightness > 0.78) return `${colorName} muda`;
  return colorName;
}

export function isWhiteColor(hex: string): boolean {
  return getColorNameId(hex) === 'Putih';
}

export function isLightColor(hex: string): boolean {
  const { r, g, b } = hexToRgb(hex);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.72;
}
