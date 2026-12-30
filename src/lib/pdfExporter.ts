import type { ColorLayer, CrossConfig, PdfExportOptions } from '../types';
import { TRANSPARENT_BACKGROUND } from '../types';
import {
  computeArtboardBounds,
  createDefaultCrossConfig,
  getCrossStrokeForBg,
  renderCrossMarkSvgAsObjects,
} from './crossMarks';
import {
  buildLayerContourPrimitives,
  renderColorLayersMarkup,
  renderLayerPrimitivesMarkup,
} from './svgProcessor';

export const COLOR_REFERENCE_GAP_CM = 2;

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

export interface BatchPdfDesign {
  title: string;
  fileName: string;
  catalogNumber?: number;
  sourceLayers: ColorLayer[];
  layers: ColorLayer[];
  viewBox: { x: number; y: number; width: number; height: number };
  designWidthCm: number;
  designHeightCm: number;
}

export interface BatchPdfLayoutSummary {
  pageWidthCm: number;
  pageHeightCm: number;
  totalLayers: number;
}

function createBatchCrossConfig(designWidthCm: number): CrossConfig {
  const crossConfig = createDefaultCrossConfig();
  const halfMark = crossConfig.sizeCm / 2 + crossConfig.strokeMm / 20;
  crossConfig.points = [
    {
      id: 'batch-cross-left',
      xCm: 0,
      yCm: -0.5 - halfMark,
      direction: 'top',
    },
    {
      id: 'batch-cross-right',
      xCm: designWidthCm,
      yCm: -0.5 - halfMark,
      direction: 'top',
    },
  ];
  return crossConfig;
}

export function calculateBatchPdfLayout(
  designs: BatchPdfDesign[],
  gapCm = 1,
  includeFileNames = true,
): BatchPdfLayoutSummary {
  if (designs.length === 0) {
    return { pageWidthCm: 0, pageHeightCm: 0, totalLayers: 0 };
  }

  const marginCm = 0.6;
  const titleHeightCm = includeFileNames ? 0.65 : 0;
  const rows = designs.map((design) => {
    const maxPositiveContourMm = Math.max(
      0,
      ...design.layers.map((layer) => layer.contourMm ?? 0),
    );
    const bounds = computeArtboardBounds(
      design.designWidthCm,
      design.designHeightCm,
      createBatchCrossConfig(design.designWidthCm),
      0.25 + maxPositiveContourMm / 10,
    );
    return {
      widthCm:
        design.layers.length * bounds.widthCm +
        Math.max(0, design.layers.length - 1) * gapCm +
        (design.sourceLayers.length > 0
          ? bounds.widthCm + COLOR_REFERENCE_GAP_CM
          : 0),
      heightCm: titleHeightCm + bounds.heightCm,
      layerCount: design.layers.length,
    };
  });
  return {
    pageWidthCm: marginCm * 2 + Math.max(...rows.map((row) => row.widthCm)),
    pageHeightCm:
      marginCm * 2 +
      rows.reduce((sum, row) => sum + row.heightCm, 0) +
      Math.max(0, rows.length - 1) * gapCm,
    totalLayers: rows.reduce((sum, row) => sum + row.layerCount, 0),
  };
}

