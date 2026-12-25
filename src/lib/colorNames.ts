export interface RGB {
  r: number;
  g: number;
  b: number;
}

const INDONESIAN_PALETTE: Array<{ name: string; hex: string }> = [
  { name: 'Hitam Pekat', hex: '#000000' },
  { name: 'Hitam Arang', hex: '#1C1C1E' },
  { name: 'Abu Gelap', hex: '#3A3A3C' },
  { name: 'Abu Slate', hex: '#475569' },
  { name: 'Abu-Abu', hex: '#6B7280' },
  { name: 'Abu Perak', hex: '#9CA3AF' },
  { name: 'Abu Muda', hex: '#D1D5DB' },
  { name: 'Putih Tulang', hex: '#F5F1E6' },
  { name: 'Putih', hex: '#FFFFFF' },

  { name: 'Merah Maroon', hex: '#6D1A22' },
  { name: 'Merah Tua', hex: '#991B1B' },
  { name: 'Merah Bata', hex: '#B4432C' },
  { name: 'Merah Cabai', hex: '#DC2626' },
  { name: 'Merah Terang', hex: '#EF4444' },
  { name: 'Merah Coral', hex: '#F06A5B' },
  { name: 'Merah Jambu', hex: '#EC4899' },
  { name: 'Pink Pastel', hex: '#FED6E8' },
  { name: 'Pink Muda', hex: '#F9A8D4' },
  { name: 'Magenta', hex: '#C026D3' },
  { name: 'Fuchsia', hex: '#D946EF' },

  { name: 'Oranye Tua', hex: '#C2410C' },
  { name: 'Oranye', hex: '#EA580C' },
  { name: 'Oranye Terang', hex: '#F97316' },
  { name: 'Oranye Amber', hex: '#F59E0B' },
  { name: 'Kuning Kunyit', hex: '#D99B16' },
  { name: 'Kuning Emas', hex: '#EAB308' },
  { name: 'Kuning Kenari', hex: '#FACC15' },
  { name: 'Kuning Muda', hex: '#FEF08A' },
  { name: 'Krem', hex: '#E9DFC9' },

  { name: 'Coklat Tua', hex: '#4A2C1B' },
  { name: 'Coklat Kopi', hex: '#6F4528' },
  { name: 'Coklat Karamel', hex: '#A16236' },
  { name: 'Coklat Tan', hex: '#C99663' },
  { name: 'Emas Tua', hex: '#9C7A26' },

  { name: 'Hijau Botol', hex: '#14532D' },
  { name: 'Hijau Tua', hex: '#166534' },
  { name: 'Hijau Army', hex: '#4B5E37' },
  { name: 'Hijau Daun', hex: '#16A34A' },
  { name: 'Hijau Emerald', hex: '#10B981' },
  { name: 'Hijau Muda', hex: '#65A30D' },
  { name: 'Hijau Lime', hex: '#84CC16' },
  { name: 'Hijau Stabilo', hex: '#A3E635' },
  { name: 'Hijau Pastel', hex: '#CCE29D' },
  { name: 'Hijau Toska Tua', hex: '#0F766E' },
  { name: 'Hijau Toska', hex: '#14B8A6' },
  { name: 'Hijau Mint', hex: '#5EEAD4' },

  { name: 'Biru Dongker', hex: '#0F172A' },
  { name: 'Biru Navy', hex: '#1E3A5F' },
  { name: 'Biru Tua', hex: '#1D4ED8' },
  { name: 'Biru Royal', hex: '#2563EB' },
  { name: 'Biru Cerah', hex: '#3B82F6' },
  { name: 'Biru Langit', hex: '#0EA5E9' },
  { name: 'Biru Cyan', hex: '#06B6D4' },
  { name: 'Biru Muda', hex: '#7DD3FC' },

  { name: 'Ungu Tua', hex: '#4C1D95' },
  { name: 'Ungu', hex: '#7C3AED' },
  { name: 'Ungu Muda', hex: '#A78BFA' },
  { name: 'Lavender', hex: '#C4B5FD' },
];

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
  let bestName = 'Warna Custom';
  let bestDist = Infinity;

  for (const item of INDONESIAN_PALETTE) {
    const dist = colorDistance(normalized, item.hex);
    if (dist < bestDist) {
      bestDist = dist;
      bestName = item.name;
    }
  }

  return bestName;
}

export function isLightColor(hex: string): boolean {
  const { r, g, b } = hexToRgb(hex);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.72;
}
