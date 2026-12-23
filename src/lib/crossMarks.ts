import type {
  CrossConfig,
  CrossPairAxis,
  CrossPoint,
  CrossPreset,
  CrossShape,
} from '../types';

export interface ArtboardBoundsCm {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  widthCm: number;
  heightCm: number;
}

export const CROSS_SHAPE_OPTIONS: Array<{
  id: CrossShape;
  label: string;
  desc: string;
}> = [
  { id: 'crosshair', label: 'Crosshair', desc: 'Lingkaran + garis silang' },
  { id: 'plus', label: 'Plus (+)', desc: 'Silang presisi sederhana' },
  { id: 'arrow', label: 'Panah', desc: 'Tanda panah arah desain' },
  { id: 'tmark', label: 'T-Mark', desc: 'Garis tegak lurus sablon' },
  { id: 'target', label: 'Target', desc: 'Kotak + titik tengah' },
];

export const CROSS_PRESET_OPTIONS: Array<{
  id: CrossPreset;
  label: string;
}> = [
  { id: 'left-right', label: 'Kiri & Kanan' },
  { id: 'top-bottom', label: 'Atas & Bawah' },
  { id: 'four-sides', label: '4 Sisi' },
  { id: 'custom', label: 'Custom' },
];

export function buildPresetPoints(
  preset: Exclude<CrossPreset, 'custom'>,
  designWidthCm: number,
  designHeightCm: number,
  offsetCm: number
): CrossPoint[] {
  const midX = Number((designWidthCm / 2).toFixed(2));
  const midY = Number((designHeightCm / 2).toFixed(2));
  const off = Math.max(0.2, offsetCm);

  if (preset === 'left-right') {
    return [
      { id: 'c-left', xCm: Number((-off).toFixed(2)), yCm: midY, direction: 'left' },
      { id: 'c-right', xCm: Number((designWidthCm + off).toFixed(2)), yCm: midY, direction: 'right' },
    ];
  }

  if (preset === 'top-bottom') {
    return [
      { id: 'c-top', xCm: midX, yCm: Number((-off).toFixed(2)), direction: 'top' },
      { id: 'c-bottom', xCm: midX, yCm: Number((designHeightCm + off).toFixed(2)), direction: 'bottom' },
    ];
  }

  // four-sides
  return [
    { id: 'c-top', xCm: midX, yCm: Number((-off).toFixed(2)), direction: 'top' },
    { id: 'c-bottom', xCm: midX, yCm: Number((designHeightCm + off).toFixed(2)), direction: 'bottom' },
    { id: 'c-left', xCm: Number((-off).toFixed(2)), yCm: midY, direction: 'left' },
    { id: 'c-right', xCm: Number((designWidthCm + off).toFixed(2)), yCm: midY, direction: 'right' },
  ];
}

export function inferDirectionForPoint(
  xCm: number,
  yCm: number,
  designWidthCm: number,
  designHeightCm: number
): CrossPoint['direction'] {
  if (xCm < 0) return 'left';
  if (xCm > designWidthCm) return 'right';
  if (yCm < 0) return 'top';
  if (yCm > designHeightCm) return 'bottom';
  return 'center';
}

export function getClosestCrossPairAxis(
  xCm: number,
  designWidthCm: number,
): CrossPairAxis {
  const centerBandHalfWidth = designWidthCm * 0.1;
  const isNearHorizontalCenter =
    Math.abs(xCm - designWidthCm / 2) <= centerBandHalfWidth;

  return isNearHorizontalCenter ? 'vertical' : 'horizontal';
}

export function reflectCrossPoint(
  point: CrossPoint,
  axis: CrossPairAxis,
  designWidthCm: number,
  designHeightCm: number
): Pick<CrossPoint, 'xCm' | 'yCm'> {
  return {
    xCm:
      axis === 'horizontal'
        ? Number((designWidthCm - point.xCm).toFixed(2))
        : point.xCm,
    yCm:
      axis === 'vertical'
        ? Number((designHeightCm - point.yCm).toFixed(2))
        : point.yCm,
  };
}

