import type { ColorLayer, CrossConfig } from '../types';
import { TRANSPARENT_BACKGROUND } from '../types';
import {
  computeArtboardBounds,
  getCrossStrokeForBg,
  renderCrossMarkSvg,
} from './crossMarks';
import {
  buildLayerContourPrimitives,
  renderColorLayersMarkup,
  renderLayerPrimitivesMarkup,
} from './svgProcessor';

export interface PngExportOptions {
  designWidthCm: number;
  designHeightCm: number;
  /** Longest edge of the rasterized image, in pixels. */
  maxDimensionPx?: number;
  /** Background behind the artwork. Transparent when omitted/'transparent'. */
  backgroundColor?: string;
}

const DEFAULT_MAX_DIMENSION_PX = 2048;
const MIN_MAX_DIMENSION_PX = 256;
const MAX_MAX_DIMENSION_PX = 8192;

/** Rasterize the color artwork (with cross marks) to a PNG blob for sharing. */
export async function exportPreviewPng(
  layers: ColorLayer[],
  viewBox: { x: number; y: number; width: number; height: number },
  crossConfig: CrossConfig,
  options: PngExportOptions,
): Promise<{ blob: Blob; fileName: string; widthPx: number; heightPx: number }> {
  if (layers.length === 0) {
    throw new Error('Tidak ada layer warna untuk diekspor ke PNG.');
  }

  const maxPositiveContourMm = Math.max(
    0,
    ...layers.map((layer) => layer.contourMm ?? 0),
  );
  const bounds = computeArtboardBounds(
    options.designWidthCm,
    options.designHeightCm,
    crossConfig,
    0.25 + maxPositiveContourMm / 10,
  );
  const exportLayers = await Promise.all(
    layers.map(async (layer) => {
      const contourMm = layer.contourMm ?? 0;
      if (contourMm === 0) return layer;
      return {
        ...layer,
        primitives: await buildLayerContourPrimitives(
          layer,
          viewBox,
          options.designWidthCm,
          options.designHeightCm,
          contourMm,
        ),
      };
    }),
  );

  const scaleX = options.designWidthCm / viewBox.width;
  const scaleY = options.designHeightCm / viewBox.height;
  const background =
    options.backgroundColor && options.backgroundColor !== TRANSPARENT_BACKGROUND
      ? options.backgroundColor
      : null;
  const crossStroke = background ? getCrossStrokeForBg(background) : '#000000';
  const crossMarkup = crossConfig.points
    .map((pt) =>
      renderCrossMarkSvg(
        pt,
        crossConfig.shape,
        crossConfig.sizeCm,
        crossConfig.strokeMm,
        crossStroke,
      ),
    )
    .join('');

  const artworkMarkup =
    `<g transform="translate(${-viewBox.x * scaleX}, ${-viewBox.y * scaleY}) scale(${scaleX}, ${scaleY})">` +
    `${renderColorLayersMarkup(exportLayers)}</g><g>${crossMarkup}</g>`;

  const backgroundMarkup = background
    ? `<rect x="${bounds.minX}" y="${bounds.minY}" width="${bounds.widthCm}" height="${bounds.heightCm}" fill="${background}"/>`
    : '';

  const svgMarkup =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${bounds.minX} ${bounds.minY} ${bounds.widthCm} ${bounds.heightCm}" ` +
    `width="${bounds.widthCm}cm" height="${bounds.heightCm}cm">${backgroundMarkup}${artworkMarkup}</svg>`;

  const requestedMax = options.maxDimensionPx ?? DEFAULT_MAX_DIMENSION_PX;
  const maxDimension = Math.min(
    MAX_MAX_DIMENSION_PX,
    Math.max(MIN_MAX_DIMENSION_PX, Math.round(requestedMax)),
  );
  const scale = Math.min(
    maxDimension / bounds.widthCm,
    maxDimension / bounds.heightCm,
    200, // cap at 200 px/cm so small designs stay crisp without exploding
  );
  const widthPx = Math.max(1, Math.round(bounds.widthCm * scale));
  const heightPx = Math.max(1, Math.round(bounds.heightCm * scale));

  const blob = await rasterizeSvgMarkup(svgMarkup, widthPx, heightPx);
  return { blob, fileName: 'pratinjau.png', widthPx, heightPx };
}

/** Build a standalone SVG document for a single layer (used by tests/tools). */
export function buildLayerSvgMarkup(
  layer: ColorLayer,
  viewBox: { x: number; y: number; width: number; height: number },
  designWidthCm: number,
  designHeightCm: number,
): string {
  const scaleX = designWidthCm / viewBox.width;
  const scaleY = designHeightCm / viewBox.height;
  return `<g transform="translate(${-viewBox.x * scaleX}, ${-viewBox.y * scaleY}) scale(${scaleX}, ${scaleY})">${renderLayerPrimitivesMarkup(layer, 'color')}</g>`;
}

async function rasterizeSvgMarkup(
  svgMarkup: string,
  widthPx: number,
  heightPx: number,
): Promise<Blob> {
  const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const objectUrl = URL.createObjectURL(svgBlob);
  try {
    const image = await loadImage(objectUrl);
    const canvas = document.createElement('canvas');
    canvas.width = widthPx;
    canvas.height = heightPx;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Canvas tidak tersedia di browser ini.');
    }
    context.drawImage(image, 0, 0, widthPx, heightPx);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => {
          if (result) resolve(result);
          else reject(new Error('Gagal membuat file PNG pratinjau.'));
        },
        'image/png',
      );
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Gagal memuat SVG untuk diekspor ke PNG.'));
    image.src = url;
  });
}
