import type { ColorLayer, CrossConfig, PdfExportOptions } from '../types';
import { TRANSPARENT_BACKGROUND } from '../types';
import {
  computeArtboardBounds,
  getCrossStrokeForBg,
  renderCrossMarkSvg,
} from './crossMarks';
import { renderLayerPrimitivesMarkup } from './svgProcessor';

export interface PdfLayoutSummary {
  itemWidthCm: number;
  itemHeightCm: number;
  pageWidthCm: number;
  pageHeightCm: number;
  columns: number;
  rows: number;
  gapCm: number;
  labelHeightCm: number;
}

export function calculatePdfLayout(
  layerCount: number,
  crossConfig: CrossConfig,
  options: PdfExportOptions
): PdfLayoutSummary {
  const bounds = computeArtboardBounds(
    options.designWidthCm,
    options.designHeightCm,
    crossConfig,
    0.25
  );
  const columns = Math.max(1, layerCount);
  const rows = options.mode === 'both' ? 2 : 1;
  const labelHeightCm = options.includeLabels ? 1.15 : 0;
  const itemWidthCm = bounds.widthCm;
  const itemHeightCm = bounds.heightCm + labelHeightCm;

  const pageWidthCm =
    options.marginCm * 2 +
    columns * itemWidthCm +
    Math.max(0, columns - 1) * options.gapCm;
  const pageHeightCm =
    options.marginCm * 2 +
    rows * itemHeightCm +
    Math.max(0, rows - 1) * options.gapCm;

  return {
    itemWidthCm: Number(itemWidthCm.toFixed(2)),
    itemHeightCm: Number(itemHeightCm.toFixed(2)),
    pageWidthCm: Number(pageWidthCm.toFixed(2)),
    pageHeightCm: Number(pageHeightCm.toFixed(2)),
    columns,
    rows,
    gapCm: options.gapCm,
    labelHeightCm,
  };
}

function buildStandaloneLayerSvgElement(
  layer: ColorLayer,
  viewBox: { x: number; y: number; width: number; height: number },
  designWidthCm: number,
  designHeightCm: number,
  crossConfig: CrossConfig,
  mode: 'color' | 'bw',
  crossStrokeColor: string,
  chokeMm: number
): SVGSVGElement {
  const bounds = computeArtboardBounds(designWidthCm, designHeightCm, crossConfig, 0.25);
  const scaleX = designWidthCm / viewBox.width;
  const scaleY = designHeightCm / viewBox.height;

  // Convert mm choke into source SVG units
  const chokeSvgUnits = chokeMm > 0 ? (chokeMm / 10) / ((scaleX + scaleY) / 2) : 0;
  const chokeMaskColor = mode === 'bw' ? '#FFFFFF' : '#FFFFFF';

  const layerMarkup = renderLayerPrimitivesMarkup(layer, mode, {
    chokeSvgUnits,
    chokeMaskColor,
  });

  const crossesMarkup = crossConfig.points
    .map((pt) =>
      renderCrossMarkSvg(
        pt,
        crossConfig.shape,
        crossConfig.sizeCm,
        crossConfig.strokeMm,
        crossStrokeColor
      )
    )
    .join('');

  // Keep native SVG units inside nested transform so svg2pdf.js renders true crisp vectors at exact cm scale
  const svgStr = `<svg xmlns="http://www.w3.org/2000/svg" width="${bounds.widthCm}cm" height="${bounds.heightCm}cm" viewBox="${bounds.minX} ${bounds.minY} ${bounds.widthCm} ${bounds.heightCm}">
  <g transform="translate(${-viewBox.x * scaleX}, ${-viewBox.y * scaleY}) scale(${scaleX}, ${scaleY})">
    ${layerMarkup}
  </g>
  <g>
    ${crossesMarkup}
  </g>
</svg>`;

  const doc = new DOMParser().parseFromString(svgStr, 'image/svg+xml');
  const el = doc.documentElement as unknown as SVGSVGElement;
  return el;
}

/**
 * Generates a single-page TRUE VECTOR PDF where every separated layer is arranged
 * horizontally side-by-side with an exact gap (default 1 cm).
 * Opening the PDF in CorelDRAW / Illustrator preserves editable vector fills & strokes.
 */