export function resizeCrossPairs(
  points: CrossPoint[],
  designWidthCm: number,
  designHeightCm: number
): CrossPoint[] {
  const anchors = new Map(
    points
      .filter((point) => point.pairId && point.pairAxis && point.pairAnchor)
      .map((point) => [point.pairId!, point])
  );

  return points.map((point) => {
    if (!point.pairId || !point.pairAxis) return point;
    const anchor = anchors.get(point.pairId);
    if (!anchor) return point;
    const reflected = reflectCrossPoint(
      anchor,
      point.pairAxis,
      designWidthCm,
      designHeightCm
    );
    const isAnchor = point.id === anchor.id;
    const xCm = isAnchor ? point.xCm : reflected.xCm;
    const yCm = isAnchor ? point.yCm : reflected.yCm;
    return {
      ...point,
      xCm,
      yCm,
      direction: inferDirectionForPoint(xCm, yCm, designWidthCm, designHeightCm),
    };
  });
}

export function createDefaultCrossConfig(): CrossConfig {
  const offsetCm = 1.2;
  return {
    shape: 'crosshair',
    preset: 'custom',
    offsetCm,
    sizeCm: 1.0,
    strokeMm: Number(((1.5 * 25.4) / 72).toFixed(6)),
    customMode: 'mirror',
    points: [],
  };
}

/**
 * Computes the bounding box in cm encompassing BOTH the design and all cross marks.
 * Every separated color layer shares this exact bounding box so marks register 100%.
 */
export function computeArtboardBounds(
  designWidthCm: number,
  designHeightCm: number,
  crossConfig: CrossConfig,
  extraPadCm = 0.25
): ArtboardBoundsCm {
  let minX = 0;
  let minY = 0;
  let maxX = designWidthCm;
  let maxY = designHeightCm;

  const halfMark = crossConfig.sizeCm / 2 + crossConfig.strokeMm / 20;

  for (const pt of crossConfig.points) {
    minX = Math.min(minX, pt.xCm - halfMark);
    minY = Math.min(minY, pt.yCm - halfMark);
    maxX = Math.max(maxX, pt.xCm + halfMark);
    maxY = Math.max(maxY, pt.yCm + halfMark);
  }

  minX -= extraPadCm;
  minY -= extraPadCm;
  maxX += extraPadCm;
  maxY += extraPadCm;

  return {
    minX,
    minY,
    maxX,
    maxY,
    widthCm: maxX - minX,
    heightCm: maxY - minY,
  };
}

/**
 * Generates pure SVG vector primitives for one registration cross mark centered at (x, y) in cm units.
 */