export function calculatePdfLayout(
  layerCount: number,
  crossConfig: CrossConfig,
  options: PdfExportOptions,
  maxPositiveContourMm = 0,
  includeColorReference = true,
): PdfLayoutSummary {
  const bounds = computeArtboardBounds(
    options.designWidthCm,
    options.designHeightCm,
    crossConfig,
    0.25 + Math.max(0, maxPositiveContourMm) / 10,
  );
  const columns = Math.max(1, layerCount) + Number(includeColorReference);
  const rows = options.mode === 'both' ? 2 : 1;
  const labelHeightCm = 0;
  const itemWidthCm = bounds.widthCm;
  const itemHeightCm = bounds.heightCm + labelHeightCm;

  const pageWidthCm =
    options.marginCm * 2 +
    Math.max(1, layerCount) * itemWidthCm +
    Math.max(0, layerCount - 1) * options.gapCm +
    (includeColorReference ? itemWidthCm + COLOR_REFERENCE_GAP_CM : 0);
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

function buildStandaloneSvgElement(
  artworkMarkup: string,
  viewBox: { x: number; y: number; width: number; height: number },
  designWidthCm: number,
  designHeightCm: number,
  crossConfig: CrossConfig,
  crossStrokeColor: string,
  contourPadCm: number,
): SVGSVGElement {
  const bounds = computeArtboardBounds(
    designWidthCm,
    designHeightCm,
    crossConfig,
    0.25 + contourPadCm,
  );
  const scaleX = designWidthCm / viewBox.width;
  const scaleY = designHeightCm / viewBox.height;

  const crossesMarkup = crossConfig.points
    .map((pt) =>
      renderCrossMarkSvgAsObjects(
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
    ${artworkMarkup}
  </g>
  <g>
    ${crossesMarkup}
  </g>
</svg>`;

  const doc = new DOMParser().parseFromString(svgStr, 'image/svg+xml');
  const el = doc.documentElement as unknown as SVGSVGElement;
  return el;
}

function buildStandaloneLayerSvgElement(
  layer: ColorLayer,
  viewBox: { x: number; y: number; width: number; height: number },
  designWidthCm: number,
  designHeightCm: number,
  crossConfig: CrossConfig,
  mode: 'color' | 'bw',
  crossStrokeColor: string,
  contourPadCm: number,
): SVGSVGElement {
  return buildStandaloneSvgElement(
    renderLayerPrimitivesMarkup(layer, mode),
    viewBox,
    designWidthCm,
    designHeightCm,
    crossConfig,
    crossStrokeColor,
    contourPadCm,
  );
}

function buildStandaloneColorReferenceSvgElement(
  sourceLayers: ColorLayer[],
  viewBox: { x: number; y: number; width: number; height: number },
  designWidthCm: number,
  designHeightCm: number,
  crossConfig: CrossConfig,
  crossStrokeColor: string,
  contourPadCm: number,
): SVGSVGElement {
  const artworkMarkup = renderColorLayersMarkup(sourceLayers);
  return buildStandaloneSvgElement(
    artworkMarkup,
    viewBox,
    designWidthCm,
    designHeightCm,
    crossConfig,
    crossStrokeColor,
    contourPadCm,
  );
}

/**
 * Generates a single-page TRUE VECTOR PDF with the original-color reference first,
 * followed by separated layers with a 2 cm reference gap and configurable plate gaps.
 * Opening the PDF in CorelDRAW / Illustrator preserves editable vector fills & strokes.
 */
export async function exportVectorPdf(
  layers: ColorLayer[],
  viewBox: { x: number; y: number; width: number; height: number },
  crossConfig: CrossConfig,
  options: PdfExportOptions,
  sourceLayers: ColorLayer[],
): Promise<{ blob: Blob; summary: PdfLayoutSummary; fileName: string }> {
  if (layers.length === 0) {
    throw new Error('Tidak ada layer warna aktif untuk diekspor.');
  }

  const { jsPDF } = await import('jspdf');
  await import('svg2pdf.js');

  const maxPositiveContourMm = Math.max(
    0,
    ...layers.map((layer) => layer.contourMm ?? 0),
  );
  const contourPadCm = maxPositiveContourMm / 10;
  const bounds = computeArtboardBounds(
    options.designWidthCm,
    options.designHeightCm,
    crossConfig,
    0.25 + contourPadCm,
  );
  const summary = calculatePdfLayout(
    layers.length,
    crossConfig,
    options,
    maxPositiveContourMm,
    sourceLayers.length > 0,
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
      const referenceXOffsetCm = options.marginCm;
      const drawReferenceBg =
        sourceLayers.length > 0 &&
        options.includeShirtBgOnColor &&
        options.shirtBgColor !== TRANSPARENT_BACKGROUND;
      const referenceCrossStroke = drawReferenceBg
        ? getCrossStrokeForBg(options.shirtBgColor)
        : '#000000';

      for (let cIdx = 0; cIdx < exportLayers.length; cIdx++) {
        const layer = exportLayers[cIdx];
        const xOffsetCm =
          options.marginCm +
          (sourceLayers.length > 0
            ? bounds.widthCm + COLOR_REFERENCE_GAP_CM
            : 0) +
          cIdx * (bounds.widthCm + options.gapCm);

        const drawShirtBg =
          rowMode === 'color' &&
          options.includeShirtBgOnColor &&
          options.shirtBgColor !== TRANSPARENT_BACKGROUND;
        const crossStroke = drawShirtBg
          ? getCrossStrokeForBg(options.shirtBgColor)
          : '#000000';

        if (cIdx === 0 && sourceLayers.length > 0) {
          if (drawReferenceBg) {
            doc.setFillColor(options.shirtBgColor);
            doc.rect(
              referenceXOffsetCm,
              yOffsetCm,
              bounds.widthCm,
              bounds.heightCm,
              'F',
            );
          }

          const referenceSvg = buildStandaloneColorReferenceSvgElement(
            sourceLayers,
            viewBox,
            options.designWidthCm,
            options.designHeightCm,
            crossConfig,
            referenceCrossStroke,
            contourPadCm,
          );
          host.innerHTML = '';
          host.appendChild(referenceSvg);
          await doc.svg(referenceSvg, {
            x: referenceXOffsetCm,
            y: yOffsetCm,
            width: bounds.widthCm,
            height: bounds.heightCm,
          });

          if (options.includeLabels) {
            const topY = Math.min(...crossConfig.points.map((point) => point.yCm));
            const topPoints = crossConfig.points.filter((point) => point.yCm <= topY + 0.2);
            const labelAnchor = topPoints.length > 0
              ? topPoints.reduce(
                  (leftmost, point) => point.xCm < leftmost.xCm ? point : leftmost,
                )
              : undefined;
            const labelX = labelAnchor
              ? referenceXOffsetCm + labelAnchor.xCm - bounds.minX +
                crossConfig.sizeCm / 2 + crossConfig.strokeMm / 20 + 0.18
              : referenceXOffsetCm + 0.1;
            const labelY = labelAnchor
              ? yOffsetCm + labelAnchor.yCm - bounds.minY - 0.42
              : yOffsetCm + 0.4;
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(12);
            doc.setTextColor(22, 22, 20);
            doc.text('Warna Asli', labelX, labelY, {
              maxWidth: Math.max(0.1, referenceXOffsetCm + bounds.widthCm - labelX - 0.1),
            });
          }
        }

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
          contourPadCm,
        );
        host.innerHTML = '';
        host.appendChild(svgEl);

        await doc.svg(svgEl, {
          x: xOffsetCm,
          y: yOffsetCm,
          width: bounds.widthCm,
          height: bounds.heightCm,
        });

        // Place the vector label beside the upper-left registration mark.
        if (options.includeLabels) {
          const topY = Math.min(...crossConfig.points.map((point) => point.yCm));
          const topPoints = crossConfig.points.filter((point) => point.yCm <= topY + 0.2);
          const labelAnchor =
            topPoints.length > 0
              ? topPoints.reduce((leftmost, point) =>
                  point.xCm < leftmost.xCm ? point : leftmost,
                )
              : undefined;
          const labelX = labelAnchor
            ? xOffsetCm + labelAnchor.xCm - bounds.minX + crossConfig.sizeCm / 2 + crossConfig.strokeMm / 20 + 0.18
            : xOffsetCm + 0.1;
          const labelY = labelAnchor
            ? yOffsetCm + labelAnchor.yCm - bounds.minY - 0.42
            : yOffsetCm + 0.4;
          const titleLine = `${cIdx + 1}. ${layer.name}`;
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(12);
          doc.setTextColor(22, 22, 20);
          doc.text(titleLine, labelX, labelY, {
            maxWidth: Math.max(0.1, xOffsetCm + bounds.widthCm - labelX - 0.1),
          });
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

export async function exportBatchMonochromePdf(
  designs: BatchPdfDesign[],
  gapCm = 1,
  includeFileNames = true,
  contoursAlreadyRendered = false,
): Promise<{ blob: Blob; fileName: string; pageWidthCm: number; pageHeightCm: number }> {
  if (designs.length < 2) {
    throw new Error('Pilih minimal dua desain untuk ekspor PDF massal.');
  }
  if (designs.some((design) => design.layers.length === 0)) {
    throw new Error('Setiap desain harus memiliki minimal satu layer warna.');
  }

  const prepared = await Promise.all(
    designs.map(async (design) => {
      const crossConfig = createBatchCrossConfig(
        design.designWidthCm,
      );
      const maxPositiveContourMm = Math.max(
        0,
        ...design.layers.map((layer) => layer.contourMm ?? 0),
      );
      const contourPadCm = maxPositiveContourMm / 10;
      const bounds = computeArtboardBounds(
        design.designWidthCm,
        design.designHeightCm,
        crossConfig,
        0.25 + contourPadCm,
      );
      const layers = await Promise.all(
        design.layers.map(async (layer) => {
          if (contoursAlreadyRendered) return layer;
          const contourMm = layer.contourMm ?? 0;
          return contourMm === 0
            ? layer
            : {
                ...layer,
                primitives: await buildLayerContourPrimitives(
                  layer,
                  design.viewBox,
                  design.designWidthCm,
                  design.designHeightCm,
                  contourMm,
                ),
              };
        }),
      );
      return { ...design, crossConfig, contourPadCm, bounds, layers };
    }),
  );

  const marginCm = 0.6;
  const titleHeightCm = includeFileNames ? 0.65 : 0;
  const summary = calculateBatchPdfLayout(designs, gapCm, includeFileNames);
  const pageWidthCm = summary.pageWidthCm;
  const pageHeightCm = summary.pageHeightCm;

  if (pageWidthCm > 500 || pageHeightCm > 500) {
    throw new Error(
      `Ukuran PDF satu halaman terlalu besar (${pageWidthCm.toFixed(1)} × ${pageHeightCm.toFixed(1)} cm). Kurangi jumlah desain atau ukuran cetaknya.`,
    );
  }

  const { jsPDF } = await import('jspdf');
  await import('svg2pdf.js');
  const doc = new jsPDF({
    orientation: pageWidthCm >= pageHeightCm ? 'landscape' : 'portrait',
    unit: 'cm',
    format: [pageWidthCm, pageHeightCm],
    compress: true,
  });
  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-99999px';
  host.style.top = '-99999px';
  host.style.pointerEvents = 'none';
  document.body.appendChild(host);

  try {
    let rowY = marginCm;
    for (const design of prepared) {
      if (includeFileNames) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(12);
        doc.setTextColor(22, 22, 20);
        doc.text(design.fileName, marginCm, rowY + 0.4);
      }

      const artY = rowY + titleHeightCm;
      if (design.sourceLayers.length > 0) {
        const referenceSvg = buildStandaloneColorReferenceSvgElement(
          design.sourceLayers,
          design.viewBox,
          design.designWidthCm,
          design.designHeightCm,
          design.crossConfig,
          '#000000',
          design.contourPadCm,
        );
        host.innerHTML = '';
        host.appendChild(referenceSvg);
        await doc.svg(referenceSvg, {
          x: marginCm,
          y: artY,
          width: design.bounds.widthCm,
          height: design.bounds.heightCm,
        });

        const topY = Math.min(...design.crossConfig.points.map((point) => point.yCm));
        const topPoints = design.crossConfig.points.filter(
          (point) => point.yCm <= topY + 0.2,
        );
        const labelAnchor = topPoints.length > 0
          ? topPoints.reduce(
              (leftmost, point) => point.xCm < leftmost.xCm ? point : leftmost,
            )
          : undefined;
        const labelX = labelAnchor
          ? marginCm +
            labelAnchor.xCm -
            design.bounds.minX +
            design.crossConfig.sizeCm / 2 +
            design.crossConfig.strokeMm / 20 +
            0.18
          : marginCm + 0.1;
        const labelY = labelAnchor
          ? artY + labelAnchor.yCm - design.bounds.minY - 0.42
          : artY + 0.4;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(12);
        doc.setTextColor(22, 22, 20);
        doc.text('Warna Asli', labelX, labelY, {
          maxWidth: Math.max(0.1, marginCm + design.bounds.widthCm - labelX - 0.1),
        });
      }

      for (let index = 0; index < design.layers.length; index += 1) {
        const layer = design.layers[index];
        const xOffsetCm =
          marginCm +
          (design.sourceLayers.length > 0
            ? design.bounds.widthCm + COLOR_REFERENCE_GAP_CM
            : 0) +
          index * (design.bounds.widthCm + gapCm);
        const svgEl = buildStandaloneLayerSvgElement(
          layer,
          design.viewBox,
          design.designWidthCm,
          design.designHeightCm,
          design.crossConfig,
          'bw',
          '#000000',
          design.contourPadCm,
        );
        host.innerHTML = '';
        host.appendChild(svgEl);
        await doc.svg(svgEl, {
          x: xOffsetCm,
          y: artY,
          width: design.bounds.widthCm,
          height: design.bounds.heightCm,
        });

        if (design.layers.length > 1) {
          const topY = Math.min(...design.crossConfig.points.map((point) => point.yCm));
          const topPoints = design.crossConfig.points.filter(
            (point) => point.yCm <= topY + 0.2,
          );
          const labelAnchor = topPoints.reduce(
            (leftmost, point) => (point.xCm < leftmost.xCm ? point : leftmost),
            topPoints[0],
          );
          const labelX =
            xOffsetCm +
            labelAnchor.xCm -
            design.bounds.minX +
            design.crossConfig.sizeCm / 2 +
            design.crossConfig.strokeMm / 20 +
            0.18;
          const labelY =
            artY + labelAnchor.yCm - design.bounds.minY - 0.42;
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(12);
          doc.setTextColor(22, 22, 20);
          doc.text(
            `${index + 1}. ${layer.name}`,
            labelX,
            labelY,
            {
              maxWidth: Math.max(
                0.1,
                xOffsetCm + design.bounds.widthCm - labelX - 0.1,
              ),
            },
          );
        }
      }
      rowY += titleHeightCm + design.bounds.heightCm + gapCm;
    }
  } finally {
    host.remove();
  }

  const fileName = 'pecah-warna-massal.pdf';
  return {
    blob: doc.output('blob'),
    fileName,
    pageWidthCm: Number(pageWidthCm.toFixed(1)),
    pageHeightCm: Number(pageHeightCm.toFixed(1)),
  };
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