export async function exportVectorPdf(
  layers: ColorLayer[],
  viewBox: { x: number; y: number; width: number; height: number },
  crossConfig: CrossConfig,
  chokeMm: number,
  options: PdfExportOptions
): Promise<{ blob: Blob; summary: PdfLayoutSummary; fileName: string }> {
  if (layers.length === 0) {
    throw new Error('Tidak ada layer warna aktif untuk diekspor.');
  }

  const { jsPDF } = await import('jspdf');
  await import('svg2pdf.js');

  const bounds = computeArtboardBounds(
    options.designWidthCm,
    options.designHeightCm,
    crossConfig,
    0.25
  );
  const summary = calculatePdfLayout(layers.length, crossConfig, options);

  const orientation = summary.pageWidthCm >= summary.pageHeightCm ? 'landscape' : 'portrait';
  const doc = new jsPDF({
    orientation,
    unit: 'cm',
    format: [summary.pageWidthCm, summary.pageHeightCm],
    compress: true,
  });

  const rowsToRender: Array<'color' | 'bw'> =
    options.mode === 'both' ? ['color', 'bw'] : [options.mode];

  // Hidden DOM host improves svg2pdf.js measurement accuracy
  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-99999px';
  host.style.top = '-99999px';
  host.style.pointerEvents = 'none';
  document.body.appendChild(host);

  try {
    for (let rIdx = 0; rIdx < rowsToRender.length; rIdx++) {
      const rowMode = rowsToRender[rIdx];
      const yOffsetCm = options.marginCm + rIdx * (summary.itemHeightCm + options.gapCm);

      for (let cIdx = 0; cIdx < layers.length; cIdx++) {
        const layer = layers[cIdx];
        const xOffsetCm = options.marginCm + cIdx * (summary.itemWidthCm + options.gapCm);

        const drawShirtBg =
          rowMode === 'color' &&
          options.includeShirtBgOnColor &&
          options.shirtBgColor !== TRANSPARENT_BACKGROUND;
        const crossStroke = drawShirtBg
          ? getCrossStrokeForBg(options.shirtBgColor)
          : '#000000';

        // Optional shirt background rectangle on colored row (off by default for clean Corel/AI vector art)
        if (drawShirtBg) {
          doc.setFillColor(options.shirtBgColor);
          doc.rect(xOffsetCm, yOffsetCm, bounds.widthCm, bounds.heightCm, 'F');
        } else if (rowMode === 'color' && layer.color.toUpperCase() === '#FFFFFF') {
          // Subtle dashed guide frame so pure white vector objects on white page stay easy to spot
          doc.setDrawColor(210, 210, 205);
          doc.setLineWidth(0.02);
          doc.setLineDashPattern([0.15, 0.15], 0);
          doc.rect(xOffsetCm, yOffsetCm, bounds.widthCm, bounds.heightCm, 'S');
          doc.setLineDashPattern([], 0);
        }

        const svgEl = buildStandaloneLayerSvgElement(
          layer,
          viewBox,
          options.designWidthCm,
          options.designHeightCm,
          crossConfig,
          rowMode,
          crossStroke,
          chokeMm
        );
        host.innerHTML = '';
        host.appendChild(svgEl);

        await doc.svg(svgEl, {
          x: xOffsetCm,
          y: yOffsetCm,
          width: bounds.widthCm,
          height: bounds.heightCm,
        });

        // Vector text label below each separated layer
        if (options.includeLabels) {
          const labelY = yOffsetCm + bounds.heightCm + 0.45;
          const swatchSize = 0.34;

          if (rowMode === 'color') {
            doc.setFillColor(layer.color);
            doc.setDrawColor(160, 160, 155);
            doc.setLineWidth(0.02);
            doc.rect(xOffsetCm + 0.1, labelY - swatchSize + 0.06, swatchSize, swatchSize, 'FD');
          } else {
            doc.setFillColor('#000000');
            doc.rect(xOffsetCm + 0.1, labelY - swatchSize + 0.06, swatchSize, swatchSize, 'F');
          }

          const modeTag = rowMode === 'bw' ? ' [FILM H/P]' : '';
          const titleLine = `${cIdx + 1}. ${layer.name}${modeTag}`;
          const metaLine = `${layer.color.toUpperCase()}  |  ${options.designWidthCm.toFixed(1)} x ${options.designHeightCm.toFixed(1)} cm`;

          doc.setFont('helvetica', 'bold');
          doc.setFontSize(8.5);
          doc.setTextColor(22, 22, 20);
          doc.text(titleLine, xOffsetCm + 0.58, labelY, { maxWidth: bounds.widthCm - 0.65 });

          doc.setFont('helvetica', 'normal');
          doc.setFontSize(6.5);
          doc.setTextColor(95, 95, 90);
          doc.text(metaLine, xOffsetCm + 0.58, labelY + 0.36, { maxWidth: bounds.widthCm - 0.65 });
        }
      }
    }
  } finally {
    host.remove();
  }

  const safeBase = options.fileName
    .replace(/\.svg$/i, '')
    .replace(/[^a-zA-Z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'pecah-warna';
  const fileName = `${safeBase}-pecah-warna-${layers.length}w-${options.mode}.pdf`;

  const blob = doc.output('blob');
  return { blob, summary, fileName };
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