export function renderCrossMarkSvg(
  pt: CrossPoint,
  shape: CrossShape,
  sizeCm: number,
  strokeMm: number,
  strokeColor = '#000000'
): string {
  const r = sizeCm / 2;
  const strokeWidth = `${Number(Math.max(0.15, strokeMm).toFixed(4))}mm`;
  const centerRadius = `${Number((Math.max(0.15, strokeMm) / 2).toFixed(4))}mm`;
  const x = pt.xCm;
  const y = pt.yCm;
  const fmt = (n: number) => Number(n.toFixed(4));

  switch (shape) {
    case 'plus':
      return `<g>
        <line x1="${fmt(x - r)}" y1="${fmt(y)}" x2="${fmt(x + r)}" y2="${fmt(y)}" stroke="${strokeColor}" stroke-width="${strokeWidth}" stroke-linecap="square"/>
        <line x1="${fmt(x)}" y1="${fmt(y - r)}" x2="${fmt(x)}" y2="${fmt(y + r)}" stroke="${strokeColor}" stroke-width="${strokeWidth}" stroke-linecap="square"/>
      </g>`;

    case 'arrow': {
      let angle = 0;
      if (pt.direction === 'left') angle = 0; // arrow points right toward design
      else if (pt.direction === 'right') angle = 180; // points left toward design
      else if (pt.direction === 'top') angle = 90; // points down toward design
      else if (pt.direction === 'bottom') angle = -90; // points up toward design
      else angle = 0;

      const tip = r * 0.9;
      const tail = -r * 0.9;
      const headBack = r * 0.25;
      const headWing = r * 0.48;
      return `<g transform="translate(${fmt(x)}, ${fmt(y)}) rotate(${angle})">
        <line x1="${fmt(tail)}" y1="0" x2="${fmt(tip)}" y2="0" stroke="${strokeColor}" stroke-width="${strokeWidth}" stroke-linecap="round"/>
        <polyline points="${fmt(headBack)},${fmt(-headWing)} ${fmt(tip)},0 ${fmt(headBack)},${fmt(headWing)}" fill="none" stroke="${strokeColor}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round"/>
        <line x1="${fmt(tail * 0.25)}" y1="${fmt(-r * 0.55)}" x2="${fmt(tail * 0.25)}" y2="${fmt(r * 0.55)}" stroke="${strokeColor}" stroke-width="${strokeWidth}" stroke-linecap="round"/>
      </g>`;
    }

    case 'tmark': {
      let angle = 0;
      if (pt.direction === 'left') angle = 0;
      else if (pt.direction === 'right') angle = 180;
      else if (pt.direction === 'top') angle = 90;
      else if (pt.direction === 'bottom') angle = -90;
      return `<g transform="translate(${fmt(x)}, ${fmt(y)}) rotate(${angle})">
        <line x1="0" y1="${fmt(-r)}" x2="0" y2="${fmt(r)}" stroke="${strokeColor}" stroke-width="${strokeWidth}"/>
        <line x1="0" y1="0" x2="${fmt(r * 0.95)}" y2="0" stroke="${strokeColor}" stroke-width="${strokeWidth}"/>
        <circle cx="0" cy="0" r="${centerRadius}" fill="${strokeColor}"/>
      </g>`;
    }

    case 'target': {
      const box = r * 0.62;
      return `<g>
        <rect x="${fmt(x - box)}" y="${fmt(y - box)}" width="${fmt(box * 2)}" height="${fmt(box * 2)}" fill="none" stroke="${strokeColor}" stroke-width="${strokeWidth}"/>
        <line x1="${fmt(x - r)}" y1="${fmt(y)}" x2="${fmt(x + r)}" y2="${fmt(y)}" stroke="${strokeColor}" stroke-width="${strokeWidth}"/>
        <line x1="${fmt(x)}" y1="${fmt(y - r)}" x2="${fmt(x)}" y2="${fmt(y + r)}" stroke="${strokeColor}" stroke-width="${strokeWidth}"/>
        <circle cx="${fmt(x)}" cy="${fmt(y)}" r="${centerRadius}" fill="${strokeColor}"/>
      </g>`;
    }

    case 'crosshair':
    default: {
      const innerR = r * 0.58;
      return `<g>
        <circle cx="${fmt(x)}" cy="${fmt(y)}" r="${fmt(innerR)}" fill="none" stroke="${strokeColor}" stroke-width="${strokeWidth}"/>
        <line x1="${fmt(x - r)}" y1="${fmt(y)}" x2="${fmt(x + r)}" y2="${fmt(y)}" stroke="${strokeColor}" stroke-width="${strokeWidth}"/>
        <line x1="${fmt(x)}" y1="${fmt(y - r)}" x2="${fmt(x)}" y2="${fmt(y + r)}" stroke="${strokeColor}" stroke-width="${strokeWidth}"/>
        <circle cx="${fmt(x)}" cy="${fmt(y)}" r="${centerRadius}" fill="${strokeColor}"/>
      </g>`;
    }
  }
}

export function getCrossStrokeForBg(bgHex: string): string {
  if (bgHex.toLowerCase() === 'transparent') return '#000000';
  const cleaned = bgHex.replace('#', '');
  const full =
    cleaned.length === 3
      ? cleaned.split('').map((c) => c + c).join('')
      : cleaned;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return '#000000';
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum < 0.45 ? '#FFFFFF' : '#000000';
}
